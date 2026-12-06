import "server-only";
import type { PoolConnection, RowDataPacket, ResultSetHeader } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { validZone } from "@/shared/screening-time";
import type { Choice, Cinema, Hall, Seat, VenueKind } from "@/shared/contracts/schedule";
import { checkRevision, lockIds, requireId, revision, rows } from "./common";
import { cancelFuture } from "./cancellation";

const cinemaSelect = `SELECT cinema_id id,name,location,address,timezone,COALESCE(phone,'') phone,
  COALESCE(email,'') email,is_active active FROM cinema`;
const hallSelect = `SELECT hall_id id,cinema_id cinemaId,name,COALESCE(description,'') description,
  screen_type_id screenTypeId,is_active active,(SELECT COUNT(*) FROM seat s WHERE s.hall_id=h.hall_id AND s.is_active=1) capacity FROM hall h`;
const seatSelect = `SELECT seat_id id,hall_id hallId,row_label AS rowLabel,seat_number AS seatNumber,
  seat_type_id seatTypeId,is_active active FROM seat`;

function cinemaDto(r: RowDataPacket): Cinema {
  const values = {
    id: r.id,
    name: r.name,
    location: r.location,
    address: r.address,
    timezone: r.timezone,
    phone: r.phone,
    email: r.email,
    active: Boolean(r.active),
  };
  return { ...values, revision: revision(values) };
}
function hallDto(r: RowDataPacket): Hall {
  const values = {
    id: r.id,
    cinemaId: r.cinemaId,
    name: r.name,
    description: r.description,
    screenTypeId: r.screenTypeId,
    active: Boolean(r.active),
  };
  return { ...values, capacity: Number(r.capacity), revision: revision(values) };
}
function seatDto(r: RowDataPacket): Seat {
  const values = {
    id: r.id,
    hallId: r.hallId,
    row: r.rowLabel,
    number: r.seatNumber,
    seatTypeId: r.seatTypeId,
    active: Boolean(r.active),
  };
  return { ...values, revision: revision(values) };
}
export async function cinemas(c: PoolConnection) {
  return (await rows(c, cinemaSelect + " ORDER BY location,name,id")).map(cinemaDto);
}
export function choices(records: RowDataPacket[]): Choice[] {
  return records.map((r) => ({ id: r.id, name: r.name }));
}
export function venueDirectory(cinemaId: number | null, hallId: number | null, name: string, active: string) {
  return catalogueTransaction(async (c) => {
    const allCinemas = await cinemas(c);
    const cinema = allCinemas.find((v) => v.id === cinemaId);
    if (cinemaId && !cinema) throw new AppError("NOT_FOUND", "Cinema no longer exists.");
    const filters = ["cinema_id=?"];
    const args: (string | number)[] = [cinemaId ?? 0];
    if (name) {
      filters.push("LOCATE(?,name)>0");
      args.push(name);
    }
    if (active) {
      filters.push("is_active=?");
      args.push(active === "active" ? 1 : 0);
    }
    const halls = (await rows(c, hallSelect + " WHERE " + filters.join(" AND ") + " ORDER BY name,id", args)).map(
      hallDto,
    );
    const hall = halls.find((v) => v.id === hallId);
    if (hallId && !hall) throw new AppError("NOT_FOUND", "Choose a hall in this cinema.");
    const seats = hall
      ? (await rows(c, seatSelect + " WHERE hall_id=? ORDER BY row_label,seat_number", [hall.id])).map(seatDto)
      : [];
    seats.sort((a, b) => a.row.localeCompare(b.row, "en", { numeric: true }) || a.number - b.number);
    return {
      cinemas: allCinemas,
      cinema,
      halls,
      hall,
      seats,
      screens: choices(await rows(c, "SELECT screen_type_id id,name FROM screen_type ORDER BY name")),
      types: choices(await rows(c, "SELECT seat_type_id id,name FROM seat_type ORDER BY name")),
    };
  });
}
function field(form: FormData, key: string, max: number, optional = false) {
  const value = form.get(key);
  if (typeof value !== "string" || (!optional && !value.trim()) || [...value.trim()].length > max)
    throw new AppError("VALIDATION_ERROR", `Check ${key} (maximum ${max} characters).`);
  return value.trim();
}
function positive(form: FormData, key: string) {
  const value = form.get(key);
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new AppError("VALIDATION_ERROR", `Choose a valid ${key}.`);
  return requireId(Number(value));
}

