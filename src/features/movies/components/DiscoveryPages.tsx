import Link from "next/link";
import { discoveryHref } from "../catalog";
import type { MovieSearchParams } from "@/server/modules/movies/movie.filters";

export function DiscoveryPages({ path, params, page, total, pageSize }: {
  path: string; params: MovieSearchParams; page: number; total: number; pageSize: number;
}) {
  const pages = Math.ceil(total / pageSize);
  const href = (n: number) => discoveryHref(path, params, { page: n === 1 ? null : String(n) });
  if (page > 1 && page > pages) return <Link className="underline" href={href(1)}>Go to first page</Link>;
  if (pages <= 1) return null;
  return <nav aria-label="Result pages" className="flex flex-wrap items-center gap-5">
    {page > 1 && <Link className="text-primary-300 underline" href={href(page - 1)}>Previous</Link>}
    <span>Page {page} of {pages}</span>
    {page < pages && <Link className="text-primary-300 underline" href={href(page + 1)}>Next</Link>}
  </nav>;
}
