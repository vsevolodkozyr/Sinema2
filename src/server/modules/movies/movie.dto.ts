import type {
  AdminMovie,
  AdminMovieRow,
  IMovieCard,
  IMovieCardRaw,
  MovieParamsDto,
  MovieParamsRaw,
} from "./movie.types";

// MySQL expressions can expose aggregated JSON as either a JSON or text column.
function readArray<T>(value: T[] | string): T[] {
  const array = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(array)) throw new Error("Invalid catalogue association data");
  return array;
}

export function movieCardDTO(item: IMovieCardRaw): IMovieCard {
  return {
    id: item.movie_id,
    ageRating: item.age_rating,
    duration: item.duration_minutes,
    genres: readArray(item.genres),
    posterUrl: item.poster_url,
    releaseDate: item.release_date,
    title: item.title,
    trailerUrl: item.trailer_url,
  };
}

export function adminMovieDTO(row: AdminMovieRow): AdminMovie {
  return {
    ...movieCardDTO(row),
    languages: readArray(row.languages)
      .map(({ code, active }) => ({ code, active: active === 1 || active === true }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    countries: [...readArray(row.countries)].sort(),
  };
}

export function movieParamsMapping(data: MovieParamsRaw): MovieParamsDto {
  return {
    genres: data.genres.map(({ genre_id, name }) => ({ id: genre_id, name })),
    ageRatings: data.ageRatings.map(({ age_rating_id, code }) => ({ id: age_rating_id, code })),
  };
}
