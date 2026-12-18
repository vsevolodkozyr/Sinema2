import { AppError } from "@/server/errors/AppError";
import { requireId } from "@/server/modules/schedule/common";
import { isTicketAmount } from "@/shared/ticket-price";
import type { ReservationInput, SeatMap, Selection } from "@/shared/contracts/booking";

export function ownerId(value: unknown) {
  const id = typeof value === "number" ? value : typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(id) || id < 1 || id > 2147483647)
    throw new AppError("UNAUTHENTICATED", "Sign in again to verify your customer identity.");
  return id;
}
export function bookingCursor(value: unknown) {
  return value === 0 ? 0 : requireId(value);
}
export function validateReservation(input: ReservationInput): ReservationInput {
  if (!input || typeof input !== "object") throw new AppError("BAD_REQUEST", "Choose seats for a screening.");
  const showtimeId = requireId(input.showtimeId);
  const movieId = requireId(input.movieId);
  const afterBookingId = bookingCursor(input.afterBookingId);
  if (typeof input.slotRevision !== "string" || !/^[0-9a-f]{64}$/.test(input.slotRevision))
    throw new AppError("VALIDATION_ERROR", "Refresh the selected screening.");
  const contactEmail = typeof input.contactEmail === "string" ? input.contactEmail.trim() : "";
  if (contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))
    throw new AppError("VALIDATION_ERROR", "Enter a valid contact email.");
  if (!Array.isArray(input.selections) || !input.selections.length)
    throw new AppError("VALIDATION_ERROR", "Select at least one seat.");
  const seen = new Set<number>();
  const selections = input.selections.map(s => {
    const seatId = requireId(s?.seatId);
    const categoryId = requireId(s.categoryId);
    if (seen.has(seatId)) throw new AppError("VALIDATION_ERROR", "A seat can only be selected once.");
    seen.add(seatId);
    if (!isTicketAmount(s.price) || !isTicketAmount(s.fee))
      throw new AppError("VALIDATION_ERROR", "Review the price and fee for each seat.");
    if (typeof s.row !== "string" || !s.row.length || [...s.row].length > 10 ||
        !Number.isInteger(s.number) || s.number < 1 || s.number > 65535)
      throw new AppError("VALIDATION_ERROR", "Refresh the seat layout and review your selected seats.");
    return { seatId, categoryId, row: s.row, number: s.number, typeId: requireId(s.typeId), price: s.price, fee: s.fee };
  }).sort((a,b) => a.seatId - b.seatId);
  return { movieId, showtimeId, afterBookingId, slotRevision: input.slotRevision, contactEmail, selections };
}

export function confirmedPrices(map: SeatMap, selections: Selection[]) {
  if (!map.open) throw new AppError("SHOWTIME_UNAVAILABLE", "Ticket sales have closed for this screening.");
  const seats = new Map(map.seats.map(s => [s.id, s]));
  const offers = new Map(map.offers.map(o => [o.typeId + "/" + o.categoryId, o]));
  return selections.map(selection => {
    const seat = seats.get(selection.seatId);
    if (!seat || seat.state !== "Available")
      throw new AppError("SEAT_UNAVAILABLE", seat ? `Seat ${seat.row} ${seat.number} is ${seat.state.toLowerCase()}. Review your selection.` : "A seat does not belong to this hall.");
    const offer = offers.get(seat.typeId + "/" + selection.categoryId);
    if (selection.row !== seat.row || selection.number !== seat.number || selection.typeId !== seat.typeId)
      throw new AppError("CONFLICT", "The location or type of a selected seat changed. Review the updated layout.");
    if (!offer || offer.price !== selection.price || offer.fee !== selection.fee)
      throw new AppError("PRICE_CHANGED", "Ticket options or prices changed. Review the updated quote and confirm again.");
    return { seatId: seat.id, categoryId: offer.categoryId, price: offer.price, fee: offer.fee };
  });
}

