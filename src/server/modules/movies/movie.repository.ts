import "server-only";
import { AppError } from "@/server/errors/AppError";
import { db } from "../../db/db";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { MOVIES_PER_PAGE, movieSorts, type MovieFilters } from "./movie.filters";
import type { AdminMovieRow, CreateMovieInput, IMovieCardRaw, MovieParamsRaw } from "./movie.types";

export const movieRepository = {
  async findCards({
    limit,
    offset,
    released = true,
  }: {
    limit: number;
    offset: number;
    released: boolean;
  }) {
    const today = new Date().toISOString().substring(0, 10);
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT m.movie_id,
       m.title,
       m.poster_url,
       m.duration_minutes,
       m.trailer_url,
       DATE_FORMAT(m.release_date, '%Y-%m-%d') AS release_date,
       ar.code AS age_rating,
       COALESCE((
         SELECT JSON_ARRAYAGG(g.name)
           FROM movie_genre as mg
           JOIN genre g ON g.genre_id = mg.genre_id
          WHERE mg.movie_id = m.movie_id
       ), JSON_ARRAY()) AS genres
  FROM movie as m
  LEFT JOIN age_rating as ar ON ar.age_rating_id = m.age_rating_id
  WHERE m.release_date ${released ? "<=" : ">"} ?
 ORDER BY m.movie_id
 LIMIT ? OFFSET ?;`,
      [today, limit, offset],
    );
    return rows as IMovieCardRaw[];
  },

  async listAdminMovies(filters: MovieFilters) {
    const clauses: string[] = [];
    const args: (string | number)[] = [];
    if (filters.title) {
      if (filters.match === "exact") {
        clauses.push("m.title = ?");
        args.push(filters.title);
      } else {
        clauses.push("m.title LIKE ? ESCAPE '!'");
        args.push(`%${filters.title.replace(/[!%_]/g, char => `!${char}`)}%`);
      }
    }
    if (filters.genres.length) {
      const slots = filters.genres.map(() => "?").join(", ");
      clauses.push(`EXISTS (SELECT 1 FROM movie_genre f WHERE f.movie_id = m.movie_id AND f.genre_id IN (${slots}))`);
      args.push(...filters.genres);
    }
    if (filters.ratings.length) {
      const slots = filters.ratings.map(() => "?").join(", ");
      clauses.push(`m.age_rating_id IN (${slots})`);
      args.push(...filters.ratings);
    }
    for (const [condition, value] of [
      ["m.release_date >= ?", filters.from], ["m.release_date <= ?", filters.to],
      ["m.duration_minutes >= ?", filters.min], ["m.duration_minutes <= ?", filters.max],
    ] as const) {
      if (value !== "" && value !== null) {
        clauses.push(condition);
        args.push(value);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const order = `${movieSorts[filters.sort]}, m.movie_id ASC`;
    // A total row survives even when the requested page is empty. Aggregate each
    // relation independently so multiple genres/languages never multiply movies.
    const [result] = await db.execute<RowDataPacket[]>(
      `WITH matches AS (
         SELECT m.movie_id, m.title, m.release_date FROM movie m ${where}
       ), movie_page AS (
         SELECT m.movie_id FROM matches m ORDER BY ${order} LIMIT ? OFFSET ?
       )
       SELECT tally.total, m.movie_id, m.title, m.poster_url, m.trailer_url, m.duration_minutes,
              DATE_FORMAT(m.release_date, '%Y-%m-%d') AS release_date, ar.code AS age_rating,
              COALESCE((SELECT JSON_ARRAYAGG(g.name) FROM movie_genre mg JOIN genre g ON g.genre_id = mg.genre_id
                        WHERE mg.movie_id = m.movie_id), JSON_ARRAY()) AS genres,
              COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('code', ml.language_code, 'active', ml.is_active))
                        FROM movie_language ml WHERE ml.movie_id = m.movie_id), JSON_ARRAY()) AS languages,
              COALESCE((SELECT JSON_ARRAYAGG(mc.country_code) FROM movie_country mc
                        WHERE mc.movie_id = m.movie_id), JSON_ARRAY()) AS countries
       FROM (SELECT COUNT(*) AS total FROM matches) tally
       LEFT JOIN movie_page p ON TRUE
       LEFT JOIN movie m ON m.movie_id = p.movie_id
       LEFT JOIN age_rating ar ON ar.age_rating_id = m.age_rating_id
       ORDER BY ${order}`,
      [...args, String(MOVIES_PER_PAGE), String((filters.page - 1) * MOVIES_PER_PAGE)],
    );
    return {
      total: Number(result[0].total),
      rows: result.filter(row => row.movie_id !== null) as AdminMovieRow[],
    };
  },

  async getRelatedParams() {
    const [genres, ageRatings] = await Promise.all([
      db.query<RowDataPacket[]>(`SELECT genre_id, name FROM genre ORDER BY name, genre_id`),
      db.query<RowDataPacket[]>(`SELECT age_rating_id, code FROM age_rating ORDER BY code, age_rating_id`),
    ]);
    return { genres: genres[0], ageRatings: ageRatings[0] } as MovieParamsRaw;
  },

  async insertMovie(values: CreateMovieInput) {
    const connection = await db.getConnection();
    let committing = false;

    try {
      await connection.beginTransaction();

      const [ratings] = await connection.execute<RowDataPacket[]>(
        "SELECT age_rating_id FROM age_rating WHERE age_rating_id = ? FOR SHARE", [values.ageRatingId],
      );
      const [genres] = await connection.query<RowDataPacket[]>(
        "SELECT genre_id FROM genre WHERE genre_id IN (?) ORDER BY genre_id FOR SHARE", [values.genreIds],
      );
      const fieldErrors: Record<string, string> = {};
      if (!ratings.length) fieldErrors.ageRatingId = "This rating is unavailable. Choose another.";
      if (genres.length !== values.genreIds.length) fieldErrors.genreIds = "A selected genre is unavailable. Update your selection.";
      if (Object.keys(fieldErrors).length) {
        throw new AppError("CONFLICT", "The catalogue options have changed. Review your selection.", fieldErrors);
      }

      const [result] = await connection.execute<ResultSetHeader>(
        `INSERT INTO movie (
        title,
        description,
        duration_minutes,
        release_date,
        age_rating_id,
        poster_url,
        trailer_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [
          values.title,
          values.description,
          values.durationMinutes,
          values.releaseDate,
          values.ageRatingId,
          values.posterUrl,
          values.trailerUrl,
        ],
      );

      const movieId = result.insertId;

      // Insert genres
      if (values.genreIds.length) {
        await connection.query(
          `INSERT INTO movie_genre (movie_id, genre_id)
         VALUES ?;`,
          [values.genreIds.map((genreId) => [movieId, genreId])],
        );
      }

      // Insert languages
      if (values.languageCodes.length) {
        await connection.query(
          `INSERT INTO movie_language (
          movie_id,
          language_code,
          is_active
        ) VALUES ?;`,
          [
            values.languageCodes.map((languageCode) => [
              movieId,
              languageCode,
              true,
            ]),
          ],
        );
      }

      // Insert countries
      if (values.countryCodes.length) {
        await connection.query(
          `INSERT INTO movie_country (movie_id, country_code)
         VALUES ?;`,
          [values.countryCodes.map((countryCode) => [movieId, countryCode])],
        );
      }

      committing = true;
      await connection.commit();

      return movieId;
    } catch (error) {
      try {
        await connection.rollback();
      } catch {
        connection.destroy();
      }
      if (committing) {
        throw new AppError("SERVICE_UNAVAILABLE", "Could not confirm the save. Check the movie list before trying again.");
      }
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      switch (code) {
        case "ER_NO_REFERENCED_ROW_2":
          throw new AppError("CONFLICT", "The catalogue options have changed. Review the genre and age rating.");
        case "ER_DUP_ENTRY":
          throw new AppError("CONFLICT", "A catalogue value already exists. Review the selected movie details.");
        case "ER_LOCK_DEADLOCK":
        case "ER_LOCK_WAIT_TIMEOUT":
          throw new AppError("CONFLICT", "Another change interrupted the save. Try again.");
        case "ER_DATA_TOO_LONG":
        case "ER_CHECK_CONSTRAINT_VIOLATED":
          throw new AppError("VALIDATION_ERROR", "The database rejected a movie detail. Check its length, codes and media links.");
        default:
          throw error;
      }
    } finally {
      connection.release();
    }
  },
};
