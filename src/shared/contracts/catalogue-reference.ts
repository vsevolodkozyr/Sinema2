export const referenceLabels = {
  age_rating: "Age ratings",
  genre: "Genres",
  screen_type: "Screen types",
  seat_type: "Seat types",
  ticket_category: "Ticket categories",
} as const;

export type ReferenceKind = keyof typeof referenceLabels;
export type ReferenceRow = { id: number; label: string; description: string | null; uses: number };
export type ReferenceChange =
  | { operation: "add"; label: string; description: string }
  | { operation: "edit"; original: ReferenceRow; label: string; description: string }
  | { operation: "delete"; original: ReferenceRow };

export function isReferenceKind(key: unknown): key is ReferenceKind {
  return typeof key === "string" && Object.hasOwn(referenceLabels, key);
}
