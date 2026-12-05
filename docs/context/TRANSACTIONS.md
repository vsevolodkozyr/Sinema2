# Transaction protocols and business invariants

Read DATABASE.md first. KT1 §1.2, §2 and §3.2 require atomic purchases, no double-booking or overlapping screenings, preserved history. The exact owner-uploaded `sinema_integrity.sql` defines defensive triggers (see DATABASE.md for verified source map); all cross-row rules below remain service responsibilities. These protocols are proposed implementation details consistent with the requirements; adapt to existing code if already implemented.

## 1. Transaction infrastructure and lock order

Use mysql2 pool, acquire exactly one connection, set UTC/strict mode as needed, choose READ COMMITTED for next transaction or use current locking reads throughout; begin, execute all transaction queries through the acquired connection, commit, rollback on failure, release in finally. Do not query pool from a repository participating in a transaction. No network calls, PDF, email, user interaction, or long computations while holding locks. No nested independent transactions. Handle deadlock/lock timeout with bounded retry of the entire idempotent operation, not a single failed statement; after commit uncertainty, recover durable state rather than assume rollback. Use stable ordered IDs to acquire multiple locks. All writers (including admin/cleanup/jobs) must obey protocol.

**Proposed global ordering:** where both infrastructure and sales are involved, acquire affected hall rows in ascending ID order, then showtime rows in ascending ID order, then booking rows in ascending ID order, then ticket/seat/tariff records as required by a documented common protocol. Pure purchase/payment/cancel/expiry/admission operations can start at showtime and must not later acquire hall locks out of order. Avoid locking implicit joined rows indiscriminately; design and test cross-table locking, especially FK implicit locks and trigger reads, for deadlocks. To coordinate parent cinema/language/movie duration changes with concurrent showtime creation, use a consistent upstream reference locking order or a common administrative schedule gate, then affected halls/showtimes; all relevant mutations including creation must participate. Lock and revalidate affected sets after obtaining locks; avoid stale lists. For hall moves lock old/new halls; re-read actual old hall and restart on change. For occupancy-affecting infrastructure/price writes, lock relevant showtime(s) before changing rows; new scheduling must coordinate with hall/parent change. Prefer simpler conservative restrictions over complex unsafe edits. Define concurrency tests for all pairs. Do not assume snapshot SELECT is current after waiting for lock.

## 2. Bookability, availability, money

Bookable showtime: status Scheduled, starts_at strictly after authoritative UTC now, active movie_language, hall, cinema. Movie release/advance-sale policy is separate; don't invent a DB rule. Seat belongs to that hall, active, category and tariff exist. Occupancy predicate for selected showtime, seat, server-configured TTL:

```sql
SELECT t.ticket_id, t.seat_id, t.status, b.booking_id
FROM ticket AS t JOIN booking AS b ON b.booking_id=t.booking_id
WHERE b.showtime_id = ? AND t.seat_id IN (/* bound placeholders */)
AND (t.status IN ('Active','Used')
     OR (t.status='Reserved' AND b.status='Pending'
         AND b.created_at > ?))
FOR UPDATE;
```

This is a pattern for current validation inside the showtime lock, not a literal query to execute with an empty list. Bind cutoff = authoritative now minus TTL. At equality deadline is expired. Active/Used block seats regardless of booking status as a defensive interpretation; valid rows must also have Paid booking. For public availability use nonlocking query/snapshot and include active infrastructure/seat conditions; map blocked status, never expose other buyers' details. Count distinct blocked seat IDs or flag via EXISTS to avoid multiplying rows; unexpected multiple blockers = integrity violation, investigate, don't silently proceed. Count free active seats, distinguish physically free vs purchasable with tariff. Quote prices by seat's actual seat_type_id and selected category. Ticket price and service_fee copied from tariff when Reserved inserted, immutable thereafter. Total = SUM(ticket.price+ticket.service_fee). Use exact cents/decimal; client previews advisory. If quote changed before reservation, return PRICE_CHANGED with refreshed quote and ask confirmation; never charge unconfirmed price. Missing tariff is unavailable, not zero. No per-booking fees.

## 3. Booking create

Input: showtime ID, contact email, nonempty distinct list of {seatId, categoryId}, optional expected quote and request-id if idempotency design chosen. Auth via requireClient; resolve authenticated identity to live booking FK (verify Better Auth mapping). Reject arbitrary submitted user_id/status/price. Validate IDs, length, email, duplicates, size limits; cap request to hall capacity and a reasonable configured limit (not specified by KT1). Use server clock after lock acquisition.