async function hallShows(c: PoolConnection, hallIds: number[]) {
  if (!hallIds.length) return [];
  const [shows] = await c.query<(RowDataPacket & { showtime_id: number })[]>(
    `SELECT showtime_id FROM showtime
    WHERE hall_id IN (?) ORDER BY showtime_id FOR UPDATE`,
    [hallIds],
  );
  return shows;
}
async function protectLayout(c: PoolConnection, hall: number) {
  await hallShows(c, [hall]);
  const dependents = await rows(
    c,
    `SELECT 1 FROM showtime st WHERE st.hall_id=? AND
    (st.starts_at<=UTC_TIMESTAMP(3) OR EXISTS(SELECT 1 FROM booking b WHERE b.showtime_id=st.showtime_id)) LIMIT 1`,
    [hall],
  );
  if (dependents.length)
    throw new AppError(
      "RECORD_IN_USE",
      "This hall has past screenings or bookings. Its seat layout is preserved.",
    );
}

async function deactivateParent(c: PoolConnection, shows: { showtime_id: number }[]) {
  if (!shows.length) return;
  const [clock] = await rows(c, "SELECT UTC_TIMESTAMP(3) cutoff");
  const [running] = await c.query<RowDataPacket[]>(
    `SELECT 1 FROM showtime st
    JOIN movie_language ml USING(movie_language_id) JOIN movie m USING(movie_id)
    WHERE st.showtime_id IN (?) AND st.status='Scheduled' AND st.starts_at<=?
    AND DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE)>? LIMIT 1`,
    [shows.map((s) => s.showtime_id), clock.cutoff, clock.cutoff],
  );
  if (running.length) throw new AppError("RECORD_IN_USE", "A screening is in progress. Deactivate after it ends.");
  await cancelFuture(c, shows, clock.cutoff);
}

