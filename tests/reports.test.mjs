import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import PDFDocument from "pdfkit";
import { load } from "./load-module.mjs";
import * as sql from "../src/server/modules/reports/queries.mjs";

const contracts = load("src/shared/contracts/reports.ts");
const errors = load("src/server/errors/AppError.ts", { "@/shared/contracts/result": load("src/shared/contracts/result.ts") });
const handler = load("src/server/errors/handleError.ts", {
  "./AppError": errors, "@/shared/contracts/result": load("src/shared/contracts/result.ts"),
});
const base = "src/server/modules/reports/";
const presentation = load("src/features/reports/ReportTable.tsx", {
  "@/shared/contracts/reports": contracts, "react/jsx-runtime": jsxRuntime, "./RevenueDownload": { RevenueDownload: () => null },
});
const day = "2026-10-25";
const period = { from: day, to: day };
const totals = { sold: 72, price: "100000457.80", fees: "44.30", amount: "100000502.10" };
const revenueRows = [
  { movie_id: 2, title: "Echo", sold: 2, price: "100000001.00", fees: "0.10", amount: "100000001.10" },
  { movie_id: 1, title: "Echo", sold: 70, price: "456.80", fees: "44.20", amount: "501.00" },
].map(r => ({ ...r, screenings: 5, totalSold: "72", totalPrice: totals.price, totalFees: totals.fees, totalAmount: totals.amount }));

function harness({ rows = revenueRows, role = "admin", fail = false, document } = {}) {
  const calls = [];
  const service = load(base + "service.ts", {
    "server-only": {}, "./queries.mjs": sql, "@/server/errors/AppError": errors,
    "@/server/modules/auth": { async requireAdmin() {
      if (role !== "admin") throw new errors.AppError(role ? "FORBIDDEN" : "UNAUTHENTICATED", "Administrator required.");
    } },
    "@/server/db/db": { db: { async execute(statement, args) {
      calls.push({ statement, args });
      if (fail) throw new Error("private driver diagnostic");
      return [rows];
    } } },
  });
  const deps = { "@/server/modules/reports/service": service, "@/server/errors/handleError": handler };
  const action = load("src/features/reports/actions.ts", deps);
  const pdf = load("app/api/reports/revenue/pdf/route.ts", { ...deps, "@/server/modules/reports/document": document ?? {} });
  return { ...service, ...action, calls, download: (query = "from=" + day + "&to=" + day) =>
    pdf.GET(new Request("http://sinema.invalid/api/reports/revenue/pdf?" + query)) };
}
function pdfModule(Document = PDFDocument) {
  return load(base + "document.ts", { "server-only": {}, pdfkit: { default: Document },
    "node:path": path, "@/shared/contracts/reports": contracts });
}
const table = report => renderToStaticMarkup(presentation.ReportTable({ report }));

test("UTC intervals validate actual dates, cross month/year/leap days, reject invalid report types and repeated PDF parameters", async () => {
  const h = harness();
  for (const [from, to, end] of [
    [day, day, "2026-10-26"], ["2028-02-29", "2028-02-29", "2028-03-01"],
    ["2026-03-29", "2026-03-29", "2026-03-30"], ["2026-12-01", "2026-12-31", "2027-01-01"],
  ]) assert.deepEqual(h.reportBounds(from, to).args, [from + " 00:00:00.000", end + " 00:00:00.000"]);
  for (const [kind, from, to] of [["revenue", "2026-02-29", day], ["revenue", day, "2026-10-24"],
    ["__proto__", day, day], ["categories", [], day], ["occupancy", day, "9999-12-31"], ["revenue", null, day]]) {
    const result = await h.getReport(kind, from, to);
    assert.equal(result.error.code, "VALIDATION_ERROR");
  }
  assert.equal((await h.download("from=" + day + "&from=" + day + "&to=" + day)).status, 400);
  assert.equal(h.calls.length, 0);
});

test("every report and the PDF authorize before validation and any query", async () => {
  for (const [role, status] of [["", 401], ["client", 403]]) {
    const h = harness({ role });
    for (const kind of Object.keys(contracts.reportNames)) assert.equal((await h.getReport(kind, day, day)).error.status, status);
    assert.equal((await h.download("")).status, status);
    assert.equal(h.calls.length, 0);
  }
});

