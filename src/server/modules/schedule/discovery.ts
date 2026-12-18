import "server-only";
import type { RowDataPacket } from "mysql2";
import { db } from "@/server/db/db";
import { AppError } from "@/server/errors/AppError";
import { isCatalogueId } from "@/server/modules/movies/movie.validation";
import { movieService } from "@/server/modules/movies/movie.service";
import { localTime } from "@/shared/screening-time";
import type { ListParams } from "@/shared/contracts/schedule";
import { listCriteria, single } from "./list";
import { openForSales, screeningJoins, seatIsFree } from "./availability";

async function query(sql: string, args: (string | number)[] = []) {
  const [rows] = await db.execute<RowDataPacket[]>(sql, args);
  return rows;
}

export async function discoveryOptions(movieId?: number) {
  const movie = movieId === undefined ? "" : " AND ml.movie_id=?";
  const args = movieId === undefined ? [] : [movieId];
  const [venues, movieOptions] = await Promise.all([
    query(`SELECT DISTINCT c.cinema_id cinemaId,c.name cinema,c.location,c.address,c.timezone,
      scr.screen_type_id screenId,scr.name screen,ml.language_code language
      ${screeningJoins} JOIN screen_type scr USING(screen_type_id) WHERE ${openForSales}${movie}
      ORDER BY c.location,c.name,c.cinema_id,scr.name,ml.language_code`, args),
    movieService.getMovieParams(),
  ]);
  const cinemas = new Map<number, { id: number; label: string; timezone: string }>();
  const screens = new Map<number, string>();
  const languages = new Set<string>();
  for (const v of venues) {
    cinemas.set(v.cinemaId, { id: v.cinemaId, label: [v.cinema, v.location, v.address].join(" · "), timezone: v.timezone });
    screens.set(v.screenId, v.screen);
    languages.add(v.language);
  }
  return { ...movieOptions, cinemas: [...cinemas.values()], screens: [...screens], languages: [...languages].sort() };
}

export function discoveryCriteria(params: ListParams, cinemas: { id: number; timezone: string }[]) {
  const date = single(params, "date");
  const language = single(params, "language");
  if (language && !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(language))
    throw new AppError("VALIDATION_ERROR", "Choose a listed language.");
  for (const key of ["cinema", "screen", "genre", "rating"]) {
    const id = single(params, key);
    if (id && (!/^\d+$/.test(id) || !isCatalogueId(Number(id))))
      throw new AppError("VALIDATION_ERROR", "Choose a listed filter option.");
  }
  const filters = listCriteria({ from: date, to: date, language, cinema: params.cinema, screen: params.screen,
    min: params.min, max: params.max, page: params.page }, { cinemas });
  return { ...filters, genre: single(params, "genre"), rating: single(params, "rating"), cinema: single(params, "cinema") };
}

export async function screeningDates(movieId: number | undefined, cinema: string, zone: string) {
  const where: string[] = [openForSales];
  const args: (string | number)[] = [];
  if (movieId !== undefined) { where.push("ml.movie_id=?"); args.push(movieId); }
  if (cinema) { where.push("c.cinema_id=?"); args.push(cinema); }
  // ICU handles venue timezones even on MySQL installations without named timezone tables.
  const utc = zone === "UTC";
  const dates = await query(`SELECT DISTINCT ${utc ? "DATE_FORMAT(st.starts_at,'%Y-%m-%d')" : "st.starts_at"} day
    ${screeningJoins} WHERE ${where.join(" AND ")} ORDER BY day`, args);
  return [...new Set(dates.map((r): string => utc ? r.day : localTime(r.day.toISOString(), zone).slice(0, 10)))];
}

type Scope = { movieId?: number; showtimeId?: number; bookableOnly?: boolean };

export async function publicScreenings(f: ReturnType<typeof discoveryCriteria>, scope: Scope = {}) {
  const where = [openForSales];
  const args: (string | number)[] = [];
  for (const [condition, value] of [
    ["ml.movie_id=?", scope.movieId], ["st.showtime_id=?", scope.showtimeId],
    ["m.age_rating_id=?", f.rating],
    ["EXISTS (SELECT 1 FROM movie_genre mg WHERE mg.movie_id=m.movie_id AND mg.genre_id=?)", f.genre],
  ] as const) {
    if (value !== undefined && value !== "") { where.push(condition); args.push(value); }
  }
  const pageSize = scope.bookableOnly || scope.showtimeId !== undefined ? 1 : 20;
  const data = await query(`WITH selected AS (
      SELECT st.showtime_id id,st.starts_at,DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE) endsAt,
        m.movie_id movieId,m.title,h.hall_id,c.name cinema,c.location,c.address,c.timezone,h.name hall,
        scr.name screen,ml.language_code language
      ${screeningJoins} JOIN movie m USING(movie_id) JOIN screen_type scr USING(screen_type_id)
      WHERE ${where.join(" AND ")} ${f.where.replace(/^ WHERE /, "AND ")}
    ), tariffs AS (
      SELECT p.showtime_id,p.seat_type_id,MIN(p.price+p.service_fee) amount FROM showtime_price p
      JOIN selected st ON st.id=p.showtime_id GROUP BY p.showtime_id,p.seat_type_id
    ), seats AS (
      SELECT st.id,s.seat_id,p.amount,${seatIsFree("st.id")} free
      FROM selected st JOIN seat s ON s.hall_id=st.hall_id AND s.is_active=1
      LEFT JOIN tariffs p ON p.showtime_id=st.id AND p.seat_type_id=s.seat_type_id
    ), offers AS (
      SELECT id,COUNT(*) capacity,COUNT(amount) priced,COUNT(CASE WHEN free THEN amount END) available,
        MIN(CASE WHEN free THEN amount END) priceFrom FROM seats GROUP BY id
    ), matches AS (
      SELECT st.*,COALESCE(o.capacity,0) capacity,COALESCE(o.priced,0) priced,
        COALESCE(o.available,0) available,o.priceFrom FROM selected st LEFT JOIN offers o USING(id)
      ${f.prices}${scope.bookableOnly ? (f.prices ? " AND" : " WHERE") + " o.available>0" : ""}
    ), page AS (
      SELECT * FROM matches ORDER BY starts_at,id LIMIT ? OFFSET ?
    )
    SELECT page.*,tally.total FROM (SELECT COUNT(*) total FROM matches) tally
    LEFT JOIN page ON TRUE ORDER BY starts_at,id`,
    [...args, ...f.args, String(pageSize), String((f.page - 1) * pageSize)]);
  return {
    total: Number(data[0].total), page: f.page, pageSize,
    shows: data.filter(r => r.id !== null).map(r => ({
      id: Number(r.id), movieId: Number(r.movieId), title: String(r.title), cinema: String(r.cinema),
      location: String(r.location), address: String(r.address), hall: String(r.hall), screen: String(r.screen),
      language: String(r.language), timezone: String(r.timezone), start: r.starts_at.toISOString() as string,
      end: r.endsAt.toISOString() as string, priceFrom: r.priceFrom as string | null, available: Number(r.available),
      unavailable: Number(r.available) ? null : !Number(r.capacity) ? "No active seats" :
        !Number(r.priced) ? "Tickets not priced yet" : "Sold out",
    })),
  };
}

export type PublicScreening = Awaited<ReturnType<typeof publicScreenings>>["shows"][number];
