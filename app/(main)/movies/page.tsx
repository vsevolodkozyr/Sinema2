import Link from "next/link";
import { Container } from "@/components/layouts/Container";
import { MovieCard } from "@/features/movies/components/MovieCard";
import { MovieFilters } from "@/features/movies/components/MovieFilters";
import { discoveryHref } from "@/features/movies/catalog";
import { DiscoveryPages } from "@/features/movies/components/DiscoveryPages";
import { movieService } from "@/server/modules/movies";
import { MOVIES_PER_PAGE, type MovieSearchParams } from "@/server/modules/movies/movie.filters";
import { filterResult } from "@/server/modules/movies/public-route";

export default async function MoviesPage({ searchParams }: { searchParams: Promise<MovieSearchParams> }) {
  const params = await searchParams;
  const [options, result] = await Promise.all([
    movieService.getMovieParams(), filterResult(() => movieService.listPublicMovies(params)),
  ]);
  const filtered = Object.entries(params).some(([key, value]) => value && !["sort", "page", "match"].includes(key)
    && !(key === "collection" && value === "all"));
  return <Container className="grid gap-6 pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    <header className="flex flex-wrap items-baseline justify-between gap-4">
      <h1 className="font-manrope text-4xl font-bold">Movies</h1>
      <Link className="text-primary-300 underline" href="/showtimes">Find a showtime</Link>
    </header>
    <MovieFilters key={discoveryHref("/movies", params, {})} path="/movies" params={params} options={options} />
    {!result.ok ? <p role="alert">{result.error.message}</p> : <>
      <p role="status">{result.data.total} {result.data.total === 1 ? "movie" : "movies"}</p>
      {result.data.movies.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {result.data.movies.map(movie => <li key={movie.id}><MovieCard {...movie} /></li>)}
      </ul> : <p>{result.data.total ? "This page has no movies." : filtered ? "No movies match these filters." : "The catalogue is empty."}</p>}
      <DiscoveryPages path="/movies" params={params} page={result.data.page} total={result.data.total} pageSize={MOVIES_PER_PAGE} />
    </>}
  </Container>;
}
