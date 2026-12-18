import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { AppError } from "@/server/errors/AppError";
import { handleError } from "@/server/errors/handleError";
import type { Result } from "@/shared/contracts/result";
import { movieService } from "./movie.service";
import { isCatalogueId } from "./movie.validation";

export function routeId(value: string) {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !isCatalogueId(id)) notFound();
  return id;
}

export const publicMovie = cache(async (value: string) => {
  const movie = await movieService.publicMovie(routeId(value));
  if (!movie) notFound();
  return movie;
});

export async function filterResult<T>(read: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await read() };
  } catch (error) {
    if (error instanceof AppError && error.code === "VALIDATION_ERROR") return { ok: false, error: handleError(error) };
    throw error;
  }
}
