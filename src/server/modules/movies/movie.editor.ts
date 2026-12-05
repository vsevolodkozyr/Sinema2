import "server-only";
import { createHash } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { loadCodeDirectory } from "@/shared/movie-code-directory";
import { isCatalogueId, validateMovie } from "./movie.validation";
import type { CreateMovieInput, MovieEditorData } from "./movie.types";

async function snapshot(c: PoolConnection, id: number, lock = false): Promise<MovieEditorData> {
  if (!isCatalogueId(id)) throw new AppError("NOT_FOUND", "Movie not found.");
  const suffix = lock ? " FOR UPDATE" : "";
  const [movies] = await c.execute<RowDataPacket[]>(`SELECT title, description, duration_minutes, age_rating_id,
    DATE_FORMAT(release_date,'%Y-%m-%d') AS release_date, poster_url, trailer_url FROM movie WHERE movie_id=?${suffix}`, [id]);
  const m = movies[0];
  if (!m) throw new AppError("NOT_FOUND", "Movie not found.");
  const [languages] = await c.execute<RowDataPacket[]>(`SELECT movie_language_id,language_code,is_active FROM movie_language
    WHERE movie_id=? ORDER BY movie_language_id${suffix}`, [id]);
  const [genres] = await c.execute<RowDataPacket[]>(`SELECT genre_id FROM movie_genre WHERE movie_id=? ORDER BY genre_id${suffix}`, [id]);
  const [countries] = await c.execute<RowDataPacket[]>(`SELECT country_code FROM movie_country WHERE movie_id=? ORDER BY country_code${suffix}`, [id]);
  const versions = languages.map(l => ({ id: Number(l.movie_language_id), code: String(l.language_code), active: !!l.is_active }));
  const values: CreateMovieInput = {
    title: m.title, description: m.description ?? "", ageRatingId: m.age_rating_id, releaseDate: m.release_date,
    durationMinutes: m.duration_minutes, posterUrl: m.poster_url, trailerUrl: m.trailer_url,
    genreIds: genres.map(g => g.genre_id), countryCodes: countries.map(r => r.country_code),
    languageCodes: versions.filter(v => v.active).map(v => v.code),
  };
  const revision = createHash("sha256").update(JSON.stringify([id, values, versions])).digest("hex");
  return { id, values, versions, revision };
}

export const getMovieEditor = (id: number) => catalogueTransaction(c => snapshot(c, id));

function checkRevision(movie: MovieEditorData, revision: string) {
  if (movie.revision !== revision) throw new AppError("CONFLICT", "This movie changed. Reload the editor to review the latest version.");
}

async function screenings(c: PoolConnection, ids: number[]) {
  if (!ids.length) return [];
  // The movie and its language rows are already locked. FK checks serialize new
  // screenings. Recheck hall membership after acquiring the discovered halls.
  const [halls] = await c.query<RowDataPacket[]>("SELECT DISTINCT hall_id FROM showtime WHERE movie_language_id IN (?) ORDER BY hall_id", [ids]);
  const hallIds = halls.map(h => h.hall_id);
  for (const id of hallIds) await c.execute("SELECT hall_id FROM hall WHERE hall_id=? FOR UPDATE", [id]);
  const [shows] = await c.query<RowDataPacket[]>(`SELECT showtime_id, hall_id FROM showtime WHERE movie_language_id IN (?) ORDER BY showtime_id FOR UPDATE`, [ids]);
  if (shows.some(s => !hallIds.includes(s.hall_id))) throw new AppError("CONFLICT", "The schedule changed. Try again.");
  return shows;
}

async function cancelFuture(c: PoolConnection, shows: RowDataPacket[]) {
  if (!shows.length) return;
  // Read the clock after waiting for the showtime locks.
  const [eligible] = await c.query<RowDataPacket[]>(`SELECT showtime_id FROM showtime
    WHERE showtime_id IN (?) AND status='Scheduled' AND starts_at > UTC_TIMESTAMP(3) FOR UPDATE`,
    [shows.map(s => s.showtime_id)]);
  const ids = eligible.map(s => s.showtime_id);
  if (!ids.length) return;
  await c.query("UPDATE showtime SET status='Cancelled' WHERE showtime_id IN (?)", [ids]);
  const [bookings] = await c.query<RowDataPacket[]>("SELECT booking_id FROM booking WHERE showtime_id IN (?) ORDER BY booking_id FOR UPDATE", [ids]);
  if (!bookings.length) return;
  const bookingIds = bookings.map(b => b.booking_id);
  await c.query("UPDATE booking SET status='Cancelled' WHERE booking_id IN (?) AND status='Pending'", [bookingIds]);
  await c.query(`UPDATE ticket SET status='Cancelled', deactivated_at=UTC_TIMESTAMP(3)
    WHERE booking_id IN (?) AND status IN ('Reserved','Active','Used')`, [bookingIds]);
}

