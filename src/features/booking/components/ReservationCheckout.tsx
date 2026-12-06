"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Confirmation, Reservation } from "@/shared/contracts/booking";
import type { ErrorResponse } from "@/shared/contracts/result";
import { ticketTotals } from "@/shared/ticket-price";
import { localTime } from "@/shared/screening-time";
import { cancelBooking, checkBooking, payBooking, retryConfirmation } from "../actions";

function secondsLeft(b: Reservation) {
  return Math.max(0, Math.ceil((Date.parse(b.deadline) - Date.parse(b.serverNow)) / 1000));
}
export function ReservationCheckout({ initial }: { initial: Reservation }) {
  const [booking, setBooking] = useState(initial);
  const [seconds, setSeconds] = useState(() => secondsLeft(initial));
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [authIssue, setAuthIssue] = useState(false);
  const [confirmation,setConfirmation] = useState<Confirmation | null>(null);
  const inFlight = useRef(false);
  const id = initial.id;
  const apply = useCallback((data: Reservation) => {
    setBooking(data);
    setSeconds(secondsLeft(data));
    setUnknown(false);
    setAuthIssue(false);
  }, []);

  const run = useCallback(async (action: "read" | "pay" | "cancel") => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(action);
    setMessage("");
    const report = (error: ErrorResponse) => {
      const denied = ["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND"].includes(error.code);
      setMessage(error.message);
      setUnknown(true);
      if (denied) setAuthIssue(true);
      return denied;
    };
    try {
      const result = await (action === "pay" ? payBooking : action === "cancel" ? cancelBooking : checkBooking)(id);
      if (result.ok) {
        apply(result.data);
        if (result.confirmation) setConfirmation(result.confirmation);
        return;
      }
      const denied = report(result.error);
      if (!denied && action !== "read") {
        const state = await checkBooking(id);
        if (state.ok) {
          apply(state.data);
          if (state.data.status !== "Pending") setMessage(`Saved booking status · ${state.data.status}`);
        } else report(state.error);
      }
    } catch {
      setUnknown(true);
      setMessage("Connection interrupted. Checking the saved booking status.");
      try {
        const state = action === "read" ? null : await checkBooking(id);
        if (state?.ok) { apply(state.data); setMessage("Booking status refreshed."); }
        else if (state) report(state.error);
        else setMessage("Could not confirm the current status. Reconnect and check this booking.");
      } catch { setMessage("Could not confirm the current status. Reconnect and check this booking."); }
    } finally { inFlight.current = false; setPending(""); }
  }, [apply, id]);

  useEffect(() => {
    if (booking.status !== "Pending") return;
    const start = performance.now();
    const remaining = Date.parse(booking.deadline) - Date.parse(booking.serverNow);
    let checked = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((remaining - (performance.now() - start)) / 1000));
      setSeconds(left);
      if (!left && !checked && !inFlight.current) { checked = true; void run("read"); }
    };
    const timer = window.setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [booking, run]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run("read"); };
    window.addEventListener("focus", refresh);
    const timer = booking.status === "Pending" ? window.setInterval(refresh, 20000) : undefined;
    return () => { window.removeEventListener("focus", refresh); clearInterval(timer); };
  }, [booking.status, run]);

  const amounts = ticketTotals(booking.tickets);
  const invalid = booking.status === "Paid" && booking.tickets.some(t => t.status === "Cancelled");
  const selectionPath = `/movies/${booking.movieId}/showtime/${booking.showtimeId}`;
  if (authIssue) return <section className="grid gap-3">
    <h1 className="font-manrope text-2xl font-bold">Booking unavailable</h1>
    <p role="alert">{message}</p>
    <Link href={`/login?booking=${id}`} className="underline">Sign in to your customer account</Link>
    <button disabled={!!pending} className="w-fit underline" onClick={() => run("read")}>Check access again</button>
  </section>;
  return <section className="mx-auto grid w-full max-w-2xl gap-5">
    <header className="border-b border-neutral-700 pb-4">
      <p className="text-sm text-primary-200">Booking #{id} · {booking.status}</p>
      <h1 className="font-manrope text-3xl font-bold">{booking.status === "Paid" ? "Purchase confirmation" :
        booking.status === "Pending" ? "Your reservation" : "Reservation " + booking.status.toLowerCase()}</h1>
      <h2 className="mt-4 text-xl font-bold">{booking.title}</h2><p>{booking.cinema} · {booking.hall}</p>
      <p>{localTime(booking.startsAt, booking.timezone).slice(0, 16).replace("T", " ")} · {booking.timezone}</p>
    </header>
    {booking.status === "Pending" && <div className="rounded-sm border-l-2 border-primary-400 bg-neutral-900 p-4">
      <p>Time left to pay <strong role="timer" className="ml-2 text-xl tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</strong></p>
      <p className="text-sm text-neutral-300">{seconds ? "Your seats and prices are held until this reservation expires." : "Checking whether this reservation is still active."}</p>
    </div>}
    {booking.status === "Expired" && <p>The hold ended. You can choose seats again.</p>}
    {booking.status === "Cancelled" && <p>This reservation was cancelled.</p>}
    {invalid && <p role="status">Payment was recorded. Cancelled tickets are invalid for entry.</p>}
    <ul className="divide-y divide-neutral-700">{booking.tickets.map(t => <li key={t.id} className="grid gap-1 py-3">
      <div className="flex justify-between gap-2"><strong>Row {t.row} · Seat {t.number}</strong><span>{t.status}</span></div>
      <p>{t.type} · {t.category} · ${t.price} + ${t.fee} fee</p>
      {booking.status === "Paid" && <Link prefetch={false} href={`/account/tickets/${t.id}`} className="w-fit text-primary-200 underline">View electronic ticket</Link>}
    </li>)}</ul>
    <div><p>Tickets ${amounts.price} · Service fees ${amounts.fee}</p><p className="text-xl font-bold">Total ${amounts.total}</p>
      <p className="break-words text-sm text-neutral-300">{booking.contactEmail}</p></div>
    {booking.status === "Pending" && <div className="grid gap-3">
      <p className="text-sm">Simulated payment. No money will be charged.</p>
      <Button disabled={!!pending || unknown || seconds === 0} onClick={() => run("pay")}>{pending === "pay" ? "Processing payment…" : "Confirm simulated payment"}</Button>
      <Button variant="outline" disabled={!!pending || unknown || seconds === 0} onClick={() => run("cancel")}>{pending === "cancel" ? "Cancelling…" : "Cancel reservation"}</Button>
    </div>}
    {booking.status === "Paid" && <section className="grid gap-2">
      <h2 className="font-bold">Email confirmation</h2>
      {confirmation?.state === "preview" && <details><summary className="cursor-pointer">Development preview · no email sent</summary>
        <p className="whitespace-pre-line break-words py-2 text-sm">{confirmation.text}</p></details>}
      {confirmation?.state === "accepted" && <p role="status">The mail server accepted the confirmation for {booking.contactEmail}.</p>}
      {confirmation?.state === "failed" && <p role="alert">Email confirmation failed. Your purchase is saved.</p>}
      <button className="w-fit underline" disabled={!!pending} onClick={async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        setPending("email");
        setMessage("");
        try {
          const result = await retryConfirmation(id);
          if (result.ok) setConfirmation(result.data);
          else {
            setMessage(result.error.message);
            if (["FORBIDDEN","UNAUTHENTICATED","NOT_FOUND"].includes(result.error.code)) setAuthIssue(true);
          }
        } catch { setMessage("Could not confirm the email request. Check your inbox before retrying."); }
        finally { inFlight.current = false; setPending(""); }
      }}>{pending === "email" ? "Requesting…" : "Request confirmation again"}</button>
    </section>}
    <p role="status" aria-live="polite">{message}</p>
    <div className="flex flex-wrap gap-4 text-sm"><button disabled={!!pending} className="underline" onClick={() => run("read")}>
      {pending === "read" ? "Checking…" : "Check booking status"}</button>
      <Link prefetch={false} href={selectionPath} className="underline">Back to seats</Link>
      <Link prefetch={false} href="/account" className="underline">Booking history</Link>
      <Link href={`/movies/${booking.movieId}/showtime`} className="underline">Choose another screening</Link></div>
  </section>;
}

