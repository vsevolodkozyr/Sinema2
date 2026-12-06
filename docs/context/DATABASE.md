# Database reference — read before touching SQL

## 1. Status, sources and safety

The owner confirms the full database is already implemented, and explicitly identifies **only these three uploaded SQL scripts as the database setup sources**. The physical domain reference below was checked directly against those exact files, not reconstructed from the older GitHub setup script or KT1 diagram. GitHub commit `af70eb9cc6ef144c1827715d068642831406f113` remains the application-code baseline. Better Auth is already implemented; its post-setup physical schema is not fully described by the three SQL files.

| Authoritative setup file | Purpose | Important caveat |
|---|---|---|
| `sinema_schema.sql` | Domain DDL: 17 table definitions; six catalogue definitions are commented out (lines 7–76), eleven active CREATE TABLE statements (lines 80–290). | Assumes the catalogue already exists; does not by itself create a fresh complete database. The `user` and `booking.user_id` definitions are the original pre-auth-adaptation contract. |
| `sinema_integrity.sql` | One procedure and seven triggers, installed after domain schema. | SQL checks do not replace service transactions or locking. |
| `sinema_seed.sql` | One-time demo dataset for pre-existing movie IDs 1–9 and eleven empty non-catalogue tables. | Assumes original user columns; do not rerun on an existing or Better Auth-adapted database. |

**Source precedence:** for intended original physical domain definitions, use these three files; for current physical deployment, use read-only live DDL. Other SQL files in GitHub are historical/reference artifacts only, not additional confirmed setup inputs. In particular, do not infer that `setUp.sql` or the generated Better Auth migration was executed. Do not execute anything to force the live DB to match a source file. KT1 model = 17 domain relations, 44 meaningful non-key attributes, 19 one-to-many relationships in the report; Better Auth infrastructure extends that model.

Uploaded source fingerprints (SHA-256 of exact uploaded bytes, including line endings; a changed file needs re-review):

| File | Lines | SHA-256 |
|---|---:|---|
| `sinema_schema.sql` | 294 | `5f0f601fa2db9dcbad85fc3d7e321910d4b2ef74e4b6f72e0cf1ea6fa966cd6a` |
| `sinema_integrity.sql` | 233 | `219b104e4a43a1af40b60972933c47654c91ec88ae4250b618ca5748ec6ca966` |
| `sinema_seed.sql` | 270 | `a1fdac2f79e293bfbc568fb530a269bed8218a4b368bc7484fe234b2d4ea673b` |

Owner-run read-only preflight in the intended schema. Use the same connection defaults as the application and keep credentials private.

```sql
SELECT DATABASE(), VERSION(), @@session.time_zone, @@system_time_zone, @@session.sql_mode,
       @@lower_case_table_names, @@collation_database, TIMEDIFF(NOW(), UTC_TIMESTAMP()) AS utc_offset;
SHOW TABLES;
SHOW CREATE TABLE age_rating;
SHOW CREATE TABLE genre;
SHOW CREATE TABLE movie;
SHOW CREATE TABLE movie_genre;
SHOW CREATE TABLE movie_country;
SHOW CREATE TABLE movie_language;
SHOW CREATE TABLE `user`;
SHOW CREATE TABLE `account`;
SHOW CREATE TABLE `session`;
SHOW CREATE TABLE `verification`;
SHOW CREATE TABLE booking;
SHOW CREATE TABLE ticket;
SHOW TRIGGERS;
SHOW CREATE PROCEDURE assert_showtime_slot;
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, ORDINAL_POSITION;
SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, UPDATE_RULE, DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE();
```

Also inspect all relevant `SHOW CREATE TABLE` output, indexes, checks, FK target columns and signedness. If DB unavailable, report that and code against checked-in verified definitions only where unambiguous. Do not invent auth-column mapping. Do not expose row values, tokens, passwords or connection strings. MySQL 8+, InnoDB, UTC, strict SQL mode; validate runtime support for CHECK, JSON aggregation, `REGEXP_LIKE` and collation. `sinema_seed.sql` says MySQL 8.0.16+. Ensure session `time_zone='+00:00'` for pooled connections and auth-related timestamps; mysql2 `timezone:'Z'` alone only controls driver conversions. Set session settings safely for acquired connections or DB configuration, never `SET GLOBAL` casually. `DATETIME(3)` UTC has no timezone metadata. Release `DATE` is calendar date. Treat DB DATETIME and DATE explicitly in DTOs (UTC ISO string with Z for instants, YYYY-MM-DD for dates); avoid host timezone conversion bugs. Use cinema IANA timezone at display/input boundaries, handle DST gaps/ambiguity. Use UTC server/database clock for eligibility and expiry.

## 2. Physical domain dictionary (verified against uploaded sinema_schema.sql)

