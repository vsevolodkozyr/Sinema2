"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { reportNames, type Report, type ReportKind } from "@/shared/contracts/reports";
import { getReport } from "./actions";
import { ReportTable } from "./ReportTable";

export function ReportsDashboard({ today }: { today: string }) {
  const [kind, setKind] = useState<ReportKind>("revenue");
  const [from, setFrom] = useState(today.slice(0, 7) + "-01");
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const same = report?.kind === kind && report.period.from === from && report.period.to === to;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    try {
      const result = await getReport(kind, from, to);
      if (result.ok) {
        setReport(result.data);
        setMessage("Report generated.");
      } else {
        if ([401, 403].includes(result.error.status)) setReport(null);
        setMessage(result.error.message);
      }
    } catch {
      setMessage("The report request was interrupted. Check your connection and try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <div className="space-y-5">
    <p className="mt-2 text-neutral-300">Sales include active and used tickets from paid bookings for scheduled and completed screenings. All amounts are in USD.</p>
    <form onSubmit={submit}>
      <fieldset disabled={pending} className="flex flex-wrap items-end gap-4 py-3">
        <legend className="sr-only">Report filters</legend>
        <label className="grid gap-1 text-sm">Report
          <select value={kind} onChange={e => setKind(e.target.value as ReportKind)}
            className="h-10 rounded-sm border border-neutral-400 bg-neutral-900 px-3">
            {Object.entries(reportNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">From (UTC)
          <Input type="date" required min="1000-01-01" max="9999-12-30" value={from} onChange={e => setFrom(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">Through (UTC)
          <Input type="date" required min={from || "1000-01-01"} max="9999-12-30" value={to} onChange={e => setTo(e.target.value)} />
        </label>
        <Button type="submit" size="xl" disabled={pending}>{pending ? "Generating…" : same ? "Refresh report" : "Run report"}</Button>
      </fieldset>
    </form>
    <p role="status" aria-live="polite">{pending ? "Loading report…" : message || "Choose a period and run a report."}</p>
    {report && <ReportTable report={report} />}
  </div>;
}
