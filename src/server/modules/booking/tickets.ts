import "server-only";
import type { PoolConnection, ResultSetHeader } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { requireAdmin, requireSession } from "@/server/modules/auth";
import { screeningJoins } from "@/server/modules/schedule/availability";
import { lockIds, requireId, rows } from "@/server/modules/schedule/common";
import { ownerId } from "./validation";
import { effectiveBookingStatus } from "./expiry.mjs";

export interface TicketDetail {
  id: number;
  bookingId: number;
  title: string;
  cinema: string;
  hall: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  row: string;
  seat: number;
  category: string;
  price: string;
  fee: string;
  status: string;
  bookingStatus: string;
  screeningStatus: string;
  reason: string | null;
  code: string | null;
}

function exactCode(value: unknown) {
  if (typeof value !== "string" || value.length !== 64 || !/^[0-9a-f]+$/.test(value))
    throw new AppError("VALIDATION_ERROR", "Enter the complete 64-character ticket code.");
  return value;
}

async function detail(c: PoolConnection, predicate: string, values: (number | string)[]): Promise<TicketDetail> {
  const [r] = await rows(c, `SELECT t.ticket_id id,b.booking_id bookingId,${effectiveBookingStatus} bookingStatus,
    t.status,t.ticket_code code,t.issued_at issuedAt,st.status screeningStatus,
    m.title,c.name cinema,h.name hall,c.timezone,st.starts_at startsAt,
    DATE_ADD(st.starts_at,INTERVAL m.duration_minutes MINUTE) endsAt,UTC_TIMESTAMP(3) dbNow,
    s.row_label rowLabel,s.seat_number seat,tc.name category,t.price,t.service_fee fee
    ${screeningJoins} JOIN movie m USING(movie_id) JOIN booking b USING(showtime_id)
    JOIN ticket t USING(booking_id) JOIN seat s ON s.seat_id=t.seat_id
    JOIN ticket_category tc USING(category_id) WHERE ${predicate}`, values);
  if (!r) throw new AppError("NOT_FOUND", "This ticket could not be found.");
  let reason: string | null = null;
  if (r.status === "Used") reason = "This ticket has already been used.";
  else if (r.status === "Cancelled" || r.screeningStatus === "Cancelled") reason = "This ticket or screening was cancelled.";
  else if (r.bookingStatus === "Expired") reason = "This reservation expired.";
  else if (r.bookingStatus !== "Paid" || r.status !== "Active" || !r.issuedAt || !r.code) reason = "This ticket has not been issued for entry.";
  else if (r.screeningStatus !== "Scheduled" || r.dbNow >= r.endsAt) reason = "Admission has closed for this screening.";
  return {
    id:r.id, bookingId:r.bookingId, title:r.title, cinema:r.cinema, hall:r.hall, timezone:r.timezone,
    startsAt:r.startsAt.toISOString(), endsAt:r.endsAt.toISOString(), row:r.rowLabel, seat:r.seat,
    category:r.category, price:r.price, fee:r.fee, status:r.status, bookingStatus:r.bookingStatus,
    screeningStatus:r.screeningStatus, reason, code:reason ? null : r.code,
  };
}

export async function viewTicket(id: number) {
  const { user } = await requireSession();
  requireId(id);
  if (user.role === "admin") {
    const ticket = await catalogueTransaction(c => detail(c, "t.ticket_id=?", [id]));
    return { ...ticket, staff:true };
  }
  if (user.role !== "client") throw new AppError("FORBIDDEN", "A customer or administrator account is required.");
  const ticket = await catalogueTransaction(c => detail(c, "t.ticket_id=? AND b.user_id=?", [id, ownerId(user.id)]));
  return { ...ticket, staff:false };
}

export async function verifyTicket(input: string) {
  await requireAdmin();
  const code = exactCode(input);
  return catalogueTransaction(c => detail(c, "t.ticket_code=?", [code]));
}

export async function admitTicket(input: string) {
  await requireAdmin();
  const code = exactCode(input);
  return catalogueTransaction(async c => {
    const [target] = await rows(c, `SELECT b.showtime_id,b.booking_id,t.ticket_id FROM ticket t
      JOIN booking b USING(booking_id) WHERE t.ticket_code=?`, [code]);
    if (!target) throw new AppError("NOT_FOUND", "This ticket could not be found.");
    await lockIds(c, "showtime", [target.showtime_id]);
    await rows(c, "SELECT booking_id FROM booking WHERE booking_id=? AND showtime_id=? FOR UPDATE", [target.booking_id,target.showtime_id]);
    await rows(c, "SELECT ticket_id FROM ticket WHERE ticket_id=? AND booking_id=? FOR UPDATE", [target.ticket_id,target.booking_id]);
    const ticket = await detail(c, "t.ticket_code=? AND b.showtime_id=? AND b.booking_id=?", [code,target.showtime_id,target.booking_id]);
    if (ticket.reason) throw new AppError("INVALID_BOOKING_STATE", ticket.reason);
    const [updated] = await c.execute<ResultSetHeader>(`UPDATE ticket SET status='Used',used_at=UTC_TIMESTAMP(3)
      WHERE ticket_id=? AND ticket_code=? AND status='Active' AND UTC_TIMESTAMP(3)<?`, [ticket.id,code,new Date(ticket.endsAt)]);
    if (updated.affectedRows !== 1) throw new AppError("CONFLICT", "Admission closed or the ticket changed. Verify it again.");
    return { ...ticket, status:"Used", code:null, reason:"This ticket has already been used." };
  }, true);
}
