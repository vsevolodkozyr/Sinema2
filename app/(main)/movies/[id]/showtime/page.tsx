import { ScreeningDiscovery } from "@/features/showtimes/components/ScreeningDiscovery";
import { publicMovie } from "@/server/modules/movies/public-route";
import type { ListParams } from "@/shared/contracts/schedule";

export default async function MovieShowtimes({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<ListParams>;
}) {
  const movie = await publicMovie((await params).id);
  return <ScreeningDiscovery movie={movie} params={await searchParams} />;
}
