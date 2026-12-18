"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, Select, fieldsClass, panelClass } from "./AdminFields";
import { languageName } from "@/shared/movie-code-directory";
import type { discoveryOptions } from "@/server/modules/schedule/discovery";
import type { ListParams } from "@/shared/contracts/schedule";

export function DiscoveryFilters({ options, params, path, zone }: {
  options: Awaited<ReturnType<typeof discoveryOptions>>; params: ListParams; path: string; zone: string;
}) {
  const router = useRouter();
  const [pending, transition] = useTransition();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const q = new URLSearchParams();
    for (const [k,v] of new FormData(e.currentTarget)) if (typeof v === "string" && v) q.set(k,v);
    transition(() => router.push(path + "?" + q, { scroll: false }));
  }
  const value = (key: string) => [params[key]].flat()[0] ?? "";
  const choices: [string, string, [number | string, string][]][] = [
    ["cinema", "Cinema", options.cinemas.map(c => [c.id, c.label])],
    ["screen", "Screen format", options.screens],
    ["language", "Language", options.languages.map(l => [l, languageName(l)])],
    ["genre", "Genre", options.genres.map(g => [g.id, g.name])],
    ["rating", "Age rating", options.ageRatings.map(r => [r.id, r.code])],
  ];
  return <form action={path} method="get" onSubmit={submit} aria-busy={pending} className={panelClass}>
    <div className={fieldsClass}>
      {choices.map(([key, label, list]) => <Field key={key} label={label}>
        <Select name={key} defaultValue={value(key)}>
          <option value="">All</option>
          {value(key) && !list.some(([id]) => String(id) === value(key)) && <option value={value(key)}>Unavailable selection</option>}
          {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </Select>
      </Field>)}
      <Field label="Screening date"><Input name="date" type="date" defaultValue={value("date")} /></Field>
      <Field label="Minimum starting price"><Input name="min" type="number" min="0" step=".01" defaultValue={value("min")} /></Field>
      <Field label="Maximum starting price"><Input name="max" type="number" min="0" step=".01" defaultValue={value("max")} /></Field>
    </div>
    <p className="text-sm text-neutral-300">Dates use the selected cinema’s timezone, or UTC across cinemas. Showing dates in {zone}.</p>
    <div className="flex items-center gap-5">
      <Button type="submit" size="xl" disabled={pending}>{pending ? "Searching…" : "Apply filters"}</Button>
      <Link href={path} className="text-sm underline">Clear filters</Link>
    </div>
  </form>;
}
