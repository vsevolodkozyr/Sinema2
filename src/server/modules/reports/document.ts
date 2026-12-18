import "server-only";
import PDFDocument from "pdfkit";
import { join } from "node:path";
import { usd, type RevenueReport, type RevenueTotals } from "@/shared/contracts/reports";

export async function revenuePdf(report: RevenueReport) {
  const font = join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf", "DejaVuSans.ttf");
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, font,
    info: { Title: "Sinema · Box-office revenue" } });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk));
    doc.once("error", reject);
    doc.once("end", () => resolve(Buffer.concat(chunks)));
  });
  const left = 36;
  const width = doc.page.width - 2 * left;
  const widths = [width - 483, 69, 138, 138, 138];
  const bottom = doc.page.height - 42;
  const generated = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  let page = 0;
  let y = 0;

  function cells(values: string[], draw: boolean) {
    let x = left;
    let height = 0;
    values.forEach((value, i) => {
      const options = { width: widths[i] - 12, align: i === 0 ? "left" as const : "right" as const };
      height = Math.max(height, doc.heightOfString(value, options));
      if (draw) doc.text(value, x + 6, y + 5, options);
      x += widths[i];
    });
    return height + 12;
  }
  function header() {
    if (page) doc.addPage();
    page++;
    doc.fontSize(10).fillColor("#444444").text("SINEMA   /   BOX OFFICE", left, 30);
    doc.text("Page " + page, left + width - 80, 30, { width: 80, align: "right" });
    doc.fontSize(21).fillColor("#171717").text("Box-office revenue", left, 50);
    doc.fontSize(10).text(`${report.period.from} through ${report.period.to} · UTC screening dates`, left, 83);
    doc.fontSize(9).text("Generated " + generated + "    ·    All amounts in USD", left, 100);
    y = 124;
    doc.rect(left, y, width, 24).fill("#e8e8e8");
    doc.fillColor("#111111").fontSize(9);
    y += cells(["Movie / ID", "Sold", "Ticket prices", "Service fees", "Revenue"], true);
  }
  function row(label: string, totals: RevenueTotals, grand = false) {
    const values = [label, String(totals.sold), usd(totals.price), usd(totals.fees), usd(totals.amount)];
    doc.fontSize(9);
    const height = cells(values, false);
    if (y + height > bottom) header();
    if (grand) doc.rect(left, y, width, height).fill("#e8e8e8");
    doc.fillColor("#111111");
    y += cells(values, true);
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.4).strokeColor("#bbbbbb").stroke();
  }
  header();
  if (!report.rows.length) {
    doc.text(report.screenings ? "Eligible screenings had no valid sales." : "No eligible screenings in this period.", left + 6, y + 8);
    y += 30;
  }
  for (const movie of report.rows) row(movie.title.replace(/\s+/gu, " ").trim() + "  (#" + movie.id + ")", movie);
  row("Grand total", report.totals, true);
  doc.end();
  return complete;
}