async function syncLinks<T extends string | number>(c: PoolConnection, id: number, kind: "genre" | "country", before: T[], after: T[]) {
  const column = kind === "genre" ? "genre_id" : "country_code";
  const removed = before.filter(v => !after.includes(v));
  const added = after.filter(v => !before.includes(v));
  if (removed.length) await c.query(`DELETE FROM movie_${kind} WHERE movie_id=? AND ${column} IN (?)`, [id, removed]);
  if (added.length) await c.query(`INSERT INTO movie_${kind} (movie_id,${column}) VALUES ?`, [added.map(v => [id, v])]);
}

async function verifyAdded(kind: "languages" | "countries", codes: string[], existing: string[]) {
  const added = codes.filter(code => !existing.includes(code));
  if (!added.length) return;
  let directory;
  try { directory = await loadCodeDirectory(kind); }
  catch { throw new AppError("SERVICE_UNAVAILABLE", `Could not verify new ${kind}. Try again.`); }
  if (added.some(code => !Object.hasOwn(directory, code))) {
    throw new AppError("VALIDATION_ERROR", `Choose ${kind} from the current list.`);
  }
}

export async function editMovie(id: number, revision: string, input: unknown) {
  const original = await getMovieEditor(id);
  checkRevision(original, revision);
  const known = original.versions.map(v => v.code);
  const movie = validateMovie(input, original.versions);
  await Promise.all([verifyAdded("languages", movie.languageCodes, known), verifyAdded("countries", movie.countryCodes, original.values.countryCodes)]);
  await catalogueTransaction(async c => {
    const current = await snapshot(c, id, true);
    checkRevision(current, revision);
    const removed = current.versions.filter(v => v.active && !movie.languageCodes.includes(v.code));
    const durationChanged = movie.durationMinutes !== current.values.durationMinutes;
    const relevant = durationChanged ? current.versions : removed;
    const shows = await screenings(c, relevant.map(v => v.id));
    if (durationChanged && shows.length) throw new AppError("RECORD_IN_USE", "Screenings use this movie's duration.", { durationMinutes: "Keep the original duration for scheduled and historical screenings." });
    await cancelFuture(c, shows);
    await c.execute(`UPDATE movie SET title=?,description=?,duration_minutes=?,release_date=?,age_rating_id=?,poster_url=?,trailer_url=? WHERE movie_id=?`,
      [movie.title, movie.description, movie.durationMinutes, movie.releaseDate, movie.ageRatingId, movie.posterUrl, movie.trailerUrl, id]);
    await syncLinks(c, id, "genre", current.values.genreIds, movie.genreIds);
    await syncLinks(c, id, "country", current.values.countryCodes, movie.countryCodes);
    for (const v of current.versions) {
      const active = movie.languageCodes.includes(v.code);
      if (active !== v.active) await c.execute("UPDATE movie_language SET is_active=? WHERE movie_language_id=?", [active, v.id]);
    }
    const added = movie.languageCodes.filter(code => !known.includes(code));
    if (added.length) await c.query("INSERT INTO movie_language (movie_id,language_code,is_active) VALUES ?", [added.map(code => [id, code, 1])]);
  });
}

export async function removeMovie(id: number, revision: string) {
  return catalogueTransaction(async c => {
    const movie = await snapshot(c, id, true);
    checkRevision(movie, revision);
    const shows = await screenings(c, movie.versions.map(v => v.id));
    if (shows.length) {
      await cancelFuture(c, shows);
      await c.execute("UPDATE movie_language SET is_active=0 WHERE movie_id=?", [id]);
      return "withdrawn" as const;
    }
    for (const table of ["movie_language", "movie_country", "movie_genre", "movie"]) {
      await c.execute(`DELETE FROM ${table} WHERE movie_id=?`, [id]);
    }
    return "deleted" as const;
  });
}
