import { percentage, reportNames, usd, type Report } from "@/shared/contracts/reports";
import { RevenueDownload } from "./RevenueDownload";

type TableRow = { id: number; cells: (string | number)[] };
type TableData = { columns: string[]; rows: TableRow[]; foot?: (string | number)[] };

function tableData(report: Report): TableData {
  switch (report.kind) {
    case "revenue": {
      const { totals } = report;
      return {
        columns: ["Movie", "Sold tickets", "Ticket prices", "Service fees", "Revenue"],
        rows: report.rows.map(r => ({ id: r.id, cells: [r.title + " · #" + r.id, r.sold, usd(r.price), usd(r.fees), usd(r.amount)] })),
        foot: ["Grand total", totals.sold, usd(totals.price), usd(totals.fees), usd(totals.amount)],
      };
    }
    case "occupancy":
      return {
        columns: ["Movie / screening", "Cinema / hall", "Local start", "Active seats", "Sold", "Occupancy"],
        rows: report.rows.map(r => ({ id: r.id, cells: [r.title + " · screening #" + r.id, r.cinema + " · " + r.hall,
          r.localStart + " · " + r.timezone, r.capacity, r.sold,
          (r.pct === null ? "Undefined · no active seats" : percentage(r.pct)) +
          (r.overCapacity ? " · sold exceeds capacity" : "")] })),
      };
    case "popularity":
      return {
        columns: ["Movie", "Rank", "Screenings", "Sold tickets", "Mean occupancy", "Capacity issues"],
        rows: report.rows.map(r => ({ id: r.id, cells: [r.title + " · #" + r.id, r.position, r.screenings,
          r.sold, percentage(r.pct), [r.undefinedCount && r.undefinedCount + " without active seats",
            r.overCount && r.overCount + " over capacity"].filter(Boolean).join(" · ") || "None"] })),
      };
    case "categories":
      return {
        columns: ["Ticket category", "Sold tickets", "Revenue incl. fees", "Share of tickets"],
        rows: report.rows.map(r => ({ id: r.id, cells: [r.name + " · #" + r.id, r.sold, usd(r.amount), percentage(r.pct)] })),
        foot: ["Grand total", report.totalSold, usd(report.totalAmount), report.totalSold ? "100.00%" : "Undefined"],
      };
  }
}

export function ReportTable({ report }: { report: Report }) {
  const { columns, rows, foot } = tableData(report);
  const emptyPeriod = "screenings" in report ? report.screenings === 0 : rows.length === 0;
  const noSales = report.kind === "revenue" ? report.totals.sold === 0 :
    report.kind === "categories" ? report.totalSold === 0 : report.rows.every(r => r.sold === 0);
  const note = emptyPeriod ? "No eligible screenings in this period." :
    noSales ? "Eligible screenings had no valid sales in this period." : "";
  return <section aria-labelledby="results-heading" className="space-y-4 border-t border-neutral-700 pt-6">
    <div>
      <h2 id="results-heading" className="font-manrope text-2xl font-semibold">{reportNames[report.kind]}</h2>
      <p className="mt-1 text-neutral-300">{report.period.from} through {report.period.to} · UTC screening dates</p>
    </div>
    {note && <p className="rounded border border-neutral-700 px-4 py-3">{note}</p>}
    {report.kind === "occupancy" && <p className="text-sm text-neutral-300">Capacity uses today’s active hall seats. A later layout change can affect historical occupancy.</p>}
    {report.kind === "popularity" && <p className="text-sm text-neutral-300">Ranked by tickets sold, then mean occupancy and movie ID. Each screening with active seats counts equally, including screenings with zero sales. Capacity uses today’s active seats.</p>}
    {(rows.length > 0 || foot) && <div tabIndex={0} role="region" aria-label="Report table" className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm tabular-nums">
        <caption className="sr-only">{reportNames[report.kind]} for the displayed period</caption>
        <thead className="bg-neutral-900 text-neutral-200"><tr>{columns.map(label =>
          <th key={label} scope="col" className="px-3 py-3 font-semibold">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="border-b border-neutral-800 align-top">
          <th scope="row" className="min-w-40 px-3 py-3 font-medium">{row.cells[0]}</th>
          {row.cells.slice(1).map((cell, i) => <td key={columns[i + 1]} className="px-3 py-3">{cell}</td>)}
        </tr>)}</tbody>
        {foot && <tfoot className="border-t border-neutral-500 font-semibold"><tr>
          <th scope="row" className="px-3 py-4">{foot[0]}</th>
          {foot.slice(1).map((cell, i) => <td key={columns[i + 1]} className="px-3 py-4">{cell}</td>)}
        </tr></tfoot>}
      </table>
    </div>}
    {report.kind === "revenue" && <RevenueDownload key={report.period.from + report.period.to} period={report.period} />}
  </section>;
}
