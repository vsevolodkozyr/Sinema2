import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { db } from "@/server/db/db";
import { requireAdmin } from "@/server/modules/auth";
import { AppError } from "@/server/errors/AppError";
import type { Report, RevenueReport } from "@/shared/contracts/reports";
import * as sql from "./queries.mjs";

function calendarDate(value: unknown): string {
  if (typeof value === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + "T00:00:00Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
  }
  throw new AppError("VALIDATION_ERROR", "Enter a valid start and end date.");
}

export function reportBounds(fromInput: unknown, toInput: unknown) {
  const from = calendarDate(fromInput);
  const to = calendarDate(toInput);
  if (from > to) throw new AppError("VALIDATION_ERROR", "The end date must be on or after the start date.");
  if (to === "9999-12-31") throw new AppError("VALIDATION_ERROR", "Choose an end date before 9999-12-31.");
  const end = new Date(to + "T00:00:00Z");
  end.setUTCDate(end.getUTCDate() + 1);
  return { period: { from, to }, args: [from + " 00:00:00.000", end.toISOString().slice(0, 10) + " 00:00:00.000"] };
}

async function query(statement: string, args: string[]) {
  const [rows] = await db.execute<RowDataPacket[]>(statement, args);
  return rows;
}

export function runReport(kind: "revenue", from: unknown, to: unknown): Promise<RevenueReport>;
export function runReport(kind: unknown, from: unknown, to: unknown): Promise<Report>;
export async function runReport(kind: unknown, from: unknown, to: unknown): Promise<Report> {
  await requireAdmin();
  const { period, args } = reportBounds(from, to);
  switch (kind) {
    case "revenue": {
      const rows = await query(sql.revenue, args);
      const [summary] = rows;
      return { kind, period, screenings: Number(summary.screenings),
        totals: { sold: Number(summary.totalSold), price: summary.totalPrice,
          fees: summary.totalFees, amount: summary.totalAmount },
        rows: rows.filter(r => r.movie_id !== null).map(r => ({
          id: r.movie_id, title: r.title, sold: Number(r.sold), price: r.price, fees: r.fees, amount: r.amount,
        })) };
    }
    case "occupancy": {
      const rows = await query(sql.showtimeOccupancy, args);
      const formats = new Map<string, Intl.DateTimeFormat>();
      function localStart(date: Date, zone: string) {
        let fmt = formats.get(zone);
        if (!fmt) {
          fmt = new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "medium", timeStyle: "long", hourCycle: "h23" });
          formats.set(zone, fmt);
        }
        return fmt.format(date);
      }
      return { kind, period, rows: rows.map(r => ({
        id: r.showtime_id, movieId: r.movie_id, title: r.title, cinema: r.cinema, hall: r.hall,
        localStart: localStart(r.starts_at, r.timezone),
        timezone: r.timezone, capacity: Number(r.capacity), sold: Number(r.sold),
        pct: r.pct, overCapacity: Boolean(r.overCapacity),
      })) };
    }
    case "popularity": {
      const rows = await query(sql.popularity, args);
      return { kind, period, rows: rows.map(r => ({
        id: r.movie_id, title: r.title, position: Number(r.position), screenings: Number(r.screenings),
        sold: Number(r.sold), pct: r.pct, undefinedCount: Number(r.undefinedCount), overCount: Number(r.overCount),
      })) };
    }
    case "categories": {
      const rows = await query(sql.categories, args);
      const [summary] = rows;
      return { kind, period, screenings: Number(summary.screenings), totalSold: Number(summary.totalSold),
        totalAmount: summary.totalAmount, rows: rows.filter(r => r.category_id !== null).map(r => ({
          id: r.category_id, name: r.name, sold: Number(r.sold), amount: r.amount, pct: r.pct,
        })) };
    }
    default: throw new AppError("VALIDATION_ERROR", "Choose a listed report.");
  }
}