Abbreviations: `U32` = INT UNSIGNED, `U16` = SMALLINT UNSIGNED, `AI` = AUTO_INCREMENT, `PK` = primary key, `FK` = foreign key, `NN` = NOT NULL, `?` = NULL allowed, `D3` = DATETIME(3) UTC, `money` = DECIMAL(10,2). All listed fields NN unless indicated. Case of logical table names below is lowercase, used by current repository. All names in the supplied schema use lowercase; the six catalogue CREATE statements are comments, so inspect their actual physical names before querying. Except specifically mentioned, FKs use DELETE RESTRICT / UPDATE RESTRICT in revised schema.

### Catalogue (6 tables)

| Table | Columns (exact SQL names) | Keys / rules |
|---|---|---|
| `age_rating` | `age_rating_id U32 AI`, `code VARCHAR(10)` | PK id, unique code, trimmed nonempty |
| `genre` | `genre_id U32 AI`, `name VARCHAR(50)` | PK id, unique nonempty name |
| `movie` | `movie_id U32 AI`, `title VARCHAR(255)`, `description TEXT?`, `duration_minutes U16`, `release_date DATE`, `age_rating_id U32`, `poster_url VARCHAR(500)?`, `trailer_url VARCHAR(500)?` | PK movie_id; FK rating; title nonempty; duration 1..600; nullable http(s) URL checks; duplicate titles allowed; indexes age_rating_id/release_date/title |
| `movie_genre` | `movie_id U32`, `genre_id U32` | PK (movie_id,genre_id); FK movie CASCADE, genre RESTRICT; genre index |
| `movie_country` | `movie_id U32`, `country_code CHAR(2)` | PK (movie_id,country_code); FK movie CASCADE; `[A-Z]{2}`; revised ascii_bin; actual ISO code validity in service |
| `movie_language` | `movie_language_id U32 AI`, `movie_id U32`, `language_code VARCHAR(10)`, `is_active TINYINT(1) DEFAULT 1` | PK id; UNIQUE (movie_id,language_code); code shape `[a-z]{2,3}(-[A-Z]{2})?`; active 0/1; commented definition specifies FK movie RESTRICT; verify actual installed rule; preserve language IDs referenced by showtime |

Revised catalogue DDL uses utf8mb4_0900_ai_ci, stricter URL whitespace check and binary ascii codes. All six catalogue definitions are commented out; the seed explicitly assumes existing catalogue rows. The supplied files do not establish which exact DDL created those existing tables or which collation/FK rules are installed. Do not import constraints from a different historical setup script as facts. App's MovieForm requires nonempty description and at least one genre/country/language although SQL may permit absence. Country/language names resolved externally (countries-list), not additional DB dictionary rows. Keep original code if lookup unavailable, display code fallback; legacy seed mentions `ua` (not ISO language code `uk`); audit before correcting, never silently merge or change an existing referenced language.

### Infrastructure (5 tables)

| Table | Columns | Keys / rules |
|---|---|---|
| `cinema` | `cinema_id U32 AI`, `location VARCHAR(150)`, `name VARCHAR(150)`, `address VARCHAR(255)`, `phone VARCHAR(32)?`, `email VARCHAR(254)?`, `timezone VARCHAR(64) ascii_bin`, `is_active TINYINT(1) DEFAULT 1` | PK id; required nonblank location/name/address/timezone; email shape, nullable nonblank phone; active 0/1; index location; no unique cinema name rule |
| `screen_type` | `screen_type_id U32 AI`, `name VARCHAR(50)` | PK id, unique nonblank name |
| `hall` | `hall_id U32 AI`, `cinema_id U32`, `name VARCHAR(100)`, `description TEXT?`, `screen_type_id U32`, `is_active TINYINT(1) DEFAULT 1` | PK id; FK cinema and screen_type; name nonblank; active 0/1; FK indexes; no unique hall name rule |
| `seat_type` | `seat_type_id U32 AI`, `name VARCHAR(50)` | PK id, unique nonblank name |
| `seat` | `seat_id U32 AI`, `hall_id U32`, `row_label VARCHAR(10)`, `seat_number U16`, `seat_type_id U32`, `is_active TINYINT(1) DEFAULT 1` | PK id; UNIQUE (hall_id,row_label,seat_number); FK hall and seat_type; nonblank trimmed row, number >0; active 0/1; indexes (hall_id,is_active), seat_type_id |

Physical seats belong to halls; no per-showtime seat copies. Hall capacity = count of active seats. Row/number not globally unique; no x/y layout or aisle columns. Render from stored row/number (gaps possible); arbitrary geometry requires approved schema extension. No stored `capacity`.

### Scheduling and tariffs (3 tables)