export async function changeVenue(
  kind: VenueKind,
  id: number | null,
  expected: string,
  form: FormData,
  remove: boolean,
) {
  if (!["cinema", "hall", "seat"].includes(kind) || !(form instanceof FormData) || typeof remove !== "boolean")
    throw new AppError("BAD_REQUEST", "Choose a venue operation.");
  if (id !== null) requireId(id);
  if (remove && !id) throw new AppError("BAD_REQUEST", "Choose an existing entry to delete.");
  const active = form.get("active") === "on";
  return catalogueTransaction(async (c) => {
    if (kind === "cinema") {
      if (id) {
        await lockIds(c, "cinema", [id]);
        const original = cinemaDto((await rows(c, cinemaSelect + " WHERE cinema_id=?", [id]))[0]);
        checkRevision(original.revision, expected);
        if (remove) {
          await c.execute("DELETE FROM cinema WHERE cinema_id=?", [id]); // FK restricts halls
          return id;
        }
        const zone = field(form, "timezone", 64);
        const renamed =
          original.name !== field(form, "name", 150) || original.location !== field(form, "location", 150);
        if (zone !== original.timezone || renamed || (original.active && !active)) {
          const halls = await rows(c, "SELECT hall_id FROM hall WHERE cinema_id=? ORDER BY hall_id FOR UPDATE", [
            id,
          ]);
          const shows = await hallShows(
            c,
            halls.map((h) => h.hall_id),
          );
          if (shows.length && (zone !== original.timezone || renamed))
            throw new AppError("RECORD_IN_USE", "Screenings use this cinema's name, location and timezone.");
          if (original.active && !active) await deactivateParent(c, shows);
        }
      }
      const zone = field(form, "timezone", 64);
      if (!validZone(zone)) throw new AppError("VALIDATION_ERROR", "Enter an IANA timezone such as Europe/Kyiv.");
      const email = field(form, "email", 254, true);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new AppError("VALIDATION_ERROR", "Enter a valid contact email.");
      const values = [
        field(form, "name", 150),
        field(form, "location", 150),
        field(form, "address", 255),
        field(form, "phone", 32, true) || null,
        email || null,
        zone,
        active,
      ];
      const [saved] = await c.execute<ResultSetHeader>(
        id
          ? "UPDATE cinema SET name=?,location=?,address=?,phone=?,email=?,timezone=?,is_active=? WHERE cinema_id=?"
          : "INSERT INTO cinema (name,location,address,phone,email,timezone,is_active) VALUES (?,?,?,?,?,?,?)",
        id ? [...values, id] : values,
      );
      return id ?? saved.insertId;
    }
    if (kind === "hall") {
      const cinemaId = positive(form, "cinema");
      const prior = id ? (await rows(c, hallSelect + " WHERE hall_id=?", [id]))[0] : null;
      if (id && !prior) throw new AppError("NOT_FOUND", "Hall was removed.");
      await lockIds(c, "cinema", prior ? [prior.cinemaId, cinemaId] : [cinemaId]);
      if (id) {
        await lockIds(c, "hall", [id]);
        const original = hallDto((await rows(c, hallSelect + " WHERE hall_id=?", [id]))[0]);
        checkRevision(original.revision, expected);
        if (remove) {
          await c.execute("DELETE FROM hall WHERE hall_id=?", [id]);
          return id;
        }
        const shows = await hallShows(c, [id]);
        if (
          shows.length &&
          (cinemaId !== original.cinemaId ||
            field(form, "name", 100) !== original.name ||
            positive(form, "screen") !== original.screenTypeId)
        )
          throw new AppError("RECORD_IN_USE", "Screenings use this hall's cinema, name and screen format.");
        if (original.active && !active) await deactivateParent(c, shows);
      }
      const description = field(form, "description", 65535, true);
      if (Buffer.byteLength(description) > 65535)
        throw new AppError("VALIDATION_ERROR", "Shorten the hall description.");
      const values = [cinemaId, field(form, "name", 100), description || null, positive(form, "screen"), active];
      const [saved] = await c.execute<ResultSetHeader>(
        id
          ? "UPDATE hall SET cinema_id=?,name=?,description=?,screen_type_id=?,is_active=? WHERE hall_id=?"
          : "INSERT INTO hall (cinema_id,name,description,screen_type_id,is_active) VALUES (?,?,?,?,?)",
        id ? [...values, id] : values,
      );
      return id ?? saved.insertId;
    }
    const hall = positive(form, "hall");
    await lockIds(c, "hall", [hall]);
    await protectLayout(c, hall);
    if (id) {
      const original = (await rows(c, seatSelect + " WHERE seat_id=? AND hall_id=? FOR UPDATE", [id, hall]))[0];
      if (!original) throw new AppError("NOT_FOUND", "Seat no longer belongs to this hall.");
      checkRevision(seatDto(original).revision, expected);
      if (remove) {
        await c.execute("DELETE FROM seat WHERE seat_id=?", [id]);
        return id;
      }
    }
    const first = positive(form, "number");
    const last = !id && form.get("through") ? positive(form, "through") : first;
    if (last < first || last > 65535 || last - first >= 500)
      throw new AppError(
        "VALIDATION_ERROR",
        "Use seat numbers 1–65535 and add up to 500 seats in one row at a time.",
      );
    const row = field(form, "row", 10),
      type = positive(form, "type");
    if (id) {
      await c.execute("UPDATE seat SET row_label=?,seat_number=?,seat_type_id=?,is_active=? WHERE seat_id=?", [
        row,
        first,
        type,
        active,
        id,
      ]);
      return id;
    }
    const seats = Array.from({ length: last - first + 1 }, (_, i) => [hall, row, first + i, type, active]);
    const [saved] = await c.query<ResultSetHeader>(
      "INSERT INTO seat (hall_id,row_label,seat_number,seat_type_id,is_active) VALUES ?",
      [seats],
    );
    return saved.insertId;
  }, true);
}
