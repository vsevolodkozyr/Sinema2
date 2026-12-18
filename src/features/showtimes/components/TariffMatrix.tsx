"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PriceChange, PriceEditor, Screening } from "@/shared/contracts/schedule";
import { updatePrices } from "../admin.actions";
import { useScheduleMutation } from "./useScheduleMutation";
import { Field, FormError, panelClass } from "./AdminFields";

type Draft = { price: string; fee: string; enabled: boolean };
function total(d: Draft) {
  const cents = (s: string) => {
    const [whole, fraction = ""] = s.split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  };
  if (![d.price, d.fee].every((s) => /^\d{1,8}(\.\d{1,2})?$/.test(s))) return "—";
  const sum = cents(d.price) + cents(d.fee);
  return Math.floor(sum / 100) + "." + String(sum % 100).padStart(2, "0");
}
export function TariffMatrix({ show, matrix }: { show: Screening; matrix: PriceEditor }) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const { pending, error, submit } = useScheduleMutation();
  const editable = show.status === "Scheduled" && show.future;
  const types = [...matrix.types, ...matrix.unusedTypes];
  const changes: PriceChange[] = [];
  for (const [key, draft] of Object.entries(drafts)) {
    const [seatTypeId, categoryId] = key.split("/").map(Number);
    const old = matrix.tariffs.find((t) => t.seatTypeId === seatTypeId && t.categoryId === categoryId);
    if (draft.enabled && (draft.price !== old?.price || draft.fee !== old?.fee)) {
      changes.push({ seatTypeId, categoryId, price: draft.price, fee: draft.fee });
    } else if (!draft.enabled && old) {
      changes.push({ seatTypeId, categoryId, price: null, fee: null });
    }
  }
  const invalid = Object.values(drafts).some((d) => d.enabled && total(d) === "—");
  return (
    <form
      className={panelClass}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (!changes.length || invalid || !editable) return;
        if (
          changes.some((c) => c.price === null) &&
          !window.confirm(
            "Remove the unchecked tariffs? A seat type with no tariffs will be unavailable for sale.",
          )
        )
          return;
        void submit(
          () => updatePrices(show.id, show.revision, matrix.revision, changes),
          "Tariffs saved.",
          () => setDrafts({}),
        );
      }}
    >
      <h2 className="text-2xl">Ticket tariffs</h2>
      <p className="text-sm text-neutral-300">
        Enable each seat type and category you sell. A zero total is free. An unchecked combination is unavailable.
      </p>
      {!matrix.types.length && <p>No active seats. Configure the hall layout to offer tickets.</p>}
      {!matrix.categories.length && <p>Add a ticket category in Reference lists.</p>}
      {types.length > 0 && matrix.categories.length > 0 && (
        <div className="max-w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Tariffs by seat type and ticket category</caption>
            <thead>
              <tr>
                <th scope="col" className="p-2">
                  Seat type
                </th>
                {matrix.categories.map((c) => (
                  <th className="p-2" key={c.id} scope="col">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id} className="border-t border-neutral-700">
                  <th scope="row" className="p-2 align-top">
                    {t.name}
                    {matrix.unusedTypes.some((v) => v.id === t.id) && " (no active seats)"}
                  </th>
                  {matrix.categories.map((cat) => {
                    const key = t.id + "/" + cat.id,
                      existing = matrix.tariffs.find((p) => p.seatTypeId === t.id && p.categoryId === cat.id);
                    const d = drafts[key] ?? {
                      enabled: !!existing,
                      price: existing?.price ?? "",
                      fee: existing?.fee ?? "0.00",
                    };
                    const inactive = matrix.unusedTypes.some((v) => v.id === t.id);
                    const update = (patch: Partial<Draft>) =>
                      setDrafts((prev) => ({ ...prev, [key]: { ...d, ...patch } }));
                    return (
                      <td className="min-w-40 p-2 align-top" key={key}>
                        <fieldset className="grid gap-2" disabled={!editable || pending}>
                          <legend className="sr-only">
                            {t.name} · {cat.name}
                          </legend>
                          <label>
                            <input
                              type="checkbox"
                              checked={d.enabled}
                              disabled={inactive && !existing}
                              onChange={(e) => update({ enabled: e.target.checked })}
                            />{" "}
                            Offered
                          </label>
                          {d.enabled && (
                            <>
                              <Field label="Base price">
                                <Input
                                  inputMode="decimal"
                                  value={d.price}
                                  disabled={inactive}
                                  required
                                  pattern="[0-9]{1,8}(\.[0-9]{1,2})?"
                                  onChange={(e) => update({ price: e.target.value })}
                                />
                              </Field>
                              <Field label="Service fee">
                                <Input
                                  inputMode="decimal"
                                  value={d.fee}
                                  disabled={inactive}
                                  required
                                  pattern="[0-9]{1,8}(\.[0-9]{1,2})?"
                                  onChange={(e) => update({ fee: e.target.value })}
                                />
                              </Field>
                              <span>Total {total(d)}</span>
                            </>
                          )}
                        </fieldset>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editable && (
        <Button type="submit" className="justify-self-start" disabled={pending || invalid || !changes.length}>
          {pending ? "Saving…" : "Save tariffs"}
        </Button>
      )}
      <FormError message={error} />
    </form>
  );
}
