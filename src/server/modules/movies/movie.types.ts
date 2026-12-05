export interface IMovie {
  movie_id: number;
  title: string;
  description: string | null;
  duration_minutes: number;
  release_date: Date;
  age_rating_id: number;
  poster_url: string | null;
  trailer_url: string | null;
}

export interface IAgeRatingRaw {
  age_rating_id: number;
  code: string;
}

export interface IGenreRaw {
  genre_id: number;
  name: string;
}
export interface IAgeRating {
  id: number;
  code: string;
}

export interface IGenre {
  id: number;
  name: string;
}

export interface IMovieCountry extends Pick<IMovie, "movie_id"> {
  country_code: string;
}

export interface IMovieGenre
  extends Pick<IMovie, "movie_id">, Pick<IGenreRaw, "genre_id"> {}

export interface IMovieLanguage extends Pick<IMovie, "movie_id"> {
  movie_language_id: number;
  language_code: string;
  is_active: 0 | 1;
}

export interface IMovieCardRaw {
  movie_id: number;
  title: string;
  duration_minutes: number;
  release_date: string;
  age_rating: string;
  poster_url: string | null;
  trailer_url: string | null;
  genres: string[] | string;
}

export interface IMovieCard {
  id: number;
  posterUrl: string | null;
  trailerUrl: string | null;
  title: string;
  duration: number;
  ageRating: string;
  releaseDate: string;
  genres: string[];
}

export interface MovieParamsRaw {
  genres: IGenreRaw[];
  ageRatings: IAgeRatingRaw[];
}

export interface MovieParamsDto {
  genres: IGenre[];
  ageRatings: IAgeRating[];
}

export interface CreateMovieInput {
  title: string;
  description: string;
  durationMinutes: number;
  releaseDate: string;
  ageRatingId: number;
  posterUrl: string | null;
  trailerUrl: string | null;
  genreIds: number[];
  languageCodes: string[];
  countryCodes: string[];
}

export interface AdminMovie extends IMovieCard {
  languages: { code: string; active: boolean }[];
  countries: string[];
}

export interface AdminMovieRow extends IMovieCardRaw {
  languages: { code: string; active: number | boolean }[] | string;
  countries: string[] | string;
}

export interface MovieEditorData {
  id: number;
  values: CreateMovieInput;
  versions: { id: number; code: string; active: boolean }[];
  revision: string;
}
