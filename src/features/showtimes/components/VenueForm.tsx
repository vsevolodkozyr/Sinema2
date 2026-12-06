"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Cinema, Hall, Seat, Choice } from "@/shared/contracts/schedule";
import { saveVenue } from "../admin.actions";
import { Field, Select, FormError, fieldsClass } from "./AdminFields";
import { useScheduleMutation } from "./useScheduleMutation";

type Props =
  | { kind: "cinema"; record?: Cinema }
  | { kind: "hall"; record?: Hall; cinemaId: number; cinemas: Cinema[]; screens: Choice[] }
  | { kind: "seat"; record?: Seat; hallId: number; types: Choice[] };

export function VenueForm(props: Props) {
  const { kind, record } = props;
  const { pending, error, submit, router } = useScheduleMutation();
  async function save(form: HTMLFormElement, remove: boolean) {
    const data = new FormData(form);
    if (remove && !window.confirm(`Delete this ${kind}? Referenced records are protected.`)) return;
    if (
      !remove &&
      kind !== "seat" &&
      record?.active &&
      !data.has("active") &&
      !window.confirm(
        "Deactivate and cancel every future scheduled screening here? Pending bookings will be cancelled and issued tickets invalidated. Paid bookings retain their history.",
      )
    )
      return;
    if (
      !remove &&
      props.kind === "cinema" &&
      props.record &&
      data.get("timezone") !== props.record.timezone &&
      !window.confirm(
        "Change the cinema timezone for local scheduling? Existing screenings will prevent this change.",
      )
    )
      return;
    await submit(
      () => saveVenue(kind, record?.id ?? null, record?.revision ?? "", data, remove),
      remove ? "Entry deleted." : "Changes saved.",
      (id) => {
        if (kind === "cinema") router.push(remove ? "/admin/cinemas" : "/admin/cinemas?cinema=" + id);
        if (props.kind === "hall")
          router.push("/admin/cinemas?cinema=" + data.get("cinema") + (remove ? "" : "&hall=" + id));
        if (!record && !remove) form.reset();
      },
    );
  }
  return (
    <form
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        void save(e.currentTarget, false);
      }}
      className="grid gap-3"
    >
      <fieldset disabled={pending} className={fieldsClass}>
        {props.kind === "cinema" && (
          <>
            <Field label="Cinema name">
              <Input name="name" defaultValue={props.record?.name} maxLength={150} required />
            </Field>
            <Field label="City or location">
              <Input name="location" defaultValue={props.record?.location} maxLength={150} required />
            </Field>
            <Field label="Address">
              <Input name="address" defaultValue={props.record?.address} maxLength={255} required />
            </Field>
            <Field label="Cinema timezone (IANA)">
              <Input
                name="timezone"
                placeholder="Europe/Kyiv"
                defaultValue={props.record?.timezone}
                maxLength={64}
                required
              />
            </Field>
            <Field label="Contact phone">
              <Input name="phone" type="tel" defaultValue={props.record?.phone} maxLength={32} />
            </Field>
            <Field label="Contact email">
              <Input name="email" type="email" defaultValue={props.record?.email} maxLength={254} />
            </Field>
          </>
        )}
        {props.kind === "hall" && (
          <>
            <Field label="Hall name">
              <Input name="name" defaultValue={props.record?.name} maxLength={100} required />
            </Field>
            <Field label="Cinema">
              <Select name="cinema" defaultValue={props.record?.cinemaId ?? props.cinemaId}>
                {props.cinemas.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.location} · {v.name} · {v.address}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Screen format">
              <Select name="screen" defaultValue={props.record?.screenTypeId ?? ""} required>
                <option value="">Choose format</option>
                {props.screens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Description">
              <Textarea name="description" defaultValue={props.record?.description} />
            </Field>
          </>
        )}
        {props.kind === "seat" && (
          <>
            <input type="hidden" name="hall" value={props.hallId} />
            <Field label="Row label">
              <Input name="row" maxLength={10} defaultValue={props.record?.row} required />
            </Field>
            <Field label="Seat number">
              <Input
                name="number"
                type="number"
                min={1}
                max={65535}
                defaultValue={props.record?.number}
                required
              />
            </Field>
            {!record && (
              <Field label="Through seat number (optional)">
                <Input name="through" type="number" min={1} max={65535} />
              </Field>
            )}
            <Field label="Seat type">
              <Select name="type" defaultValue={props.record?.seatTypeId ?? ""} required>
                <option value="">Choose type</option>
                {props.types.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={record?.active ?? true} />
          Active
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Working…" : record ? "Save changes" : "Add " + (kind === "seat" ? "seats" : kind)}
        </Button>
        {record && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={(e) => {
              if (e.currentTarget.form) void save(e.currentTarget.form, true);
            }}
          >
            Delete {kind}
          </Button>
        )}
      </div>
      <FormError message={error} />
    </form>
  );
}
