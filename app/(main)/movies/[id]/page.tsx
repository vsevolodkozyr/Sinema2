import { MovieHero } from "@/features/movies/components/MovieHero";
import { publicMovie } from "@/server/modules/movies/public-route";
import { discoveryCriteria, publicScreenings } from "@/server/modules/schedule/discovery";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const movie = await publicMovie((await params).id);
  return { title: movie.title + " | Sinema" };
}

export default async function MoviePage({ params }: Props) {
  const movie = await publicMovie((await params).id);
  const { shows } = await publicScreenings(discoveryCriteria({}, []), { movieId: movie.id, bookableOnly: true });
  return <MovieHero movie={movie} next={shows[0]} />;
}
