import { ScreeningDiscovery } from "@/features/showtimes/components/ScreeningDiscovery";
import type { ListParams } from "@/shared/contracts/schedule";

export default async function Showtimes({ searchParams }: { searchParams: Promise<ListParams> }) {
  return <ScreeningDiscovery params={await searchParams} />;
}
