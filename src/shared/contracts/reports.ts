export const reportNames = {
  revenue: "Box-office revenue",
  occupancy: "Showtime occupancy",
  popularity: "Movie popularity",
  categories: "Ticket categories",
} as const;
export type ReportKind = keyof typeof reportNames;
export type Period = { from: string; to: string };
export type RevenueTotals = { sold: number; price: string; fees: string; amount: string };
export type RevenueReport = {
  kind: "revenue"; period: Period; screenings: number; totals: RevenueTotals;
  rows: (RevenueTotals & { id: number; title: string })[];
};
export type OccupancyReport = {
  kind: "occupancy"; period: Period;
  rows: { id: number; movieId: number; title: string; cinema: string; hall: string; localStart: string;
    timezone: string; capacity: number; sold: number; pct: string | null; overCapacity: boolean }[];
};
export type PopularityReport = {
  kind: "popularity"; period: Period;
  rows: { id: number; position: number; title: string; screenings: number; sold: number;
    pct: string | null; undefinedCount: number; overCount: number }[];
};
export type CategoryReport = {
  kind: "categories"; period: Period; screenings: number; totalSold: number; totalAmount: string;
  rows: { id: number; name: string; sold: number; amount: string; pct: string | null }[];
};
export type Report = RevenueReport | OccupancyReport | PopularityReport | CategoryReport;

// Monetary aggregates can exceed Number.MAX_SAFE_INTEGER in cents.
export function usd(amount: string) {
  const [whole, cents] = amount.split(".");
  return "$" + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + (cents ?? "").padEnd(2, "0");
}

export function percentage(value: string | null) {
  if (value === null) return "Undefined";
  const [whole, fraction = ""] = value.split(".");
  const digits = fraction.padEnd(3, "0");
  const hundredths = BigInt(whole + digits.slice(0, 2)) + BigInt(digits[2] >= "5" ? 1 : 0);
  const rounded = hundredths.toString().padStart(3, "0");
  return rounded.slice(0, -2) + "." + rounded.slice(-2) + "%";
}
