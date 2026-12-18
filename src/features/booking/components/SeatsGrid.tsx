"use client";

import { useRef } from "react";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import type { Seat } from "@/shared/contracts/booking";

const marks: Record<Seat["state"], string> = {
  Available: "", Reserved: "R", Sold: "S", Inactive: "×", Unpriced: "–",
};
interface Props {
  seats: Seat[];
  selected: ReadonlySet<number>;
  disabled: boolean;
  onToggle: (id: number) => void;
}
export function SeatsGrid({ seats, selected, disabled, onToggle }: Props) {
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const rows = new Map<string, Seat[]>();
  for (const seat of seats) {
    if (!rows.has(seat.row)) rows.set(seat.row, []);
    rows.get(seat.row)!.push(seat);
  }
  return <section aria-label="Hall seating" className="min-w-0 overflow-hidden rounded-sm border border-neutral-700 bg-neutral-900">
    <div className="mx-auto mt-5 w-2/3 rounded-t-[50%] border-t-2 border-primary-300 py-2 text-center text-xs uppercase tracking-widest text-neutral-300">Screen</div>
    <TransformWrapper minScale={0.4} maxScale={2.5} centerOnInit limitToBounds={false} doubleClick={{ disabled: true }}>
      {({ zoomIn, zoomOut, centerView }) => <>
        <TransformComponent wrapperClass="!w-full !h-72" contentClass="p-5">
          <div className="grid gap-3">
            {[...rows].map(([row, places]) => <div key={row} role="group" aria-label={`Row ${row}`} className="flex items-center gap-1">
              <strong className="mr-2 min-w-5 text-neutral-300">{row}</strong>
              {places.map((seat, i) => <button key={seat.id} type="button"
                title={`Row ${row}, seat ${seat.number} · ${seat.type} · ${seat.state}`}
                aria-label={`Row ${row}, seat ${seat.number}, ${seat.type}, ${seat.state}`}
                aria-pressed={selected.has(seat.id)} disabled={disabled || seat.state !== "Available"}
                className={`min-h-9 min-w-9 rounded-t-md border px-1 text-xs tabular-nums focus-visible:outline-2
                  ${i > 0 && places[i-1].number + 1 !== seat.number ? "ml-4" : ""}
                  ${selected.has(seat.id) ? "border-primary-300 bg-primary-500 text-black" : seat.state === "Available" ?
                    "border-neutral-500 bg-neutral-800 hover:border-primary-300" : "border-neutral-800 text-neutral-400"}`}
                onPointerDown={e => { pointer.current = { x: e.clientX, y: e.clientY }; }}
                onPointerCancel={() => { pointer.current = null; }}
                onClick={e => {
                  if (!e.detail || (pointer.current && Math.hypot(e.clientX-pointer.current.x, e.clientY-pointer.current.y) <= 5)) onToggle(seat.id);
                  pointer.current = null;
                }}>{seat.number}<sup>{marks[seat.state]}</sup></button>)}
            </div>)}
          </div>
        </TransformComponent>
        <div className="flex items-center justify-between gap-2 border-t border-neutral-700 p-3 text-xs">
          <span>R · Reserved　S · Sold　× · Inactive　– · No tariff</span>
          <div className="flex gap-2">
            <button type="button" aria-label="Zoom out" className="p-2" onClick={() => zoomOut()}>−</button>
            <button type="button" onClick={() => centerView(1)}>Center</button>
            <button type="button" aria-label="Zoom in" className="p-2" onClick={() => zoomIn()}>+</button>
          </div>
        </div>
      </>}
    </TransformWrapper>
  </section>;
}

