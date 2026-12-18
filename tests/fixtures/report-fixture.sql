digits(n) AS (
  SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
  UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
), numbers(n) AS (
  SELECT 1 + a.n + 10 * b.n FROM digits a CROSS JOIN digits b
), movie(movie_id, title) AS (
  SELECT 1, 'Echo' UNION ALL SELECT 2, 'Echo'
), movie_genre(movie_id, genre_id) AS (
  SELECT 1, 1 UNION ALL SELECT 1, 2
), movie_country(movie_id, country_code) AS (
  SELECT 1, 'UA' UNION ALL SELECT 1, 'PL'
), movie_language(movie_language_id, movie_id, language_code) AS (
  SELECT 1, 1, 'uk' UNION ALL SELECT 2, 1, 'en' UNION ALL SELECT 3, 2, 'uk'
), cinema(cinema_id, name, timezone) AS (
  SELECT 1, 'Kyiv', 'Europe/Kyiv'
), hall(hall_id, cinema_id, name) AS (
  SELECT 1, 1, 'Twenty' UNION ALL SELECT 2, 1, 'Hundred'
  UNION ALL SELECT 3, 1, 'One active' UNION ALL SELECT 4, 1, 'No active seats'
), seat(seat_id, hall_id, is_active) AS (
  SELECT n, 1, 1 FROM numbers WHERE n <= 20 UNION ALL SELECT 100+n, 2, 1 FROM numbers
  UNION ALL SELECT 201, 3, 1 UNION ALL SELECT 202, 3, 0 UNION ALL SELECT 301, 4, 0
), showtime(showtime_id, movie_language_id, hall_id, starts_at, status) AS (
  SELECT 11, 1, 1, CAST('2026-10-25 00:00:00.000' AS DATETIME(3)), 'Completed'
  UNION ALL SELECT 12, 2, 2, '2026-10-25 01:00:00.000', 'Scheduled'
  UNION ALL SELECT 13, 3, 3, '2026-10-25 11:00:00.000', 'Completed'
  UNION ALL SELECT 14, 3, 3, '2026-10-25 15:00:00.000', 'Scheduled'
  UNION ALL SELECT 15, 3, 4, '2026-10-25 23:59:59.999', 'Scheduled'
  UNION ALL SELECT 16, 1, 1, '2026-10-25 14:00:00.000', 'Cancelled'
  UNION ALL SELECT 17, 1, 1, '2026-10-24 23:59:59.999', 'Completed'
  UNION ALL SELECT 18, 1, 1, '2026-10-26 00:00:00.000', 'Scheduled'
  UNION ALL SELECT 19, 1, 1, '2026-10-27 12:00:00.000', 'Scheduled'
  UNION ALL SELECT 20, 3, 4, '2026-10-27 13:00:00.000', 'Completed'
), booking(booking_id, showtime_id, status, created_at) AS (
  SELECT 1, 11, 'Paid', '2026-10-20' UNION ALL SELECT 2, 12, 'Paid', '2026-10-20'
  UNION ALL SELECT 3, 13, 'Paid', '2026-10-20' UNION ALL SELECT 4, 14, 'Pending', '2026-10-25'
  UNION ALL SELECT 5, 14, 'Expired', '2026-10-25' UNION ALL SELECT 6, 14, 'Cancelled', '2026-10-25'
  UNION ALL SELECT 7, 16, 'Paid', '2026-10-20' UNION ALL SELECT 8, 17, 'Paid', '2026-10-20'
  UNION ALL SELECT 9, 18, 'Paid', '2026-10-20' UNION ALL SELECT 10, 14, 'Paid', '2026-10-20'
), ticket_category(category_id, name) AS (
  SELECT 1, 'Adult' UNION ALL SELECT 2, 'Student' UNION ALL SELECT 3, 'Child'
), showtime_price(showtime_id, seat_type_id, category_id, price, service_fee) AS (
  SELECT 11, 1, 1, 87.00, 13.00
), ticket(ticket_id, booking_id, seat_id, category_id, price, service_fee, status) AS (
  SELECT n, 1, n, 1, 10.10, 0.25, IF(n <= 10, 'Used', 'Active') FROM numbers WHERE n <= 20
  UNION ALL SELECT 100+n, 2, 100+n, 2, IF(n=50, 0.00, 5.20), IF(n=50, 0.00, 0.80), 'Active'
    FROM numbers WHERE n <= 50
  UNION ALL SELECT 201, 3, 201, 1, 99999999.99, 0.01, 'Used'
  UNION ALL SELECT 202, 3, 202, 1, 1.01, 0.09, 'Active'
  UNION ALL SELECT 203, 4, 201, 1, 9.99, 0.99, 'Reserved'
  UNION ALL SELECT 204, 5, 201, 1, 9.99, 0.99, 'Cancelled'
  UNION ALL SELECT 205, 6, 201, 1, 9.99, 0.99, 'Cancelled'
  UNION ALL SELECT 206, 7, 1, 1, 9.99, 0.99, 'Cancelled'
  UNION ALL SELECT 207, 8, 1, 1, 9.99, 0.99, 'Active'
  UNION ALL SELECT 208, 9, 1, 1, 9.99, 0.99, 'Active'
  UNION ALL SELECT 209, 10, 201, 1, 9.99, 0.99, 'Cancelled'
  -- Synthetic counterexamples exercise each predicate independently of lifecycle triggers.
  UNION ALL SELECT 210, 4, 202, 1, 9.99, 0.99, 'Active'
  UNION ALL SELECT 211, 5, 202, 1, 9.99, 0.99, 'Used'
  UNION ALL SELECT 212, 6, 202, 1, 9.99, 0.99, 'Active'
  UNION ALL SELECT 213, 7, 2, 1, 9.99, 0.99, 'Active'
  UNION ALL SELECT 214, 10, 202, 1, 9.99, 0.99, 'Reserved'
)
