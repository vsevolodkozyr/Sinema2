import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { reservationMinutes } from "../booking/expiry.mjs";

// Caller holds the affected hall and showtime locks.
export async function cancelFuture(c: PoolConnection, shows: { showtime_id: number }[], cutoff?: Date) {
  if (!shows.length) return 0;
  // Read the clock after waiting for the showtime locks.
  const [eligible] = await c.query<RowDataPacket[]>(
    `SELECT showtime_id FROM showtime
    WHERE showtime_id IN (?) AND status='Scheduled' AND starts_at > ${cutoff ? "?" : "UTC_TIMESTAMP(3)"} FOR UPDATE`,
    cutoff ? [shows.map((s) => s.showtime_id), cutoff] : [shows.map((s) => s.showtime_id)],
  );
  const ids = eligible.map((s) => s.showtime_id);
  if (!ids.length) return 0;
  await c.query("UPDATE showtime SET status='Cancelled' WHERE showtime_id IN (?)", [ids]);
  const [bookings] = await c.query<RowDataPacket[]>(
    "SELECT booking_id FROM booking WHERE showtime_id IN (?) ORDER BY booking_id FOR UPDATE",
    [ids],
  );
  if (!bookings.length) return ids.length;
  const bookingIds = bookings.map((b) => b.booking_id);
  // Eligible shows were still in the future at the cancellation cutoff.
  await c.query(`UPDATE booking SET status=CASE WHEN created_at + INTERVAL ${reservationMinutes} MINUTE
    <=COALESCE(?,UTC_TIMESTAMP(3)) THEN 'Expired' ELSE 'Cancelled' END
    WHERE booking_id IN (?) AND status='Pending'`, [cutoff ?? null, bookingIds]);
  await c.query(
    `UPDATE ticket SET status='Cancelled', deactivated_at=UTC_TIMESTAMP(3)
    WHERE booking_id IN (?) AND status IN ('Reserved','Active','Used')`,
    [bookingIds],
  );
  return ids.length;
}
