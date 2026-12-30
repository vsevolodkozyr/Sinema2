-- Sinema2 | 04 | Обидві події активні лише в sinema2_review.
-- Власнику подій потрібні EVENT, SELECT та UPDATE. Глобальні параметри сервера не змінюються.
-- Виконайте після завантаження даних. Зачекайте до двох хвилин і виконайте 05_verify.sql.
USE sinema2_review;
SET NAMES utf8mb4;
-- Як у sinema2, часовий пояс розкладу SYSTEM. Обчислення у тілах подій виконуються в UTC.
SET @sinema2_review_tz = @@SESSION.time_zone;
SET SESSION time_zone = 'SYSTEM';

DELIMITER $$

-- Завершення сеансів. Окрема транзакція для кожного показу.
CREATE EVENT IF NOT EXISTS sinema2_review.ev_complete_showtimes
ON SCHEDULE EVERY 1 MINUTE
ON COMPLETION PRESERVE
ENABLE
COMMENT 'Sinema2 v1 | complete ended screenings UTC'
DO
BEGIN
    DECLARE v_owner INT DEFAULT 0;
    DECLARE v_after BIGINT UNSIGNED DEFAULT 0;
    DECLARE v_id BIGINT UNSIGNED;
    DECLARE v_hall BIGINT UNSIGNED;
    DECLARE v_locked_hall BIGINT UNSIGNED;
    DECLARE v_language BIGINT UNSIGNED;
    DECLARE v_duration INT;
    DECLARE v_start DATETIME(3);
    DECLARE v_cutoff DATETIME(3);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        IF v_owner = 1 THEN
            DO RELEASE_LOCK('sinema2_review.ev_complete_showtimes');
        END IF;
        RESIGNAL;
    END;

    SET v_owner = GET_LOCK('sinema2_review.ev_complete_showtimes', 0);
    IF v_owner = 1 THEN
        SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
        SET SESSION innodb_lock_wait_timeout = 3;
        SET v_cutoff = UTC_TIMESTAMP(3);

        shows_loop: LOOP
            -- Після вибору кандидата ще раз перевіряємо його під блокуванням.
            SET v_id = NULL;
            BEGIN
                DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id = NULL;
                SELECT st.showtime_id, st.hall_id INTO v_id, v_hall
                FROM sinema2_review.showtime AS st
                JOIN sinema2_review.movie_language AS ml ON ml.movie_language_id = st.movie_language_id
                JOIN sinema2_review.movie AS m ON m.movie_id = ml.movie_id
                WHERE st.showtime_id > v_after AND st.status = 'Scheduled'
                  AND st.starts_at <= v_cutoff AND m.duration_minutes > 0
                  AND DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE) <= v_cutoff
                ORDER BY st.showtime_id LIMIT 1;
            END;
            IF v_id IS NULL THEN LEAVE shows_loop; END IF;
            SET v_after = v_id;

            -- Спочатку блокуємо зал, потім сеанс.
            START TRANSACTION;
            BEGIN
                DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_locked_hall = NULL;
                SELECT hall_id INTO v_locked_hall FROM sinema2_review.hall
                WHERE hall_id = v_hall FOR UPDATE SKIP LOCKED;
            END;
            IF v_locked_hall IS NOT NULL THEN
                BEGIN
                    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_language = NULL;
                    SELECT movie_language_id, starts_at INTO v_language, v_start
                    FROM sinema2_review.showtime
                    WHERE showtime_id = v_id AND hall_id = v_hall AND status = 'Scheduled'
                    FOR UPDATE SKIP LOCKED;
                END;
                IF v_language IS NOT NULL THEN
                    SET v_duration = (
                        SELECT m.duration_minutes
                        FROM sinema2_review.movie_language AS ml
                        JOIN sinema2_review.movie AS m ON m.movie_id = ml.movie_id
                        WHERE ml.movie_language_id = v_language
                    );
                    IF v_duration > 0 AND DATE_ADD(v_start, INTERVAL v_duration MINUTE) <= v_cutoff THEN
                        UPDATE sinema2_review.showtime
                        SET status = 'Completed'
                        WHERE showtime_id = v_id AND status = 'Scheduled'
                          AND hall_id = v_hall AND movie_language_id = v_language AND starts_at = v_start;
                    END IF;
                END IF;
            END IF;
            COMMIT;
        END LOOP shows_loop;
        DO RELEASE_LOCK('sinema2_review.ev_complete_showtimes');
    END IF;
