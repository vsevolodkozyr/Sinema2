import "server-only";
import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { resolveLocal } from "@/shared/screening-time";
import type { PriceChange, ScheduleInput } from "@/shared/contracts/schedule";
import { checkRevision, lockIds, requireId, rows } from "./common";
import { priceEditor, screening } from "./showtime.repository";
import { cancelFuture } from "./cancellation";

async function lockScreening(c: PoolConnection, id: number, expected: string) {
  const before = await screening(c, id);
  await lockIds(c, "hall", [before.hallId]);
  await lockIds(c, "showtime", [id]);
  const current = await screening(c, id);
  checkRevision(current.revision, expected);
  if (current.hallId !== before.hallId) throw new AppError("CONFLICT", "The hall changed. Reload the screening.");
  return current;
}

export function saveSlot(id: number | null, expected: string, input: ScheduleInput) {
  if (!input || typeof input.localStart !== "string")
    throw new AppError("VALIDATION_ERROR", "Enter a local start time.");
  const hall = requireId(input.hallId),
    language = requireId(input.languageId);
  const cinema = requireId(input.cinemaId),
    movie = requireId(input.movieId);
  return catalogueTransaction(async (c) => {
    const old = id === null ? null : await screening(c, id);
    await lockIds(c, "movie", [movie], true);
    await lockIds(c, "movie_language", [language], true);
    await lockIds(c, "cinema", [cinema], true);
    await lockIds(c, "hall", old ? [old.hallId, hall] : [hall]);
    if (old) {
      await lockIds(c, "showtime", [old.id]);
      const current = await screening(c, old.id);
      checkRevision(current.revision, expected);
      if (current.hallId !== old.hallId || !current.future || current.status !== "Scheduled")
        throw new AppError("CONFLICT", "Only upcoming scheduled screenings can be edited. Reload the schedule.");
      if (current.tickets)
        throw new AppError(
          "RECORD_IN_USE",
          "A ticket exists. Cancel and create another screening to change this slot.",
        );
    }
    const [ref] = await rows(
      c,
      `SELECT c.timezone,m.duration_minutes duration FROM hall h JOIN cinema c USING(cinema_id)
      JOIN movie_language ml ON ml.movie_language_id=? JOIN movie m USING(movie_id)
      WHERE h.hall_id=? AND c.cinema_id=? AND m.movie_id=? AND h.is_active=1 AND c.is_active=1 AND ml.is_active=1`,
      [language, hall, cinema, movie],
    );
    if (!ref || ref.timezone !== input.timezone || ref.duration !== input.duration)
      throw new AppError("CONFLICT", "Cinema, hall or movie details changed. Reload the choices.");
    let iso: string;
    try {
      iso = resolveLocal(input.localStart, ref.timezone);
    } catch (e) {
      throw new AppError("VALIDATION_ERROR", e instanceof Error ? e.message : "Invalid local time.");
    }
    const start = iso.slice(0, -1).replace("T", " ");
    const [clock] = await rows(c, "SELECT CAST(? AS DATETIME(3)) > UTC_TIMESTAMP(3) future", [start]);
    if (!clock.future) throw new AppError("VALIDATION_ERROR", "Choose a future start in the cinema timezone.");
    // READ COMMITTED, after taking the hall lock. The supplied trigger repeats this half-open check.
    const overlaps = await rows(
      c,
      `SELECT m.title FROM showtime st JOIN movie_language ml USING(movie_language_id)
      JOIN movie m USING(movie_id) WHERE st.hall_id=? AND st.status<>'Cancelled' AND st.showtime_id<>?
      AND ? < DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE)
      AND st.starts_at < DATE_ADD(CAST(? AS DATETIME(3)),INTERVAL ? MINUTE) LIMIT 1`,
      [hall, id ?? 0, start, start, ref.duration],
    );
    if (overlaps.length)
      throw new AppError("SHOWTIME_CONFLICT", `This slot overlaps “${overlaps[0].title}” in this hall.`);
    const args = [language, hall, start];
    const [saved] = await c.execute<ResultSetHeader>(
      id
        ? "UPDATE showtime SET movie_language_id=?,hall_id=?,starts_at=? WHERE showtime_id=?"
        : "INSERT INTO showtime (movie_language_id,hall_id,starts_at) VALUES (?,?,?)",
      id ? [...args, id] : args,
    );
    return id ?? saved.insertId;
  }, true);
}
export function transition(id: number, expected: string, operation: "cancel" | "delete" | "complete") {
  return catalogueTransaction(async (c) => {
    const show = await lockScreening(c, requireId(id), expected);
    if (show.status !== "Scheduled") throw new AppError("CONFLICT", "This screening has a terminal status.");
    if (operation === "complete") {
      if (!show.ended) throw new AppError("VALIDATION_ERROR", "The screening must end before completion.");
      await c.execute("UPDATE showtime SET status='Completed' WHERE showtime_id=?", [id]);
    } else if (operation === "cancel") {
      if (!show.future || !(await cancelFuture(c, [{ showtime_id: id }])))
        throw new AppError("CONFLICT", "Only upcoming screenings can be cancelled.");
    } else if (operation === "delete") {
      if (!show.future || show.bookings)
        throw new AppError("RECORD_IN_USE", "Only an upcoming screening without bookings can be deleted.");
      await c.execute("DELETE FROM showtime WHERE showtime_id=?", [id]);
    } else throw new AppError("BAD_REQUEST", "Choose a screening operation.");
  }, true);
}

export function savePrices(id: number, showRevision: string, priceRevision: string, changes: PriceChange[]) {
  if (!Array.isArray(changes) || !changes.length)
    throw new AppError("VALIDATION_ERROR", "Change at least one tariff.");
  return catalogueTransaction(async (c) => {
    const show = await lockScreening(c, requireId(id), showRevision);
    if (!show.future || show.status !== "Scheduled")
      throw new AppError("CONFLICT", "Pricing is closed for this screening.");
    const matrix = await priceEditor(c, show);
    checkRevision(matrix.revision, priceRevision);
    const seen = new Set<string>();
    for (const cell of changes) {
      if (!cell) throw new AppError("VALIDATION_ERROR", "Invalid tariff.");
      const type = requireId(cell.seatTypeId),
        category = requireId(cell.categoryId);
      const key = type + "/" + category;
      const existing = matrix.tariffs.some((t) => t.seatTypeId === type && t.categoryId === category);
      const remove = cell.price === null && cell.fee === null;
      if (
        seen.has(key) ||
        !matrix.categories.some((v) => v.id === category) ||
        !(matrix.types.some((v) => v.id === type) || (remove && existing))
      )
        throw new AppError("VALIDATION_ERROR", "Choose each applicable seat type and category only once.");
      seen.add(key);
      if (remove) {
        await c.execute("DELETE FROM showtime_price WHERE showtime_id=? AND seat_type_id=? AND category_id=?", [
          id,
          type,
          category,
        ]);
      } else {
        const money = /^\d{1,8}(\.\d{1,2})?$/;
        if (
          typeof cell.price !== "string" ||
          !money.test(cell.price) ||
          typeof cell.fee !== "string" ||
          !money.test(cell.fee)
        )
          throw new AppError("VALIDATION_ERROR", "Price and fee must be 0–99999999.99 with at most two decimals.");
        await c.execute(
          `INSERT INTO showtime_price (showtime_id,seat_type_id,category_id,price,service_fee)
          VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE price=?,service_fee=?`,
          [id, type, category, cell.price, cell.fee, cell.price, cell.fee],
        );
      }
    }
  }, true);
}
