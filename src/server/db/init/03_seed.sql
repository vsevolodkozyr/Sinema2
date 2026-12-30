-- Sinema2 | 03 | Демонстраційні дані для порожніх таблиць.
-- Створює дві демонстраційні ролі з відомими паролями. Тільки для локальної перевірки.
USE sinema2_review;
SET NAMES utf8mb4;
SET SESSION time_zone = '+00:00';

DELIMITER $$
CREATE PROCEDURE seed_sinema_demo_v1()
BEGIN
    DECLARE v_now DATETIME(3);
    DECLARE v_base DATE;
    DECLARE v_safe BOOLEAN DEFAULT TRUE;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SET SESSION sql_safe_updates = v_safe;
        RESIGNAL;
    END;

    SET v_safe = @@SESSION.sql_safe_updates;
    START TRANSACTION;
    SET v_now = UTC_TIMESTAMP(3);
    SET v_base = DATE_ADD(DATE(v_now), INTERVAL 1 DAY);

    IF DATABASE() IS NULL OR DATABASE() <> 'sinema2_review' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'DEMO_SCHEMA_REQUIRED';
    END IF;
    -- Guard against accidental reruns and overwriting a populated database.
    IF EXISTS (SELECT 1 FROM age_rating) OR EXISTS (SELECT 1 FROM genre)
       OR EXISTS (SELECT 1 FROM movie) OR EXISTS (SELECT 1 FROM movie_genre)
       OR EXISTS (SELECT 1 FROM movie_country) OR EXISTS (SELECT 1 FROM movie_language)
       OR EXISTS (SELECT 1 FROM `session`) OR EXISTS (SELECT 1 FROM `account`)
       OR EXISTS (SELECT 1 FROM `verification`)
       OR EXISTS (SELECT 1 FROM cinema) OR EXISTS (SELECT 1 FROM screen_type)
       OR EXISTS (SELECT 1 FROM hall) OR EXISTS (SELECT 1 FROM seat_type)
       OR EXISTS (SELECT 1 FROM seat) OR EXISTS (SELECT 1 FROM showtime)
       OR EXISTS (SELECT 1 FROM ticket_category) OR EXISTS (SELECT 1 FROM showtime_price)
       OR EXISTS (SELECT 1 FROM `user`) OR EXISTS (SELECT 1 FROM booking)
       OR EXISTS (SELECT 1 FROM ticket) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SEED_REQUIRES_EMPTY_REVIEW_DATABASE';
    END IF;

    -- 1. Демонстраційні значення. Дати відносні, постери постачає локальний застосунок.
    INSERT INTO age_rating (age_rating_id, code) VALUES (1,'0+'), (2,'12+'), (3,'16+');
    INSERT INTO genre (genre_id,name) VALUES
        (1,'Adventure'), (2,'Animation'), (3,'Fantasy'), (4,'Science Fiction'), (5,'Action'), (6,'Drama');
    INSERT INTO movie (movie_id, title, description, duration_minutes, release_date, age_rating_id, poster_url) VALUES
        (1,'How to Train Your Dragon','A young Viking discovers an unexpected friendship with a dragon.',
         98,DATE(v_now) - INTERVAL 180 DAY,1,'http://localhost:3000/images/cards/1.jpg'),
        (2,'The Amazing Spider-Man','A student must learn how to use his new abilities to protect his city.',
         136,DATE(v_now) - INTERVAL 150 DAY,2,'http://localhost:3000/images/cards/3.jfif'),
        (3,'Dune','A family arrives on a desert planet where control of a rare resource shapes the future.',
         155,DATE(v_now) - INTERVAL 120 DAY,2,'http://localhost:3000/images/cards/8.webp'),
        (4,'Dune: Part Two','Paul joins the people of the desert and faces a decision about their future.',
         166,DATE(v_now) - INTERVAL 90 DAY,3,'http://localhost:3000/images/cards/4.jpg'),
        (5,'The Hobbit: An Unexpected Journey','Bilbo leaves his quiet home to travel with a company of dwarves.',
         169,DATE(v_now) - INTERVAL 60 DAY,2,'http://localhost:3000/images/cards/5.jpg'),
        (6,'The Hobbit: The Desolation of Smaug','The expedition crosses a dangerous forest on the way to the mountain.',
         161,DATE(v_now) - INTERVAL 30 DAY,2,'http://localhost:3000/images/cards/7.jpg'),
        (7,'Spider-Man: Brand New Day','A superhero takes on a new challenge in New York.',
         130,DATE(v_now) + INTERVAL 5 DAY,2,'http://localhost:3000/images/cards/2.jfif'),
        (8,'The Angry Birds Movie 3','The birds return for a new adventure.',
         95,DATE(v_now) + INTERVAL 8 DAY,1,'http://localhost:3000/images/cards/9.jpg'),
        (9,'The Last Projection','A projectionist finds a missing reel in an old cinema. Fictional demo title.',
         106,DATE(v_now) + INTERVAL 12 DAY,2,NULL);
    INSERT INTO movie_genre (movie_id,genre_id) VALUES
        (1,1),(1,2),(2,5),(2,4),(3,4),(3,1),(4,4),(4,6),(5,3),(5,1),
        (6,3),(6,1),(7,5),(7,4),(8,2),(8,1),(9,6);
    INSERT INTO movie_country (movie_id,country_code) VALUES
        (1,'US'),(2,'US'),(3,'US'),(4,'US'),(5,'NZ'),(6,'NZ'),(7,'US'),(8,'FI'),(9,'UA');
    INSERT INTO movie_language (movie_id, language_code, is_active)
    SELECT movie_id, 'en', 1 FROM movie
    UNION ALL SELECT movie_id, 'uk', 1 FROM movie WHERE movie_id >= 7;

    -- 2. Reference data. IDs are explicit only for the initially empty tables.
    INSERT INTO screen_type (screen_type_id, name) VALUES
        (1, '2D'), (2, '3D'), (3, 'IMAX'), (4, '4DX'), (5, 'Dolby Cinema');

    INSERT INTO seat_type (seat_type_id, name) VALUES
        (1, 'Standard'), (2, 'Premium'), (3, 'Recliner'),
        (4, 'Accessible'), (5, 'Companion');

    INSERT INTO ticket_category (category_id, name, description) VALUES
        (1, 'Adult', 'Regular admission'),
        (2, 'Child', 'Child admission; age rules apply'),
        (3, 'Student', 'Student concession'),
        (4, 'Senior', 'Senior concession'),
        (5, 'Discount', 'Other eligible concession');

    -- 3. Fictional cinema locations; no real contact details.
    INSERT INTO cinema (cinema_id, location, name, address, phone, email, timezone, is_active) VALUES
        (1, 'Kyiv', 'Sinema City Center', 'Demo address 1, Kyiv', NULL, 'kyiv@example.test', 'Europe/Kyiv', 1),
        (2, 'Lviv', 'Sinema Old Town', 'Demo address 2, Lviv', NULL, 'lviv@example.test', 'Europe/Kyiv', 1),
        (3, 'Odesa', 'Sinema Seaside', 'Demo address 3, Odesa', NULL, 'odesa@example.test', 'Europe/Kyiv', 1),
        (4, 'Dnipro', 'Sinema Riverside', 'Demo address 4, Dnipro', NULL, 'dnipro@example.test', 'Europe/Kyiv', 1),
        (5, 'Kharkiv', 'Sinema Archive', 'Demo address 5, Kharkiv', NULL, 'kharkiv@example.test', 'Europe/Kyiv', 0);

    INSERT INTO hall (hall_id, cinema_id, name, description, screen_type_id, is_active) VALUES
        (1, 1, 'Hall 1', 'Main hall, 8 rows of 12 seats', 1, 1),
        (2, 1, 'Hall 2', '3D hall, 7 rows of 10 seats', 2, 1),
        (3, 2, 'Hall 1', 'Large-format hall, 9 rows of 12 seats', 3, 1),
        (4, 2, 'Hall 2', 'Compact hall, 6 rows of 8 seats', 4, 1),
        (5, 3, 'Hall 1', 'Premium sound, 8 rows of 10 seats', 5, 1),
        (6, 4, 'Hall 1', 'Main hall, 7 rows of 12 seats', 1, 1),
        (7, 1, 'Hall 3', 'Closed for maintenance', 1, 0),
        (8, 5, 'Hall 1', 'Inactive cinema', 1, 0);

    -- 4. Physical seats. Generate actual rows rather than storing capacity.
    -- A last seat is disabled in every active hall; D1/D2 are accessible/companion.
    INSERT INTO seat (hall_id, row_label, seat_number, seat_type_id, is_active)
    SELECT h.hall_id, CHAR(64+r.n USING ascii), s.n,
        CASE WHEN r.n=4 AND s.n=1 THEN 4
             WHEN r.n=4 AND s.n=2 THEN 5
             WHEN r.n=h.rows_count THEN 3
             WHEN r.n=h.rows_count-1 THEN 2 ELSE 1 END,
        CASE WHEN h.hall_id >= 7 OR (r.n=1 AND s.n=h.seats_per_row) THEN 0 ELSE 1 END
    FROM (
        SELECT 1 hall_id,8 rows_count,12 seats_per_row UNION ALL
        SELECT 2,7,10 UNION ALL SELECT 3,9,12 UNION ALL SELECT 4,6,8 UNION ALL
        SELECT 5,8,10 UNION ALL SELECT 6,7,12 UNION ALL SELECT 7,5,8 UNION ALL SELECT 8,5,8
    ) h
    CROSS JOIN (SELECT 1 n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL
        SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) r
    CROSS JOIN (SELECT 1 n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL
        SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL
        SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12) s
    WHERE r.n <= h.rows_count AND s.n <= h.seats_per_row
    ORDER BY h.hall_id,r.n,s.n;

    -- 5. Four scheduled showtimes per movie, in two different cinemas/halls.
    -- All dates >= tomorrow UTC and >= the existing release_date.
    -- Alternating date parity separates movies 1..6 from movies 7..9;
    -- the two daily time windows are 11h apart, longer than the 600m duration cap.
    -- Showtime IDs = movie_id*10+slot. Slots 1/2 morning, 3/4 evening.
    INSERT INTO showtime (showtime_id, movie_language_id, hall_id, starts_at, status)
    SELECT x.movie_id*10+p.slot,
        CASE WHEN p.slot>=3 THEN COALESCE(uk.movie_language_id,en.movie_language_id)
             ELSE en.movie_language_id END,
        CASE WHEN p.slot<=2 THEN 1+MOD(x.movie_id-1,6) ELSE 1+MOD(x.movie_id+1,6) END,
        TIMESTAMP(DATE_ADD(x.first_day, INTERVAL p.day_offset DAY), p.start_time), 'Scheduled'
    FROM (
        SELECT m.movie_id, DATE_ADD(GREATEST(v_base,m.release_date), INTERVAL
            MOD(2 + IF(m.movie_id<=6,0,1) - MOD(TO_DAYS(GREATEST(v_base,m.release_date)),2),2) DAY) first_day
        FROM movie m WHERE m.movie_id BETWEEN 1 AND 9
    ) x
    JOIN movie_language en ON en.movie_id=x.movie_id AND en.language_code='en' AND en.is_active=1
    LEFT JOIN movie_language uk ON uk.movie_id=x.movie_id AND uk.language_code='uk' AND uk.is_active=1
    CROSS JOIN (
        SELECT 1 slot,0 day_offset,'08:00:00' start_time UNION ALL SELECT 2,2,'08:00:00' UNION ALL
        SELECT 3,0,'19:00:00' UNION ALL SELECT 4,2,'19:00:00'
    ) p
    ORDER BY x.movie_id,p.slot;

    -- Historical completed screenings with no sales: useful for zero-occupancy reports.
    -- Separate date parity still prevents collisions. Only already-released movies.
    INSERT INTO showtime (showtime_id, movie_language_id, hall_id, starts_at, status)
    SELECT m.movie_id*10+5, ml.movie_language_id, 1+MOD(m.movie_id-1,6),
        TIMESTAMP(DATE_SUB(DATE(v_now), INTERVAL IF(m.movie_id<=6,2,3) DAY),'12:00:00'), 'Completed'
    FROM movie m JOIN movie_language ml ON ml.movie_id=m.movie_id AND ml.language_code='en'
    WHERE m.movie_id BETWEEN 1 AND 9
      AND m.release_date <= DATE_SUB(DATE(v_now), INTERVAL IF(m.movie_id<=6,2,3) DAY);

    -- One cancelled screening for admin status filters (never bookable).
    INSERT INTO showtime (showtime_id, movie_language_id, hall_id, starts_at, status)
    SELECT 16, movie_language_id, 1, TIMESTAMP(v_base, '15:00:00'), 'Cancelled'
    FROM movie_language WHERE movie_id=1 AND language_code='en';

    -- Контрольна точка для ev_complete_showtimes. Сеанс закінчився вчора.
    INSERT INTO showtime (showtime_id, movie_language_id, hall_id, starts_at, status)
    SELECT 17, movie_language_id, 1, TIMESTAMP(DATE(v_now) - INTERVAL 1 DAY,'09:00:00'), 'Scheduled'
    FROM movie_language WHERE movie_id=1 AND language_code='en';

    -- 6. Every active seat type in a screening's hall receives all 5 tariffs.
    -- Demo USD amounts; the database itself has no currency column.
    INSERT INTO showtime_price (showtime_id,seat_type_id,category_id,price,service_fee)
    SELECT st.showtime_id, types.seat_type_id, tc.category_id,
        10.00 + CASE h.screen_type_id WHEN 2 THEN 2.00 WHEN 3 THEN 5.00
                   WHEN 4 THEN 4.00 WHEN 5 THEN 3.00 ELSE 0.00 END
              + CASE types.seat_type_id WHEN 2 THEN 3.00 WHEN 3 THEN 6.00 ELSE 0.00 END
              + CASE tc.category_id WHEN 2 THEN -3.00 WHEN 3 THEN -2.00
                   WHEN 4 THEN -2.00 WHEN 5 THEN -4.00 ELSE 0.00 END
              + CASE WHEN HOUR(st.starts_at)>=18 THEN 2.00 ELSE 0.00 END,
        1.50
    FROM showtime st JOIN hall h ON h.hall_id=st.hall_id
    JOIN (SELECT DISTINCT hall_id,seat_type_id FROM seat WHERE is_active=1) types ON types.hall_id=h.hall_id
    CROSS JOIN ticket_category tc;

    -- 7. Only the two demo logins have credentials. The other users own historical data.
    INSERT INTO `user` (id, name, username, displayUsername, email, emailVerified, role, createdAt, updatedAt)
    VALUES
        (1,'Demo Admin','review_admin','review_admin','admin@example.test',1,'admin',v_now,v_now),
        (2,'Demo Client','review_client','review_client','client@example.test',1,'client',v_now,v_now),
        (3,'Visitor A','visitor_a','visitor_a','a@example.test',1,'client',v_now,v_now),
        (4,'Visitor B','visitor_b','visitor_b','b@example.test',1,'client',v_now,v_now),
        (5,'Visitor C','visitor_c','visitor_c','c@example.test',1,'client',v_now,v_now),
        (6,'Visitor D','visitor_d','visitor_d','d@example.test',1,'client',v_now,v_now),
        (7,'Visitor E','visitor_e','visitor_e','e@example.test',1,'client',v_now,v_now);
    -- Тестові хеші Better Auth для двох локальних облікових записів.
    -- П'ять інших користувачів призначені для історії бронювань.
    INSERT INTO `account` (accountId, providerId, userId, password, createdAt, updatedAt)
    VALUES
        ('1', 'credential', 1,
         '8ca08633fdee6ecf1e0fe4c5aa12036b:7dd022744184d1c20a1a4ca78f88f1c1615bfbf61c72882919d5c5ed376e766cf9b4762c62b5e7c4cb70404feac2ae65b694dec106ab7ad0f994526c7b23f0db', v_now, v_now),
        ('2', 'credential', 2,
         '84b62da6bf41bee7669811f1927448e6:10f88a9d2fb26d83eaf83df62e3e4b4cfce73882f1960d2e913e4c9714a40af4e335047b29776da0eb032d1473fb87657de9f5eecd0aa1e1c75d4f0f7a7ff812', v_now, v_now);

    -- 8. Reservations. IDs: showtime_id*10 + booking ordinal.
    -- Two paid groups on slot 1, one paid premium/recliner group on slot 3.
    -- Slot 2 and slot 4 remain empty for availability and zero-sales tests.
    -- Pending, Cancelled, Expired examples on movies 1,2,3 only.
    INSERT INTO booking (booking_id,user_id,showtime_id,contact_email,status,created_at)
    SELECT st.showtime_id*10+p.ordinal, u.id, st.showtime_id, u.email, 'Pending',
        CASE WHEN p.ordinal=5 THEN DATE_SUB(v_now,INTERVAL 1 DAY)
             WHEN st.showtime_id=11 AND p.ordinal=3 THEN v_now - INTERVAL 11 MINUTE
             ELSE v_now END
    FROM showtime st
    CROSS JOIN (SELECT 1 ordinal UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5) p
    JOIN `user` u ON u.id=2+MOD(FLOOR(st.showtime_id/10)+p.ordinal,6)
    WHERE st.status='Scheduled' AND (
        (MOD(st.showtime_id,10)=1 AND (p.ordinal<=2 OR FLOOR(st.showtime_id/10)<=3))
        OR (MOD(st.showtime_id,10)=3 AND p.ordinal=1)
    );

    -- 9. One ticket per selected physical seat. Copy tariffs, never hard-code ticket prices.
    -- Rows A/B sold, C pending, D cancelled, E expired; evening seats in rear row.
    -- Disjoint physical seats for all bookings on any one screening.
    INSERT INTO ticket (category_id,seat_id,booking_id,service_fee,status,price)
    SELECT sp.category_id, s.seat_id, b.booking_id, sp.service_fee, 'Reserved', sp.price
    FROM booking b JOIN showtime st ON st.showtime_id=b.showtime_id
    JOIN seat s ON s.hall_id=st.hall_id AND s.is_active=1
    JOIN showtime_price sp ON sp.showtime_id=st.showtime_id AND sp.seat_type_id=s.seat_type_id
       AND sp.category_id=CASE MOD(s.seat_number,6)
           WHEN 0 THEN 4 WHEN 3 THEN 2 WHEN 4 THEN 3 WHEN 5 THEN 5 ELSE 1 END
    WHERE (
        MOD(st.showtime_id,10)=1 AND (
            (MOD(b.booking_id,10)=1 AND s.row_label='A' AND s.seat_number<=4+MOD(FLOOR(st.showtime_id/10),3)) OR
            (MOD(b.booking_id,10)=2 AND s.row_label='B' AND s.seat_number<=3+MOD(FLOOR(st.showtime_id/10),5)) OR
            (MOD(b.booking_id,10)=3 AND s.row_label='C' AND s.seat_number<=2) OR
            (MOD(b.booking_id,10)=4 AND s.row_label='D' AND s.seat_number BETWEEN 3 AND 4) OR
            (MOD(b.booking_id,10)=5 AND s.row_label='E' AND s.seat_number<=2)
        )
    ) OR (MOD(st.showtime_id,10)=3 AND s.seat_type_id=3 AND s.seat_number<=4);

    IF EXISTS (SELECT 1 FROM booking b WHERE NOT EXISTS (
        SELECT 1 FROM ticket t WHERE t.booking_id=b.booking_id)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SEED_EMPTY_BOOKING';
    END IF;

    -- 10. Follow real lifecycle: booking becomes Paid BEFORE tickets become Active.
    SET SESSION sql_safe_updates = 0;
    UPDATE booking SET status='Paid' WHERE MOD(booking_id,10) IN (1,2);
    UPDATE ticket t JOIN booking b ON b.booking_id=t.booking_id
    SET t.status='Active', t.ticket_code=LOWER(HEX(RANDOM_BYTES(32))), t.issued_at=v_now
    WHERE b.status='Paid';

    UPDATE booking SET status='Cancelled' WHERE MOD(booking_id,10)=4;
    UPDATE booking SET status='Expired' WHERE MOD(booking_id,10)=5;
    UPDATE ticket t JOIN booking b ON b.booking_id=t.booking_id
    SET t.status='Cancelled', t.deactivated_at=v_now
    WHERE b.status IN ('Cancelled','Expired');

    -- Final integrity audit: no two blocking tickets for the same seat/showtime.
    IF EXISTS (SELECT 1 FROM ticket t JOIN booking b ON b.booking_id=t.booking_id
        WHERE t.status IN ('Active','Used') OR (t.status='Reserved' AND b.status='Pending')
        GROUP BY b.showtime_id,t.seat_id HAVING COUNT(*)>1) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SEED_DOUBLE_BOOKING';
    END IF;

    -- The initial data must be complete before the transaction can commit.
    IF (SELECT COUNT(*) FROM `user`) <> 7 OR (SELECT COUNT(*) FROM `account`) <> 2
       OR (SELECT COUNT(*) FROM movie) <> 9 OR (SELECT COUNT(*) FROM seat) <> 566
       OR (SELECT COUNT(*) FROM showtime) <> 44 OR (SELECT COUNT(*) FROM showtime_price) <> 1100
       OR (SELECT COUNT(*) FROM booking) <> 36 OR (SELECT COUNT(*) FROM ticket) <> 146
       OR (SELECT COUNT(*) FROM ticket WHERE status='Active') <> 128
       OR (SELECT COUNT(*) FROM ticket WHERE booking_id=113 AND status='Reserved') <> 2 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'DEMO_COUNTS_MISMATCH';
    END IF;
    SET SESSION sql_safe_updates = v_safe;
    COMMIT;
END$$
DELIMITER ;

CALL seed_sinema_demo_v1();
DROP PROCEDURE seed_sinema_demo_v1;
