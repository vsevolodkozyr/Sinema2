// Each statement takes two UTC DATETIME parameters, from and toExclusive.
const screenings = `eligible AS (
  SELECT s.showtime_id, s.hall_id, s.starts_at, ml.movie_id
  FROM showtime s
  JOIN movie_language ml ON ml.movie_language_id = s.movie_language_id
  WHERE s.starts_at >= ? AND s.starts_at < ?
    AND s.status IN ('Scheduled', 'Completed')
)`;

const sales = `sales AS (
  SELECT e.showtime_id, e.movie_id, t.category_id, t.price, t.service_fee
  FROM eligible e
  JOIN booking b ON b.showtime_id = e.showtime_id AND b.status = 'Paid'
  JOIN ticket t ON t.booking_id = b.booking_id AND t.status IN ('Active', 'Used')
)`;

// Keep the division at high DECIMAL scale even with MySQL's default division precision.
const occupancy = `${screenings}, ${sales},
capacity AS (
  SELECT s.hall_id, COUNT(*) AS seats
  FROM seat s
  JOIN (SELECT DISTINCT hall_id FROM eligible) halls ON halls.hall_id = s.hall_id
  WHERE s.is_active = 1
  GROUP BY s.hall_id
), sold_by_show AS (
  SELECT showtime_id, COUNT(*) AS sold FROM sales GROUP BY showtime_id
), counts AS (
  SELECT e.*, COALESCE(c.seats, 0) AS capacity, COALESCE(s.sold, 0) AS sold
  FROM eligible e
  LEFT JOIN capacity c ON c.hall_id = e.hall_id
  LEFT JOIN sold_by_show s ON s.showtime_id = e.showtime_id
), occupancy AS (
  SELECT counts.*, CAST(100 * sold AS DECIMAL(38,18)) / NULLIF(capacity, 0) AS pct
  FROM counts
)`;

export const revenue = `WITH ${screenings}, ${sales},
movie_sales AS (
  SELECT movie_id, COUNT(*) AS sold, SUM(price) AS price, SUM(service_fee) AS fees,
         SUM(price + service_fee) AS amount
  FROM sales GROUP BY movie_id
), totals AS (
  SELECT COALESCE(SUM(sold), 0) AS totalSold, COALESCE(SUM(price), 0.00) AS totalPrice,
         COALESCE(SUM(fees), 0.00) AS totalFees, COALESCE(SUM(amount), 0.00) AS totalAmount
  FROM movie_sales
)
SELECT ms.*, m.title, totals.*, (SELECT COUNT(*) FROM eligible) AS screenings
FROM totals LEFT JOIN movie_sales ms ON TRUE LEFT JOIN movie m ON m.movie_id = ms.movie_id
ORDER BY ms.amount DESC, ms.movie_id`;

export const showtimeOccupancy = `WITH ${occupancy}
SELECT o.showtime_id, o.movie_id, m.title, c.name AS cinema, h.name AS hall, c.timezone,
       o.starts_at, o.capacity, o.sold, o.pct, o.sold > o.capacity AS overCapacity
FROM occupancy o
JOIN movie m ON m.movie_id = o.movie_id
JOIN hall h ON h.hall_id = o.hall_id
JOIN cinema c ON c.cinema_id = h.cinema_id
ORDER BY o.starts_at, o.showtime_id`;

export const popularity = `WITH ${occupancy},
by_movie AS (
  SELECT movie_id, COUNT(*) AS screenings, SUM(sold) AS sold, AVG(pct) AS pct,
         COUNT(CASE WHEN capacity = 0 THEN 1 END) AS undefinedCount,
         COUNT(CASE WHEN sold > capacity THEN 1 END) AS overCount
  FROM occupancy GROUP BY movie_id
)
SELECT bm.*, m.title, ROW_NUMBER() OVER (ORDER BY bm.sold DESC, bm.pct DESC, bm.movie_id) AS position
FROM by_movie bm JOIN movie m ON m.movie_id = bm.movie_id
ORDER BY position`;

export const categories = `WITH ${screenings}, ${sales},
by_category AS (
  SELECT category_id, COUNT(*) AS sold, SUM(price + service_fee) AS amount
  FROM sales GROUP BY category_id
), totals AS (
  SELECT COALESCE(SUM(sold), 0) AS totalSold, COALESCE(SUM(amount), 0.00) AS totalAmount
  FROM by_category
)
SELECT c.category_id, c.name, COALESCE(b.sold, 0) AS sold, COALESCE(b.amount, 0.00) AS amount,
       CAST(100 * COALESCE(b.sold, 0) AS DECIMAL(38,18)) / NULLIF(totals.totalSold, 0) AS pct,
       totals.*, (SELECT COUNT(*) FROM eligible) AS screenings
FROM totals LEFT JOIN ticket_category c ON TRUE LEFT JOIN by_category b ON b.category_id = c.category_id
ORDER BY sold DESC, c.category_id`;
