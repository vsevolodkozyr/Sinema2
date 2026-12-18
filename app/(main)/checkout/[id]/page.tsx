import Link from "next/link";
import { Container } from "@/components/layouts/Container";
import { checkBooking } from "@/features/booking/actions";
import { ReservationCheckout } from "@/features/booking/components/ReservationCheckout";
import { routeId } from "@/server/modules/movies/public-route";

export const dynamic = "force-dynamic";
export default async function CheckoutPage({ params }: { params: Promise<{id: string}> }) {
  const id = routeId((await params).id);
  const booking = await checkBooking(id);
  return <Container className="grid gap-4 pb-12 pt-[calc(var(--spacing-header)+2rem)]">
    {booking.ok ? <ReservationCheckout key={booking.data.id} initial={booking.data}/> : <section className="grid gap-3">
      <h1 className="font-manrope text-2xl font-bold">Booking unavailable</h1>
      <p role="alert">{booking.error.message}</p>
      {booking.error.code === "UNAUTHENTICATED" && <Link className="underline" href={`/login?booking=${id}`}>Sign in to continue</Link>}
      <a className="underline" href={`/checkout/${id}`}>Check this booking again</a>
      <Link className="underline" href="/showtimes">Find a screening</Link>
    </section>}
  </Container>;
}

