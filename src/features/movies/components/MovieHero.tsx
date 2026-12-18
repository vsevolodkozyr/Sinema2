import Link from "next/link";
import { Container } from "@/components/layouts/Container";
import { Duration } from "@/components/ui/Duration";
import { PGRating } from "./PGRating";
import { MoviePoster } from "./MoviePoster";
import { TrailerButton } from "@/features/trailers/components/TrailerButton";
import { getTrailerIdFromUrl } from "@/features/trailers/lib/getTrailerIdFromUrl";
import { languageName } from "@/shared/movie-code-directory";
import type { AdminMovie } from "@/server/modules/movies/movie.types";
import type { PublicScreening } from "@/server/modules/schedule/discovery";
import { localTime } from "@/shared/screening-time";

const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
function countryName(code: string) {
  try { return regions.of(code) ?? code; } catch { return code; }
}

export function MovieHero({ movie, next }: {
  movie: AdminMovie & { description: string | null }; next?: PublicScreening;
}) {
  const trailerId = getTrailerIdFromUrl(movie.trailerUrl);
  return <Container className="grid gap-7 pb-16 pt-[calc(var(--spacing-header)+2rem)] sm:grid-cols-[minmax(160px,1fr)_2fr] sm:gap-10">
    <div className="aspect-[2/3] w-full max-w-72 overflow-hidden rounded-sm sm:max-w-none">
      <MoviePoster src={movie.posterUrl} title={movie.title} />
    </div>
    <article className="grid content-start justify-items-start gap-5">
      <Link href="/movies" className="text-sm text-neutral-300 underline">All movies</Link>
      <h1 className="break-words font-manrope text-4xl font-bold tracking-tight sm:text-6xl">{movie.title}</h1>
      <div className="flex flex-wrap items-center gap-4"><PGRating>{movie.ageRating}</PGRating><Duration duration={movie.duration} />
        <time dateTime={movie.releaseDate}>{movie.releaseDate}</time></div>
      {movie.genres.length > 0 && <p>{movie.genres.join(" · ")}</p>}
      {movie.description && <p className="max-w-prose whitespace-pre-line text-neutral-100">{movie.description}</p>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-neutral-300">Languages</dt><dd>{movie.languages.map(l => languageName(l.code)).join(", ") || "Unlisted"}</dd></div>
        <div><dt className="text-neutral-300">Countries</dt><dd>{movie.countries.map(countryName).join(", ") || "Unlisted"}</dd></div>
      </dl>
      {trailerId && <TrailerButton id={trailerId} title={movie.title} />}
      <div className="grid w-full justify-items-start gap-3 border-t border-neutral-700 pt-5">
        {next ? <>
          <p>Next available · {next.cinema} · {localTime(next.start, next.timezone).slice(0, 16).replace("T", " ")} ({next.timezone})</p>
          <p className="text-sm text-neutral-200">From {next.priceFrom} including fee · {next.available} selectable seats</p>
          <Link className="rounded-sm bg-primary-500 px-5 py-3 font-semibold text-primary-foreground" href={`/movies/${movie.id}/showtime`}>Choose tickets</Link>
        </> : <>
          <p>No tickets are currently available for this movie.</p>
          <Link className="text-primary-300 underline" href={`/movies/${movie.id}/showtime`}>View screening schedule</Link>
        </>}
      </div>
    </article>
  </Container>;
}
