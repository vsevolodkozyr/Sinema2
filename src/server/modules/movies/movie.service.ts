import { movieCollections, type MovieCollection } from "@/features/movies/catalog";
import { adminMovieDTO, movieCardDTO, movieParamsMapping } from "./movie.dto";
import { movieRepository } from "./movie.repository";
import { parseMovieFilters, type MovieSearchParams } from "./movie.filters";
import { validateMovie } from "./movie.validation";
import { loadCodeDirectory } from "@/shared/movie-code-directory";
import { AppError } from "@/server/errors/AppError";

export const movieService = {
  async listPublicMovies(params: MovieSearchParams) {
    const collection = params.collection || "all";
    if (typeof collection !== "string" || !Object.hasOwn(movieCollections, collection))
      throw new AppError("VALIDATION_ERROR", "Choose a listed collection.");
    const filters = parseMovieFilters(params);
    const { rows, total } = await movieRepository.listMovies(filters, { collection: collection as MovieCollection });
    return { movies: rows.map(movieCardDTO), total, page: filters.page };
  },

  async publicMovie(movieId: number) {
    const { rows } = await movieRepository.listMovies(parseMovieFilters({}), { collection: "all", movieId });
    const row = rows[0];
    return row ? { ...adminMovieDTO(row), description: row.description ?? null } : null;
  },

  async listAdminMovies(params: MovieSearchParams) {
    const filters = parseMovieFilters(params);
    const { rows, total } = await movieRepository.listAdminMovies(filters);
    return { movies: rows.map(adminMovieDTO), total, page: filters.page };
  },

  async getMovieParams() {
    const data = await movieRepository.getRelatedParams();
    return movieParamsMapping(data);
  },

  async insertMovie(input: unknown) {
    const movie = validateMovie(input);
    let directories;
    try {
      directories = await Promise.all([loadCodeDirectory("languages"), loadCodeDirectory("countries")]);
    } catch {
      throw new AppError("SERVICE_UNAVAILABLE", "The language or country list is unavailable. Try again shortly.");
    }
    const [languages, countries] = directories;
    const fieldErrors: Record<string, string> = {};
    if (movie.languageCodes.some(code => !Object.hasOwn(languages, code))) {
      fieldErrors.languageCodes = "Choose languages from the current list.";
    }
    if (movie.countryCodes.some(code => !Object.hasOwn(countries, code))) {
      fieldErrors.countryCodes = "Choose countries from the current list.";
    }
    if (Object.keys(fieldErrors).length) {
      throw new AppError("VALIDATION_ERROR", "Check the selected languages and countries.", fieldErrors);
    }
    return { movieId: await movieRepository.insertMovie(movie) };
  },
};
