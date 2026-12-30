-- Sinema2 | 05 | Діагностика після інсталяції. Файл можна запускати повторно.
-- Перший запуск може показати WAITING. Повторіть через 60–120 с до запуску сайту.
USE sinema2_review;
SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;
SET SESSION time_zone = '+00:00';

WITH state AS (
    SELECT
        (SELECT COUNT(*) FROM information_schema.TABLES
         WHERE TABLE_SCHEMA='sinema2_review' AND ENGINE='InnoDB') AS innodb_tables,
        (SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA='sinema2_review') AS column_count,
        (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA='sinema2_review') AS fk_count,
        (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.COLUMNS c ON c.TABLE_SCHEMA=k.TABLE_SCHEMA
          AND c.TABLE_NAME=k.TABLE_NAME AND c.COLUMN_NAME=k.COLUMN_NAME
         JOIN information_schema.COLUMNS u ON u.TABLE_SCHEMA=k.REFERENCED_TABLE_SCHEMA
          AND u.TABLE_NAME=k.REFERENCED_TABLE_NAME AND u.COLUMN_NAME=k.REFERENCED_COLUMN_NAME
         WHERE k.TABLE_SCHEMA='sinema2_review' AND k.REFERENCED_TABLE_SCHEMA='sinema2_review'
           AND k.REFERENCED_TABLE_NAME='user' AND k.REFERENCED_COLUMN_NAME='id'
           AND c.COLUMN_TYPE='int' AND u.COLUMN_TYPE='int'
           AND u.COLUMN_KEY='PRI' AND u.EXTRA='auto_increment'
           AND ((k.TABLE_NAME='booking' AND k.COLUMN_NAME='user_id' AND k.CONSTRAINT_NAME='fk_booking_user')
             OR (k.TABLE_NAME='account' AND k.COLUMN_NAME='userId' AND k.CONSTRAINT_NAME='fk_auth_account_user')
             OR (k.TABLE_NAME='session' AND k.COLUMN_NAME='userId' AND k.CONSTRAINT_NAME='fk_auth_session_user'))
        ) AS user_links,
        (SELECT COUNT(*) FROM information_schema.TRIGGERS
         WHERE TRIGGER_SCHEMA='sinema2_review' AND TRIGGER_NAME IN
         ('trg_showtime_bi','trg_showtime_bu','trg_booking_bi','trg_booking_bu',
          'trg_ticket_bi','trg_ticket_bu','trg_ticket_bd')) AS guards,
        (SELECT COUNT(*) FROM information_schema.ROUTINES
         WHERE ROUTINE_SCHEMA='sinema2_review' AND ROUTINE_TYPE='PROCEDURE'
           AND ROUTINE_NAME='assert_showtime_slot') AS slot_check,
        (SELECT COUNT(DISTINCT u.id) FROM `account` a JOIN `user` u ON u.id=a.userId
         WHERE a.providerId='credential' AND a.accountId=CAST(u.id AS CHAR)
           AND a.password IS NOT NULL AND CHAR_LENGTH(a.password)>0 AND (
           (u.id=1 AND u.role='admin' AND u.email='admin@example.test') OR
           (u.id=2 AND u.role='client' AND u.email='client@example.test')
         )) AS demo_logins,
        (SELECT COUNT(*) FROM movie) AS movies,
        (SELECT COUNT(*) FROM cinema) AS cinemas,
        (SELECT COUNT(*) FROM hall) AS halls,
        (SELECT COUNT(*) FROM seat) AS seats,
        (SELECT COUNT(*) FROM showtime) AS shows,
        (SELECT COUNT(*) FROM showtime_price) AS tariffs,
        (SELECT COUNT(*) FROM booking) AS bookings,
        (SELECT COUNT(*) FROM ticket) AS tickets
)
SELECT CASE WHEN innodb_tables<>20 OR column_count<>111 OR fk_count<>21 OR user_links<>3
              OR guards<>7 OR slot_check<>1 THEN 'CHECK_SCHEMA'
            WHEN movies<>9 OR cinemas<>5 OR halls<>8 OR seats<>566 OR shows<>44
              OR tariffs<>1100 OR bookings<>36 OR tickets<>146 THEN 'DATA_CHANGED'
            WHEN demo_logins<>2 THEN 'CHECK_DEMO_LOGINS'
            ELSE 'READY' END AS initial_setup, state.*
