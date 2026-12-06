import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { db } from "./db";
import { AppError } from "@/server/errors/AppError";

export async function catalogueTransaction<T>(work: (connection: PoolConnection) => Promise<T>, currentReads = false) {
  const connection = await db.getConnection();
  let committing = false;
  try {
    await connection.query(currentReads ? "SET TRANSACTION ISOLATION LEVEL READ COMMITTED" : "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await connection.beginTransaction();
    const result = await work(connection);
    committing = true;
    await connection.commit();
    return result;
  } catch (error) {
    try { await connection.rollback(); } catch { connection.destroy(); }
    if (committing) throw new AppError("SERVICE_UNAVAILABLE", "Could not confirm completion. Reload the catalogue before retrying.");
    const code = error && typeof error === "object" && "code" in error && error.code;
    if (code === "ER_SIGNAL_EXCEPTION" && error && typeof error === "object" && "sqlMessage" in error) {
      switch (error.sqlMessage) {
        case "SHOWTIME_CONFLICT": throw new AppError("SHOWTIME_CONFLICT", "Another screening occupies this hall at that time.");
        case "SHOWTIME_HAS_TICKETS": throw new AppError("RECORD_IN_USE", "This screening has ticket history. Its slot is fixed.");
        case "SHOWTIME_INVALID_REFERENCES":
        case "SHOWTIME_INVALID_TRANSITION": throw new AppError("CONFLICT", "The screening or its parents changed. Reload the schedule.");
      }
    }
    switch (code) {
      case "ER_ROW_IS_REFERENCED_2":
        throw new AppError("RECORD_IN_USE", "This record is still in use.");
      case "ER_NO_REFERENCED_ROW_2":
        throw new AppError("CONFLICT", "A selected option has changed. Refresh the options and try again.");
      case "ER_DUP_ENTRY":
        throw new AppError("ALREADY_EXISTS", "This value already exists.");
      case "ER_LOCK_DEADLOCK":
      case "ER_LOCK_WAIT_TIMEOUT":
        throw new AppError("CONFLICT", "Another change is in progress. Try again.");
      default: throw error;
    }
  } finally { connection.release(); }
}
