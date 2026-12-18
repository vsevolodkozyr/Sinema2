import Link from "next/link";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";
import { listSchedule, single } from "@/server/modules/schedule/list";
import { loadScheduleEditor } from "@/server/modules/schedule/showtime.repository";
import type { ListParams } from "@/shared/contracts/schedule";
import { localTime } from "@/shared/screening-time";
import { languageName } from "@/shared/movie-code-directory";
import {
  Field,
  Select,
  fieldsClass,
  linkClass,
  panelClass,
  sectionClass,
} from "@/features/showtimes/components/AdminFields";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default async function SchedulePage({ searchParams }: { searchParams: Promise<ListParams> }) {
  await requireAdmin();
  const params = await searchParams;
  let data;
  let filterError = "";
  try {
    data = await listSchedule(params);
  } catch (e) {
    if (!(e instanceof AppError) || e.code !== "VALIDATION_ERROR") throw e;
    filterError = e.message;
    const { options } = await loadScheduleEditor(null);
    data = {
      options,
      shows: [],
      page: 1,
      more: false,
      zone: options.cinemas.find((v) => String(v.id) === params.cinema)?.timezone ?? "UTC",
    };
  }
  const { options, shows, page, more, zone } = data;
  const value = (key: string) => (Array.isArray(params[key]) ? params[key][0] : single(params, key));
  const screens = [...new Map(options.halls.map((h) => [h.screenTypeId, h.screen])).entries()];
  const url = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string") q.set(k, v);
    q.set("page", String(page));
    return "/admin/showtimes?" + q;
  };
  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-manrope text-4xl font-bold">Screening schedule</h1>
        <Link className={linkClass} href="/admin/showtimes/new">
          Add screening
        </Link>
      </div>
      <form key={JSON.stringify(params)} className={panelClass}>
        <div className={fieldsClass}>
          <Field label="Movie title">
            <Input name="q" maxLength={255} defaultValue={value("q")} />
          </Field>
          <Field label="Title matching">
            <Select name="match" defaultValue={value("match") || "partial"}>
              <option value="partial">Contains</option>
              <option value="exact">Exact title</option>
            </Select>
          </Field>
          <Field label="Sort by">
            <Select name="sort" defaultValue={value("sort") || "startAsc"}>
              {Object.entries({
                startAsc: "Earliest first",
                startDesc: "Latest first",
                priceAsc: "Lowest starting price",
                priceDesc: "Highest starting price",
                titleAsc: "Title A–Z",
                titleDesc: "Title Z–A",
              }).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cinema">
            <Select name="cinema" defaultValue={value("cinema")}>
              <option value="">All cinemas</option>
              {options.cinemas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.location} · {c.name} · {c.address}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Hall">
            <Select name="hall" defaultValue={value("hall")}>
              <option value="">All halls</option>
              {options.halls.map((h) => (
                <option key={h.id} value={h.id}>
                  {options.cinemas.find((c) => c.id === h.cinemaId)?.name} · {h.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Screen format">
            <Select name="screen" defaultValue={value("screen")}>
              <option value="">All formats</option>
              {screens.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Language">
            <Select name="language" defaultValue={value("language")}>
              <option value="">All languages</option>
              {[...new Set(options.languages.map((v) => v.code))].sort().map((l) => (
                <option key={l} value={l}>
                  {languageName(l)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={value("status")}>
              <option value="">All statuses</option>
              {["Scheduled", "Cancelled", "Completed"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="From date">
            <Input type="date" name="from" defaultValue={value("from")} />
          </Field>
          <Field label="Through date">
            <Input type="date" name="to" defaultValue={value("to")} />
          </Field>
          <Field label="Minimum starting price">
            <Input name="min" type="number" step=".01" min="0" defaultValue={value("min")} />
          </Field>
          <Field label="Maximum starting price">
            <Input name="max" type="number" step=".01" min="0" defaultValue={value("max")} />
          </Field>
        </div>
        <p className="text-sm text-neutral-300">
          Date filters use the selected cinema’s timezone, or UTC across cinemas. Current range uses {zone}.
        </p>
        <div className="flex items-center gap-4">
          <Button type="submit">Apply filters</Button>
          <Link className={linkClass} href="/admin/showtimes">
            Reset
          </Link>
        </div>
      </form>
      {filterError ? <p role="alert">{filterError}</p> : !shows.length && <p>No screenings on this page.</p>}
      <ul className="divide-y divide-neutral-700">
        {shows.map((s) => (
          <li key={s.id} className="grid gap-2 py-4 sm:grid-cols-2">
            <div>
              <Link className={linkClass + " text-xl"} href={`/admin/showtimes/${s.id}/edit`}>
                {s.title}
              </Link>{" "}
              · {languageName(s.language)}
              <p>
                {s.location} · {s.cinema} · {s.hall} · {s.screen}
              </p>
              <p>{s.status}</p>
            </div>
            <div>
              <p>
                {localTime(s.start, s.timezone).replace("T", " ").slice(0, 16)} –{" "}
                {localTime(s.end, s.timezone).replace("T", " ").slice(0, 16)} · {s.timezone}
              </p>
              <p>
                {s.priceFrom === null ? "No available tariff" : "From " + s.priceFrom + " incl. fee"} ·{" "}
                {s.available} selectable seats
              </p>
            </div>
          </li>
        ))}
      </ul>
      <nav aria-label="Schedule pages" className="flex gap-4">
        {page > 1 && (
          <Link className={linkClass} href={url(page - 1)}>
            Previous
          </Link>
        )}
        <span>Page {page}</span>
        {more && (
          <Link className={linkClass} href={url(page + 1)}>
            Next
          </Link>
        )}
      </nav>
    </section>
  );
}
