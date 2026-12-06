import { notFound } from "next/navigation";
import { Container } from "@/components/layouts/Container";
import { SeatCheckout } from "@/features/booking/components/SeatCheckout";
import { checkCheckout, refreshSeats } from "@/features/booking/actions";
import { getSession } from "@/server/modules/auth";
import { routeId } from "@/server/modules/movies/public-route";

export const dynamic = "force-dynamic";

export default async function SelectedScreening({ params, searchParams }: {
  params: Promise<{id: string; showtimeId: string}>;
  searchParams: Promise<{after?: string | string[]}>;
}) {
  const { id, showtimeId } = await params;
  const movie = routeId(id), show = routeId(showtimeId);
  const marker = (await searchParams).after;
  const after = marker === undefined ? null : marker === "0" ? 0 : typeof marker === "string" ? routeId(marker) : notFound();
  const [layout, session] = await Promise.all([refreshSeats(movie, show), getSession()]);
  if (!layout.ok) {
    if (layout.error.code === "NOT_FOUND") notFound();
    throw new Error("Unable to load seats for this screening.");
  }
  const map = layout.data;
  const access = !session ? "guest" : session.user.role === "client" ? "client" : "admin";
  const recovery = access === "client" ? await checkCheckout(show, after) : null;
  return <Container className="grid gap-6 pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    <SeatCheckout key={`${show}/${session?.user.id ?? "guest"}/${access}`} initial={map}
      email={session?.user.email ?? ""} access={access} after={after} recovery={recovery}/>
  </Container>;
}

