"use client";

import { movieCollections } from "../catalog";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, inputVariants } from "@/components/ui/input";
import type { MovieParamsDto } from "@/server/modules/movies/movie.types";
import type { MovieSearchParams } from "@/server/modules/movies/movie.filters";

export function MovieFilters({ params, options, path = "/admin/movies" }: { params: MovieSearchParams; options: MovieParamsDto; path?: "/movies" | "/admin/movies" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value) query.append(key, value);
    }
    startTransition(() => router.push(`${path}?${query}`, { scroll: false }));
  }

  function values(key: string) {
    const raw = params[key];
    return raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  }

  return (
    <form method="get" action={path} onSubmit={submit} aria-busy={pending} className="grid gap-5 rounded-sm border border-neutral-700 bg-neutral-900 p-4 sm:p-6">
      {path === "/movies" && <label className="grid gap-1.5">Collection
        <select name="collection" defaultValue={values("collection")[0] ?? "all"} className={inputVariants()}>
          {Object.entries(movieCollections).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>}
      <div className="grid items-end gap-4 md:grid-cols-[2fr_1fr_1fr]">
        <label className="grid gap-1.5">Movie title
          <Input name="q" type="search" defaultValue={values("q")[0]} maxLength={255} placeholder="Search the repertoire" />
        </label>
        <label className="grid gap-1.5">Title match
          <select name="match" defaultValue={values("match")[0] ?? "contains"} className={inputVariants()}>
            <option value="contains">Contains</option><option value="exact">Exact title</option>
          </select>
        </label>
        <label className="grid gap-1.5">Sort by
          <select name="sort" defaultValue={values("sort")[0] ?? "titleAsc"} className={inputVariants()}>
            <option value="titleAsc">Title A–Z</option><option value="titleDesc">Title Z–A</option>
            <option value="releaseDesc">Newest release</option><option value="releaseAsc">Oldest release</option>
          </select>
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1.5">Released from<Input name="from" type="date" defaultValue={values("from")[0]} /></label>
        <label className="grid gap-1.5">Released through<Input name="to" type="date" defaultValue={values("to")[0]} /></label>
        <label className="grid gap-1.5">Min. minutes<Input name="min" type="number" min={0} max={600} defaultValue={values("min")[0]} /></label>
        <label className="grid gap-1.5">Max. minutes<Input name="max" type="number" min={0} max={600} defaultValue={values("max")[0]} /></label>
      </div>
      {([
        ["genre", "Genres", options.genres.map(g => ({ id: g.id, label: g.name }))],
        ["rating", "Age ratings", options.ageRatings.map(r => ({ id: r.id, label: r.code }))],
      ] as const).map(([name, label, choices]) => (
        <fieldset key={name}>
          <legend className="mb-2">{label}</legend>
          <div className="flex flex-wrap gap-2">
            {choices.map(({ id, label }) => <label key={id} className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-neutral-600 px-2.5 py-1 text-sm has-checked:border-primary-400">
              <input className="accent-primary-500" type="checkbox" name={name} value={id} defaultChecked={values(name).includes(String(id))} />
              {label}
            </label>)}
            {!choices.length && <span className="text-sm text-neutral-300">None available</span>}
          </div>
        </fieldset>
      ))}
      <div className="flex items-center gap-5 border-t border-neutral-700 pt-4">
        <Button type="submit" size="xl" disabled={pending}>{pending ? "Searching…" : "Apply filters"}</Button><Link href={path} className="text-sm underline" onClick={event => event.currentTarget.closest("form")?.reset()}>Clear filters</Link>
      </div>
    </form>
  );
}
