import { AppError } from "@/server/errors/AppError";
import { isCatalogueId, isMovieDate } from "./movie.validation";

export type MovieSearchParams = Record<string, string | string[] | undefined>;
export const MOVIES_PER_PAGE = 20;
export const movieSorts = {
  titleAsc: "m.title ASC", titleDesc: "m.title DESC",
  releaseAsc: "m.release_date ASC", releaseDesc: "m.release_date DESC",
} as const;

export function parseMovieFilters(params: MovieSearchParams) {
  function one(key: string) {
    const value = params[key];
    if (Array.isArray(value)) throw new AppError("VALIDATION_ERROR", `Use a single value for ${key}.`);
    return value?.trim() ?? "";
  }

  function ids(key: string) {
    const raw = params[key] ?? [];
    const list = Array.isArray(raw) ? raw : [raw];
    if (list.some(value => !/^\d+$/.test(value) || !isCatalogueId(Number(value)))) {
      throw new AppError("VALIDATION_ERROR", "Choose valid genres and age ratings.");
    }
    return [...new Set(list.map(Number))];
  }

  function minutes(key: string) {
    const raw = one(key);
    if (!raw) return null;
    if (!/^\d+$/.test(raw) || Number(raw) > 600) {
      throw new AppError("VALIDATION_ERROR", "Duration bounds must be whole minutes from 0 to 600.");
    }
    return Number(raw);
  }

  const title = one("q");
  const match = one("match") || "contains";
  const sort = one("sort") || "titleAsc";
  if ([...title].length > 255) throw new AppError("VALIDATION_ERROR", "Search titles up to 255 characters.");
  if (match !== "contains" && match !== "exact") throw new AppError("VALIDATION_ERROR", "Choose a title match mode.");
  if (!Object.hasOwn(movieSorts, sort)) throw new AppError("VALIDATION_ERROR", "Choose a listed sort order.");
  const from = one("from"), to = one("to");
  if ((from && !isMovieDate(from)) || (to && !isMovieDate(to)) || (from && to && from > to)) {
    throw new AppError("VALIDATION_ERROR", "Enter a valid release interval with the earlier date first.");
  }
  const min = minutes("min"), max = minutes("max");
  if (min !== null && max !== null && min > max) throw new AppError("VALIDATION_ERROR", "Minimum duration exceeds maximum duration.");
  const page = one("page") || "1";
  if (!/^[1-9]\d*$/.test(page) || !isCatalogueId(Number(page))) {
    throw new AppError("VALIDATION_ERROR", "Choose a valid page number.");
  }
  return { title, match, sort: sort as keyof typeof movieSorts, from, to, min, max,
    genres: ids("genre"), ratings: ids("rating"), page: Number(page) };
}

export type MovieFilters = ReturnType<typeof parseMovieFilters>;