| Table | Columns | Keys / rules |
|---|---|---|
| `showtime` | `showtime_id U32 AI`, `movie_language_id U32`, `hall_id U32`, `starts_at D3`, `status ENUM('Scheduled','Cancelled','Completed') DEFAULT 'Scheduled'` | PK id; FK language and hall; indexes (hall_id,starts_at), (movie_language_id,starts_at), (starts_at,status); enum ascii_bin exact casing; no stored end time |
| `ticket_category` | `category_id U32 AI`, `name VARCHAR(50)`, `description TEXT?` | PK category_id; unique nonblank name |
| `showtime_price` | `showtime_id U32`, `seat_type_id U32`, `category_id U32`, `price money`, `service_fee money DEFAULT 0.00` | PK (showtime_id,seat_type_id,category_id); FK showtime CASCADE, type/category RESTRICT; amounts >=0; indexes type/category |

No currency column. Seed comments describe USD; confirm display currency before changing. No tariff ID, no independent booking fee. Tariff row matches all three PK parts. Missing tariff != free. Price including fee = price + service_fee. Starting price = MIN(price+service_fee) over applicable available tariffs (define eligible seat types/availability consistently; no tariff -> unavailable, not zero). Do not compute `MIN(price)+MIN(service_fee)` separately. DECIMAL mysql2 default string behavior: use exact decimal/validated integer cents, not unsafe float arithmetic or decimalNumbers blindly. Zero price allowed by DDL. Keep tariff changes separate from historical snapshots.

### Users, bookings, tickets (3 tables)

**Important: the supplied schema actively defines the original domain user table, but does not contain the subsequent Better Auth integration DDL. Actual adapted columns must be inspected.** Supplied `user` definition: `user_id U32 AI PK`, `username VARCHAR(64)` unique trimmed nonblank, `email VARCHAR(254)` unique, `password_hash VARCHAR(255)` nonempty, `role ENUM('client','admin') DEFAULT 'client'`, `created_at D3 DEFAULT CURRENT_TIMESTAMP(3)`. Old DDL is NOT the instruction to recreate this table or store new passwords there. See section 4.

| Table | Columns | Keys / rules |
|---|---|---|
| `booking` | `booking_id U32 AI`, `user_id U32` (legacy FK type; verify live), `showtime_id U32`, `contact_email VARCHAR(254)`, `status ENUM('Pending','Paid','Cancelled','Expired') DEFAULT 'Pending'`, `created_at D3 DEFAULT CURRENT_TIMESTAMP(3)` | PK booking_id; FK user and showtime RESTRICT; email shape; indexes (user_id,created_at), (showtime_id,status,created_at), (status,created_at), contact_email |
| `ticket` | `ticket_id U32 AI`, `category_id U32`, `seat_id U32`, `booking_id U32`, `service_fee money DEFAULT 0.00`, `status ENUM('Reserved','Active','Used','Cancelled') DEFAULT 'Reserved'`, `ticket_code VARCHAR(64) ascii_bin?`, `issued_at D3?`, `used_at D3?`, `deactivated_at D3?`, `price money` | PK ticket_id; UNIQUE ticket_code (multiple NULL allowed), UNIQUE (booking_id,seat_id); FKs category/seat/booking RESTRICT; indexes seat_id, category_id, (booking_id,status); money >=0; code regex `^[0-9a-f]{64}$` |

Ticket CHECK lifecycle: code and issued_at both NULL or both nonnull. Reserved: issued/used/deactivated NULL. Active: issued nonnull, used/deactivated NULL. Used: issued and used nonnull, deactivated NULL. Cancelled: deactivated nonnull, preserve original code/issue/use history. used_at >= issued_at; deactivated_at >= issue/use where present. Do not reuse codes or delete tickets. Ticket code is admission token, not internal ID or secret auth token. Use cryptographic 32-byte random hex (64 lowercase characters), collision handling under unique key.

## 3. Relationship graph and normalization

```mermaid
erDiagram
    AGE_RATING ||--o{ MOVIE : rates
    MOVIE ||--o{ MOVIE_GENRE : has
    GENRE ||--o{ MOVIE_GENRE : categorizes
    MOVIE ||--o{ MOVIE_COUNTRY : produced_in
    MOVIE ||--o{ MOVIE_LANGUAGE : version
    CINEMA ||--o{ HALL : houses
    SCREEN_TYPE ||--o{ HALL : format
    HALL ||--o{ SEAT : contains
    SEAT_TYPE ||--o{ SEAT : classifies
    MOVIE_LANGUAGE ||--o{ SHOWTIME : screened
    HALL ||--o{ SHOWTIME : hosts
    SHOWTIME ||--o{ SHOWTIME_PRICE : tariff
    SEAT_TYPE ||--o{ SHOWTIME_PRICE : priced_for
    TICKET_CATEGORY ||--o{ SHOWTIME_PRICE : priced_for
    USER ||--o{ BOOKING : owns
    SHOWTIME ||--o{ BOOKING : for
    BOOKING ||--|{ TICKET : contains
    SEAT ||--o{ TICKET : assigned
    TICKET_CATEGORY ||--o{ TICKET : category
```