END$$

-- Час утримання збігається з reservationMinutes у src/server/modules/booking/expiry.mjs.
-- Дедлайн настає за 10 хвилин або на початку показу, якщо той почнеться раніше.
CREATE EVENT IF NOT EXISTS sinema2_review.ev_expire_bookings
ON SCHEDULE EVERY 1 MINUTE
ON COMPLETION PRESERVE
ENABLE
COMMENT 'Sinema2 v1 | expire unpaid holds UTC 10m'
DO
BEGIN
    DECLARE v_owner INT DEFAULT 0;
    DECLARE v_after BIGINT UNSIGNED DEFAULT 0;
    DECLARE v_id BIGINT UNSIGNED;
    DECLARE v_show BIGINT UNSIGNED;
    DECLARE v_start DATETIME(3);
    DECLARE v_created DATETIME(3);
    DECLARE v_cutoff DATETIME(3);
    DECLARE v_total BIGINT UNSIGNED;
    DECLARE v_reserved BIGINT UNSIGNED;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        IF v_owner = 1 THEN
            DO RELEASE_LOCK('sinema2_review.ev_expire_bookings');
        END IF;
        RESIGNAL;
    END;

    SET v_owner = GET_LOCK('sinema2_review.ev_expire_bookings', 0);
    IF v_owner = 1 THEN
        SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
        SET SESSION innodb_lock_wait_timeout = 3;
        SET v_cutoff = UTC_TIMESTAMP(3);

        bookings_loop: LOOP
            SET v_id = NULL;
            BEGIN
                DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_id = NULL;
                SELECT b.booking_id, b.showtime_id INTO v_id, v_show
                FROM sinema2_review.booking AS b
                JOIN sinema2_review.showtime AS st ON st.showtime_id = b.showtime_id
                WHERE b.booking_id > v_after AND b.status = 'Pending'
                  AND LEAST(st.starts_at, b.created_at + INTERVAL 10 MINUTE) <= v_cutoff
                ORDER BY b.booking_id LIMIT 1;
            END;
            IF v_id IS NULL THEN LEAVE bookings_loop; END IF;
            SET v_after = v_id;

            -- Порядок блокувань збігається з оплатою. Зайняті рядки перевіримо згодом.
            START TRANSACTION;
            BEGIN
                DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_start = NULL;
                SELECT starts_at INTO v_start FROM sinema2_review.showtime
                WHERE showtime_id = v_show FOR UPDATE SKIP LOCKED;
            END;
            IF v_start IS NOT NULL THEN
                BEGIN
                    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_created = NULL;
                    SELECT created_at INTO v_created FROM sinema2_review.booking
                    WHERE booking_id = v_id AND showtime_id = v_show AND status = 'Pending'
                    FOR UPDATE SKIP LOCKED;
                END;
                IF v_created IS NOT NULL AND LEAST(v_start, v_created + INTERVAL 10 MINUTE) <= v_cutoff THEN
                    -- Пропускаємо суперечливі дані для ручної перевірки.
                    SELECT COUNT(*), COUNT(CASE WHEN status = 'Reserved' THEN 1 END)
                      INTO v_total, v_reserved
                    FROM sinema2_review.ticket WHERE booking_id = v_id FOR UPDATE;
                    IF v_total > 0 AND v_reserved = v_total THEN
                        UPDATE sinema2_review.booking
                        SET status = 'Expired'
                        WHERE booking_id = v_id AND showtime_id = v_show AND status = 'Pending'
                          AND LEAST(v_start, created_at + INTERVAL 10 MINUTE) <= v_cutoff;
                        IF ROW_COUNT() = 1 THEN
                            UPDATE sinema2_review.ticket
                            SET status = 'Cancelled', deactivated_at = UTC_TIMESTAMP(3)
                            WHERE booking_id = v_id AND status = 'Reserved';
                            IF ROW_COUNT() <> v_total THEN
                                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SINEMA_EXPIRY_TICKET_COUNT_MISMATCH';
                            END IF;
                        END IF;
                    END IF;
                END IF;
            END IF;
            COMMIT;
        END LOOP bookings_loop;
        DO RELEASE_LOCK('sinema2_review.ev_expire_bookings');
    END IF;
END$$

DELIMITER ;

SET SESSION time_zone = @sinema2_review_tz;
SET @sinema2_review_tz = NULL;
