-- Sinema2 | 01 | Чиста локальна інсталяція. Виконувати один раз.
CREATE DATABASE sinema2_review CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE sinema2_review;
SET NAMES utf8mb4;
SET SESSION time_zone = '+00:00';

-- 1. MOVIE CATALOGUE
CREATE TABLE age_rating (
    age_rating_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(10) NOT NULL,
    PRIMARY KEY (age_rating_id),
    CONSTRAINT uq_age_rating_code UNIQUE (code),
    CONSTRAINT ck_age_rating_code CHECK (CHAR_LENGTH(TRIM(code)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE genre (
    genre_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (genre_id),
    CONSTRAINT uq_genre_name UNIQUE (name),
    CONSTRAINT ck_genre_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE movie (
    movie_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    duration_minutes SMALLINT UNSIGNED NOT NULL,
    release_date DATE NOT NULL,
    age_rating_id INT UNSIGNED NOT NULL,
    poster_url VARCHAR(500) NULL,
    trailer_url VARCHAR(500) NULL,
    PRIMARY KEY (movie_id),
    CONSTRAINT fk_movie_age_rating FOREIGN KEY (age_rating_id)
        REFERENCES age_rating (age_rating_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_movie_title CHECK (CHAR_LENGTH(TRIM(title)) > 0),
    CONSTRAINT ck_movie_duration CHECK (duration_minutes BETWEEN 1 AND 600),
    CONSTRAINT ck_movie_poster CHECK (poster_url IS NULL OR REGEXP_LIKE(poster_url, '^https?://[^[:space:]]+$', 'i')),
    CONSTRAINT ck_movie_trailer CHECK (trailer_url IS NULL OR REGEXP_LIKE(trailer_url, '^https?://[^[:space:]]+$', 'i')),
    INDEX idx_movie_age_rating (age_rating_id),
    INDEX idx_movie_release_date (release_date),
    INDEX idx_movie_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE movie_genre (
    movie_id INT UNSIGNED NOT NULL,
    genre_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (movie_id, genre_id),
    CONSTRAINT fk_movie_genre_movie FOREIGN KEY (movie_id)
        REFERENCES movie (movie_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_movie_genre_genre FOREIGN KEY (genre_id)
        REFERENCES genre (genre_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    INDEX idx_movie_genre_genre (genre_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE movie_country (
    movie_id INT UNSIGNED NOT NULL,
    country_code CHAR(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    PRIMARY KEY (movie_id, country_code),
    CONSTRAINT fk_movie_country_movie FOREIGN KEY (movie_id)
        REFERENCES movie (movie_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_movie_country_code CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE movie_language (
    movie_language_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    movie_id INT UNSIGNED NOT NULL,
    language_code VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (movie_language_id),
    CONSTRAINT uq_movie_language UNIQUE (movie_id, language_code),
    CONSTRAINT fk_movie_language_movie FOREIGN KEY (movie_id)
        REFERENCES movie (movie_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_movie_language_code CHECK (REGEXP_LIKE(language_code, '^[a-z]{2,3}(-[A-Z]{2})?$', 'c')),
    CONSTRAINT ck_movie_language_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ============================================================
-- 2. CINEMAS, HALLS AND SEATS
-- ============================================================
CREATE TABLE cinema (
    cinema_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    location VARCHAR(150) NOT NULL,
    name VARCHAR(150) NOT NULL,
    address VARCHAR(255) NOT NULL,
    phone VARCHAR(32) NULL,
    email VARCHAR(254) NULL,
    timezone VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (cinema_id),
    CONSTRAINT ck_cinema_location CHECK (CHAR_LENGTH(TRIM(location)) > 0),
    CONSTRAINT ck_cinema_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    CONSTRAINT ck_cinema_address CHECK (CHAR_LENGTH(TRIM(address)) > 0),
    CONSTRAINT ck_cinema_phone CHECK (phone IS NULL OR CHAR_LENGTH(TRIM(phone)) > 0),
    CONSTRAINT ck_cinema_email CHECK (email IS NULL OR REGEXP_LIKE(email, '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')),
    CONSTRAINT ck_cinema_timezone CHECK (CHAR_LENGTH(TRIM(timezone)) > 0),
    CONSTRAINT ck_cinema_active CHECK (is_active IN (0, 1)),
    INDEX idx_cinema_location (location)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE screen_type (
    screen_type_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (screen_type_id),
    CONSTRAINT uq_screen_type_name UNIQUE (name),
    CONSTRAINT ck_screen_type_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE hall (
    hall_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    cinema_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT NULL,
    screen_type_id INT UNSIGNED NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (hall_id),
    CONSTRAINT fk_hall_cinema FOREIGN KEY (cinema_id)
        REFERENCES cinema (cinema_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_hall_screen_type FOREIGN KEY (screen_type_id)
        REFERENCES screen_type (screen_type_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_hall_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
    CONSTRAINT ck_hall_active CHECK (is_active IN (0, 1)),
    INDEX idx_hall_cinema (cinema_id),
    INDEX idx_hall_screen_type (screen_type_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE seat_type (
    seat_type_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (seat_type_id),
    CONSTRAINT uq_seat_type_name UNIQUE (name),
    CONSTRAINT ck_seat_type_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE seat (
    seat_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    hall_id INT UNSIGNED NOT NULL,
    row_label VARCHAR(10) NOT NULL,
    seat_number SMALLINT UNSIGNED NOT NULL,
    seat_type_id INT UNSIGNED NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (seat_id),
    CONSTRAINT uq_seat_position UNIQUE (hall_id, row_label, seat_number),
    CONSTRAINT fk_seat_hall FOREIGN KEY (hall_id)
        REFERENCES hall (hall_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_seat_seat_type FOREIGN KEY (seat_type_id)
        REFERENCES seat_type (seat_type_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_seat_row_label CHECK (CHAR_LENGTH(TRIM(row_label)) > 0 AND row_label = TRIM(row_label)),
    CONSTRAINT ck_seat_number CHECK (seat_number > 0),
    CONSTRAINT ck_seat_active CHECK (is_active IN (0, 1)),
    INDEX idx_seat_hall_active (hall_id, is_active),
    INDEX idx_seat_seat_type (seat_type_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ============================================================
-- 3. SHOWTIMES AND TARIFFS
-- ============================================================
CREATE TABLE showtime (
    showtime_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    movie_language_id INT UNSIGNED NOT NULL,
    hall_id INT UNSIGNED NOT NULL,
    starts_at DATETIME(3) NOT NULL COMMENT 'UTC',
    status ENUM('Scheduled', 'Cancelled', 'Completed') CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'Scheduled',
    PRIMARY KEY (showtime_id),
    CONSTRAINT fk_showtime_movie_language FOREIGN KEY (movie_language_id)
        REFERENCES movie_language (movie_language_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_showtime_hall FOREIGN KEY (hall_id)
        REFERENCES hall (hall_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_showtime_status CHECK (status IN ('Scheduled', 'Cancelled', 'Completed')),
    INDEX idx_showtime_hall_starts (hall_id, starts_at),
    INDEX idx_showtime_language_starts (movie_language_id, starts_at),
    INDEX idx_showtime_starts_status (starts_at, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE ticket_category (
    category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    description TEXT NULL,
    PRIMARY KEY (category_id),
    CONSTRAINT uq_ticket_category_name UNIQUE (name),
    CONSTRAINT ck_ticket_category_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE showtime_price (
    showtime_id INT UNSIGNED NOT NULL,
    seat_type_id INT UNSIGNED NOT NULL,
    category_id INT UNSIGNED NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    service_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    PRIMARY KEY (showtime_id, seat_type_id, category_id),
    CONSTRAINT fk_showtime_price_showtime FOREIGN KEY (showtime_id)
        REFERENCES showtime (showtime_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_showtime_price_seat_type FOREIGN KEY (seat_type_id)
        REFERENCES seat_type (seat_type_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_showtime_price_category FOREIGN KEY (category_id)
        REFERENCES ticket_category (category_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_showtime_price_price CHECK (price >= 0),
    CONSTRAINT ck_showtime_price_fee CHECK (service_fee >= 0),
    INDEX idx_showtime_price_seat_type (seat_type_id),
    INDEX idx_showtime_price_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ============================================================
-- 4. USERS, BOOKINGS AND TICKETS
-- ============================================================
-- Серійний ключ Better Auth — user.id. Зовнішні ключі зберігають свої назви.
-- user, session, account і verification уже входять у схему.
CREATE TABLE `user` (
    id INT NOT NULL AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    emailVerified TINYINT(1) NOT NULL,
    image TEXT NULL,
    createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updatedAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    username VARCHAR(255) NULL,
    displayUsername TEXT NULL,
    role TEXT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY email (email),
    UNIQUE KEY username (username),
    CONSTRAINT ck_user_username CHECK (
        username IS NULL OR (CHAR_LENGTH(TRIM(username)) > 0 AND username = TRIM(username))
    ),
    CONSTRAINT ck_user_role CHECK (
        role IS NULL OR role COLLATE utf8mb4_bin IN ('client', 'admin')
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `session` (
    id INT NOT NULL AUTO_INCREMENT,
    expiresAt TIMESTAMP(3) NOT NULL,
    token VARCHAR(255) NOT NULL,
    createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updatedAt TIMESTAMP(3) NOT NULL,
    ipAddress TEXT NULL,
    userAgent TEXT NULL,
    userId INT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY token (token),
    INDEX session_userId_idx (userId),
    CONSTRAINT fk_auth_session_user FOREIGN KEY (userId)
        REFERENCES `user` (id) ON DELETE CASCADE ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `account` (
    id INT NOT NULL AUTO_INCREMENT,
    accountId TEXT NOT NULL,
    providerId TEXT NOT NULL,
    userId INT NOT NULL,
    accessToken TEXT NULL,
    refreshToken TEXT NULL,
    idToken TEXT NULL,
    accessTokenExpiresAt TIMESTAMP(3) NULL,
    refreshTokenExpiresAt TIMESTAMP(3) NULL,
    scope TEXT NULL,
    password TEXT NULL,
    createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updatedAt TIMESTAMP(3) NOT NULL,
    PRIMARY KEY (id),
    INDEX account_userId_idx (userId),
    CONSTRAINT fk_auth_account_user FOREIGN KEY (userId)
        REFERENCES `user` (id) ON DELETE CASCADE ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `verification` (
    id INT NOT NULL AUTO_INCREMENT,
    identifier VARCHAR(255) NOT NULL,
    `value` TEXT NOT NULL,
    expiresAt TIMESTAMP(3) NOT NULL,
    createdAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updatedAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    INDEX verification_identifier_idx (identifier)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE booking (
    booking_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    showtime_id INT UNSIGNED NOT NULL,
    contact_email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL,
    status ENUM('Pending', 'Paid', 'Cancelled', 'Expired') CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'Pending',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT 'UTC',
    PRIMARY KEY (booking_id),
    CONSTRAINT fk_booking_user FOREIGN KEY (user_id)
        REFERENCES `user` (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_booking_showtime FOREIGN KEY (showtime_id)
        REFERENCES showtime (showtime_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_booking_email CHECK (REGEXP_LIKE(contact_email, '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')),
    CONSTRAINT ck_booking_status CHECK (status IN ('Pending', 'Paid', 'Cancelled', 'Expired')),
    INDEX idx_booking_user_created (user_id, created_at),
    INDEX idx_booking_showtime_status_created (showtime_id, status, created_at),
    INDEX idx_booking_status_created (status, created_at),
    INDEX idx_booking_contact_email (contact_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE ticket (
    ticket_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    category_id INT UNSIGNED NOT NULL,
    seat_id INT UNSIGNED NOT NULL,
    booking_id INT UNSIGNED NOT NULL,
    service_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status ENUM('Reserved', 'Active', 'Used', 'Cancelled') CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'Reserved',
    ticket_code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    issued_at DATETIME(3) NULL COMMENT 'UTC',
    used_at DATETIME(3) NULL COMMENT 'UTC',
    deactivated_at DATETIME(3) NULL COMMENT 'UTC',
    price DECIMAL(10,2) NOT NULL,
    PRIMARY KEY (ticket_id),
    CONSTRAINT uq_ticket_code UNIQUE (ticket_code),
    -- Prevent duplicate seats within one booking, not across different bookings.
    CONSTRAINT uq_ticket_booking_seat UNIQUE (booking_id, seat_id),
    CONSTRAINT fk_ticket_category FOREIGN KEY (category_id)
        REFERENCES ticket_category (category_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_ticket_seat FOREIGN KEY (seat_id)
        REFERENCES seat (seat_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_ticket_booking FOREIGN KEY (booking_id)
        REFERENCES booking (booking_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_ticket_price CHECK (price >= 0),
    CONSTRAINT ck_ticket_fee CHECK (service_fee >= 0),
    CONSTRAINT ck_ticket_code CHECK (ticket_code IS NULL OR REGEXP_LIKE(ticket_code, '^[0-9a-f]{64}$', 'c')),
    CONSTRAINT ck_ticket_status CHECK (status IN ('Reserved', 'Active', 'Used', 'Cancelled')),
    -- Code and issue time are created together; unissued tickets have neither.
    CONSTRAINT ck_ticket_issuance CHECK (
        (ticket_code IS NULL AND issued_at IS NULL)
        OR (ticket_code IS NOT NULL AND issued_at IS NOT NULL)
    ),
    CONSTRAINT ck_ticket_lifecycle CHECK (
        (status = 'Reserved' AND issued_at IS NULL AND used_at IS NULL AND deactivated_at IS NULL)
        OR (status = 'Active' AND issued_at IS NOT NULL AND used_at IS NULL AND deactivated_at IS NULL)
        OR (status = 'Used' AND issued_at IS NOT NULL AND used_at IS NOT NULL AND deactivated_at IS NULL)
        OR (status = 'Cancelled' AND deactivated_at IS NOT NULL)
    ),
    CONSTRAINT ck_ticket_used_time CHECK (
        used_at IS NULL OR (issued_at IS NOT NULL AND used_at >= issued_at)
    ),
    CONSTRAINT ck_ticket_deactivated_time CHECK (
        deactivated_at IS NULL OR (
            (issued_at IS NULL OR deactivated_at >= issued_at)
            AND (used_at IS NULL OR deactivated_at >= used_at)
        )
    ),
    INDEX idx_ticket_seat (seat_id),
    INDEX idx_ticket_category (category_id),
    INDEX idx_ticket_booking_status (booking_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
