import Link from "next/link";
import { MoviePoster } from "@/features/movies/components/MoviePoster";
import type { IMovieCard } from "@/server/modules/movies/movie.types";

export function TimeHero({ movie }: { movie?: IMovieCard }) {
  return <header className="flex min-w-0 items-center gap-5 border-b border-neutral-700 pb-5">
    {movie && <div className="aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-sm">
      <MoviePoster title={movie.title} src={movie.posterUrl} /></div>}
    <div>
      {movie && <Link className="text-sm text-primary-300 underline" href={`/movies/${movie.id}`}>Movie details</Link>}
      <h1 className="mt-1 break-words font-manrope text-3xl font-bold sm:text-5xl">{movie ? movie.title : "Showtimes"}</h1>
      {movie && <p className="mt-2 text-neutral-200">Showtimes · {movie.duration} min · {movie.ageRating}</p>}
    </div>
  </header>;
}