Important join paths: movie detail → rating/genres/countries/languages; screening → movie_language → movie and screening → hall → cinema/screen_type; seat → hall/seat_type; ticket → booking → showtime (never `ticket.showtime_id`); ticket → seat/category; booking → user (verify FK target); tariff → showtime/type/category. Do not add movie_id/cinema_id to showtime or hall_id to ticket just for convenient joins. 1NF: genres/countries represented as relations, not comma strings; 2NF composite tariff depends on all three dimensions; 3NF avoids transitive showtime dependence on ticket. Ticket price and fee are immutable reservation-time facts, not redundant current tariff. Count capacity, end time, availability, totals and statistics from base data. Keep generated/aggregated values in DTOs or views, not mutable columns.

## 4. Better Auth schema drift — important blocker for fresh initialization, not a request to reimplement

**Owner-confirmed deployment, 2026-12-06.** The owner inspected the two identity foreign keys in the active Sinema2 database. Both `booking.user_id INT` and `session.userId INT` reference `user.id INT`. All three columns are signed. Checkout accepts the positive signed serial ID from the authenticated Better Auth session and binds it directly to the ownership predicate. This metadata result supersedes the original user-key description for checkout. It establishes no other deployed DDL.

The following is application/repository evidence only, not a fourth database setup source. None of the three uploaded scripts defines `account`, `session` or `verification`. `auth.ts` uses serial IDs, database db, username plugin, role as additional field. The checked-in, non-authoritative Better Auth generated migration proposes adding `user.name`, `emailVerified`, `image`, `createdAt`, `updatedAt`, `displayUsername`, creates `session`, `account`, `verification` (serial integer id). Session columns: id, expiresAt, token(unique), createdAt, updatedAt, ipAddress?, userAgent?, userId FK to user(id). Account: id, accountId, providerId, userId FK, accessToken?, refreshToken?, idToken?, accessTokenExpiresAt?, refreshTokenExpiresAt?, scope?, password?, createdAt, updatedAt. Verification: id, identifier, value, expiresAt, createdAt, updatedAt. That generated migration references user(id) rather than the supplied schema’s user_id; signed INTEGER not necessarily U32; inspect real schema. Credential password belongs to Better Auth account per adapter; never insert manually into old `password_hash` or copy unverified legacy hashes. The generated migration itself warns about adding a required name column to populated users; it is not among the owner’s setup files and must not be run as-is. The exact manually applied rename/drop/backfill/constraint changes are not present in inspected source. The user states it works; preserve and document live actual schema with no secrets. Check booking.user_id FK type/target and session.user.id representation; parse serial IDs strictly without unsafe coercion. No unrestricted user delete: booking history preserved; Better Auth account/session cascade semantics do not override booking FK. Ensure registration creates a valid client row; admin role assigned via controlled server/admin process, never signup input.

## 5. Integrity script: actual procedure and triggers

The uploaded `sinema_integrity.sql` defines `assert_showtime_slot(p_exclude_id,p_movie_language_id,p_hall_id,p_starts_at,p_require_active)` and 7 triggers. Triggers use SIGNAL SQLSTATE '45000' and specific messages. Source is defense-in-depth, not full concurrency protection. Confirm installed versions. Never disable them to pass tests.

