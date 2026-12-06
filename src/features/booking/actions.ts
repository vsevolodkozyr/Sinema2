"use server";

import { revalidatePath } from "next/cache";
import { requireClient } from "@/server/modules/auth";
import { handleError } from "@/server/errors/handleError";
import { publicSeatMap } from "@/server/modules/booking/availability";
import { ownedBooking, recoverCheckout, reserve, type ReserveResult } from "@/server/modules/booking/booking.service";
import { ownerId } from "@/server/modules/booking/validation";
import type { CheckoutRecovery, Reservation, ReservationInput, SeatMap } from "@/shared/contracts/booking";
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
async function bookingAction(id: number, operation: "read" | "pay" | "cancel"): Promise<Result<Reservation>> {
  try {
    const result = await ownedBooking(await customer(), id, operation);
    if (operation !== "read" && (result.ok || result.error.code === "BOOKING_EXPIRED")) refreshSales();
    return result;
  } catch (error) { return { ok: false, error: handleError(error) }; }
}
export async function checkBooking(id: number) { return bookingAction(id, "read"); }
export async function payBooking(id: number) { return bookingAction(id, "pay"); }
export async function cancelBooking(id: number) { return bookingAction(id, "cancel"); }