1. Begin transaction; lock showtime row by PK `FOR UPDATE`; ensure it exists, is eligible now and references active parents. Check current relevant seat and tariff rows; maintain lock protocol with price and seat changes. Recheck time after waiting.
2. Load all chosen seats from actual hall; exactly one row per requested ID; reject inactive or cross-hall. Verify availability via locking join; reject whole request if any conflict, returning seat IDs/labels if appropriate. No automatic substitution or partial reservations.
3. Load tariff per (showtime,seat_type,category); validate all, compute totals and compare quote. Reject before writes on mismatch.
4. Insert booking Pending (created_at UTC, authenticated user FK, contact email, showtime); insert Reserved ticket per selected seat with exact price and fee, code and lifecycle timestamps NULL. Verify affected row count; trigger validates current tariff and seat membership.
5. Commit. Return booking ID, deadline, server now, ticket summaries, total. Post-commit email confirmation per requirement. If notification fails, do not roll back booking. Prevent repeated creation on double click; use explicit server idempotency if retries must be safe (requires approved persistence strategy; current schema no request-id). On ambiguous result retrieve current user's recent booking or explicit request reference rather than silently create duplicates. UI disables submission during pending request and refreshes authoritative data.

## 4. Booking/ticket state machine (exact enum values)

| Event | From | To | Preconditions |
|---|---|---|---|
| Create | none | booking Pending, ticket Reserved | future eligible showtime, distinct valid seats, tariff, owner |
| Pay | Pending + Reserved | Paid + Active | deadline > now, still eligible, every ticket Reserved and owned |
| Client cancel | Pending + Reserved | Cancelled + Cancelled | owner, unexpired (expired goes to Expired) |
| Expire | Pending + Reserved | Expired + Cancelled | deadline <= now, including just-in-time cleanup |
| Admit | Paid + Active | Paid + Used | authorized admin, valid showtime and admission policy |
| Cancel showtime | Scheduled | Cancelled; Pending bookings Cancelled/Expired, affected Reserved/Active/Used tickets Cancelled | admin; retain historical timestamps, codes and prices; Paid bookings stay Paid under existing trigger |

Cancelled/Expired bookings terminal, Paid terminal. Ticket Cancelled terminal. Ticket code and issued_at assigned together only on activation; used_at only on admission; deactivated_at on cancellation. Existing trigger permits Used→Cancelled for invalidation, preserving history. No ticket deletions, no mutable historical price/seat/category, no paid-to-pending. If no real refund, tell users cancellation invalidates tickets; no refund claim. Reports explicitly count only Paid bookings with Active/Used tickets; cancelled paid tickets are excluded under KT1, not treated as refunded bank money.

## 5. Payment, cancellation, expiry

Payment simulation only: no card number/CVC, real processor or banking calls. Use booking ID and authenticated client; derive showtime from booking, acquire showtime lock then booking lock, re-read and verify identity/showtime unchanged. If already Paid, return existing booking/tickets without generating new codes (if later invalidated, report current invalid state). If Pending expired, persist Expired and cancel reserved tickets in same transaction, commit cleanup, then return BOOKING_EXPIRED (do not throw and roll back desired cleanup). Reject Cancelled/Expired or no longer bookable. Reject inconsistent/empty ticket set. Optionally expire at earlier of showtime start and TTL as a documented policy; never pay after showtime starts. Revalidate active seats/parents, but do not reprice historical reservation. Update booking Paid **before** tickets Active because trg_ticket_bu requires Paid and trg_booking_bu requires reserved tickets. Generate unique cryptographic lowercase 64-hex codes per ticket, issued_at authoritative UTC; update all Reserved tickets atomically, verify affected counts. Commit; only then return success. Duplicate payment is idempotent by Paid state, return existing codes. Cancellation uses same lock order, owner/Pending checks, updates booking terminal then Reserved tickets Cancelled + deactivated_at, preserving null issuance fields. Paid cancellation by client denied. Expiry cleanup must lock showtime before booking, recheck state/deadline, never cancel Paid. Public availability ignores expired reservations even if cleanup hasn't materialized Expired. Do not rely on browser timer/cron for correctness. TTL configurable (suggested 10 minutes, not specified); deadline derived from created_at + one system config, don't reset on refresh. Changing TTL affects pending rows if not stored: avoid changing config mid-reservations or document/approve expiry snapshot migration. Timer display based on deadline/server clock, resync after focus, zero → re-fetch authoritative status, not local success/failure.

## 6. Admission and cancellation of screening

