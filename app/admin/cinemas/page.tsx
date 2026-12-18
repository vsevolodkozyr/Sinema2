import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";
import { venueDirectory } from "@/server/modules/schedule/venues";
import { single } from "@/server/modules/schedule/list";
import type { ListParams, Seat } from "@/shared/contracts/schedule";
import { VenueForm } from "@/features/showtimes/components/VenueForm";
import { Field, Select, sectionClass, panelClass, linkClass } from "@/features/showtimes/components/AdminFields";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { isCatalogueId } from "@/server/modules/movies/movie.validation";

export default async function CinemasPage({ searchParams }: { searchParams: Promise<ListParams> }) {
  await requireAdmin();
  const params = await searchParams;
  const id = (key: string) => {
    const s = single(params, key);
    if (!s) return null;
    const n = Number(s);
    if (!isCatalogueId(n)) notFound();
    return n;
  };
  let data;
  try {
    const active = single(params, "active");
    if (active && !["active", "inactive"].includes(active)) notFound();
    data = await venueDirectory(id("cinema"), id("hall"), single(params, "name"), active);
  } catch (e) {
    if (e instanceof AppError && ["NOT_FOUND", "VALIDATION_ERROR"].includes(e.code)) notFound();
    throw e;
  }
  const { cinema, hall } = data;
  const groups = new Map<string, Seat[]>();
  for (const seat of data.seats) {
    const row = groups.get(seat.row) ?? [];
    row.push(seat);
    groups.set(seat.row, row);
  }
  return (
    <section className={sectionClass}>
      <h1 className="font-manrope text-4xl font-bold">Cinemas and halls</h1>
      <nav aria-label="Cinemas" className="flex flex-wrap gap-4 border-b border-neutral-700 pb-4">
        {data.cinemas.map((v) => (
          <Link className={linkClass} key={v.id} href={`/admin/cinemas?cinema=${v.id}`}>
            {v.location} · {v.name} · {v.address}
            {!v.active && " (inactive)"}
          </Link>
        ))}
        <Link href="/admin/cinemas" className={linkClass}>
          Add cinema
        </Link>
      </nav>
      {!data.cinemas.length && <p>No cinemas yet.</p>}
      <div className={panelClass}>
        <h2 className="text-2xl">{cinema?.name ?? "New cinema"}</h2>
        <VenueForm kind="cinema" key={cinema?.revision ?? "new"} record={cinema} />
      </div>
      {cinema && (
        <>
          <h2 className="text-2xl">Halls at {cinema.name}</h2>
          <form className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="cinema" value={cinema.id} />
            <Field label="Hall name">
              <Input name="name" defaultValue={single(params, "name")} />
            </Field>
            <Field label="Activity">
              <Select name="active" defaultValue={single(params, "active")}>
                <option value="">All halls</option>
                <option>active</option>
                <option>inactive</option>
              </Select>
            </Field>
            <Button type="submit">Filter</Button>
            <Link className={linkClass} href={`?cinema=${cinema.id}`}>
              Reset
            </Link>
          </form>
          <ul className="grid gap-2">
            {data.halls.map((h) => (
              <li key={h.id}>
                <Link className={linkClass} href={`?cinema=${cinema.id}&hall=${h.id}`}>
                  {h.name}
                </Link>
                {" · "}
                {data.screens.find((s) => s.id === h.screenTypeId)?.name} · {h.capacity} active seats ·{" "}
                {h.active ? "Active" : "Inactive"}
              </li>
            ))}
          </ul>
          {!data.halls.length && <p>No matching halls.</p>}
          <details className={panelClass}>
            <summary className="cursor-pointer">Add hall</summary>
            <VenueForm
              kind="hall"
              key={cinema.id}
              cinemaId={cinema.id}
              cinemas={data.cinemas}
              screens={data.screens}
            />
          </details>
        </>
      )}
      {cinema && hall && (
        <>
          <div className={panelClass}>
            <h2 className="text-2xl">{hall.name}</h2>
            <VenueForm
              kind="hall"
              key={hall.revision}
              record={hall}
              cinemaId={cinema.id}
              cinemas={data.cinemas}
              screens={data.screens}
            />
          </div>
          <h2 className="text-2xl">Seat layout · {hall.capacity} active</h2>
          <div className={panelClass}>
            <h3>Add seats to a row</h3>
            <VenueForm kind="seat" key={hall.id} hallId={hall.id} types={data.types} />
          </div>
          {!groups.size && <p>No seats in this hall.</p>}
          {[...groups].map(([label, seats]) => (
            <section className={panelClass} key={label}>
              <h3 className="text-xl">Row {label}</h3>
              {seats.map((s) => (
                <details key={s.revision}>
                  <summary className="cursor-pointer">
                    Seat {s.number} · {data.types.find((t) => t.id === s.seatTypeId)?.name} ·{" "}
                    {s.active ? "Active" : "Inactive"}
                  </summary>
                  <VenueForm kind="seat" record={s} hallId={hall.id} types={data.types} />
                </details>
              ))}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