test("queries share the eligible period and valid sales, occupancy is reused before averaging, fixture emitter preserves all four SELECTs", () => {
  for (const statement of Object.values(sql)) {
    assert.equal(statement.match(/\?/g).length, 2);
    assert.match(statement, /s\.starts_at >= \? AND s\.starts_at < \?/);
    assert.match(statement, /status IN \('Scheduled', 'Completed'\)/);
    assert.match(statement, /b\.status = 'Paid'/);
    assert.match(statement, /t\.status IN \('Active', 'Used'\)/);
    assert.doesNotMatch(statement, /movie_genre|movie_country|showtime_price|created_at|issued_at|used_at/);
  }
  assert.ok(sql.popularity.startsWith(sql.showtimeOccupancy.split("\nSELECT o.showtime_id")[0]));
  assert.match(sql.popularity, /AVG\(pct\)/);
  assert.match(sql.showtimeOccupancy, /NULLIF\(capacity, 0\)/);
  for (const mode of ["fixture", "large", "database"]) {
    const script = execFileSync(process.execPath, ["scripts/report-sql.mjs", mode], { encoding: "utf8" });
    for (const statement of Object.values(sql)) {
      assert.ok(script.includes(statement.slice(5).replace(">= ?", ">= @from_utc").replace("< ?", "< @until_utc")));
    }
    assert.doesNotMatch(script, /\b(?:CREATE|DROP|INSERT|DELETE|UPDATE|ALTER)\b/i);
  }
});

test("independent integer-cent fixture arithmetic reconciles movie and category totals and the unequal-capacity mean", () => {
  const price = 20 * 1010 + 49 * 520 + 9999999999 + 101;
  const fees = 20 * 25 + 49 * 80 + 1 + 9;
  const adult = 20 * 1035 + 10000000000 + 110;
  const student = 49 * 600;
  assert.equal(price, 10000045780);
  assert.equal(fees, 4430);
  assert.equal(price + fees, adult + student);
  assert.equal(price + fees, 10000050210);
  assert.equal(20 + 49 + 1 + 2, 22 + 50);
  assert.equal((100 * 20 / 20 + 100 * 50 / 100) / 2, 75);
  assert.equal(contracts.percentage("30.555555555555"), "30.56%");
  assert.equal(contracts.percentage("69.444444444444"), "69.44%");
  assert.equal(contracts.percentage("99.999999999999"), "100.00%");
  const stressCents = BigInt(1000000) * (BigInt(9999999999) + BigInt(2)) + BigInt(1);
  assert.equal(stressCents.toString(), "10000000001000001");
  assert.equal(contracts.usd("100000000010000.01"), "$100,000,000,010,000.01");
});

test("the dashboard action and direct PDF request bind the same bounds and consume unchanged SQL totals", async () => {
  let exported;
  const h = harness({ document: { revenuePdf: report => { exported = report; return pdfModule().revenuePdf(report); } } });
  const result = await h.getReport("revenue", day, day);
  assert.deepEqual(result.data.totals, totals);
  assert.deepEqual(result.data.rows.map(r => [r.id, r.title]), [[2, "Echo"], [1, "Echo"]]);
  const pdf = await h.download();
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.match(pdf.headers.get("cache-control"), /private, no-store/);
  assert.match(pdf.headers.get("content-disposition"), /sinema-revenue-2026-10-25-2026-10-25.pdf/);
  assert.deepEqual(exported, result.data);
  assert.match(table(exported), /\$100,000,502\.10/);
  assert.deepEqual(h.calls, Array(2).fill({ statement: sql.revenue, args: [day + " 00:00:00.000", "2026-10-26 00:00:00.000"] }));
});

