import Link from "next/link";
import type { BookingSummary } from "@/server/modules/booking/history";
import { localTime } from "@/shared/screening-time";

export function BookingList({items, customer}: {items:BookingSummary[]; customer?:boolean}) {
  return <ul className="divide-y divide-neutral-700 border-y border-neutral-700">
    {items.map(b => <li key={b.id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <p className="text-sm text-primary-200">Booking #{b.id} · {b.status} · {b.visit}</p>
        <h3 className="mt-1 break-words font-manrope text-xl font-bold">{b.title}</h3>
        <p>{b.cinema} · {b.hall}</p>
        <p>{localTime(b.startsAt,b.timezone).slice(0,16).replace("T"," ")} · {b.timezone}</p>
        <p className="break-all text-sm text-neutral-300">{b.contactEmail}</p>
      </div>
      <div className="grid content-start gap-1 sm:text-right">
        <p className="font-bold">${b.total}</p><p>{b.tickets} {b.tickets === 1 ? "ticket" : "tickets"}</p>
        <Link prefetch={false} href={customer ? `/checkout/${b.id}` : `/admin/bookings/${b.id}`} className="text-primary-200 underline">
          {customer && b.status === "Pending" ? "Resume or cancel" : "View booking and tickets"}</Link>
      </div>
    </li>)}
  </ul>;
}
