import type { Offer, Seat } from "@/shared/contracts/booking";

interface Props {
  seat: Seat;
  category: number | null;
  options: Offer[];
  disabled: boolean;
  onCategory: (id: number | null) => void;
  onRemove: () => void;
}
export function SelectTicket({ seat, category, options, disabled, onCategory, onRemove }: Props) {
  const valid = options.some(o => o.categoryId === category);
  return <div className="grid gap-2 border-b border-neutral-700 py-3 sm:grid-cols-[1fr_auto]">
    <label className="grid gap-2">
      <span className="font-semibold">Row {seat.row} · Seat {seat.number} <span className="text-sm font-normal text-neutral-300">{seat.type}</span></span>
      {seat.state !== "Available" ? <span className="text-primary-200">{seat.state} · Remove this seat to continue.</span> :
        <select className="rounded-sm border border-neutral-600 bg-neutral-900 p-2" disabled={disabled}
          value={valid ? category! : ""} onChange={e => onCategory(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Choose ticket category</option>
          {options.map(o => <option key={o.categoryId} value={o.categoryId}>{o.category} · ${o.price} + ${o.fee} fee</option>)}
        </select>}
    </label>
    <button type="button" className="self-center justify-self-start p-2 text-sm underline" disabled={disabled}
      aria-label={`Remove row ${seat.row} seat ${seat.number}`} onClick={onRemove}>Remove</button>
  </div>;
}

