import Link from "next/link";
import { discoveryHref } from "@/features/movies/catalog";
import type { ListParams } from "@/shared/contracts/schedule";
import { DateItem } from "./DateItem";

export function DateCarousel({ dates, path, params, zone }: { dates: string[]; path: string; params: ListParams; zone: string }) {
  if (!dates.length) return null;
  const href = (date: string | null) => discoveryHref(path, params, { date, page: null });
  return <nav aria-label={`Screening dates in ${zone}`} className="flex items-center gap-2 overflow-x-auto py-2">
    <Link scroll={false} href={href(null)} aria-current={!params.date ? "page" : undefined}
      className="shrink-0 p-3 text-primary-300 underline">All dates</Link>
    {dates.map(date => <DateItem key={date} date={date} active={params.date === date} href={href(date)} />)}
  </nav>;
}
