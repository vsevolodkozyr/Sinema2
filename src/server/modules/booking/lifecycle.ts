import "server-only";
import { randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AppError } from "@/server/errors/AppError";
import { liveHold, openForSales, screeningJoins, soldTicket } from "@/server/modules/schedule/availability";
import { deadlineSql, reservationMinutes } from "./expiry.mjs";
import { rows } from "@/server/modules/schedule/common";
import type { Reservation } from "@/shared/contracts/booking";

export async function reservation(c: PoolConnection, owner: number, id: number): Promise<Reservation> {
  const [b] = await rows(c, `SELECT b.booking_id id,b.status,b.contact_email contactEmail,b.created_at createdAt,
    st.showtime_id showtimeId,m.movie_id movieId,m.title,h.name hall,c.name cinema,c.timezone,st.starts_at startsAt,
    CAST(${deadlineSql} AS DATETIME(3)) deadline,UTC_TIMESTAMP(3) serverNow
    ${screeningJoins} JOIN movie m USING(movie_id) JOIN booking b USING(showtime_id)
    WHERE b.booking_id=? AND b.user_id=?`, [id, owner]);
  if (!b) throw new AppError("NOT_FOUND", "This booking could not be found.");
  const tickets = await rows(c, `SELECT t.ticket_id id,t.price,t.service_fee fee,t.status,t.ticket_code code,
    t.issued_at issuedAt,tc.name category,ty.name typeName,s.row_label rowLabel,s.seat_number seatNumber
    FROM ticket t JOIN ticket_category tc USING(category_id) JOIN seat s USING(seat_id)
    JOIN seat_type ty USING(seat_type_id) WHERE t.booking_id=? ORDER BY s.row_label,s.seat_number`, [id]);
  if (!tickets.length || (b.status === "Paid" && tickets.some(t =>
    !["Active", "Used", "Cancelled"].includes(t.status) || !t.issuedAt || !t.code))) inconsistent();
  return {
    id, status: b.status, contactEmail: b.contactEmail, createdAt: b.createdAt.toISOString(),
    showtimeId: b.showtimeId, movieId: b.movieId, title: b.title, hall: b.hall, cinema: b.cinema,
    timezone: b.timezone, startsAt: b.startsAt.toISOString(), deadline: b.deadline.toISOString(),
    serverNow: b.serverNow.toISOString(), tickets: tickets.map(t => ({
      id: t.id, row: t.rowLabel, number: t.seatNumber, type: t.typeName, category: t.category,
      price: t.price, fee: t.fee, status: t.status, code: t.code, issuedAt: t.issuedAt?.toISOString() ?? null,
    })),
  };
}

function inconsistent(): never {
  throw new AppError("INVALID_BOOKING_STATE", "This reservation has an inconsistent ticket set. Contact the cinema.");
}
async function issueTicket(c: PoolConnection, bookingId: number, ticketId: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [saved] = await c.execute<ResultSetHeader>(`UPDATE ticket SET status='Active',
        ticket_code=?,issued_at=UTC_TIMESTAMP(3) WHERE booking_id=? AND ticket_id=? AND status='Reserved'`,
        [randomBytes(32).toString("hex"), bookingId, ticketId]);
      if (saved.affectedRows !== 1) inconsistent();
      return;
    } catch (error) {
      // Only the code unique key can collide in this update.
      if (!(error && typeof error === "object" && "code" in error && error.code === "ER_DUP_ENTRY")) throw error;
    }
  }
  throw new AppError("SERVICE_UNAVAILABLE", "Ticket issuance could not finish. Check your booking before retrying.");
}

export async function transitionPending(c: PoolConnection, owner: number, b: Reservation, operation: "pay" | "cancel") {
  if (b.status === "Expired") throw new AppError("BOOKING_EXPIRED", "Your reservation expired. Choose seats again.");
  if (operation === "pay" && b.status === "Paid") return;
  if (operation === "cancel" && b.status === "Cancelled") return;
  if (b.status !== "Pending") throw new AppError("INVALID_BOOKING_STATE", `This booking is already ${b.status.toLowerCase()}.`);
  const [tickets] = await c.execute<RowDataPacket[]>(
    "SELECT ticket_id,status FROM ticket WHERE booking_id=? ORDER BY ticket_id FOR UPDATE", [b.id]);
  if (!tickets.length || tickets.some(t => t.status !== "Reserved")) inconsistent();

  if (operation === "cancel") {
    const [changed] = await c.execute<ResultSetHeader>(`UPDATE booking b JOIN showtime st USING(showtime_id)
      SET b.status='Cancelled' WHERE b.booking_id=? AND b.user_id=? AND b.status='Pending'
      AND ${deadlineSql}>UTC_TIMESTAMP(3)`, [b.id, owner]);
    if (!changed.affectedRows) throw new AppError("BOOKING_EXPIRED", "Your reservation expired.");
    const [cancelled] = await c.execute<ResultSetHeader>(`UPDATE ticket SET status='Cancelled',
      deactivated_at=UTC_TIMESTAMP(3) WHERE booking_id=? AND status='Reserved'`, [b.id]);
    if (cancelled.affectedRows !== tickets.length) inconsistent();
    return;
  }

  // Check eligibility at the decision point, after all waits. Plain current reads
  // under the screening lock avoid taking upstream cinema/hall locks out of order.
  const [eligible] = await rows(c, `SELECT (${openForSales} AND NOT EXISTS (
      SELECT 1 FROM ticket t JOIN seat s USING(seat_id) WHERE t.booking_id=b.booking_id
        AND (s.is_active=0 OR s.hall_id<>st.hall_id))) eligible,
    ${deadlineSql}<=UTC_TIMESTAMP(3) expired,
    EXISTS (SELECT 1 FROM ticket own JOIN ticket t ON t.seat_id=own.seat_id
      JOIN booking b ON b.booking_id=t.booking_id WHERE own.booking_id=?
      AND b.booking_id<>own.booking_id AND b.showtime_id=st.showtime_id
      AND (${soldTicket} OR (${liveHold}))) competingClaim
    ${screeningJoins} JOIN booking b USING(showtime_id)
    WHERE st.showtime_id=? AND b.booking_id=?`, [b.id, b.showtimeId, b.id]);
  if (eligible?.expired) throw new AppError("BOOKING_EXPIRED", "Your reservation expired.");
  if (!eligible?.eligible) throw new AppError("SHOWTIME_UNAVAILABLE", "This screening or seat is no longer available.");
  if (eligible.competingClaim) throw new AppError("SEAT_UNAVAILABLE", "A reserved seat has a conflicting booking. Contact the cinema or cancel this reservation.");
  // Both supplied triggers require the booking transition before ticket issuance.
  const [paid] = await c.execute<ResultSetHeader>(`UPDATE booking SET status='Paid'
    WHERE booking_id=? AND user_id=? AND status='Pending' AND created_at + INTERVAL ${reservationMinutes} MINUTE>UTC_TIMESTAMP(3)
    AND ? > UTC_TIMESTAMP(3)`, [b.id, owner, new Date(b.startsAt)]);
  if (paid.affectedRows !== 1) throw new AppError("BOOKING_EXPIRED", "Your reservation expired.");
  for (const ticket of tickets) await issueTicket(c, b.id, ticket.ticket_id);
}

