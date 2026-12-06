import type { TicketPrice } from "./contracts/booking";

// MySQL DECIMAL(10,2) and the wire contract both use fixed-point strings.
export function isTicketAmount(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|[1-9]\d{0,7})\.\d{2}$/.test(value);
}
function formatCents(amount: bigint) {
  const digits = amount.toString().padStart(3, "0");
  return digits.slice(0, -2) + "." + digits.slice(-2);
}
export function ticketTotals(tickets: readonly TicketPrice[]) {
  let price = BigInt(0);
  let fee = BigInt(0);
  for (const ticket of tickets) {
    price += BigInt(ticket.price.replace(".", ""));
    fee += BigInt(ticket.fee.replace(".", ""));
  }
  return { price: formatCents(price), fee: formatCents(fee), total: formatCents(price + fee) };
}

