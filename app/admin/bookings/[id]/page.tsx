import Link from "next/link";
import { staffBooking } from "@/server/modules/booking/history";
import { handleError } from "@/server/errors/handleError";
import { routeId } from "@/server/modules/movies/public-route";
import { localTime } from "@/shared/screening-time";
import { ticketTotals } from "@/shared/ticket-price";

export default async function StaffBookingPage({params}: {params:Promise<{id:string}>}) {
  const id = routeId((await params).id);
  let booking;
  try { booking = await staffBooking(id); }
  catch (error) {
    return <section className="grid gap-3 p-8"><p role="alert">{handleError(error).message}</p>
      <a className="underline" href={`/admin/bookings/${id}`}>Retry booking details</a>
      <Link href="/admin/bookings" className="underline">Return to booking search</Link></section>;
  }
  return <section className="mx-auto grid max-w-3xl gap-5 p-6">
    <Link href="/admin/bookings" className="underline">Bookings and admission</Link>
    <header><p className="text-primary-200">{booking.status}</p>
      <h1 className="font-manrope text-3xl font-bold">Booking #{id}</h1>
      <p className="break-all">{booking.contactEmail}</p></header>
    <div><h2 className="text-xl font-bold">{booking.title}</h2><p>{booking.cinema} · {booking.hall}</p>
      <p>{localTime(booking.startsAt,booking.timezone).slice(0,16).replace("T"," ")} · {booking.timezone}</p></div>
    <ul className="divide-y divide-neutral-700">{booking.tickets.map(t => <li key={t.id} className="grid gap-1 py-3">
      <strong>Row {t.row} · Seat {t.number}</strong><p>{t.type} · {t.category} · {t.status}</p>
      <p>Ticket ${t.price} + ${t.fee} service fee</p>
      <Link prefetch={false} href={`/account/tickets/${t.id}`} className="w-fit underline">Ticket details</Link>
    </li>)}</ul><p className="text-xl font-bold">Total ${ticketTotals(booking.tickets).total}</p>
  </section>;
}
