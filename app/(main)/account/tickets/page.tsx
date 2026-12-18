import Link from "next/link";
import { ticketHistory } from "@/server/modules/booking/history";
import { handleError } from "@/server/errors/handleError";

export const dynamic = "force-dynamic";
export default async function TicketHistoryPage({searchParams}: {searchParams:Promise<{before?:string}>}) {
  const {before} = await searchParams;
  let page;
  try { page = await ticketHistory(before); }
  catch (error) {
    const failure = handleError(error);
    return <><h1 className="font-manrope text-3xl font-bold">Ticket history</h1><p role="alert">{failure.message}</p>
      {failure.code === "UNAUTHENTICATED" && <Link href="/login?next=/account/tickets" className="underline">Sign in to your account</Link>}
      <form action="/account/tickets" method="get"><button className="underline">Reload ticket history</button></form></>;
  }
  return <><Link href="/account" className="w-fit underline">Your account</Link>
    <h1 className="font-manrope text-3xl font-bold">Ticket history</h1>
    {page.items.length ? <ul className="divide-y divide-neutral-700 border-y border-neutral-700">
      {page.items.map(t => <li key={t.id} className="grid gap-1 py-4">
        <p className="text-sm text-primary-200">Booking #{t.bookingId} · {t.bookingStatus} · Ticket {t.status}</p>
        <h2 className="text-xl font-bold">{t.title}</h2><p>{t.cinema} · {t.hall}</p>
        <p>{t.time} · {t.timezone} · {t.screeningStatus}</p>
        <p>Row {t.row} · Seat {t.seat} · ${t.price} + ${t.fee} fee</p>
        <div className="flex flex-wrap gap-4"><Link prefetch={false} href={`/account/tickets/${t.id}`} className="underline">Ticket details</Link>
          <Link prefetch={false} href={`/checkout/${t.bookingId}`} className="underline">Booking details</Link></div>
      </li>)}</ul> : <p>{before ? "No older tickets." : "Your ticket history is empty."}</p>}
    <nav className="flex gap-4">{before && <Link href="/account/tickets" className="underline">Latest tickets</Link>}
      {page.next && <Link href={`/account/tickets?before=${page.next}`} className="underline">Older tickets</Link>}</nav></>;
}
