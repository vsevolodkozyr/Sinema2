import mysql from "mysql2/promise";
import { deadlineSql, expireDue } from "../src/server/modules/booking/expiry.mjs";

// One pass for an owner-managed scheduler. Nothing starts this at app boot.
async function sweep() {
  if (!process.env.DATABASE_URL) throw new Error("Missing database configuration");
  const connection = await mysql.createConnection({
    uri: process.env.DATABASE_URL, timezone: "Z",
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  });
  let count = 0;
  let after = 0;
  try {
    await connection.query("SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED");
    for (;;) {
      const [shows] = await connection.execute(`SELECT DISTINCT b.showtime_id FROM booking b JOIN showtime st USING(showtime_id)
        WHERE b.status='Pending' AND b.showtime_id>? AND ${deadlineSql}<=UTC_TIMESTAMP(3)
        ORDER BY b.showtime_id LIMIT 50`, [after]);
      if (!shows.length) break;
      for (const { showtime_id: id } of shows) {
        after = id;
        await connection.beginTransaction();
        try {
          const [locked] = await connection.execute("SELECT showtime_id FROM showtime WHERE showtime_id=? FOR UPDATE SKIP LOCKED", [id]);
          const expired = locked.length ? await expireDue(connection, id) : 0;
          await connection.commit();
          count += expired;
        } catch (error) {
          await connection.rollback();
          throw error;
        }
      }
    }
    console.log(`Expired ${count} reservations.`);
  } finally { await connection.end(); }
}

sweep().catch(() => {
  console.error("Expiry sweep could not finish. Check database configuration and rerun to process remaining holds.");
  process.exitCode = 1;
});

