"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Period } from "@/shared/contracts/reports";

export function RevenueDownload({ period }: { period: Period }) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function download() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/reports/revenue/pdf?" + new URLSearchParams(period), { cache: "no-store" });
      if (!response.ok) {
        const failure = await response.json();
        setMessage(failure.error?.message ?? "PDF generation failed. Try again.");
        return;
      }
      if (response.headers.get("content-type") !== "application/pdf") throw new Error("Missing PDF");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `sinema-revenue-${period.from}-${period.to}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage("PDF generated. Download started.");
    } catch {
      setMessage("Download interrupted. Try downloading the PDF again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <div className="grid justify-items-start gap-2">
    <Button variant="outline" disabled={pending} onClick={download}>{pending ? "Preparing PDF…" : "Download revenue PDF"}</Button>
    <span className="text-sm text-neutral-300">The PDF reads current sales for the displayed period.</span>
    <span role="status">{message}</span>
  </div>;
}
