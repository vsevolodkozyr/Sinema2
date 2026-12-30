-- Sinema2 | 02 | Перевірка розкладу та сім тригерів.
USE sinema2_review;
SET NAMES utf8mb4;
SET SESSION time_zone = '+00:00';

DELIMITER $$

-- Cross-table validation of an eligible showtime interval. The service must
-- lock the hall row and perform a current conflict check in its transaction.
CREATE PROCEDURE assert_showtime_slot(
    IN p_exclude_id INT UNSIGNED,
    IN p_movie_language_id INT UNSIGNED,
    IN p_hall_id INT UNSIGNED,
    IN p_starts_at DATETIME(3),
    IN p_require_active TINYINT
)
BEGIN
    DECLARE v_duration SMALLINT UNSIGNED DEFAULT NULL;

    SELECT m.duration_minutes INTO v_duration
    FROM movie_language AS ml
    JOIN movie AS m ON m.movie_id = ml.movie_id
    JOIN hall AS h ON h.hall_id = p_hall_id
    JOIN cinema AS c ON c.cinema_id = h.cinema_id
    WHERE ml.movie_language_id = p_movie_language_id
      AND (p_require_active = 0 OR
           (ml.is_active = 1 AND h.is_active = 1 AND c.is_active = 1));

    IF v_duration IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SHOWTIME_INVALID_REFERENCES';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM showtime AS st
        JOIN movie_language AS ml ON ml.movie_language_id = st.movie_language_id
        JOIN movie AS m ON m.movie_id = ml.movie_id
        WHERE st.hall_id = p_hall_id
          AND st.status <> 'Cancelled'
          AND (p_exclude_id IS NULL OR st.showtime_id <> p_exclude_id)
          AND p_starts_at < DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE)
          AND DATE_ADD(p_starts_at, INTERVAL v_duration MINUTE) > st.starts_at
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SHOWTIME_CONFLICT';
    END IF;
END$$

CREATE TRIGGER trg_showtime_bi
BEFORE INSERT ON showtime FOR EACH ROW
BEGIN
    IF NEW.status <> 'Cancelled' THEN
        CALL assert_showtime_slot(NULL, NEW.movie_language_id,
            NEW.hall_id, NEW.starts_at, NEW.status = 'Scheduled');
    END IF;
END$$

