import "server-only";
import QRCode from "qrcode";
import PDFDocument from "pdfkit";
import { join } from "node:path";
import { AppError } from "@/server/errors/AppError";
import { localTime } from "@/shared/screening-time";
import { ticketTotals } from "@/shared/ticket-price";
import type { TicketDetail } from "./tickets";

export async function ticketQr(ticket: TicketDetail) {
  if (ticket.reason || !ticket.code) throw new AppError("INVALID_BOOKING_STATE", ticket.reason ?? "No admission code is available.");
  return QRCode.toBuffer(ticket.code, { type:"png", width:320, margin:4, errorCorrectionLevel:"M" });
}

export async function ticketPdf(ticket: TicketDetail) {
  const qr = await ticketQr(ticket);
  const font = join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf", "DejaVuSans.ttf");
  const doc = new PDFDocument({ size:"A4", margin:48, font, info:{Title:`Sinema ticket · Booking #${ticket.bookingId}`} });
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve,reject) => {
    doc.on("data", chunk => chunks.push(chunk));
    doc.once("error", reject);
    doc.once("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.fillColor("#343434").fontSize(13).text(`SINEMA   /   ADMISSION     ·     Booking #${ticket.bookingId}`);
  doc.moveDown().fillColor("#111111").fontSize(22).text(ticket.title);
  doc.moveDown(0.5).fontSize(13).text(ticket.cinema + " · " + ticket.hall);
  doc.text(localTime(ticket.startsAt, ticket.timezone).slice(0,16).replace("T"," ") + " · " + ticket.timezone);
  doc.moveDown().fontSize(16).text(`Row ${ticket.row}   /   Seat ${ticket.seat}`);
  doc.fontSize(12).text(ticket.category);
  doc.moveDown().text(`Ticket $${ticket.price}    Service fee $${ticket.fee}    Total $${ticketTotals([ticket]).total}`);
  doc.moveDown().image(qr, {width:160});
  doc.fontSize(9).text(ticket.code!);
  doc.end();
  return completed;
}
