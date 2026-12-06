import Link from "next/link";
import Image from "next/image";
import { routeId } from "@/server/modules/movies/public-route";
import { viewTicket } from "@/server/modules/booking/tickets";
import { ticketQr } from "@/server/modules/booking/documents";
import { TicketDownload } from "@/features/booking/components/TicketDownload";
import { handleError } from "@/server/errors/handleError";
import { localTime } from "@/shared/screening-time";
import { ticketTotals } from "@/shared/ticket-price";

export const dynamic = "force-dynamic";
export default async function TicketPage({params}: {params:Promise<{id:string}>}) {
  const id = routeId((await params).id);
  let t, qr;
  try {
    t = await viewTicket(id);
    qr = t.reason ? null : await ticketQr(t);
  } catch (error) {
    const failure = handleError(error);
    return <><h1 className="font-manrope text-2xl font-bold">Ticket unavailable</h1><p role="alert">{failure.message}</p>
      {failure.code === "UNAUTHENTICATED" && <Link href={`/login?next=/account/tickets/${id}`} className="underline">Sign in to view ticket</Link>}
      <a href={`/account/tickets/${id}`} className="underline">Retry ticket</a><Link href="/account" className="underline">Booking history</Link></>;
  }
  return <><article className="grid overflow-hidden rounded-lg border border-neutral-700 sm:grid-cols-[1fr_auto]">
      <div className="grid gap-4 p-6">
        <header><p className="text-sm text-primary-200">Electronic ticket · Booking #{t.bookingId} · {t.bookingStatus}</p>
          <h1 className="mt-2 break-words font-manrope text-3xl font-bold">{t.title}</h1></header>
        <div><p>{t.cinema} · {t.hall}</p><p>{localTime(t.startsAt,t.timezone).slice(0,16).replace("T"," ")} · {t.timezone}</p></div>
        <div><p className="text-xl font-bold">Row {t.row} · Seat {t.seat}</p><p>{t.category} · {t.status}</p></div>
        <p>Ticket ${t.price} + ${t.fee} service fee · Total ${ticketTotals([t]).total}</p>
      </div>
      {qr && <div className="grid place-content-center gap-2 border-t border-dashed border-neutral-600 p-6 sm:border-l sm:border-t-0">
        <Image unoptimized width={192} height={192} src={`data:image/png;base64,${qr.toString("base64")}`} alt="Scan this QR code for admission"/>
        <details className="max-w-48 text-sm"><summary className="cursor-pointer">Show ticket code</summary><code className="break-all">{t.code}</code></details>
      </div>}
    </article>
    {t.reason ? <p role="status">{t.reason}</p> : <TicketDownload id={id}/>}
    <nav className="flex gap-4"><Link className="underline" prefetch={false}
      href={t.staff ? `/admin/bookings/${t.bookingId}` : `/checkout/${t.bookingId}`}>Booking details</Link>
      <Link href={t.staff ? "/admin/bookings" : "/account"} className="underline">{t.staff ? "Ticket desk" : "Booking history"}</Link></nav></>;
}
