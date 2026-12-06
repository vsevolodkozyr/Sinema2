import "server-only";
import nodemailer from "nodemailer";
import type { Confirmation, Reservation } from "@/shared/contracts/booking";
import { localTime } from "@/shared/screening-time";
import { ticketTotals } from "@/shared/ticket-price";

export async function sendConfirmation(b: Reservation): Promise<Confirmation> {
  try {
    if (b.status !== "Paid" || !/^[^\s@,;<>:"\\]+@[^\s@,;<>:"\\]+\.[^\s@,;<>:"\\]+$/.test(b.contactEmail))
      return {state:"failed"};
    const text = [
      `Sinema · Booking #${b.id} · ${b.status}`, b.title, b.cinema + " · " + b.hall,
      localTime(b.startsAt,b.timezone).slice(0,16).replace("T"," ") + " · " + b.timezone,
      ...b.tickets.map(t => `Row ${t.row}, seat ${t.number} · ${t.category} · ${t.status} · $${t.price} + $${t.fee} fee`),
      `Total $${ticketTotals(b.tickets).total}`, "Sign in to your Sinema account to open your tickets.",
    ].join("\n");
    const mode = process.env.BOOKING_MAIL_MODE ?? "preview";
    const message = { to:{name:"",address:b.contactEmail}, from:process.env.BOOKING_MAIL_FROM || "Sinema <tickets@example.invalid>",
      subject:`Sinema purchase confirmation #${b.id}`, text };
    if (mode === "preview") {
      const info = await nodemailer.createTransport({jsonTransport:true}).sendMail(message);
      return {state:"preview", text:JSON.parse(info.message.toString()).text};
    }
    const host = process.env.BOOKING_SMTP_HOST;
    const port = Number(process.env.BOOKING_SMTP_PORT || 587);
    if (mode !== "smtp" || !host || !process.env.BOOKING_MAIL_FROM || !Number.isInteger(port) || port < 1 || port > 65535)
      return {state:"failed"};
    const transport = nodemailer.createTransport({host, port, secure:port === 465, requireTLS:true,
      connectionTimeout:5000, greetingTimeout:5000, socketTimeout:10000,
      auth:process.env.BOOKING_SMTP_USER ? {user:process.env.BOOKING_SMTP_USER, pass:process.env.BOOKING_SMTP_PASSWORD} : undefined});
    const result = await transport.sendMail(message);
    return {state:result.accepted.length === 1 ? "accepted" : "failed"};
  } catch { return {state:"failed"}; }
}