CREATE TRIGGER trg_showtime_bu
BEFORE UPDATE ON showtime FOR EACH ROW
BEGIN
    -- Preserve the identifying details of a showtime once tickets exist.
    IF (NEW.movie_language_id <> OLD.movie_language_id
        OR NEW.hall_id <> OLD.hall_id OR NEW.starts_at <> OLD.starts_at)
       AND EXISTS (
           SELECT 1 FROM booking AS b
           JOIN ticket AS t ON t.booking_id = b.booking_id
           WHERE b.showtime_id = OLD.showtime_id
       ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SHOWTIME_HAS_TICKETS';
    END IF;

    IF NEW.status <> OLD.status
       AND NOT (OLD.status = 'Scheduled' AND NEW.status IN ('Cancelled', 'Completed')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SHOWTIME_INVALID_TRANSITION';
    END IF;

    IF NEW.status <> 'Cancelled' AND (
        NEW.movie_language_id <> OLD.movie_language_id
        OR NEW.hall_id <> OLD.hall_id OR NEW.starts_at <> OLD.starts_at
    ) THEN
        CALL assert_showtime_slot(OLD.showtime_id, NEW.movie_language_id,
            NEW.hall_id, NEW.starts_at, NEW.status = 'Scheduled');
    END IF;
END$$

CREATE TRIGGER trg_booking_bi
BEFORE INSERT ON booking FOR EACH ROW
BEGIN
    IF NEW.status <> 'Pending' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BOOKING_MUST_START_PENDING';
    END IF;
END$$

CREATE TRIGGER trg_booking_bu
BEFORE UPDATE ON booking FOR EACH ROW
BEGIN
    IF NEW.user_id <> OLD.user_id OR NEW.created_at <> OLD.created_at THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BOOKING_IMMUTABLE_FIELDS';
    END IF;

    IF NEW.showtime_id <> OLD.showtime_id AND EXISTS (
        SELECT 1 FROM ticket WHERE booking_id = OLD.booking_id
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BOOKING_SHOWTIME_IMMUTABLE';
    END IF;

    IF NEW.status <> OLD.status
       AND NOT (OLD.status = 'Pending' AND NEW.status IN ('Paid', 'Cancelled', 'Expired')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BOOKING_INVALID_TRANSITION';
    END IF;

    IF NEW.status = 'Paid' AND OLD.status <> 'Paid' AND NOT EXISTS (
        SELECT 1 FROM ticket WHERE booking_id = OLD.booking_id AND status = 'Reserved'
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'BOOKING_HAS_NO_RESERVED_TICKETS';
    END IF;
END$$

-- Verify hall membership, active infrastructure, pending booking and exact
-- tariff snapshots when creating a Reserved ticket. The server must already
-- have locked the showtime and checked expiry and conflicting tickets.
CREATE TRIGGER trg_ticket_bi
BEFORE INSERT ON ticket FOR EACH ROW
BEGIN
    DECLARE v_price DECIMAL(10,2) DEFAULT NULL;
    DECLARE v_fee DECIMAL(10,2) DEFAULT NULL;

    IF NEW.status <> 'Reserved' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_MUST_START_RESERVED';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM booking AS b
        JOIN showtime AS st ON st.showtime_id = b.showtime_id
        JOIN seat AS s ON s.seat_id = NEW.seat_id AND s.hall_id = st.hall_id
        JOIN hall AS h ON h.hall_id = st.hall_id
        JOIN cinema AS c ON c.cinema_id = h.cinema_id
        JOIN movie_language AS ml ON ml.movie_language_id = st.movie_language_id
        WHERE b.booking_id = NEW.booking_id
          AND b.status = 'Pending' AND st.status = 'Scheduled'
          AND st.starts_at > UTC_TIMESTAMP(3)
          AND s.is_active = 1 AND h.is_active = 1
          AND c.is_active = 1 AND ml.is_active = 1
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_INVALID_SEAT_OR_SHOWTIME';
    END IF;

    SELECT sp.price, sp.service_fee INTO v_price, v_fee
    FROM booking AS b
    JOIN seat AS s ON s.seat_id = NEW.seat_id
    JOIN showtime_price AS sp ON sp.showtime_id = b.showtime_id
        AND sp.seat_type_id = s.seat_type_id AND sp.category_id = NEW.category_id
    WHERE b.booking_id = NEW.booking_id;

    IF v_price IS NULL OR v_fee IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TARIFF_NOT_FOUND';
    END IF;

    IF NOT (NEW.price <=> v_price) OR NOT (NEW.service_fee <=> v_fee) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TARIFF_SNAPSHOT_MISMATCH';
    END IF;
END$$

CREATE TRIGGER trg_ticket_bu
BEFORE UPDATE ON ticket FOR EACH ROW
BEGIN
    -- A reservation is an immutable seat/category/price snapshot. Cancel and
    -- create a new reservation if the client wants different seats/categories.
    IF NEW.booking_id <> OLD.booking_id OR NEW.seat_id <> OLD.seat_id
       OR NEW.category_id <> OLD.category_id OR NEW.price <> OLD.price
       OR NEW.service_fee <> OLD.service_fee THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_IMMUTABLE_FIELDS';
    END IF;

    IF (OLD.ticket_code IS NOT NULL AND NOT (NEW.ticket_code <=> OLD.ticket_code))
       OR (OLD.issued_at IS NOT NULL AND NOT (NEW.issued_at <=> OLD.issued_at))
       OR (OLD.used_at IS NOT NULL AND NOT (NEW.used_at <=> OLD.used_at))
       OR (OLD.deactivated_at IS NOT NULL AND NOT (NEW.deactivated_at <=> OLD.deactivated_at)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_HISTORY_IMMUTABLE';
    END IF;

    IF NEW.status <> OLD.status AND NOT (
        (OLD.status = 'Reserved' AND NEW.status IN ('Active', 'Cancelled'))
        OR (OLD.status = 'Active' AND NEW.status IN ('Used', 'Cancelled'))
        OR (OLD.status = 'Used' AND NEW.status = 'Cancelled')
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_INVALID_TRANSITION';
    END IF;

    -- Cancellation cannot invent an issuance or admission event.
    IF NEW.status = 'Cancelled' AND (
        NOT (NEW.ticket_code <=> OLD.ticket_code)
        OR NOT (NEW.issued_at <=> OLD.issued_at)
        OR NOT (NEW.used_at <=> OLD.used_at)
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_CANCELLATION_HISTORY_INVALID';
    END IF;

    IF NEW.status IN ('Active', 'Used') AND NOT EXISTS (
        SELECT 1 FROM booking WHERE booking_id = NEW.booking_id AND status = 'Paid'
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_BOOKING_NOT_PAID';
    END IF;
END$$

-- History is retained; invalid tickets are cancelled, not deleted.
-- This additional safeguard is an explicit design choice for Sinema.
CREATE TRIGGER trg_ticket_bd
BEFORE DELETE ON ticket FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TICKET_DELETE_FORBIDDEN';
END$$

DELIMITER ;