| Object | Enforces | SIGNAL / caveat |
|---|---|---|
| `assert_showtime_slot` | valid references, active language/hall/cinema when required; no non-Cancelled overlapping interval in same hall, excludes current ID | SHOWTIME_INVALID_REFERENCES, SHOWTIME_CONFLICT; service must lock hall and current-read |
| `trg_showtime_bi` | slot check for non-Cancelled insertion | Does not itself forbid inserting past Scheduled or Completed; service must constrain normal creation |
| `trg_showtime_bu` | identifying movie_language_id/hall_id/starts_at immutable once ANY ticket exists, including cancelled/expired; only Scheduled→Cancelled/Completed; recheck changed slot | SHOWTIME_HAS_TICKETS, SHOWTIME_INVALID_TRANSITION; service must cancel related bookings/tickets, not just status |
| `trg_booking_bi` | starts Pending | BOOKING_MUST_START_PENDING |
| `trg_booking_bu` | user_id/created_at immutable; showtime_id immutable if ticket exists; Pending→Paid/Cancelled/Expired only; Paid requires at least one Reserved ticket before update | BOOKING_IMMUTABLE_FIELDS, BOOKING_SHOWTIME_IMMUTABLE, BOOKING_INVALID_TRANSITION, BOOKING_HAS_NO_RESERVED_TICKETS; Paid cannot transition to Cancelled under current trigger |
| `trg_ticket_bi` | starts Reserved; booking Pending, screening Scheduled/future, same hall, seat/hall/cinema/language active; matching tariff and exact snapshot | TICKET_MUST_START_RESERVED, TICKET_INVALID_SEAT_OR_SHOWTIME, TARIFF_NOT_FOUND, TARIFF_SNAPSHOT_MISMATCH; does not enforce TTL, duplicate seat across bookings or booking ownership |
| `trg_ticket_bu` | booking/seat/category/price/fee immutable; previously set code/timestamps immutable; Reserved→Active/Cancelled, Active→Used/Cancelled, Used→Cancelled; cancellation cannot invent history; Active/Used requires Paid booking | TICKET_IMMUTABLE_FIELDS, TICKET_HISTORY_IMMUTABLE, TICKET_INVALID_TRANSITION, TICKET_CANCELLATION_HISTORY_INVALID, TICKET_BOOKING_NOT_PAID |
| `trg_ticket_bd` | no ticket deletion | TICKET_DELETE_FORBIDDEN |

Count clarification: showtime 2 + booking 2 + ticket 3 = seven triggers plus procedure. Translate known SIGNAL messages to AppError (e.g. SHOWTIME_CONFLICT, SHOWTIME_HAS_TICKETS→RECORD_IN_USE, TARIFF_NOT_FOUND→VALIDATION_ERROR or SHOWTIME_UNAVAILABLE depending context); distinguish MySQL duplicate-key/FK/CHECK error from internal DB outage. Do not use blanket success or leak sqlMessage. Service must validate invariants before DML and interpret races.

## 6. Seed / migrations / indices

### Exact seed contract and fixture inventory

The owner-provided `sinema_seed.sql` is a historical one-time development seed, not a migration or a repeatable application startup routine. It selects `sinema`, sets UTC, defines `seed_sinema_demo_v1`, starts one transaction with an exception handler (`ROLLBACK; RESIGNAL`), calls the procedure, drops it, and prints verification SELECTs. It rejects any nonempty table among the eleven non-catalogue tables (`SEED_REQUIRES_11_EMPTY_TABLES`) and missing movie IDs 1–9 (`EXPECTED_MOVIE_IDS_1_TO_9`). Do not execute it against the current database, which is already populated. The seed contains demo credential data for the original user table; do not copy it into documentation, logs, or new Better Auth accounts.

| Source lines | What the seed actually creates or checks |
|---|---|
| 42–59 | Adds missing active `en` language versions for movies 1–9 and `uk` for 7–9 without replacing existing IDs. Existing `ua` values intentionally untouched; aborts if an active English version is missing. |
| 61–74 | Five screen types: 2D, 3D, IMAX, 4DX, Dolby Cinema. Five seat types: Standard, Premium, Recliner, Accessible, Companion. Five ticket categories: Adult, Child, Student, Senior, Discount. Use DB IDs/labels, never hardcode these values in application validation. |
| 76–92 | Five fictional cinemas: Kyiv, Lviv, Odesa, Dnipro, Kharkiv (last inactive), timezone `Europe/Kyiv`. Eight halls; halls 1–6 active, 7–8 inactive. |
| 94–115 | Generates 566 physical seat rows if executed successfully: hall sizes 8×12, 7×10, 9×12, 6×8, 8×10, 7×12, 5×8, 5×8. Halls 7–8 entirely inactive; last seat of row A disabled in each active hall (480 active seats in total). D1/D2 accessible/companion; last row recliner, penultimate premium, others standard (with D1/D2 taking precedence). Counts are fixture expectations, not live DB counts. |
| 116–152 | Four Scheduled screenings per movie, IDs `movie_id*10+slot`, future dates relative to execution and not before movie release; morning 08:00 UTC, evening 19:00 UTC, date parity/hall selection avoids overlaps. Adds up to nine historical Completed screenings with no sales, conditional on release date, and one Cancelled screening ID 16. Never assume these dates are still future at runtime. |
| 154–167 | Creates all five category tariffs for each active seat type in each screening's hall. Base USD 10.00 + screen surcharge (3D 2, IMAX 5, 4DX 4, Dolby Cinema 3) + seat surcharge (Premium 3, Recliner 6) + category adjustment (Child -3, Student -2, Senior -2, Discount -4) + evening surcharge 2 for UTC hour >=18; fee 1.50. These are seed values only, not a runtime pricing formula: read `showtime_price`. No currency column. |
| 169–178 | One demo admin, six demo clients using original `user_id`, `password_hash`, `created_at`; these are not evidence of valid Better Auth accounts. |
| 180–218 | Creates bookings as Pending, IDs `showtime_id*10+ordinal`, then Reserved tickets from exact tariffs. Slot 1 contains paid examples and, for movies 1–3, pending/cancelled/expired examples; slot 3 contains recliner paid examples; slots 2/4 have no sales. Aborts if a booking has no tickets. |
| 220–243 | Booking Paid before ticket Active, sets unique-format lowercase 64-hex codes and issued_at; cancellation/expiry update bookings and ticket deactivation together; verifies no duplicate blocking seat/showtime and commits. Seed audit treats every Pending/Reserved as blocking at seed time; actual application must incorporate configured TTL. |
| 246–270 | Prints eleven table counts, upcoming screening counts, and booking/ticket status counts. No historical paid or Used tickets are seeded. |

