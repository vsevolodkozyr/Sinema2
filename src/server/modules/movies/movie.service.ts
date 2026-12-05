import { adminMovieDTO, movieCardDTO, movieParamsMapping } from "./movie.dto";
import { movieRepository } from "./movie.repository";
import { parseMovieFilters, type MovieSearchParams } from "./movie.filters";
import { validateMovie } from "./movie.validation";
import { loadCodeDirectory } from "@/shared/movie-code-directory";
import { AppError } from "@/server/errors/AppError";

export const movieService = {
  async getCards(params: { limit: number; offset: number; released: boolean }) {
    const data = await movieRepository.findCards(params);
    return data.map(movieCardDTO);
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
