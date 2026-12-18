"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function TicketDownload({id}: {id:number}) {
  const busy = useRef(false);
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState("");
  async function download() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/tickets/${id}/pdf`, {cache:"no-store"});
      if (!response.ok) {
        const failure = await response.json();
        setMessage(failure.error?.message || "The ticket could not be downloaded.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `sinema-ticket-${id}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setMessage("Download interrupted. Reconnect and try again."); }
    finally { busy.current = false; setPending(false); }
  }
  return <div className="grid justify-items-start gap-2"><Button disabled={pending} onClick={download}>
    {pending ? "Preparing PDF…" : message ? "Retry PDF download" : "Download printable PDF"}</Button>
    <p role="status">{message}</p></div>;
}
