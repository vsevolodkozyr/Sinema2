import "server-only";
import { createHash } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { AppError } from "@/server/errors/AppError";
import { isCatalogueId } from "@/server/modules/movies/movie.validation";

export function revision(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function checkRevision(current: string, expected: unknown) {
  if (current !== expected)
    throw new AppError("CONFLICT", "This record changed. Reload and review it before saving.");
}
export function requireId(id: unknown): number {
  if (!isCatalogueId(id)) throw new AppError("VALIDATION_ERROR", "Choose an existing entry.");
  return id;
}
export async function rows(c: PoolConnection, sql: string, args: (string | number)[] = []) {
  const [result] = await c.execute<RowDataPacket[]>(sql, args);
  return result;
}
export async function lockIds(
  c: PoolConnection,
  table: "movie" | "movie_language" | "cinema" | "hall" | "showtime",
  ids: number[],
  shared = false,
) {
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) {
    const key = table + "_id";
    const found = await rows(c, `SELECT ${key} FROM ${table} WHERE ${key}=? FOR ${shared ? "SHARE" : "UPDATE"}`, [
      id,
    ]);
    if (!found.length) throw new AppError("CONFLICT", "A related record was removed. Reload the page.");
  }
}
