// Shared with the owner-run cleanup command, which runs outside Next.js.
export const reservationMinutes = 10;
export const deadlineSql = `LEAST(st.starts_at,b.created_at + INTERVAL ${reservationMinutes} MINUTE)`;
export const effectiveBookingStatus = `CASE WHEN b.status='Pending' AND ${deadlineSql}<=UTC_TIMESTAMP(3)
  THEN 'Expired' ELSE b.status END`;

/** Caller holds the showtime lock on this READ COMMITTED connection.
 * @param {import("mysql2/promise").PoolConnection | import("mysql2/promise").Connection} connection
 * @param {number} showtimeId
 */
export async function expireDue(connection, showtimeId) {
  const [records] = await connection.execute(`SELECT b.booking_id FROM booking b JOIN showtime st USING(showtime_id)
    WHERE b.showtime_id=? AND b.status='Pending' AND ${deadlineSql}<=UTC_TIMESTAMP(3)
    ORDER BY b.booking_id FOR UPDATE OF b`, [showtimeId]);
  const due = /** @type {import("mysql2/promise").RowDataPacket[]} */ (records);
  if (!due.length) return 0;
  const ids = due.map(b => b.booking_id);
  await connection.query("UPDATE booking SET status='Expired' WHERE booking_id IN (?) AND status='Pending'", [ids]);
  await connection.query(`UPDATE ticket SET status='Cancelled',deactivated_at=UTC_TIMESTAMP(3)
    WHERE booking_id IN (?) AND status='Reserved'`, [ids]);
  return ids.length;
}

