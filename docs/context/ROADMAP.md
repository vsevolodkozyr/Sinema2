# Remaining development plan and acceptance tests

Sinema2 branch `admin`, reviewed through the Milestone 5 commit `7f10347` and the Milestone 6 working tree. The historical Sinema baseline was `af70eb9`. Checked items indicate source or isolated verification as stated. Owner-run MySQL and browser acceptance remain separate.

## Milestone 0 — preserve foundation, close known integration gaps (P0)

- [x] Complete domain schema (17 domain definitions in uploaded schema, six commented and eleven active; user confirms full database already built).
- [x] Integrity procedure and seven triggers defined in owner-uploaded `sinema_integrity.sql`; verify installed versions read-only.
- [x] Better Auth config, connected sign-up/sign-in, serial IDs, client/admin guards.
- [x] Protected admin layout and initial movie create form + transaction.
- [x] Read-only live DDL verification; record actual user/account/session/verification columns and booking FK, case and collation, check installed triggers; document clean bootstrap if requested, no destructive rerun.
- [x] Movie creation returns `Result<{movieId}>`. Server validation covers shape, field limits, calendar dates, media URLs, directory codes and current reference IDs. Isolated tests exercise commit, rollback, rejected permissions, retryable lookup errors, duplicate clicks and the form's success/error notifications.
- [x] Owner acceptance of persisted associations, installed-schema compatibility, real cookie/session behavior and browser flow. See [owner verification](DATABASE.md#owner-verification-for-the-admin-movie-catalogue).
- [x] Source confirms driver timezone `Z` and Better Auth serial-ID configuration. Movie DTOs use calendar dates, numeric identifiers and nullable media. Guest/client/admin guard branches have isolated coverage.
- [x] Confirm server session UTC/strict mode, serial keys, login/logout and roles with the deployed settings.

Exit: existing auth works, real movie create with associations commits or rolls back, correct error shown, schema reconciled/documented or exact blockers listed. No redesign or unnecessary migration.

## Milestone 1 — admin movie CRUD & reusable admin shell (P0)

- [x] Admin movie navigation and list implemented in source. SQL loads related genres, rating, countries and active/inactive language versions. URL filters support exact/literal partial titles, sort, multi-select, ranges, reset and 20-row pages. Isolated tests cover filter validation, parameter binding, DTOs and empty pages.
- [x] Validate SQL results, pagination, keyboard/mobile flow and error recovery in the owner's test environment.
- [x] Implemented the protected movie editor, stale-form detection, transactional association edits, stable language IDs and confirmation for removal. Movies with screening history are withdrawn. Any screening blocks a duration change.
- [x] Admin movie removal shows a toast for confirmed deletion, withdrawal due to linked screenings, or a server error. A lost response prompts the admin to check the list before retrying. All four outcomes passed isolated tests on 2026-12-08. Browser verification of the toasts is pending.
- [x] Implemented all five reference editors with usage counts, guarded mutations and restricted deletes. Existing movie codes survive a directory outage. Isolated tests cover this case.
- [x] Owner-run acceptance of the new edit, withdrawal and reference operations on a disposable copy. Use the [Milestone 1 checks](DATABASE.md#milestone-1-editor-and-reference-acceptance) for coursework evidence.

Exit: admin can create, edit, delete genuinely unreferenced movie and related data without manual SQL; history preserved; filter results match actual SQL; client cannot mutate; lab 1/2/5 evidence.

**Verification on 2026-12-05.** All 12 isolated tests passed with `node --test tests/movies.test.mjs`, including the rendered admin results and pagination links. TypeScript, ESLint on all changed source/test files and the Next.js production build passed. The build used an isolated loopback database setting. Repository-wide lint still reports the two pre-existing empty-interface errors in `DateCarousel.tsx` and `TimeButton.tsx`. The owner subsequently confirmed the create/list and Milestone 0 checks passed. The new editor and reference operations have separate acceptance checks.

**Milestone 1 implementation verification, 2026-12-06.** All 18 isolated catalogue tests passed, including edits during a directory outage, duration and stale-form conflicts, both removal outcomes, rollback during ticket invalidation, reference restrictions and action authorization. The production build and TypeScript passed using an isolated database address. ESLint passed on changed source and test files. The two existing showtime lint errors remain. Owner-run acceptance of the new operations is pending.

## Milestone 2 — cinemas/halls/seats and showtime CRUD (P0)

- [x] Source implementation of cinema, hall and seat management at `/admin/cinemas`. Includes IANA timezone validation, active flags, FK-restricted deletion, hall filters, seat type editing, atomic row insertion and capacity derived from active seats.
- [x] Source implementation of the guarded schedule list, create and edit routes at `/admin/showtimes`. Includes compound SQL filters, title/start/price sorts, local slot entry, duration-derived end, hall locking, ticket-history restrictions and terminal actions.
- [x] Source implementation of the per-screening tariff matrix, separate price and fee, explicit removal, revision checks, transactional cancellation and parent deactivation. Historical ticket prices and paid booking records are preserved by the write paths.
- [x] Isolated tests cover competing overlapping creates using an in-memory hall lock, different halls, touching intervals across midnight, DST, changed duration, inactive parents, missing and free offers, FK restrictions and rollback.
- [x] Owner acceptance on a disposable MySQL copy and in the browser, including real simultaneous requests, installed triggers, persisted cancellations and tariff snapshots. Follow the [Milestone 2 acceptance procedure](DATABASE.md#milestone-2-owner-acceptance). Milestone exit awaits these results.

Exit: administrator can manage actual cinema schedule and pricing entirely from app. Valid future screenings with selectable seats, no overlap, no history deletion.

**Verification on 2026-12-06.** All 30 isolated tests passed with `node --test tests/movies.test.mjs tests/schedule.test.mjs`. TypeScript with `--noEmit --incremental false` and ESLint on all changed source and test files passed. `npm run build` passed with a disposable loopback database setting. Repository-wide `npm run lint` still reports two existing empty-interface errors in `DateCarousel.tsx` and `TimeButton.tsx`, plus 21 warnings. No owner database connection or browser acceptance run was performed.

## Milestone 3 — public catalogue and discovery (P0)

- [x] Implemented public catalogue search, combined filters, sorting and pagination using the existing movie list query. Public visibility requires an active language version. Now Playing requires release by the current UTC date and a bookable screening. Coming Soon includes visible future releases.
- [x] Implemented ID-based detail with genres, countries, active languages, poster fallback, supported trailers and the next bookable screening. A scheduled advance screening can offer tickets before release.
- [x] Implemented global and per-movie discovery with real dates and combined genre, rating, cinema, screen, language and starting-price filters. Cards show cinema-local time and count selectable seats. The selection URL carries both IDs and checks availability again on load.
- [x] Owner browser acceptance against a configured MySQL copy. Using existing records, find a known movie on `/movies`, open its detail, and compare its screening time, minimum price including fee and seat count with the admin schedule. Apply a cinema, date and price filter together on `/showtimes` and reload the selected screening URL. Verify sold-out and unpriced listings cannot be selected, and that a mismatched movie/screening URL shows the unavailable page. These are read-only browsing steps. No setup SQL or migration is required.

**Offline verification, 2026-12-06.** All 32 isolated catalogue and schedule tests passed. TypeScript and the production build passed with the owner's database isolated. Repository lint reported zero errors and 18 warnings. SQL execution on MySQL and browser acceptance remain pending.

Exit: customer discovers newly created movie and actual screening with correct local time, starting price and available seats.

## Milestone 4 — booking and payment core (P0, hardest)

- [x] Implemented public seat maps, real categories and tariffs, controlled selection, exact price/fee previews, revalidation and conflict review.
- [x] Implemented owner-guarded reservation under the showtime lock, slot and quote checks, atomic ticket snapshots and retry recovery using the owner’s preceding booking ID. The owner confirmed the deployed signed identity keys.
- [x] Implemented owner receipt, server deadline, countdown, cancellation, expiry-aware availability and shared cleanup for checkout and the optional owner-run sweep.
- [x] Implemented simulated payment, trigger-compatible atomic issuance, replay of the saved receipt and recovery after an uncertain outcome. Isolated tests exercise competing reservations, cancellation, expiry and rollback.
- [x] Owner-run InnoDB concurrency, installed-trigger, cleanup and browser acceptance. Record outcomes from [the Milestone 4 test matrix](BOOKING-ACCEPTANCE.md) before closing this milestone.

**Final implementation audit.** Reservation rechecks the selected row, seat number and type as well as the slot and quote. Payment checks for another effective claim on any selected seat. An inconsistent Paid ticket set produces an error on receipt lookup and payment replay. Account changes reset private checkout state. The offline suite includes a complete Server Action purchase using a test connection, repeated payment, uncertain commits, competing reservations and rollback on a late issuance failure.

**Offline verification.** All 48 tests passed with `node --test tests/booking.test.mjs tests/movies.test.mjs tests/schedule.test.mjs`. TypeScript passed with `--noEmit --incremental false`. Repository lint reported zero errors and 16 warnings. The production build passed with a disposable loopback database setting. The expiry command passed syntax checking only. The owner database, browser flow and scheduler were not exercised in this audit.

Exit: two clients racing for one seat cannot both succeed, no partial writes, one payment issues one code per seat, expired reservation frees seats and cannot pay. Confirm no hardcoded totals or static seat state.

## Milestone 5 — account, documents and admission (P0 required)

- [x] Implemented customer profile, paginated booking and ticket histories, and linked the owner-guarded checkout for resume, cancellation and purchase details. Staff can search bookings by number or contact email, inspect seats and look up an exact ticket code.
- [x] Implemented electronic tickets and private printable PDFs from saved amounts and codes. Offline decoding of the electronic QR and the image inside a generated PDF recovered the same original code. Admission rechecks eligibility under showtime, booking and ticket locks, with a conditional Active-to-Used update.
- [x] Implemented post-commit confirmation, a local development preview, TLS SMTP transport, separate failure feedback and owner-authorized retry. Payment replay does not automatically send another message. SMTP acceptance and final inbox delivery are distinct.
- [x] Owner acceptance on a disposable MySQL copy and in the browser, including real simultaneous admissions, printed tickets, independent sessions and configured mail delivery. Follow the [Milestone 5 acceptance procedure](TICKET-ACCEPTANCE.md).

**Offline verification, 2026-12-06.** All 56 isolated tests passed with `node --test tests/booking.test.mjs tests/movies.test.mjs tests/schedule.test.mjs tests/tickets.test.mjs`. They cover direct PDF authorization and retry, code decoding, admission races using a simulated lock, and post-commit confirmation failure and replay. TypeScript with `--noEmit --incremental false` and the production build passed using an isolated loopback database setting. Repository lint reported zero errors and 16 existing warnings. Milestone exit awaits owner acceptance.

Exit: client can access purchased tickets on reload, no other user's data, PDF QR decodes, admin verifies one-time admission, history preserved.

## Milestone 6 — analytics and coursework reports (P0)

- [x] Implemented four SQL reports with owner-confirmed UTC dates and Scheduled/Completed eligibility, shared valid-ticket predicates, exact monetary sums, zero-sale rows and explicit capacity anomalies.
- [x] Implemented the admin reporting dashboard and server-generated, paginated revenue PDF. Each report and download checks administrator access. The PDF uses the displayed period and the same revenue service.
- [x] Prepared [executable owner fixtures and hand calculations](REPORT-ACCEPTANCE.md), including 20/20 and 50/100 screenings, duplicate titles, DST, zero capacity and totals beyond safe integer cents.
- [x] Owner runs the four queries on MySQL, reconciles actual records with the dashboard and PDF, and checks browser and print behavior. Milestone 6 exit awaits these results.

**Offline verification, 2026-12-07.** All 65 isolated tests passed, including nine reporting tests. The reporting tests checked the SQL text, bound parameters, independent arithmetic, guarded entry points, rendered table states and multi-page PDF output with real PDFKit. Query results in service tests came from test doubles. TypeScript passed. Repository ESLint reported 0 errors and 16 existing warnings. The production build passed with a disposable loopback database setting and both reporting routes present. MySQL statements were not executed.

Exit: four statistics and both PDF document types functional; real sales drive reports.

## Milestone 7 — verification, report and defense (P0)

- [ ] Integration test schema fixtures (no production DB), test runner and actual concurrent connections. Browser smoke flows and responsive accessibility.
- [ ] Run lint/typecheck/build/test, note environment blockers. Verify fresh install documentation without executing old migration on existing DB.
- [ ] Lab #1/2/5 evidence, lab #3 19 query categories plus all required statistics, lab #4 16 tasks isolated. Final coursework physical DDL, actual screenshots, at least five nontrivial SQL queries including reports, actual documents. Update progress and decisions.

## Acceptance test matrix (minimum)

| Test | Expected |
|---|---|
| Admin movie insert invalid FK, duplicate association or invalid code | rollback base and related rows; no false success toast |
| Valid movie insert then reload | actual DB record and related values persist |
| Edit language with dependent screening | ID preserved, no orphan; remove via deactivation/cancel policy |
| Movie duration 0/601, blank title, invalid date, oversized URL | field error, no write |
| External lookup outage | existing codes survive, no accidental empty association save |
| Client invokes admin action directly | FORBIDDEN; DB unchanged |
| Guest calls reservation | UNAUTHENTICATED; no rows |
| Admin calls client-only booking | FORBIDDEN per existing requireClient |
| Client guesses another user's booking/ticket/PDF ID | forbidden/not found, no private data |
| 2 concurrent overlapping showtimes same hall | one succeeds, other conflict |
| touching intervals or different halls | allowed if all other rules valid |
| edit identifying field after cancelled ticket exists | RECORD_IN_USE; trigger respected |
| deactivation with blocking tickets | rejected or explicit allowed cancellation protocol; no stranded tickets |
| 2 concurrent bookings same screening/seat | exactly one blocking ticket, no orphan/empty booking |
| same physical seat different showtime | allowed if both valid |
| request mixes free + conflicting seats | entire transaction rollback; UI preserves unaffected choices |
| duplicate seat ID / cross-hall / inactive / missing tariff / zero tickets | rejected before commit |
| price changes before reservation | PRICE_CHANGED, re-confirm; zero tariff distinct from absent |
| price changes after reservation | ticket snapshot unchanged |
| exact expiry boundary / closed browser | no payment, no blocking seat after deadline |
| payment vs expiry concurrently | one valid terminal outcome, no inconsistent tickets |
| payment vs cancel/showtime cancellation | serialized, valid outcome, no resurrected tickets |
| payment duplicate/lost response | same booking/ticket codes, no duplicate issue |
| ticket issue collision or partial update failure | rollback entire payment, no inconsistent Paid/Reserved |
| 2 simultaneous admissions | exactly one Used transition |
| code missing/Reserved/Cancelled/Used | reject admission; no history mutation |
| deletion of referenced lookup/hall/seat/movie/showtime | meaningful conflict or correct safe deactivation |
| Paid booking after screening cancelled | remains Paid (trigger); tickets invalidated, excluded from valid sales report |
| multiple genres/countries, duplicate movie titles | no duplicate results/revenue; group by ID |
| no sold tickets but valid screening | occupancy 0 for positive capacity, shown |
| zero active seats | explicit undefined/invalid occupancy, no divide by zero |
| unequal screening capacity | popularity arithmetic average of screening occupancies |
| period start/end including same day, timezone/DST | exact half-open range, no off-by-one |
| ticket PDF or mail fails after payment | Paid and codes persist; retry without charge |
| search literal wildcard, bad sort, numeric range 0, filter combination | safe parameterized result, stable sorting, reset/pagination |
| keyboard, mobile, loading, no results, error | accessible, understandable, no fake data |

## Decisions to confirm if relevant

- The owner confirmed the signed session and booking identity foreign keys. Installed trigger behavior for purchases awaits Milestone 4 acceptance.
- Checkout uses a fixed ten-minute hold capped at screening start. Changing this duration would affect existing Pending records.
- Reports display the seed's USD currency. The owner selected UTC calendar dates across cinemas. Each occupancy row shows its venue-local time and timezone.
- Admission opens at issuance for a Scheduled screening and closes at its duration-derived end or earlier cancellation/completion. Account history can show a completed visit without updating the screening or Paid booking.
- All four reports include Scheduled and Completed showtimes and exclude Cancelled showtimes, as confirmed by the owner. Occupancy uses current active hall seats. Application layout guards protect history within the application.
- Email feedback describes the current request. The schema has no durable outbox or delivery log. An interrupted post-commit send can be retried from the receipt after checking the inbox.

## Codex task template

"Read AGENTS.md and relevant context documents. Work on milestone X / feature Y only. Inspect current source and request owner-run schema verification where needed. Keep existing database and Better Auth. Implement SQL/service/action/DTO and UI states, enforce transaction/authorization, test success/error/concurrency as relevant. Report changed files, behavior, commands and results, remaining risks; update roadmap only for verified completion. Do not run destructive migrations or alter unrelated features."
