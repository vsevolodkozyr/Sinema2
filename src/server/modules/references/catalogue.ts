import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { db } from "@/server/db/db";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { isCatalogueId } from "@/server/modules/movies/movie.validation";
import { isReferenceKind, type ReferenceChange, type ReferenceKind, type ReferenceRow } from "@/shared/contracts/catalogue-reference";

const definitions = {
  age_rating: { id: "age_rating_id", field: "code", children: ["movie"] },
  genre: { id: "genre_id", field: "name", children: ["movie_genre"] },
  screen_type: { id: "screen_type_id", field: "name", children: ["hall"] },
  seat_type: { id: "seat_type_id", field: "name", children: ["seat", "showtime_price"] },
  ticket_category: { id: "category_id", field: "name", children: ["showtime_price", "ticket"] },
} as const;

function selectReference(kind: ReferenceKind) {
  const { id, field, children } = definitions[kind];
  const uses = children.map(t => `(SELECT COUNT(*) FROM ${t} d WHERE d.${id}=r.${id})`).join(" + ");
  return `SELECT r.${id} AS id, r.${field} AS label, ${kind === "ticket_category" ? "r.description" : "NULL"} AS description,
          ${uses} AS uses FROM ${kind} r`;
}

export async function listReferences(kind: ReferenceKind): Promise<ReferenceRow[]> {
  if (!isReferenceKind(kind)) throw new AppError("BAD_REQUEST", "Choose a reference list.");
  const [rows] = await db.execute<RowDataPacket[]>(selectReference(kind) + " ORDER BY label, id");
  return rows.map(({id, label, description, uses}) => ({ id, label, description, uses: Number(uses) }));
}

export async function changeReference(kind: ReferenceKind, input: ReferenceChange) {
  if (!isReferenceKind(kind) || !input || !["add","edit","delete"].includes(input.operation))
    throw new AppError("BAD_REQUEST", "Choose a valid reference operation.");
  const { id, field } = definitions[kind];
  const category = kind === "ticket_category";
  let label = "", description: string | null = null;
  if (input.operation !== "delete") {
    const limit = kind === "age_rating" ? 10 : 50;
    label = typeof input.label === "string" ? input.label.trim() : "";
    if (!label || [...label].length > limit) throw new AppError("VALIDATION_ERROR", `Enter a label of 1 to ${limit} characters.`);
    if (category) {
      if (typeof input.description !== "string" || Buffer.byteLength(input.description.trim()) > 65535)
        throw new AppError("VALIDATION_ERROR", "Enter a description within 65,535 UTF-8 bytes.");
      description = input.description.trim() || null;
    }
  }
  await catalogueTransaction(async c => {
    if (input.operation === "add") {
      await c.execute(`INSERT INTO ${kind} (${field}${category ? ", description" : ""}) VALUES (?${category ? ", ?" : ""})`,
        category ? [label, description] : [label]);
      return;
    }
    const original = input.original;
    if (!original || !isCatalogueId(original.id)) throw new AppError("BAD_REQUEST", "Choose an existing record.");
    // Acquire the parent before establishing the read view for dependency counts.
    // Concurrent child inserts must obtain a shared FK lock on this parent.
    await c.execute(`SELECT ${id} FROM ${kind} WHERE ${id}=? FOR UPDATE`, [original.id]);
    const [rows] = await c.execute<RowDataPacket[]>(selectReference(kind) + ` WHERE r.${id}=?`, [original.id]);
    const current = rows[0];
    if (!current) throw new AppError("NOT_FOUND", "This record was removed. Reload the list.");
    if (current.label !== original.label || current.description !== original.description)
      throw new AppError("CONFLICT", "This record changed. Reload the list before editing.");
    if (input.operation === "delete") {
      if (Number(current.uses)) throw new AppError("RECORD_IN_USE", `${current.label} is used by ${current.uses} related records.`);
      await c.execute(`DELETE FROM ${kind} WHERE ${id}=?`, [original.id]);
    } else {
      await c.execute(`UPDATE ${kind} SET ${field}=?${category ? ", description=?" : ""} WHERE ${id}=?`,
        category ? [label, description, original.id] : [label, original.id]);
    }
  });
}
