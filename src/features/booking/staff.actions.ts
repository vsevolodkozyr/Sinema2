"use server";

import { revalidatePath } from "next/cache";
import { handleError } from "@/server/errors/handleError";
import { searchBookings } from "@/server/modules/booking/history";
import { admitTicket, verifyTicket } from "@/server/modules/booking/tickets";

export async function findBookings(term:string, before?:string) {
  try { return {ok:true, data:await searchBookings(term,before)} as const; }
  catch (error) { return {ok:false, error:handleError(error)} as const; }
}
export async function inspectCode(code:string) {
  try { return {ok:true, data:await verifyTicket(code)} as const; }
  catch (error) { return {ok:false, error:handleError(error)} as const; }
}
export async function confirmAdmission(code:string) {
  try {
    const data = await admitTicket(code);
    try {
      revalidatePath("/account", "layout");
      revalidatePath(`/checkout/${data.bookingId}`);
      revalidatePath(`/admin/bookings/${data.bookingId}`);
      revalidatePath("/admin/bookings");
    } catch (error) { handleError(error); }
    return {ok:true, data} as const;
  } catch (error) { return {ok:false, error:handleError(error)} as const; }
}
