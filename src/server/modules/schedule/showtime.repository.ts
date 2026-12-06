import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import type { LanguageChoice, PriceEditor, ScheduleChoices, Screening, Tariff } from "@/shared/contracts/schedule";
import { requireId, revision, rows } from "./common";
import { choices, cinemas } from "./venues";

export async function scheduleChoices(c: PoolConnection): Promise<ScheduleChoices> {
  const halls = await rows(
    c,
    `SELECT h.hall_id id,h.name,h.cinema_id cinemaId,h.screen_type_id screenTypeId,
    s.name screen,h.is_active active FROM hall h JOIN screen_type s USING(screen_type_id) ORDER BY h.name,id`,
  );
  const versions = await rows(
    c,
    `SELECT ml.movie_language_id id,m.movie_id movieId,m.title,YEAR(m.release_date) year,
    ml.language_code code,m.duration_minutes duration,ml.is_active active FROM movie_language ml JOIN movie m USING(movie_id)
    ORDER BY m.title,m.movie_id,ml.language_code`,
  );
  return {
    cinemas: await cinemas(c),
    halls: halls.map((r) => ({
      id: r.id,
      name: r.name,
      cinemaId: r.cinemaId,
      screenTypeId: r.screenTypeId,
      screen: r.screen,
      active: Boolean(r.active),
    })),
    languages: versions.map((r): LanguageChoice => ({
      id: r.id,
      movieId: r.movieId,
      title: r.title,
      year: r.year,
      code: r.code,
      duration: r.duration,
      active: Boolean(r.active),
    })),
  };
}

export async function screening(c: PoolConnection, id: number): Promise<Screening> {
  const [r] = await rows(
    c,
    `SELECT st.showtime_id id,st.hall_id hallId,st.movie_language_id languageId,st.starts_at startsAt,
    DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE) endsAt,st.status,st.starts_at>UTC_TIMESTAMP(3) future,
    DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE)<=UTC_TIMESTAMP(3) ended,
    (SELECT COUNT(*) FROM booking b WHERE b.showtime_id=st.showtime_id) bookings,
    (SELECT COUNT(*) FROM booking b JOIN ticket t USING(booking_id) WHERE b.showtime_id=st.showtime_id) tickets
    FROM showtime st JOIN movie_language ml USING(movie_language_id) JOIN movie m USING(movie_id) WHERE st.showtime_id=?`,
    [requireId(id)],
  );
  if (!r) throw new AppError("NOT_FOUND", "Screening no longer exists.");
  const values = {
    id: r.id,
    hallId: r.hallId,
    languageId: r.languageId,
    startsAt: r.startsAt.toISOString(),
    endsAt: r.endsAt.toISOString(),
    status: r.status,
    bookings: Number(r.bookings),
    tickets: Number(r.tickets),
  };
  return { ...values, future: Boolean(r.future), ended: Boolean(r.ended), revision: revision(values) };
}
export async function priceEditor(c: PoolConnection, show: Screening): Promise<PriceEditor> {
  const types = choices(
    await rows(
      c,
      `SELECT DISTINCT t.seat_type_id id,t.name FROM seat_type t
    JOIN seat s USING(seat_type_id) WHERE s.hall_id=? AND s.is_active=1 ORDER BY t.name,id`,
      [show.hallId],
    ),
  );
  const categories = choices(await rows(c, "SELECT category_id id,name FROM ticket_category ORDER BY name,id"));
  const prices = await rows(
    c,
    `SELECT p.seat_type_id seatTypeId,p.category_id categoryId,p.price,p.service_fee fee,t.name
    FROM showtime_price p JOIN seat_type t USING(seat_type_id) WHERE p.showtime_id=? ORDER BY p.seat_type_id,p.category_id`,
    [show.id],
  );
  const tariffs: Tariff[] = prices.map((r) => ({
    seatTypeId: r.seatTypeId,
    categoryId: r.categoryId,
    price: r.price,
    fee: r.fee,
  }));
  const activeIds = new Set(types.map((t) => t.id));
  const unused = new Map<number, string>();
  for (const r of prices) if (!activeIds.has(r.seatTypeId)) unused.set(r.seatTypeId, r.name);
  const unusedTypes = [...unused].map(([id, name]) => ({ id, name }));
  return {
    types,
    categories,
    tariffs,
    unusedTypes,
    revision: revision([show.revision, types, categories, tariffs]),
  };
}
export function loadScheduleEditor(id: number | null) {
  return catalogueTransaction(async (c) => {
    const options = await scheduleChoices(c);
    const show = id === null ? null : await screening(c, id);
    return { options, show, prices: show ? await priceEditor(c, show) : null };
  });
}
