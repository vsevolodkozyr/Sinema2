// Shared by the public catalogue and the administrator's schedule.
import { reservationMinutes } from "../booking/expiry.mjs";
export const liveHold = `t.status='Reserved' AND b.status='Pending'
      AND b.created_at>UTC_TIMESTAMP(3)-INTERVAL ${reservationMinutes} MINUTE
      AND st.starts_at>UTC_TIMESTAMP(3)`;
export const soldTicket = "t.status IN ('Active','Used')";
export const openForSales = `st.status='Scheduled' AND st.starts_at>UTC_TIMESTAMP(3)
  AND ml.is_active=1 AND h.is_active=1 AND c.is_active=1`;

export function seatIsFree(showtimeId: "st.id" | "st.showtime_id") {
  return `NOT EXISTS (SELECT 1 FROM booking b JOIN ticket t USING(booking_id)
    WHERE b.showtime_id=${showtimeId} AND t.seat_id=s.seat_id
    AND (${soldTicket} OR (${liveHold})))`;
}

export const screeningJoins = `FROM showtime st JOIN movie_language ml USING(movie_language_id)
  JOIN hall h USING(hall_id) JOIN cinema c USING(cinema_id)`;

export const bookableMovie = `EXISTS (SELECT 1 ${screeningJoins}
  WHERE ml.movie_id=m.movie_id AND ${openForSales}
  AND EXISTS (SELECT 1 FROM seat s JOIN showtime_price p ON p.seat_type_id=s.seat_type_id
    WHERE s.hall_id=h.hall_id AND s.is_active=1 AND p.showtime_id=st.showtime_id
    AND ${seatIsFree("st.showtime_id")}))`;
