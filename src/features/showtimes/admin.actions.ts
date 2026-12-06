"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/modules/auth";
import { handleError } from "@/server/errors/handleError";
import { changeVenue } from "@/server/modules/schedule/venues";
import { saveSlot, savePrices, transition } from "@/server/modules/schedule/showtime.service";
import type { Result } from "@/shared/contracts/result";
import type { VenueKind, ScheduleInput, PriceChange } from "@/shared/contracts/schedule";

async function adminWrite<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    await requireAdmin();
    const data = await work();
    try {
      revalidatePath("/admin", "layout");
      revalidatePath("/");
      revalidatePath("/movies", "layout");
      revalidatePath("/showtimes");
    } catch (error) {
      handleError(error);
    }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: handleError(error) };
  }
}
export async function saveVenue(
  kind: VenueKind,
  id: number | null,
  revision: string,
  form: FormData,
  remove: boolean,
) {
  return adminWrite(() => changeVenue(kind, id, revision, form, remove));
}
export async function saveScreening(id: number | null, revision: string, input: ScheduleInput) {
  return adminWrite(() => saveSlot(id, revision, input));
}
export async function changeScreening(id: number, revision: string, operation: "cancel" | "delete" | "complete") {
  return adminWrite(async () => {
    await transition(id, revision, operation);
    return null;
  });
}
export async function updatePrices(
  id: number,
  showRevision: string,
  priceRevision: string,
  changes: PriceChange[],
) {
  return adminWrite(async () => {
    await savePrices(id, showRevision, priceRevision, changes);
    return null;
  });
}
