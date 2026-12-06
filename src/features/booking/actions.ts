"use server";

import { revalidatePath } from "next/cache";
import { requireClient } from "@/server/modules/auth";
import { handleError } from "@/server/errors/handleError";
import { AppError } from "@/server/errors/AppError";
import { publicSeatMap } from "@/server/modules/booking/availability";
import { ownedBooking, recoverCheckout, reserve, type ReserveResult } from "@/server/modules/booking/booking.service";
import { ownerId } from "@/server/modules/booking/validation";
import { sendConfirmation } from "@/server/modules/booking/confirmation";
import type { CheckoutRecovery, Confirmation, Reservation, ReservationInput, SeatMap } from "@/shared/contracts/booking";
import type { Result } from "@/shared/contracts/result";

async function customer() {
  const session = await requireClient();
  return ownerId(session.user.id);
}
function refreshSales() {
  try {
    revalidatePath("/movies", "layout");
    revalidatePath("/showtimes");
    revalidatePath("/");
    revalidatePath("/admin/showtimes", "layout");
    revalidatePath("/checkout/[id]", "page");
    revalidatePath("/account", "layout");
    revalidatePath("/admin/bookings");
  } catch (error) { handleError(error); }
}

export async function refreshSeats(movie: number, show: number): Promise<Result<SeatMap>> {
  try { return { ok: true, data: await publicSeatMap(movie, show) }; }
  catch (error) { return { ok: false, error: handleError(error) }; }
}
export async function checkCheckout(show: number, after: number | null): Promise<Result<CheckoutRecovery>> {
  try { return { ok: true, data: await recoverCheckout(await customer(), show, after) }; }
  catch (error) { return { ok: false, error: handleError(error) }; }
}
export async function reserveSeats(input: ReservationInput): Promise<ReserveResult> {
  try {
    const result = await reserve(await customer(), input);
    if (result.ok) refreshSales();
    return result;
  } catch (error) { return { ok: false, error: handleError(error) }; }
}
async function bookingAction(id: number, operation: "read" | "pay" | "cancel"): Promise<Result<Reservation> & {confirmation?: Confirmation}> {
  try {
    const result = await ownedBooking(await customer(), id, operation);
    if (operation !== "read" && (result.ok || result.error.code === "BOOKING_EXPIRED")) refreshSales();
    if (result.ok && result.newlyPaid)
      return { ok:true, data:result.data, confirmation:await sendConfirmation(result.data) };
    return result;
  } catch (error) { return { ok: false, error: handleError(error) }; }
}
export async function checkBooking(id: number) { return bookingAction(id, "read"); }
export async function payBooking(id: number) { return bookingAction(id, "pay"); }
export async function cancelBooking(id: number) { return bookingAction(id, "cancel"); }

// Bound explicit retries on each application instance. Payment replays never send mail.
const recentRetries = new Map<number, number>();
export async function retryConfirmation(id: number): Promise<Result<Confirmation>> {
  try {
    const result = await ownedBooking(await customer(), id, "read");
    if (!result.ok) return result;
    if (result.data.status !== "Paid") throw new AppError("INVALID_BOOKING_STATE", "A paid booking is required.");
    const now = Date.now();
    for (const [key, until] of recentRetries) if (until <= now) recentRetries.delete(key);
    if (recentRetries.has(id)) throw new AppError("RATE_LIMITED", "Wait one minute before requesting another confirmation.");
    recentRetries.set(id, now + 60000);
    return {ok:true, data:await sendConfirmation(result.data)};
  } catch (error) { return {ok:false, error:handleError(error)}; }
}