FROM state;

WITH jobs AS (
    SELECT @@GLOBAL.event_scheduler AS scheduler_state,
           COUNT(*) AS installed,
           COUNT(CASE WHEN STATUS='ENABLED' AND CAST(INTERVAL_VALUE AS CHAR)='1'
                       AND INTERVAL_FIELD='MINUTE' THEN 1 END) AS enabled_every_minute,
           COUNT(LAST_EXECUTED) AS started
    FROM information_schema.EVENTS
    WHERE EVENT_SCHEMA='sinema2_review' AND EVENT_NAME IN ('ev_complete_showtimes','ev_expire_bookings')
), demo AS (
    SELECT (SELECT status FROM showtime WHERE showtime_id=17) AS show_17,
           (SELECT status FROM booking WHERE booking_id=113) AS booking_113,
           (SELECT COUNT(*) FROM ticket WHERE booking_id=113 AND status='Cancelled'
              AND deactivated_at IS NOT NULL) AS cancelled_113,
           (SELECT COUNT(*) FROM ticket WHERE booking_id=113) AS tickets_113,
           (SELECT COUNT(*) FROM ticket WHERE booking_id=111 AND status='Active') AS paid_111
)
SELECT CASE WHEN installed<>2 THEN 'NOT_INSTALLED_OR_NOT_VISIBLE'
            WHEN scheduler_state<>'ON' THEN 'SCHEDULER_OFF'
            WHEN enabled_every_minute<>2 THEN 'CHECK_SCHEDULE'
            WHEN started<>2 THEN 'WAITING'
            WHEN show_17='Completed' AND booking_113='Expired' AND cancelled_113=2
                 AND tickets_113=2 AND paid_111=5 THEN 'PASS'
            ELSE 'RECHECK_DATA' END AS automation, jobs.*, demo.*
FROM jobs CROSS JOIN demo;

SELECT EVENT_NAME, STATUS, INTERVAL_VALUE, INTERVAL_FIELD, LAST_EXECUTED, TIME_ZONE
FROM information_schema.EVENTS
WHERE EVENT_SCHEMA='sinema2_review' AND EVENT_NAME IN ('ev_complete_showtimes','ev_expire_bookings')
ORDER BY EVENT_NAME;

SELECT UTC_TIMESTAMP(3) AS at_utc,
    (SELECT COUNT(*) FROM showtime st
     JOIN movie_language ml ON ml.movie_language_id=st.movie_language_id
     JOIN movie m ON m.movie_id=ml.movie_id
     WHERE st.status='Scheduled'
       AND DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE)<=UTC_TIMESTAMP(3)) AS ended_scheduled,
    (SELECT COUNT(*) FROM booking b JOIN showtime st ON st.showtime_id=b.showtime_id
     WHERE b.status='Pending' AND LEAST(st.starts_at, b.created_at + INTERVAL 10 MINUTE)
       <= UTC_TIMESTAMP(3)) AS overdue_pending,
    (SELECT COUNT(*) FROM ticket t JOIN booking b ON b.booking_id=t.booking_id
     WHERE b.status IN ('Expired','Cancelled') AND t.status<>'Cancelled') AS invalid_tickets,
    (SELECT COUNT(*) FROM booking b WHERE NOT EXISTS (
        SELECT 1 FROM ticket t WHERE t.booking_id=b.booking_id)) AS empty_bookings,
    (SELECT COUNT(*) FROM (
        SELECT b.showtime_id,t.seat_id FROM ticket t JOIN booking b ON b.booking_id=t.booking_id
        WHERE t.status IN ('Active','Used') OR (t.status='Reserved' AND b.status='Pending')
        GROUP BY b.showtime_id,t.seat_id HAVING COUNT(*)>1
    ) duplicated) AS double_booked;
