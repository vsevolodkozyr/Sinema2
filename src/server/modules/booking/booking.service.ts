import "server-only";
import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { requireId, rows } from "@/server/modules/schedule/common";
import type { CheckoutRecovery, ReservationInput, SeatMap } from "@/shared/contracts/booking";
import type { Result } from "@/shared/contracts/result";
import { seatMap } from "./availability";
import { reservation, transitionPending } from "./lifecycle";
import { expireDue } from "./expiry.mjs";
import { bookingCursor, confirmedPrices, validateReservation } from "./validation";

async function lockShow(c: PoolConnection, id: number) {
  const found = await rows(c, "SELECT showtime_id FROM showtime WHERE showtime_id=? FOR UPDATE", [requireId(id)]);
  if (!found.length) throw new AppError("SHOWTIME_UNAVAILABLE", "This screening is no longer available.");
}
async function lastBooking(c: PoolConnection, owner: number, show: number) {
  const [last] = await rows(c, `SELECT booking_id id,status FROM booking WHERE user_id=? AND showtime_id=?
    ORDER BY booking_id DESC LIMIT 1`, [owner, show]);
  return last;
}
export function recoverCheckout(owner: number, show: number, after: number | null): Promise<CheckoutRecovery> {
  if (after !== null) bookingCursor(after);
  return catalogueTransaction(async c => {
    await lockShow(c, show);
    await expireDue(c, show);
    const latest = await lastBooking(c, owner, show);
    // The first commit after the predecessor remains discoverable after payment
    // or expiry. Entry without a predecessor offers the latest active hold.
    const filter = after === null ? "status='Pending' ORDER BY booking_id DESC" : "booking_id>? ORDER BY booking_id";
    const [match] = await rows(c, `SELECT booking_id id,status FROM booking
      WHERE user_id=? AND showtime_id=? AND ${filter} LIMIT 1`, after === null ? [owner, show] : [owner, show, after]);
    return { latestId: latest?.id ?? 0, booking: match ? { id: match.id, status: match.status } : null };
  }, true);
}

export type ReserveResult = Result<{ bookingId: number }> & { map?: SeatMap };
export function reserve(owner: number, raw: ReservationInput): Promise<ReserveResult> {
  const input = validateReservation(raw);
  return catalogueTransaction(async c => {
    await lockShow(c, input.showtimeId);
    await expireDue(c, input.showtimeId);
    const last = await lastBooking(c, owner, input.showtimeId);
    if ((last?.id ?? 0) !== input.afterBookingId)
      throw new AppError("CONFLICT", "Another checkout has changed your bookings for this screening. Check the saved booking before continuing.");
    const map = await seatMap(c, input.movieId, input.showtimeId);
    let selections;
    try {
      if (map.slotRevision !== input.slotRevision)
        throw new AppError("CONFLICT", "The screening time, hall or language changed. Review the updated screening before reserving.");
      selections = confirmedPrices(map, input.selections);
    } catch (error) {
      if (error instanceof AppError) return { ok: false, error: error.toResponse(), map };
      throw error;
    }
    const [booking] = await c.execute<ResultSetHeader>(`INSERT INTO booking
      (user_id,showtime_id,contact_email,created_at,status) VALUES (?,?,?,UTC_TIMESTAMP(3),'Pending')`,
      [owner, input.showtimeId, input.contactEmail]);
    const values = selections.map(s => [booking.insertId, s.seatId, s.categoryId, s.price, s.fee]);
    const [tickets] = await c.query<ResultSetHeader>(`INSERT INTO ticket
      (booking_id,seat_id,category_id,price,service_fee) VALUES ?`, [values]);
    if (tickets.affectedRows !== selections.length)
      throw new AppError("INVALID_BOOKING_STATE", "The complete reservation could not be saved.");
    return { ok: true, data: { bookingId: booking.insertId } };
  }, true);
}

export function ownedBooking(owner: number, id: number, operation: "read" | "pay" | "cancel") {
  return catalogueTransaction(async c => {
    const [locator] = await rows(c, "SELECT showtime_id FROM booking WHERE booking_id=? AND user_id=?", [requireId(id), owner]);
    if (!locator) throw new AppError("NOT_FOUND", "This booking could not be found.");
    await lockShow(c, locator.showtime_id);
    await expireDue(c, locator.showtime_id);
    const locked = await rows(c, `SELECT booking_id FROM booking WHERE booking_id=?
      AND user_id=? AND showtime_id=? FOR UPDATE`, [id, owner, locator.showtime_id]);
    if (!locked.length) throw new AppError("NOT_FOUND", "This booking could not be found.");
    const before = await reservation(c, owner, id);
    if (operation === "read") return { ok: true, data: before } as const;
    try {
      await transitionPending(c, owner, before, operation);
    } catch (error) {
      if (error instanceof AppError && error.code === "BOOKING_EXPIRED") {
        await expireDue(c, before.showtimeId);
        return { ok: false, error: error.toResponse() } as const;
      }
      throw error;
    }
    return { ok: true, data: await reservation(c, owner, id),
      newlyPaid: operation === "pay" && before.status === "Pending" } as const;
  }, true);
}

