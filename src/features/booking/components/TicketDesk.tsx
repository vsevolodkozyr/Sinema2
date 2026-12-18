"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BookingList } from "./BookingList";
import { findBookings, inspectCode, confirmAdmission } from "../staff.actions";
import type { TicketDetail } from "@/server/modules/booking/tickets";
import type { BookingSummary } from "@/server/modules/booking/history";
import { localTime } from "@/shared/screening-time";

function BookingSearch() {
  const [term,setTerm] = useState("");
  const [page,setPage] = useState<{items:BookingSummary[]; next:number|null} | null>(null);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const busy = useRef(false);
  async function search(before?:number) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await findBookings(term,before?.toString());
      if (result.ok) setPage(result.data);
      else { setPage(null); setError(result.error.message); }
    } catch { setError("Search interrupted. Reconnect and search again."); }
    finally { busy.current = false; setPending(false); }
  }
  return <section className="grid gap-3"><h2 className="font-manrope text-2xl font-bold">Booking search</h2>
    <form className="grid max-w-lg gap-2" onSubmit={e => {e.preventDefault(); void search();}}>
      <label htmlFor="booking-search">Booking number or contact email</label>
      <Input id="booking-search" required maxLength={254} disabled={pending} value={term}
        onChange={e => {setTerm(e.target.value); setPage(null); setError("");}}/>
      <Button className="justify-self-start" type="submit" disabled={pending}>{pending ? "Searching…" : "Find bookings"}</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {page && (page.items.length ? <BookingList items={page.items}/> : <p role="status">No matching bookings.</p>)}
    {page?.next && <button className="w-fit underline" disabled={pending} onClick={() => search(page.next!)}>Older matches</button>}
  </section>;
}
export function TicketDesk() {
  const [code,setCode] = useState("");
  const [ticket,setTicket] = useState<TicketDetail | null>(null);
  const [pending,setPending] = useState("");
  const [message,setMessage] = useState("");
  const busy = useRef(false);
  async function run(admit:boolean) {
    if (busy.current) return;
    busy.current = true;
    setPending(admit ? "admit" : "lookup");
    setMessage("");
    try {
      const result = await (admit ? confirmAdmission : inspectCode)(code.trim());
      if (result.ok) {
        setTicket(result.data);
        setMessage(admit ? "Admission recorded. Ticket marked Used." : result.data.reason || "Eligible for admission.");
      } else { setTicket(null); setMessage(result.error.message); }
    } catch {
      setTicket(null);
      setMessage("Connection interrupted. Verify the code again to check the saved status.");
    } finally { busy.current = false; setPending(""); }
  }
  return <><section className="grid gap-4 border-y border-neutral-700 py-6">
    <h2 className="font-manrope text-2xl font-bold">Verify a ticket</h2>
    <form className="grid max-w-lg gap-2" onSubmit={e => {e.preventDefault(); void run(false);}}>
      <label htmlFor="ticket-code">Scan or enter the ticket code</label>
      <Input id="ticket-code" required autoComplete="off" autoCapitalize="none" spellCheck={false} value={code}
        disabled={!!pending} onChange={e => {setCode(e.target.value); setTicket(null); setMessage("");}}/>
      <Button className="justify-self-start" disabled={!!pending} type="submit">{pending === "lookup" ? "Verifying…" : "Verify ticket"}</Button>
    </form>
    {ticket && <div className="grid gap-1 border-l-2 border-primary-400 pl-4">
      <strong>{ticket.title}</strong><p>{ticket.cinema} · {ticket.hall}</p>
      <p>{localTime(ticket.startsAt,ticket.timezone).slice(0,16).replace("T"," ")} · {ticket.timezone}</p>
      <p>Row {ticket.row} · Seat {ticket.seat} · {ticket.category}</p>
      <p>Booking #{ticket.bookingId} · {ticket.bookingStatus} · Ticket {ticket.status}</p>
    </div>}
    <p role="status" aria-live="polite">{message}</p>
    {ticket && !ticket.reason && <Button className="justify-self-start" disabled={!!pending} onClick={() => run(true)}>
      {pending === "admit" ? "Recording admission…" : "Admit ticket holder"}</Button>}
  </section><BookingSearch/></>;
}