Seed fixture IDs and counts are not business rules. Do not hardcode any seed ID, layout, category or price in application code. Current trigger allows Reserved inserts only for future screenings; historical sales and Used tickets in tests must follow a legitimate lifecycle (create future fixture, then advance a controlled test clock or use an approved fixture strategy), never disable production triggers. For further test seeds, use an isolated DB and actual Better Auth signup/test fixtures after checking live auth DDL. If a fresh install is explicitly requested, design a consolidated reproducible migration chain separately; the supplied three scripts do not bootstrap the already-existing catalogue or encode all auth adaptations. No schema changes are authorized by this documentation.

### Exact integrity source map

`sinema_integrity.sql`: procedure lines 15–51; showtime insert trigger 53–60; showtime update 62–88; booking insert 90–96; booking update 98–122; ticket insert 126–167; ticket update 169–209; ticket delete 213–218; final service responsibilities 222–233. Use the actual SQL for exact SIGNAL strings and condition semantics. The seven triggers are not an exhaustive cross-table consistency mechanism: no automatic cascade cancellation/expiry, no duplicate-seat-across-bookings guard, no release-date check, no fixed TTL, no ownership validation. These are service-layer responsibilities.

Indexes already target showtime/hall/start, booking/showtime/status/created, ticket/seat and booking/status, tariff composite PK, seat/hall active, movie/rating/release/title, genre joins. Use EXPLAIN for new filter/report queries, avoid joining unaggregated seats and tickets, do not add redundant indices blindly. SQL examples in context are illustrative query patterns; verify actual schema, aliases, parameter types and test with MySQL before shipping.

## Owner verification for the admin movie catalogue

**Purpose and reason.** Confirm the deployed catalogue identifiers, auth key types, installed integrity rules and connection settings. The setup files omit deployed auth adaptations and comment out the six catalogue definitions. Run the read-only preflight in section 1 first. If casing differs in `SHOW TABLES`, use the exact returned names. Compare the trigger definitions with `sinema_integrity.sql` and the catalogue columns with section 2. Confirm the adapted booking FK from `SHOW CREATE TABLE booking` and the user primary key. UTC offset should be zero and the session SQL mode should include a strict mode. A separate SQL client shows that client's session settings. Confirm the application's connection defaults separately if they differ.

**Impact, risks and recovery.** The preflight reads metadata. It requires permission to view definitions and may briefly hold metadata locks. It changes no records or objects and needs no rollback. Return only relevant column types, FK mappings, mode/offset, trigger/procedure findings and discrepancies. Omit connection strings, account/host definers, credentials, cookie values and auth rows.

**Application verification.** Use a disposable test copy and accounts you control. Sign in, refresh, sign out, and check guest and client access to the admin URL. Confirm the admin can open the movie list and add form. Submit an invalid duration, then submit one valid movie with the distinct test title `Sinema QA 50%_`, two available genres, a rating, country and language. Expect one success, navigation to the list and the same values after refresh. A valid submission commits one movie and the selected associations to the test copy. For a lookup outage, block the directory request in the browser and retry it after restoring the connection. For a runtime rollback check, first use the disposable application checkout with a debugger or a temporary thrown error just after the movie language insert, before commit. Submit the unused test title, expect an error, and run the query below to confirm zero matching movies. Remove the injected failure before repeating the successful create test. Keep FK checks and triggers enabled.

Use this read-only query on the test copy to compare the saved record and associations with the form. It returns one row per matching movie. Run it before creating the fixture to confirm the title is unused and after saving to verify the counts and values.

