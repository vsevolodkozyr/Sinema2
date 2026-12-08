digits(n) AS (
  SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
  UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
), hundreds(n) AS (
  SELECT a.n + 10 * b.n FROM digits a CROSS JOIN digits b
), million(n) AS (
  SELECT 1 + a.n + 100*b.n + 10000*c.n FROM hundreds a CROSS JOIN hundreds b CROSS JOIN hundreds c
), movie(movie_id, title) AS (SELECT 1, 'Decimal stress case'),
movie_language(movie_language_id, movie_id) AS (SELECT 1, 1),
cinema(cinema_id, name, timezone) AS (SELECT 1, 'Test', 'UTC'),
hall(hall_id, cinema_id, name) AS (SELECT 1, 1, 'Test'),
seat(seat_id, hall_id, is_active) AS (SELECT n, 1, 1 FROM million),
showtime(showtime_id, movie_language_id, hall_id, starts_at, status) AS (
  SELECT 1, 1, 1, CAST('2026-10-25 00:00:00' AS DATETIME), 'Completed'
), booking(booking_id, showtime_id, status) AS (SELECT 1, 1, 'Paid'),
ticket_category(category_id, name) AS (SELECT 1, 'Adult'),
ticket(ticket_id, booking_id, seat_id, category_id, price, service_fee, status) AS (
  SELECT n, 1, n, 1, 99999999.99, IF(n=1, 0.03, 0.02), 'Used' FROM million
)
