import { MainHero } from "@/components/MainHero";
import { MoviesSection } from "@/features/movies/components/MoviesSection";
import { Container } from "@/components/layouts/Container";
import { movieService } from "@/server/modules/movies";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [playing, upcoming] = await Promise.all([
    movieService.listPublicMovies({ collection: "now-playing" }),
    movieService.listPublicMovies({ collection: "coming-soon", sort: "releaseAsc" }),
  ]);
  return <>
    <MainHero />
    <Container className="pb-12">
      <div id="movies" className="grid gap-14 pt-10">
        <MoviesSection collection="now-playing" movies={playing.movies} />
        <MoviesSection collection="coming-soon" movies={upcoming.movies} />
      </div>
    </Container>
  </>;
}