Authorized admin lookup by exact ticket_code; show movie, cinema, hall, time, seat, category, status; do not expose credentials. Validate ticket belongs to correct screening if provided and admission time policy (KT1 doesn't define window; confirm before inventing restrictions). Under showtime then booking/ticket locks, check Paid/Active and screening not Cancelled, update Active→Used with used_at, conditional status check and affected rows. Repeated scan rejects already Used (no duplicate admission); concurrent scan only one succeeds. Cancelled or Reserved never valid for admission. Code lookup is read, confirmation is separate mutation.

Admin showtime cancellation: confirm affected reservations/sold tickets, lock hall then showtime, recheck, update status Scheduled→Cancelled, cancel/expire Pending bookings; leave Paid unchanged, invalidate applicable tickets including Used if cancellation is explicitly allowed, preserve all issue/use history, set deactivated_at; one transaction. Reject Completed cancellation under existing trigger. Decide if started screenings can be cancelled under policy; don't override trigger. Do not delete Paid records. Notification after commit only. For movie removal from repertoire, deactivate language versions and cancel future affected Scheduled screenings with same protocol; keep historical data. If many affected rows, do not leave some bookable between partial operations without an explicit transaction strategy.

## 7. Scheduling

For creating/updating a Scheduled showtime: validate language active, hall and cinema active, valid local date/time converted to UTC, not past, valid movie duration, pricing completeness before public booking. No stored `ends_at`; derive via `DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE)`. Under hall lock, check every non-Cancelled existing interval, excluding edited ID. Overlap iff `newStart < oldEnd AND newEnd > oldStart` (half-open intervals; exact boundary allowed, no cleaning buffer specified). Use current read, not stale snapshot. Then insert/update and tariffs as one transaction if required by form. Procedure/trigger repeats defensive checks. Existing trg_showtime_bu blocks identifying edits if ANY ticket exists, including expired and cancelled: do not propose cancelling and then rescheduling same row. Cancel/create a new screening instead. Allowed transition Scheduled→Cancelled/Completed only. Completed should be after actual end (service rule); decide materialization job vs derived display, but honor enum and avoid updating future to Completed. Cancelled cannot reactivate. Do not backfill tickets for past screenings through production paths.

Movie duration edits may invalidate existing intervals or historical display: conservative block when movie has scheduled/history dependencies unless safe deliberate policy; if allowing, lock all relevant scheduling rows, validate overlap against new duration, preserve historic semantics. Moving/relabeling halls or seats, changing type, deactivating cinema/hall/language or seat can affect upcoming screenings and ticket/history reports: reject incompatible changes, or cancel dependent future screenings atomically with locks. Seat deactivation prohibited with any current blocking ticket; check across all relevant showtimes, not just one. Historical capacity is derived from current active seats; KT1 does not store snapshot, so restrict structural edits that distort historical report/print or obtain approval for snapshot extension. Changing tariff while reservation exists must not modify existing ticket. Inactive parent cannot silently remain publicly bookable.

## 8. Deletion matrix

| Entity | Safe behavior |
|---|---|
| genre/age_rating/screen_type/seat_type/category | Restrict while referenced; show names/counts of dependencies; no cascade |
| movie | If no referenced screenings, remove safe language rows explicitly then movie (genre/country CASCADE); if any referenced history, preserve and deactivate language/cancel future showtimes. Movie language FK revised RESTRICT, legacy CASCADE: verify actual DDL; don't rely on cascade. |
| movie_language | Preserve ID if referenced; deactivate and handle future screenings; delete only unreferenced |
| cinema/hall/seat | Delete only genuinely unreferenced rows where FK permits; deactivate otherwise; block seat with valid tickets; preserve historic identities |
| showtime | Delete only if no bookings/other references, tariffs CASCADE; otherwise cancel if eligible |
| showtime_price | Can change/remove for future quotes under showtime lock; no past ticket reprice; avoid configuration leaving bookable seats without tariff |
| user | No unrestricted deletion of user with bookings; Better Auth session/account behavior not authority to delete sales history |
| booking/ticket | No ticket deletes (trigger), no deleting sales/history; only status transitions; never persist empty booking |

All delete forms show confirmation and consequence (delete vs deactivate/cancel), server rechecks dependency and role inside appropriate transaction; handle race via FK error. No generic arbitrary table editor, destructive SQL lab scripts separate.

### Milestone 1 movie edits and withdrawal

The editor hashes the ordered movie fields, association values and language IDs/activation states to detect stale submissions. Each mutation rechecks this revision with the movie and its association rows locked. Scheduling changes must coordinate on these parent records before hall locks. For duration changes or language withdrawal, the editor discovers affected halls, locks them in ID order, then locks screenings and verifies their hall membership. Any screening history blocks duration changes. Cancellation uses a fresh database clock after acquiring the screening locks, cancels future Scheduled screenings, locks their bookings, cancels Pending bookings and invalidates their Reserved, Active and Used tickets in the same transaction. Paid bookings, ticket amounts, codes and issue/use timestamps survive. Removing a language from a movie preserves its ID for reactivation. Removing a whole movie deletes it only when none of its versions has any screening.
