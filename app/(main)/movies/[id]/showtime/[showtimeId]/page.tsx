import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/layouts/Container";
import { TimeSelectionCard } from "@/features/showtimes/components/TimeSelectionCard";
import { discoveryCriteria, publicScreenings } from "@/server/modules/schedule/discovery";
import { routeId } from "@/server/modules/movies/public-route";

export const dynamic = "force-dynamic";

export default async function SelectedScreening({ params }: { params: Promise<{ id: string; showtimeId: string }> }) {
  const { id, showtimeId } = await params;
  const movieId = routeId(id);
  const { shows } = await publicScreenings(discoveryCriteria({}, []), { movieId, showtimeId: routeId(showtimeId) });
  if (!shows[0]) notFound();
  return <Container className="grid max-w-3xl gap-5 pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    <h1 className="font-manrope text-3xl font-bold">Selected screening</h1>
    <TimeSelectionCard show={shows[0]} selected />
    <Link className="text-primary-300 underline" href={`/movies/${movieId}/showtime`}>Choose another screening</Link>
  </Container>;
}
