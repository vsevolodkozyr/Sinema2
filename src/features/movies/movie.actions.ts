"use server";

import { handleError } from "@/server/errors/handleError";
import { requireAdmin } from "@/server/modules/auth";
import { movieService } from "@/server/modules/movies";
import type { CreateMovieInput, MovieParamsDto } from "@/server/modules/movies/movie.types";
import type { Result } from "@/shared/contracts/result";
import { revalidatePath } from "next/cache";

export const getCards = async (released: boolean = false) => {
  return await movieService.getCards({ limit: 10, offset: 0, released });
};
export const getMovieParams = async (): Promise<Result<MovieParamsDto>> => {
  try {
    await requireAdmin();
    return { ok: true, data: await movieService.getMovieParams() };
  } catch (error) {
    return { ok: false, error: handleError(error) };
  }
};

export const insertMovie = async (values: CreateMovieInput): Promise<Result<{ movieId: number }>> => {
  let data;
  try {
    await requireAdmin();
    data = await movieService.insertMovie(values);
  } catch (error) {
    return { ok: false, error: handleError(error) };
  }
  try {
    revalidatePath("/admin/movies");
    revalidatePath("/admin/showtimes", "layout");
    revalidatePath("/");
    revalidatePath("/movies");
  } catch (error) {
    // The movie has already committed. A cache failure must not invite another insert.
    handleError(error);
  }
  return { ok: true, data };
};
