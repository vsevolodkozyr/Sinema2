import Link from "next/link";
import { requireAdmin } from "@/server/modules/auth";
import { movieService } from "@/server/modules/movies";
import { handleError } from "@/server/errors/handleError";
import { AppError } from "@/server/errors/AppError";
import { MOVIES_PER_PAGE, type MovieSearchParams } from "@/server/modules/movies/movie.filters";
import { MovieFilters } from "@/features/movies/components/MovieFilters";
import { MoviePoster } from "@/features/movies/components/MoviePoster";

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
const countryNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

function label(names: Intl.DisplayNames, code: string) {
  try { return names.of(code) ?? code; } catch { return code; }
}

export default async function MoviesPage({ searchParams }: { searchParams: Promise<MovieSearchParams> }) {
  await requireAdmin();
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(params)) {
    if (values !== undefined) for (const value of [values].flat()) query.append(key, value);
  }
  function pageHref(page: number) {
    const next = new URLSearchParams(query);
    next.set("page", String(page));
    return `/admin/movies?${next}`;
  }
  const [options, result] = await Promise.all([
    movieService.getMovieParams(),
    movieService.listAdminMovies(params).catch((error: unknown) => {
      if (error instanceof AppError && error.code === "VALIDATION_ERROR") return handleError(error);
      throw error;
    }),
  ]);
  const filtered = ["q", "genre", "rating", "min", "max", "from", "to"].some(key => query.get(key));
  const pages = "movies" in result ? Math.ceil(result.total / MOVIES_PER_PAGE) : 0;
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-manrope text-4xl font-bold tracking-tight">Movies</h1>
        <Link className="rounded-sm bg-primary-500 px-5 py-2.5 font-semibold text-primary-foreground hover:bg-primary-600" href="/admin/movies/new">Add a movie</Link>
      </header>
      <MovieFilters key={query.toString()} params={params} options={options} />
      {"message" in result ? <p role="alert" className="text-error-500">{result.message}</p> : (
        <section aria-label="Movie results" className="grid gap-4">
          <p role="status" className="font-manrope text-neutral-200">{result.total} {result.total === 1 ? "movie" : "movies"}{pages > 0 && result.page <= pages && ` · Page ${result.page} of ${pages}`}</p>
          {!result.movies.length && <div className="grid justify-items-start gap-3 border-y border-neutral-700 py-8">
            <p>{result.total ? "This page has no movies." : filtered ? "No movies match these filters." : "The repertoire is empty."}</p>
            {result.total ? <Link className="underline" href={pageHref(1)}>Go to first page</Link> : filtered && <Link className="underline" href="/admin/movies">Clear filters</Link>}
          </div>}
          {result.movies.length > 0 && <ul className="divide-y divide-neutral-700 border-y border-neutral-700">
            {result.movies.map(movie => <li key={movie.id} className="flex gap-4 py-4 sm:items-center sm:gap-6">
              <div className="aspect-[2/3] w-14 shrink-0 self-start overflow-hidden rounded-sm sm:w-16"><MoviePoster src={movie.posterUrl} title={movie.title} /></div>
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[3fr_2fr] sm:items-center sm:gap-6">
                <div className="min-w-0"><h2 className="break-words font-manrope text-xl font-semibold"><Link className="underline decoration-neutral-600 underline-offset-4 hover:decoration-primary-400" href={`/admin/movies/${movie.id}/edit`}>{movie.title}</Link></h2>
                  <p className="text-sm text-neutral-200"><time dateTime={movie.releaseDate}>{movie.releaseDate}</time> · {movie.duration} min · {movie.ageRating}</p>
                  <p className="mt-1 text-sm">{movie.genres.join(", ") || "No genres"}</p>
                </div>
                <dl className="grid gap-1 text-sm">
                  <div><dt className="inline text-neutral-300">Languages </dt><dd className="inline">{movie.languages.map(l => label(languageNames, l.code) + (l.active ? "" : " (inactive)")).join(", ") || "None"}</dd></div>
                  <div><dt className="inline text-neutral-300">Countries </dt><dd className="inline">{movie.countries.map(c => label(countryNames, c)).join(", ") || "None"}</dd></div>
                </dl>
              </div>
            </li>)}
          </ul>}
          {pages > 1 && result.page <= pages && <nav aria-label="Movie result pages" className="flex justify-between gap-4 text-primary-400">
            {result.page > 1 && <Link href={pageHref(result.page - 1)}>Previous page</Link>}
            {result.page < pages && <Link className="ml-auto" href={pageHref(result.page + 1)}>Next page</Link>}
          </nav>}
        </section>
      )}
    </div>
  );
}
