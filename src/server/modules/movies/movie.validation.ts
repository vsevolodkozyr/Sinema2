import { AppError } from "@/server/errors/AppError";
import type { CreateMovieInput, MovieEditorData } from "./movie.types";

export function isMovieDate(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isCatalogueId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
}

export function validateMovie(input: unknown, versions: MovieEditorData["versions"] = []): CreateMovieInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("VALIDATION_ERROR", "Enter the movie details.");
  }
  const savedLanguages = versions.map(v => v.code);
  const values = input as Record<string, unknown>;
  const errors: Partial<Record<keyof CreateMovieInput, string>> = {};
  const title = typeof values.title === "string" ? values.title.trim() : "";
  const description = typeof values.description === "string" ? values.description.trim() : "";
  if (!title || [...title].length > 255) errors.title = "Enter a title of 1 to 255 characters.";
  if (!description || Buffer.byteLength(description, "utf8") > 65535) {
    errors.description = "Enter a description of up to 65,535 UTF-8 bytes.";
  }
  const durationMinutes = typeof values.durationMinutes === "number" ? values.durationMinutes : NaN;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
    errors.durationMinutes = "Enter a whole number from 1 to 600 minutes.";
  }
  const releaseDate = typeof values.releaseDate === "string" ? values.releaseDate : "";
  if (!isMovieDate(releaseDate)) errors.releaseDate = "Enter a valid release date.";
  const ageRatingId = typeof values.ageRatingId === "number" ? values.ageRatingId : NaN;
  if (!isCatalogueId(ageRatingId)) errors.ageRatingId = "Select an age rating.";

  const genreIds = Array.isArray(values.genreIds) ? [...new Set(values.genreIds)] : [];
  if (!genreIds.length || !genreIds.every(isCatalogueId)) errors.genreIds = "Select valid genres.";

  function codes(key: "languageCodes" | "countryCodes") {
    const raw = values[key];
    const language = key === "languageCodes";
    if (language && Array.isArray(raw) && !raw.length && versions.length && versions.every(v => !v.active)) return [];
    const pattern = language ? /^[a-z]{2,3}$/i : /^[a-z]{2}$/i;
    if (!Array.isArray(raw) || !raw.length ||
        !Array.from(raw).every(code => typeof code === "string" && ((language && savedLanguages.includes(code)) || pattern.test(code.trim())))) {
      errors[key] = language ? "Select valid languages." : "Select valid countries.";
      return [];
    }
    return [...new Set<string>(raw.map(code => language ? (savedLanguages.includes(code) ? code : code.trim().toLowerCase()) : code.trim().toUpperCase()))];
  }

  function mediaUrl(key: "posterUrl" | "trailerUrl") {
    const raw = values[key];
    if (raw === null || (typeof raw === "string" && !raw.trim())) return null;
    const url = typeof raw === "string" ? raw.trim() : "";
    if ([...url].length > 500 || !/^https?:\/\/[^\s\\]+$/i.test(url) || !URL.canParse(url)) {
      errors[key] = "Enter a valid HTTP or HTTPS URL of up to 500 characters.";
    }
    return url;
  }

  const languageCodes = codes("languageCodes");
  const countryCodes = codes("countryCodes");
  const posterUrl = mediaUrl("posterUrl");
  const trailerUrl = mediaUrl("trailerUrl");
  if (Object.keys(errors).length) {
    throw new AppError("VALIDATION_ERROR", "Check the highlighted movie details.", errors);
  }
  return {
    title, description, durationMinutes, releaseDate, ageRatingId,
    genreIds, languageCodes, countryCodes, posterUrl, trailerUrl,
  };
}
