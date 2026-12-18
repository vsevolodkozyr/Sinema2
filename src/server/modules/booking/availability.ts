import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { catalogueTransaction } from "@/server/db/catalogue-transaction";
import { AppError } from "@/server/errors/AppError";
import { liveHold, openForSales, screeningJoins, soldTicket } from "@/server/modules/schedule/availability";
import { requireId, revision, rows } from "@/server/modules/schedule/common";
import type { Seat, SeatMap } from "@/shared/contracts/booking";

// Public reads use one repeatable snapshot. Writers call this under the showtime
// lock in READ COMMITTED, after every competing layout/tariff writer has finished.
export async function seatMap(c: PoolConnection, movieId: number, showtimeId: number): Promise<SeatMap> {
  const [show] = await rows(c, `SELECT st.showtime_id id,ml.movie_id movieId,m.title,c.name cinema,
    h.name hall,h.hall_id hallId,scr.name screen,c.timezone,ml.language_code language,st.starts_at startsAt,
    st.movie_language_id languageId,st.status,(${openForSales}) openNow ${screeningJoins} JOIN movie m USING(movie_id)
    JOIN screen_type scr USING(screen_type_id) WHERE st.showtime_id=? AND ml.movie_id=?`,
    [requireId(showtimeId), requireId(movieId)]);
  if (!show) throw new AppError("NOT_FOUND", "This screening could not be found for this movie.");
  const offers = (await rows(c, `SELECT p.seat_type_id typeId,p.category_id categoryId,tc.name category,
    p.price,p.service_fee fee FROM showtime_price p JOIN ticket_category tc USING(category_id)
    WHERE p.showtime_id=? ORDER BY tc.name,p.seat_type_id`, [showtimeId])).map(r => ({
    typeId: r.typeId, categoryId: r.categoryId, category: r.category, price: r.price, fee: r.fee,
  }));
  const priced = new Set(offers.map(o => o.typeId));
  const records = await rows(c, `SELECT s.seat_id id,s.row_label rowLabel,s.seat_number seatNumber,
    s.seat_type_id typeId,ty.name typeName,s.is_active active,occ.sold,occ.held
    FROM seat s JOIN seat_type ty USING(seat_type_id)
    LEFT JOIN (SELECT t.seat_id,MAX(${soldTicket}) sold,MAX(${liveHold}) held
      FROM booking b JOIN ticket t USING(booking_id) JOIN showtime st USING(showtime_id) WHERE b.showtime_id=?
      AND (${soldTicket} OR (${liveHold})) GROUP BY t.seat_id) occ USING(seat_id)
    WHERE s.hall_id=? ORDER BY s.row_label,s.seat_number`, [showtimeId, show.hallId]);
  const seats = records.map((r): Seat => ({
    id: r.id, row: r.rowLabel, number: r.seatNumber, typeId: r.typeId, type: r.typeName,
    state: !r.active ? "Inactive" : Number(r.sold) ? "Sold" : Number(r.held) ? "Reserved" :
      priced.has(r.typeId) ? "Available" : "Unpriced",
  }));
  return {
    slotRevision: revision([show.hallId, show.languageId, show.startsAt.toISOString()]),
    showtimeId, movieId, title: show.title, cinema: show.cinema, hall: show.hall, screen: show.screen,
    language: show.language, startsAt: show.startsAt.toISOString(), timezone: show.timezone,
    status: show.status, open: Boolean(show.openNow), offers, seats,
  };
}

export function publicSeatMap(movieId: number, showtimeId: number) {
  return catalogueTransaction(c => seatMap(c, movieId, showtimeId));
}