```sql
SELECT m.movie_id, m.title, m.duration_minutes, m.release_date, ar.code AS age_rating,
       (SELECT GROUP_CONCAT(g.name ORDER BY g.name)
          FROM movie_genre mg JOIN genre g ON g.genre_id = mg.genre_id
         WHERE mg.movie_id = m.movie_id) AS genres,
       (SELECT GROUP_CONCAT(CONCAT(ml.language_code, '=', ml.is_active) ORDER BY ml.language_code)
          FROM movie_language ml WHERE ml.movie_id = m.movie_id) AS languages,
       (SELECT GROUP_CONCAT(mc.country_code ORDER BY mc.country_code)
          FROM movie_country mc WHERE mc.movie_id = m.movie_id) AS countries
FROM movie m
JOIN age_rating ar ON ar.age_rating_id = m.age_rating_id
WHERE m.title = 'Sinema QA 50%_'
ORDER BY m.movie_id;
```

Search for the exact title and the literal substring `50%_`. Combine its rating, one of its genres, equal release bounds and equal duration bounds. Expect the fixture once. Change a bound to exclude it, clear filters and check back navigation. For a dataset larger than 20 movies, check that adjacent pages retain filters and order. The fixture persists after a successful save. Restore the disposable copy from its pre-test snapshot for cleanup. If the browser loses the save response, check the list or query before retrying because duplicate movie titles are valid.

## Milestone 1 editor and reference acceptance

**Purpose and reason.** Verify the new application transactions, deployed FK/trigger behavior and admin screens on a disposable test copy. Use the existing admin and client accounts. Keep the pre-test snapshot for recovery. No database installation or migration is required.

1. In Reference lists, add and rename an unused entry in each list and delete it through the confirmation. Verify duplicate labels fail and that an in-use entry shows its related-record count. Check that the client account cannot open either admin route.
2. Create an unreferenced movie titled `M1 editor check`. Edit its title or description, duration, genres, countries and languages. Remove and reselect one language while another stays active. Compare its language ID before and after. Block the external directory requests, reload the editor and save an unrelated field. Confirm previously saved codes survive. Open two copies of the editor and save different changes; the stale copy should show a conflict and retain the draft. Remove this movie and confirm the movie and its associations disappear.
3. On the disposable copy, choose an existing scheduled movie with a future screening and bookings. Use its actual title in the second query below. Capture the results before and after testing. Attempt a duration change and confirm the save fails. Withdraw the movie, then check future scheduled screenings, ticket states, snapshots and booking states. Past and already-terminal screenings retain their previous states. For a concurrency check, save from two admin sessions at once and verify only one differing edit commits from the same revision.

**Read-only verification SQL.** The first query displays stored language IDs and their active flags. The second follows the normalized booking-to-screening relationship and includes screenings without tickets. Replace the sample title with the chosen fixture title and distinguish duplicate titles by movie ID.

```sql
SELECT m.movie_id, m.title, m.duration_minutes, ml.movie_language_id, ml.language_code, ml.is_active
FROM movie m LEFT JOIN movie_language ml ON ml.movie_id=m.movie_id
WHERE m.title='M1 editor check' ORDER BY m.movie_id, ml.movie_language_id;

SELECT m.movie_id, ml.language_code, ml.is_active, s.showtime_id, s.starts_at,
       s.status AS screening_state, b.booking_id, b.status AS booking_state,
       t.ticket_id, t.status AS ticket_state, t.price, t.service_fee, t.issued_at, t.used_at, t.deactivated_at
FROM movie m JOIN movie_language ml ON ml.movie_id=m.movie_id
JOIN showtime s ON s.movie_language_id=ml.movie_language_id
LEFT JOIN booking b ON b.showtime_id=s.showtime_id
LEFT JOIN ticket t ON t.booking_id=b.booking_id
WHERE m.title='Scheduled test movie'
ORDER BY m.movie_id, s.showtime_id, b.booking_id, t.ticket_id;
```

**Impact, expected results and recovery.** The queries only read records. The UI operations change the chosen fixtures. Hard deletion removes the unreferenced movie, while withdrawal deactivates language versions, cancels future Scheduled screenings and Pending bookings, and invalidates tickets. Paid bookings and historical ticket values are retained. Cancellation is terminal. Restore the disposable snapshot to repeat the withdrawal test. Keep before/after results and admin screenshots for labs 1, 2 and 5.

## Milestone 2 owner acceptance

**Purpose and reason.** Verify the new admin pages against your installed MySQL version, triggers and real concurrent sessions. Isolated tests exercise application decisions and query construction. A migration or setup-script rerun is unnecessary.

**Scope and recovery.** Use a disposable copy with a restorable snapshot. The queries below read domain data and set connection-local variables. The browser steps intentionally change only your selected fixtures and their dependents. Cancellation and completion are terminal, deletion removes unreferenced rows, and deactivation can invalidate several screenings at once. Restore the disposable snapshot to repeat the test. Keep ticket codes and personal data private.

