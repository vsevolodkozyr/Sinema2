"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CheckoutRecovery, SeatMap, Selection } from "@/shared/contracts/booking";
import type { Result } from "@/shared/contracts/result";
import { ticketTotals } from "@/shared/ticket-price";
import { localTime } from "@/shared/screening-time";
import { languageName } from "@/shared/movie-code-directory";
import { checkCheckout, refreshSeats, reserveSeats } from "../actions";
import { useSeatDraft } from "../useSeatDraft";
import { SeatsGrid } from "./SeatsGrid";
import { SelectTicket } from "./SelectTicket";

interface Props {
  initial: SeatMap;
  email: string;
  access: "client" | "guest" | "admin";
  after: number | null;
  recovery: Result<CheckoutRecovery> | null;
}

function rememberAttempt(after: number | null) {
  const url = new URL(window.location.href);
  if (after === null) url.searchParams.delete("after");
  else url.searchParams.set("after", String(after));
  window.history.replaceState(window.history.state, "", url);
}

export function SeatCheckout({ initial, email, access, recovery, after }: Props) {
  const router = useRouter();
  const [map, setMap] = useState(initial);
  const { chosen, choose, remove, clear, restored } = useSeatDraft(initial.showtimeId);
  const [contact, setContact] = useState(email);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState(after ?? (recovery?.ok ? recovery.data.latestId : null));
  const [resume, setResume] = useState(recovery?.ok ? recovery.data.booking : null);
  const [needsCheck, setNeedsCheck] = useState(Boolean(recovery && !recovery.ok) || (after !== null && Boolean(resume)));
  const [authIssue, setAuthIssue] = useState(false);
  const [reviewPrices, setReviewPrices] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);
  const revision = useRef(0);
  const latestChoices = useRef(chosen);
  useLayoutEffect(() => { latestChoices.current = chosen; }, [chosen]);

  const updateMap = useCallback(async () => {
    if (inFlight.current) return;
    const seq = ++revision.current;
    setRefreshing(true);
    try {
      const result = await refreshSeats(initial.movieId, initial.showtimeId);
      if (revision.current !== seq) return;
      if (result.ok) {
        const fresh = result.data;
        const changed = Object.entries(latestChoices.current).some(([id, category]) => {
          const previousSeat = map.seats.find(s => s.id === Number(id));
          const currentSeat = fresh.seats.find(s => s.id === Number(id));
          if (previousSeat?.state !== currentSeat?.state || previousSeat?.typeId !== currentSeat?.typeId ||
              previousSeat?.row !== currentSeat?.row || previousSeat?.number !== currentSeat?.number) return true;
          const previous = map.offers.find(o => o.typeId === previousSeat?.typeId && o.categoryId === category);
          const current = fresh.offers.find(o => o.typeId === currentSeat?.typeId && o.categoryId === category);
          return previous?.price !== current?.price || previous?.fee !== current?.fee;
        });
        if (changed || map.slotRevision !== fresh.slotRevision) {
          setReviewPrices(true);
          setMessage("Screening details, selected seats or tariffs changed. Review the screening and updated total.");
        }
        setMap(fresh);
      }
      else setMessage(result.error.message);
    } catch { if (revision.current === seq) setMessage("Could not refresh availability. Check your connection and refresh seats."); }
    finally { if (revision.current === seq) setRefreshing(false); }
  }, [initial.movieId, initial.showtimeId, map]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void updateMap(); };
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [updateMap]);

  const selectedIds = Object.keys(chosen).map(Number);
  const selected = new Set(selectedIds);
  const selections: Selection[] = [];
  for (const seat of map.seats) {
    if (!selected.has(seat.id) || seat.state !== "Available") continue;
    const offer = map.offers.find(o => o.typeId === seat.typeId && o.categoryId === chosen[seat.id]);
    if (offer) selections.push({ seatId: seat.id, row: seat.row, number: seat.number, typeId: seat.typeId,
      categoryId: offer.categoryId, price: offer.price, fee: offer.fee });
  }
  const totals = ticketTotals(selections);
  const complete = selections.length > 0 && selections.length === selected.size;

  async function recover(baseline: number | null) {
    const state = await checkCheckout(map.showtimeId, baseline);
    if (!state.ok) {
      setMessage(state.error.message);
      setAuthIssue(["UNAUTHENTICATED", "FORBIDDEN"].includes(state.error.code));
      setNeedsCheck(true);
      return;
    }
    setAuthIssue(false);
    setResume(state.data.booking);
    if (state.data.booking && baseline !== null) {
      setNeedsCheck(true);
      setMessage("A booking was saved for this screening. Open it to see its seats and payment status.");
    } else {
      setCursor(state.data.latestId);
      setNeedsCheck(false);
      rememberAttempt(null);
      setMessage("Checkout checked. Review the current seats and prices before reserving.");
    }
  }

  async function run(checkOnly: boolean) {
    if (inFlight.current) return;
    inFlight.current = true;
    revision.current++;
    setRefreshing(false);
    setBusy(true);
    setMessage("");
    try {
      if (checkOnly || cursor === null) { await recover(cursor); return; }
      rememberAttempt(cursor);
      const result = await reserveSeats({ movieId: map.movieId, showtimeId: map.showtimeId, contactEmail: contact,
        afterBookingId: cursor, slotRevision: map.slotRevision, selections });
      if (result.ok) {
        clear();
        setNeedsCheck(true);
        router.push("/checkout/" + result.data.bookingId);
        return;
      }
      if (result.map) setMap(result.map);
      if (result.error.code === "PRICE_CHANGED" || (result.map && result.error.code === "CONFLICT")) setReviewPrices(true);
      setMessage(result.error.message);
      setAuthIssue(["UNAUTHENTICATED", "FORBIDDEN"].includes(result.error.code));
      if (!result.map && ["CONFLICT", "SERVICE_UNAVAILABLE", "INTERNAL_ERROR"].includes(result.error.code)) {
        setNeedsCheck(true);
        await recover(cursor);
      } else {
        rememberAttempt(null);
        if (!result.map) {
          const refreshed = await refreshSeats(map.movieId, map.showtimeId);
          if (refreshed.ok) setMap(refreshed.data);
        }
      }
    } catch {
      setNeedsCheck(true);
      setMessage("The booking outcome is unknown. Check your reservation before trying again.");
      if (!checkOnly) {
        try { await recover(cursor); } catch { /* The recovery button keeps the same attempt. */ }
      }
    } finally { inFlight.current = false; setBusy(false); }
  }

  const available = map.seats.filter(s => s.state === "Available").length;
  return <><header className="grid gap-1 border-b border-neutral-700 pb-5">
    <Link href={`/movies/${map.movieId}/showtime`} className="mb-2 w-fit text-sm text-primary-200 underline">Choose another screening</Link>
    <h1 className="font-manrope text-3xl font-bold">{map.title}</h1>
    <p>{localTime(map.startsAt, map.timezone).slice(0,16).replace("T"," ")} · {map.timezone}</p>
    <p>{map.cinema} · {map.hall} · {map.screen} · {languageName(map.language)}</p>
  </header><div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,1fr)]">
    <section className="grid content-start gap-3">
      <div className="flex items-center justify-between gap-2"><h2 className="font-manrope text-2xl font-bold">Choose seats</h2>
        <button type="button" className="text-sm underline" disabled={busy || refreshing} onClick={updateMap}>
          {refreshing ? "Refreshing…" : "Refresh seats"}</button></div>
      <p role="status">{!map.open ? `Sales closed · ${map.status}` : available ? `${available} seats available` :
        !map.seats.some(s => s.state !== "Inactive") ? "No active seats in this hall." :
        map.seats.some(s => s.state === "Unpriced") ? "No available seats with a ticket tariff." : "Sold out."}</p>
      {map.seats.length > 0 && <SeatsGrid seats={map.seats} selected={selected} disabled={busy || !map.open}
        onToggle={id => selected.has(id) ? remove(id) : choose(id, null)} />}
    </section>
    <form className="grid content-start gap-3 rounded-sm border border-neutral-700 bg-neutral-900 p-5"
      onSubmit={e => { e.preventDefault(); if (complete && map.open && !needsCheck && !reviewPrices && access === "client") void run(false); }}>
      <h2 className="font-manrope text-2xl font-bold">Your tickets</h2>
      {restored && <p className="text-sm text-neutral-300">Seat choices restored for this tab. Review current availability and prices.</p>}
      {resume && <Link prefetch={false} href={"/checkout/" + resume.id} className="text-primary-200 underline">
        Open booking #{resume.id} · {resume.status}</Link>}
      {!selected.size && <p className="text-sm text-neutral-300">Choose a seat, then its ticket category. Seats are held once you reserve.</p>}
      {selectedIds.map(id => {
        const seat = map.seats.find(s => s.id === id);
        return seat ? <SelectTicket key={id} seat={seat} category={chosen[id]} disabled={busy}
          options={map.offers.filter(o => o.typeId === seat.typeId)} onRemove={() => remove(id)}
          onCategory={category => choose(id, category)} /> :
          <button key={id} type="button" disabled={busy} onClick={() => remove(id)}>Remove seat #{id} · Removed from the layout</button>;
      })}
      <dl className="grid grid-cols-[1fr_auto] gap-1 tabular-nums">
        <dt>Tickets</dt><dd>${totals.price}</dd><dt>Service fees</dt><dd>${totals.fee}</dd>
        <dt className="font-bold">Total</dt><dd className="font-bold">${totals.total}</dd>
      </dl>
      <label className="grid gap-1 text-sm">Contact email
        <input type="email" required maxLength={254} autoComplete="email" value={contact} disabled={busy}
          className="rounded-sm border border-neutral-600 bg-neutral-800 p-2" onChange={e => setContact(e.target.value)} />
      </label>
      {(access === "guest" || authIssue) && <p><Link href="/login" target="_blank" rel="noopener" className="underline">Sign in in a new tab</Link>
        {" · "}<button type="button" className="underline" onClick={() => { router.refresh(); void run(true); }}>Continue after sign-in</button></p>}
      {access === "admin" && <p role="status">A customer account is required to reserve seats.</p>}
      {reviewPrices && <Button variant="outline" type="button" disabled={!complete || busy} onClick={() => {
        setReviewPrices(false); setMessage("Updated quote accepted. You can now reserve these seats.");
      }}>Accept updated booking details · ${totals.total}</Button>}
      {access === "client" && (needsCheck || cursor === null ?
        <Button type="button" disabled={busy} onClick={() => run(true)}>{busy ? "Checking…" : "Check saved reservation"}</Button> :
        <Button type="submit" disabled={busy || !map.open || !complete || reviewPrices}>{busy ? "Reserving…" : "Reserve selected tickets"}</Button>)}
      <p role="status" aria-live="polite" className="text-sm text-primary-200">{message || (recovery && !recovery.ok ? recovery.error.message : "")}</p>
    </form>
  </div></>;
}

