import Link from "next/link";
import { TimeButton } from "./TimeButton";
import { localTime } from "@/shared/screening-time";
import { languageName } from "@/shared/movie-code-directory";
import type { PublicScreening } from "@/server/modules/schedule/discovery";

export function TimeSelectionCard({ show, selected = false }: { show: PublicScreening; selected?: boolean }) {
  const format = (iso: string) => localTime(iso, show.timezone).replace("T", " ").slice(0, 16);
  const start = format(show.start), end = format(show.end);
  return <article className="grid content-start justify-items-start gap-2 rounded-sm border border-neutral-700 bg-neutral-900 p-5">
    <h2 className="font-manrope text-xl font-bold"><Link href={`/movies/${show.movieId}`}>{show.title}</Link></h2>
    <p className="font-semibold text-primary-200"><time dateTime={show.start}>{start}</time> – <time dateTime={show.end}>
      {end.slice(0, 10) === start.slice(0, 10) ? end.slice(11) : end}</time> · {show.timezone}</p>
    <p>{show.cinema} · {show.hall} · {show.screen} · {languageName(show.language)}</p>
    <p className="text-sm text-neutral-300">{show.address} · {show.location}</p>
    <p className="mt-2">{show.priceFrom !== null && <>From {show.priceFrom} including fee · </>}{show.available} selectable seats</p>
    {selected ? <p role="status">{show.unavailable ?? "Seat selection will be available when booking opens."}</p> : <TimeButton show={show} />}
  </article>;
}
