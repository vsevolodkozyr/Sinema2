"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/modules/auth";
import { handleError } from "@/server/errors/handleError";
import { changeReference } from "@/server/modules/references/catalogue";
import type { ReferenceChange, ReferenceKind } from "@/shared/contracts/catalogue-reference";
import type { Result } from "@/shared/contracts/result";

export async function saveReference(kind: ReferenceKind, change: ReferenceChange): Promise<Result<null>> {
  try {
    await requireAdmin();
    await changeReference(kind, change);
    try {
      revalidatePath("/admin/cinemas");
      revalidatePath("/movies", "layout");
      revalidatePath("/showtimes");
      revalidatePath("/admin/showtimes", "layout");
      for (const path of ["/admin/references", "/admin/movies", "/admin/movies/new", "/", "/movies"]) revalidatePath(path);
    } catch (error) { handleError(error); }
    return { ok: true, data: null };
  } catch (error) { return { ok: false, error: handleError(error) }; }
}
