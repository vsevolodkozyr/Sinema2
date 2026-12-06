"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/modules/auth";
import { editMovie, removeMovie } from "@/server/modules/movies/movie.editor";
import { handleError } from "@/server/errors/handleError";
import type { Result } from "@/shared/contracts/result";
import type { CreateMovieInput } from "@/server/modules/movies/movie.types";

async function change<T>(id: number, work: () => Promise<T>): Promise<Result<T>> {
  try {
    await requireAdmin();
    const data = await work();
    try {
      revalidatePath("/admin/showtimes", "layout");
      revalidatePath("/movies", "layout");
      revalidatePath("/showtimes");
      for (const path of ["/", "/movies", `/movies/${id}`, `/movies/${id}/showtime`, "/admin/movies", `/admin/movies/${id}/edit`]) revalidatePath(path);
    } catch (error) { handleError(error); }
    return { ok: true, data };
  } catch (error) { return { ok: false, error: handleError(error) }; }
}

export async function saveMovie(id: number, revision: string, values: CreateMovieInput) {
  return change(id, async () => { await editMovie(id, revision, values); return { movieId: id }; });
}

export async function deleteMovie(id: number, revision: string) {
  return change(id, () => removeMovie(id, revision));
}
