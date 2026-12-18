import Link from "next/link";
import type { PublicScreening } from "@/server/modules/schedule/discovery";

export function TimeButton({ show }: { show: PublicScreening }) {
  return show.unavailable ? <button disabled className="rounded-sm border border-neutral-700 px-4 py-2 text-neutral-300">
    {show.unavailable}
  </button> : <Link className="rounded-sm bg-primary-500 px-4 py-2 font-semibold text-primary-foreground"
    aria-label={`Select ${show.title} at ${show.cinema}, ${show.hall}`}
    prefetch={false} href={`/movies/${show.movieId}/showtime/${show.id}`}>Select screening</Link>;
}
