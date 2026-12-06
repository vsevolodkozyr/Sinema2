import "server-only";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { localTime } from "@/shared/screening-time";
import { requireAdmin, requireClient } from "@/server/modules/auth";
import { screeningJoins } from "@/server/modules/schedule/availability";
import { requireId, rows } from "@/server/modules/schedule/common";
import { effectiveBookingStatus } from "./expiry.mjs";
import { ownerId } from "./validation";
import { reservation } from "./lifecycle";

export interface BookingSummary {
  id: number;
  title: string;
  cinema: string;
  hall: string;
  startsAt: string;
  timezone: string;
  contactEmail: string;
  status: string;
  visit: string;
  tickets: number;
  total: string;
}

function cursor(before: unknown) {
  if (typeof before !== "string" || !/^[1-9]\d{0,9}$/.test(before))
    throw new AppError("VALIDATION_ERROR", "Invalid history page.");
  return requireId(Number(before));
}

async function summaries(where: string, values: (number | string)[], before?: string) {
  if (before !== undefined) {
    where += " AND b.booking_id<?";
    values.push(cursor(before));
  }
  return catalogueTransaction(async c => {
    const found = await rows(c, `SELECT b.booking_id id, b.contact_email contactEmail,
      ${effectiveBookingStatus} status,
      CASE WHEN st.status='Cancelled' THEN 'Screening cancelled'
           WHEN st.status='Completed' OR DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE)<=UTC_TIMESTAMP(3) THEN 'Completed'
           ELSE 'Scheduled' END visit,
      m.title,c.name cinema,h.name hall,c.timezone,st.starts_at startsAt,
      COUNT(t.ticket_id) tickets,COALESCE(SUM(t.price+t.service_fee),0.00) total
      ${screeningJoins} JOIN movie m USING(movie_id) JOIN booking b USING(showtime_id)
      LEFT JOIN ticket t USING(booking_id) WHERE ${where}
      GROUP BY b.booking_id,st.showtime_id,m.movie_id,c.cinema_id,h.hall_id
      ORDER BY b.booking_id DESC LIMIT 21`, values);
    const items: BookingSummary[] = found.slice(0,20).map(r => ({
      id:r.id, title:r.title, cinema:r.cinema, hall:r.hall, startsAt:r.startsAt.toISOString(),
      timezone:r.timezone, contactEmail:r.contactEmail, status:r.status, visit:r.visit,
      tickets:Number(r.tickets), total:r.total,
    }));
    return { items, next: found.length > 20 ? items[19].id : null };
  });
}
export async function accountHistory(before?: string) {
  const { user } = await requireClient();
  const history = await summaries("b.user_id=?", [ownerId(user.id)], before);
  return { ...history, profile:{name:user.name, username:user.username, email:user.email} };
}
export async function ticketHistory(before?: string) {
  const { user } = await requireClient();
  const values = [ownerId(user.id)];
  if (before !== undefined) values.push(cursor(before));
  return catalogueTransaction(async c => {
    const found = await rows(c, `SELECT t.ticket_id id, b.booking_id bookingId,t.status,
      ${effectiveBookingStatus} bookingStatus,
      st.status screeningStatus,m.title,c.name cinema,h.name hall,c.timezone,st.starts_at startsAt,
      s.row_label rowLabel,s.seat_number seat,t.price,t.service_fee fee
      ${screeningJoins} JOIN movie m USING(movie_id) JOIN booking b USING(showtime_id)
      JOIN ticket t USING(booking_id) JOIN seat s ON s.seat_id=t.seat_id
      WHERE b.user_id=? ${before !== undefined ? "AND t.ticket_id<?" : ""}
      ORDER BY t.ticket_id DESC LIMIT 21`, values);
    const items = found.slice(0,20).map(r => ({
      id:Number(r.id), bookingId:Number(r.bookingId), title:String(r.title), cinema:String(r.cinema),
      hall:String(r.hall), time:localTime(r.startsAt.toISOString(),r.timezone).slice(0,16).replace("T"," "),
      timezone:String(r.timezone), row:String(r.rowLabel), seat:Number(r.seat),
      status:String(r.status), bookingStatus:String(r.bookingStatus), screeningStatus:String(r.screeningStatus),
      price:String(r.price), fee:String(r.fee),
    }));
    return { items, next:found.length > 20 ? items[19].id : null };
  });
}
export async function searchBookings(term: string, before?: string) {
  await requireAdmin();
  const q = typeof term === "string" ? term.trim() : "";
  if (!q || q.length > 254) throw new AppError("VALIDATION_ERROR", "Enter a booking number or contact email (up to 254 characters).");
  if (/^\d+$/.test(q)) return summaries("b.booking_id=?", [requireId(Number(q))], before);
  return summaries("b.contact_email LIKE ? ESCAPE '!'", ["%" + q.replace(/[!%_]/g, "!$&") + "%"], before);
}

export async function staffBooking(id: number) {
  await requireAdmin();
  return catalogueTransaction(async c => {
    const [b] = await rows(c, "SELECT user_id FROM booking WHERE booking_id=?", [requireId(id)]);
    if (!b) throw new AppError("NOT_FOUND", "This booking could not be found.");
    const saved = await reservation(c, b.user_id, id);
    if (saved.status === "Pending" && saved.deadline <= saved.serverNow) saved.status = "Expired";
    return saved;
  });
}