test("UTC dates remain stable through Kyiv DST gaps and folds, over-capacity and NULL are visible", async () => {
  const instants = ["2026-10-25T00:00:00Z", "2026-10-25T01:00:00Z", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z"];
  const rows = instants.map((s, i) => ({ showtime_id: i + 1, title: "Кіно", timezone: "Europe/Kyiv", starts_at: new Date(s),
    cinema: "Kyiv", hall: "Main", movie_id: 1, capacity: i ? 0 : 1, sold: i ? 0 : 2, pct: i ? null : "200", overCapacity: i ? 0 : 1 }));
  const r = await harness({ rows }).runReport("occupancy", "2026-03-29", day);
  assert.match(r.rows[0].localStart, /03:00:00/);
  assert.match(r.rows[1].localStart, /03:00:00/);
  assert.notEqual(r.rows[0].localStart, r.rows[1].localStart);
  assert.match(r.rows[2].localStart, /02:30:00/);
  assert.match(r.rows[3].localStart, /04:30:00/);
  assert.match(table(r), /200\.00% · sold exceeds capacity/);
  assert.match(table(r), /Undefined · no active seats/);
});

test("zero-sale categories, no eligible screenings and undefined means have distinct output", async () => {
  for (const screenings of [0, 3]) {
    const zero = { category_id: 1, name: "Child", sold: 0, amount: "0.00", pct: null, totalSold: 0, totalAmount: "0.00", screenings };
    const r = await harness({ rows: [zero] }).runReport("categories", day, day);
    assert.match(table(r), screenings ? /no valid sales/ : /No eligible screenings/);
    assert.match(table(r), /Undefined/);
    const empty = await harness({ rows: [{ ...zero, movie_id: null, totalFees: "0.00", totalPrice: "0.00" }] }).runReport("revenue", day, day);
    assert.deepEqual(empty.rows, []);
    assert.match(table(empty), /Grand total/);
    assert.match((await pdfModule().revenuePdf(empty)).toString("latin1"), /^%PDF-/);
  }
  const pop = await harness({ rows: [{ movie_id: 2, title: "Echo", position: 1, screenings: 1,
    sold: "0", pct: null, undefinedCount: 1, overCount: 0 }] }).runReport("popularity", day, day);
  assert.match(table(pop), /1 without active seats/);
  assert.match(table(pop), /Undefined/);
});

test("long Unicode PDFs wrap within cells, repeat headers, and print the service's exact grand totals once", async () => {
  const pages = [];
  class RecordingDocument extends PDFDocument {
    addPage(...args) { pages.push([]); return super.addPage(...args); }
    text(value, x, y, options = {}) {
      if (options.width) {
        assert.ok(x + options.width <= this.page.width - 35);
        assert.ok(y + this.heightOfString(value, options) < this.page.height - 35);
      }
      pages.at(-1).push(value);
      return super.text(value, x, y, options);
    }
  }
  const rows = Array.from({ length: 85 }, (_, i) => ({ ...totals, id: i + 1, title: ("Кіно після опівночі ").repeat(12) }));
  const bytes = await pdfModule(RecordingDocument).revenuePdf({ kind: "revenue", period, rows,
    totals: { ...totals, amount: "100000000010000.01" }, screenings: 85 });
  const pdf = bytes.toString("latin1");
  assert.match(pdf, /\/FontFile2/);
  assert.ok(pages.length > 3);
  assert.equal(pdf.match(/\/Type \/Page\b/g).length, pages.length);
  for (const page of pages) assert.equal(page.filter(cell => cell === "Movie / ID").length, 1);
  for (const [i] of rows.entries()) assert.equal(pages.flat().filter(cell => cell.endsWith("(#" + (i + 1) + ")")).length, 1);
  assert.equal(pages.flat().filter(cell => cell === "Grand total").length, 1);
  assert.ok(pages.at(-1).includes("$100,000,000,010,000.01"));
});

test("query and PDF failures return sanitized errors and a fresh download can succeed", async () => {
  const h = harness({ fail: true });
  const result = await h.getReport("revenue", day, day);
  assert.equal(result.error.status, 500);
  assert.doesNotMatch(result.error.message, /private driver/);
  let tries = 0;
  const retry = harness({ document: { revenuePdf: report => {
    if (!tries++) throw new Error("private PDF diagnostic");
    return pdfModule().revenuePdf(report);
  } } });
  const failure = await retry.download();
  assert.equal(failure.status, 500);
  assert.doesNotMatch(await failure.text(), /private PDF/);
  assert.equal((await retry.download()).status, 200);
});
