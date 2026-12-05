"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import type { ReferenceKind, ReferenceRow } from "@/shared/contracts/catalogue-reference";
import { saveReference } from "../reference.actions";

export function ReferenceForm({ kind, row }: { kind: ReferenceKind; row?: ReferenceRow }) {
  const [label, setLabel] = useState(row?.label ?? "");
  const [description, setDescription] = useState(row?.description ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const router = useRouter();
  const { mutate } = useSWRConfig();
  async function submit(remove: boolean) {
    if (busy.current || (remove && (!row || !window.confirm(`Delete “${row.label}”?`)))) return;
    if (!remove && row && row.uses > 0 && label.trim() !== row.label &&
        !window.confirm("Renaming this entry changes the label displayed on its existing related records. Save the new label?")) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const result = await saveReference(kind, row
        ? (remove ? { operation: "delete", original: row } : { operation: "edit", original: row, label, description })
        : { operation: "add", label, description });
      if (!result.ok) { setError(result.error.message); return; }
      if (!row) { setLabel(""); setDescription(""); }
      toast.add({ type: "success", title: remove ? "Entry deleted." : "Entry saved." });
      void mutate(key => Array.isArray(key) && ["movie-params", "movie-cards"].includes(key[0])).catch(() => undefined);
      router.refresh();
    } catch { setError("Could not confirm the change. Check the list before retrying."); }
    finally { busy.current = false; setPending(false); }
  }
  return <form onSubmit={event => { event.preventDefault(); void submit(false); }} aria-busy={pending}
    className="grid gap-3 border-b border-neutral-700 pb-5">
    <label className="grid gap-1">{row ? row.label : "New entry"}
      <Input value={label} onChange={e => setLabel(e.target.value)} required disabled={pending} />
    </label>
    {kind === "ticket_category" && <label>Description<Textarea value={description} disabled={pending} onChange={e => setDescription(e.target.value)} /></label>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending}>{pending ? "Working…" : row ? "Save changes" : "Add entry"}</Button>
      {row && <><Button type="button" variant="outline" disabled={pending || row.uses > 0} onClick={() => submit(true)}>Delete</Button>
        <span className="text-sm text-neutral-300">{row.uses} related records</span></>}
    </div>
    {error && <p role="alert" className="text-error-500">{error}</p>}
  </form>;
}
