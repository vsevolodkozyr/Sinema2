import { Container } from "@/components/layouts/Container";
import { discoveryHref } from "@/features/movies/catalog";
import { DiscoveryPages } from "@/features/movies/components/DiscoveryPages";
import type { IMovieCard } from "@/server/modules/movies/movie.types";
import { filterResult } from "@/server/modules/movies/public-route";
import { discoveryCriteria, discoveryOptions, publicScreenings, screeningDates } from "@/server/modules/schedule/discovery";
import type { ListParams } from "@/shared/contracts/schedule";
import { DateCarousel } from "./DateCarousel";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { TimeHero } from "./TimeHero";
import { TimeSelectionCard } from "./TimeSelectionCard";

export async function ScreeningDiscovery({ movie, params }: { movie?: IMovieCard; params: ListParams }) {
  const path = movie ? `/movies/${movie.id}/showtime` : "/showtimes";
  const options = await discoveryOptions(movie?.id);
  const zone = options.cinemas.find(c => String(c.id) === params.cinema)?.timezone ?? "UTC";
  const result = await filterResult(async () => {
    const criteria = discoveryCriteria(params, options.cinemas);
    const [list, dates] = await Promise.all([
      publicScreenings(criteria, { movieId: movie?.id }), screeningDates(movie?.id, criteria.cinema, criteria.zone),
    ]);
    return { ...list, dates };
  });
  const filtered = ["date", "genre", "rating", "cinema", "screen", "language", "min", "max"].some(k => params[k]);
  return <Container className="grid gap-6 pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    <TimeHero movie={movie} />
    <DiscoveryFilters key={discoveryHref(path, params, {})} path={path} params={params} zone={zone} options={options} />
    {result.ok ? <>
      <DateCarousel dates={result.data.dates} path={path} params={params} zone={zone} />
      {result.data.shows.length ? <>
        <p role="status">{result.data.total} {result.data.total === 1 ? "screening" : "screenings"}</p>
        <div className="grid gap-4 md:grid-cols-2">{result.data.shows.map(show =>
          <TimeSelectionCard key={show.id} show={show} />)}</div>
      </> : <p role="status">{result.data.total ? "This page has no screenings." : filtered ?
        "No screenings match these filters." : "No upcoming screenings are scheduled."}</p>}
      <DiscoveryPages path={path} params={params} page={result.data.page} total={result.data.total} pageSize={result.data.pageSize} />
    </> : <p role="alert">{result.error.message}</p>}
  </Container>;
}