1. Sign in as an administrator. Create a test cinema with an IANA timezone and two halls. Add seats 1 through 3 in one row. Repeat a range that overlaps an existing seat and verify the whole range rolls back. Disable a seat and check the active capacity. Try deleting its hall and the cinema while referenced. A client and a signed-out browser should have no access to the editors.
2. In two independent admin sessions, submit overlapping future starts in the same hall as close together as possible. Exactly one should commit. Save the same start in the second hall, then try the first hall again at the existing screening's exact derived end. Both should succeed. Repeat across midnight. Try a DST gap and fold in a zone that observes DST. Both inputs should explain why a different time is needed. A duration edit on the referenced movie should fail.
3. Before adding tariffs, check the missing price and zero selectable seats. Add a free tariff with zero fee and another with a nonzero fee. Check the starting price, exact price bounds including zero, dates in the cinema timezone, literal title matching, sort, pagination and reset. Remove an offer and confirm the change. Save the same matrix from two tabs after changing one cell in the first. The stale tab should show a conflict and retain its inputs.
4. On a copied **upcoming fixture with existing bookings and tickets**, compare the snapshot query below before and after a tariff edit and again after cancellation. Any ticket, including a cancelled ticket, fixes the slot. Deactivate the hall or cinema of another upcoming fixture. Its future Scheduled screenings should cancel together. An in-progress screening should block deactivation. Reactivation should preserve prior cancellations. A hall with past screenings or bookings should reject layout changes. If a necessary fixture is absent, record that case as pending.
5. Delete an upcoming unbooked screening, including its tariffs. Mark an ended Scheduled fixture Completed and try editing it. Check the pages at a narrow viewport and by keyboard. A rejected mutation should leave entered values available, and reloading should show only committed changes.

**Verification SQL.** Run the overlap query after the competing requests. It uses the two derived endpoints and tests every pair of non-cancelled screenings in a hall. Expect no pairs on a healthy copy. If the copy already contains overlaps, compare before and after the exercise.

```sql
WITH slots AS (
  SELECT s.showtime_id, s.hall_id, s.starts_at,
         DATE_ADD(s.starts_at, INTERVAL m.duration_minutes MINUTE) AS ends_at
  FROM showtime s JOIN movie_language ml USING (movie_language_id)
  JOIN movie m USING (movie_id)
  WHERE s.status <> 'Cancelled'
)
SELECT a.hall_id, a.showtime_id AS first_screening, b.showtime_id AS second_screening
FROM slots a JOIN slots b ON b.hall_id = a.hall_id AND b.showtime_id > a.showtime_id
WHERE a.starts_at < b.ends_at AND b.starts_at < a.ends_at;
```

In the following statements, replace `123` with the screening ID from the edit URL. Use the same ID before and after each operation. The first result gives the UTC interval and physical active capacity. The second shows each stored tariff and its exact total. The third compares ticket snapshots and lifecycle fields without exposing admission codes.

```sql
SET @m2_showtime_id = 123;

SELECT s.showtime_id, c.name AS cinema, c.timezone, h.name AS hall, s.status,
       s.starts_at, DATE_ADD(s.starts_at, INTERVAL m.duration_minutes MINUTE) AS ends_at,
       (SELECT COUNT(*) FROM seat se WHERE se.hall_id = h.hall_id AND se.is_active = 1) AS active_capacity
FROM showtime s JOIN hall h USING (hall_id) JOIN cinema c USING (cinema_id)
JOIN movie_language ml USING (movie_language_id) JOIN movie m USING (movie_id)
WHERE s.showtime_id = @m2_showtime_id;

SELECT st.name AS seat_type, tc.name AS category, p.price, p.service_fee,
       p.price + p.service_fee AS total
FROM showtime_price p JOIN seat_type st USING (seat_type_id)
JOIN ticket_category tc USING (category_id)
WHERE p.showtime_id = @m2_showtime_id ORDER BY st.name, tc.name;

SELECT b.booking_id, b.status AS booking_status, t.ticket_id, t.status AS ticket_status,
       t.price, t.service_fee, t.issued_at, t.used_at, t.deactivated_at,
       SHA2(t.ticket_code, 256) AS code_fingerprint
FROM booking b LEFT JOIN ticket t USING (booking_id)
WHERE b.showtime_id = @m2_showtime_id ORDER BY b.booking_id, t.ticket_id;
```

**Expected evidence.** Tariff edits affect the matrix only. Cancellation retains paid booking status, ticket identifiers, amounts, code fingerprints and earlier issue/use timestamps. Pending bookings become Cancelled. Newly invalidated tickets become Cancelled and receive a deactivation time. A deleted unbooked fixture returns no rows in these checks. Report pass/fail for the cases above and any sanitized error, together with the affected operation. Keep this milestone's owner-acceptance box open until these checks are confirmed.
