# Coursework and lab acceptance criteria

Sources: `ЗВІТ_КТ_1 – копія.docx` §§1.2, 2, 3.1–3.2; `Метода_до_КП_з_БД_ 2024-25_11_09_24.pdf` pp.27–28, 35–36, 41–42; lab sheets #1–5. This is an implementation-oriented paraphrase, not proof of assessment. Do not create unrelated applications or substitute Express/EJS for the chosen Next.js stack. Do not fabricate screenshots/results or treat old report past-tense descriptions as evidence that code exists. Final submission date stated in KT1 is 25 Dec 2026; other calendar checkpoint template dates are 2025, verify with supervisor.

## KT1 traceability

| KT1 §2 | Required capability | Implementation evidence |
|---|---|---|
| а | Display all domain entities; external country/language names, codes stored | catalogue/detail/admin lists and reference dropdowns, joins, fallback code |
| б | signup/auth, catalogue → showtime → graphical seats → categories → amount → timed reservation → simulated payment → e-ticket; profile/history; cancel/expire releases seats | Better Auth exists; complete booking engine, account, PDF, concurrent tests |
| в | Separate create/edit/delete movie & showtime forms, confirmation and related selections; simplified other table editing; preserve sales history | admin list/forms, deactivate/cancel rather than delete references |
| г | movie title full/partial, sort title/release, compound genre/rating/release range | backend query and functional UI, add duration numeric range for lab #5 |
| д | showtime search movie title, sort start/price, compound date/price/cinema/hall/screen/language/status; booking number/email, ticket code | public/admin queries; public adds genre/rating per §1.2; price = minimum applicable tariff incl fee |
| е | calculate ticket & booking total, free seats, occupancy, end time; snapshot tariff at reservation | SQL/transaction/DTO + tests |
| ж | four period statistics, counts/sums/shares/avg computed; period screening start, valid paid sales; zero-sales screenings | all four report pages and actual SQL, tests |
| и | printable PDF ticket and period box office report with required fields | generate real PDFs, inspect and print, scannable QR |
| к | no overlapping screenings/double sale; seat hall/tariff, one-showtime nonempty booking, atomic reservation/pay, deny expired/cancelled payment | triggers plus service locks, rollback and concurrency tests |
| л | roles, hashed passwords, server validation, MySQL Node.js Next.js, exclusions | Better Auth role guards and tests; no real payment/refunds/promos/ancillary goods |

KT2 methodology p.42: up to 35 points, 4–7 in each of five categories: add/edit/delete, search/filter/sort, statistics, reports, complete business process. Do not omit reports or CRUD even if customer website looks finished. General methodology: at least 2 full CRUD interfaces and simplified management of other data; at least 2 tables with complex search/filter/sort, at least 4 computed statistical queries. For physical model report §4.4 include CREATE TABLE with FK deletion strategies and relevant indices (at least 2 pages); §4.5 software description at least 5 pages, 3–4 principal screens, interesting code, at least 5 nontrivial SQL queries including implemented statistics. Align final report with actual Better Auth physical extension and real DDL, not old 17-table legacy user script. Original logical model 17/44/19 remains documented as domain model. Include test data and real printed outputs.

## Lab 1: connection and input/display

Use MySQL pool and actual persistent operations for three related tables, proposed movie, movie_language, showtime. Display records and related data (movie details with versions/screenings), add via forms and dropdowns, show result after refresh. Alternative third entity if supervisor prefers full visible table UI: cinema/hall/showtime. Movie creation currently inserts multiple relations but must demonstrate recognizable language and showtime management. Capture DB setup, schema, connection code, data display, insertion UI/code and actual saved result. Check original lab report format. No surrogate-key inputs in final UI.

## Lab 2: update/delete + stats

Extend same three tables with edit/delete according to FK/trigger policy (eligible unreferenced fixture for hard delete, and blocked/soft path for history); two stats including date-based operations (revenue by period and occupancy are natural). Show modular SQL, actions, service and result screenshots. Current movie create only is not all CRUD. Reuse actual four final report queries; no parallel mock report. Include evidence of modification and deletion effects, code and conclusions.

## Lab 3: 19 SELECT task categories (§3.3.1–19)

Higher-grade option: own coursework DB, implement all KT1 statistics and partially cover complex filtering; populate fragment with at least five records per table as appropriate per instructions, use actual safe test fixtures. Each query: category, meaningful task, SQL as text, result, relevant schema/data. Candidate mapping (adjust based on fixture/schema; not executed SQL):

| # | Category | Sinema query |
|---|---|---|
| 1 | Single table | list movies title/duration/date |
| 2 | Formatting | format starts_at into readable date/time with stated timezone |
| 3 | Sort | movie release date descending, title ascending |
| 4 | Special SQL operators | BETWEEN release dates, IN rating list or LIKE title |
| 5 | NULL condition | movie with NULL trailer |
| 6 | Multiple tables | screening with title, language, hall/cinema |
| 7 | Scalar calculation/string | tariff price+service_fee or derived end |
| 8 | Multiple conditions one table | duration range AND release range |
| 9 | Multiple conditions multi-table | showtime by cinema, language, genre, date and price |
| 10 | Aggregate | total valid sold ticket revenue in period |
| 11 | GROUP BY aggregates | revenue by movie (report #1) |
| 12 | HAVING | categories with more than N sold tickets |
| 13 | WHERE + HAVING | movie sales threshold within period |
| 14 | Self join | pairs of noncancelled overlapping screenings same hall (healthy result empty; demonstrate with valid read-only comparison or overlapping cross-hall fixture if instructor requires nonempty) |
| 15 | Subquery | applicable tariffs above average |
| 16 | Correlated subquery | available seat count per showtime (EXISTS) |
| 17 | UNION | released and upcoming movie collections with type label |
| 18 | Absence of dependents | movie with no scheduled screening, NOT EXISTS |
| 19 | ALL/ANY | tariffs cheaper than ALL comparable tariffs in another hall; guard empty comparison set if meaningful |

The four implemented Milestone 6 queries are in [queries.mjs](../../src/server/modules/reports/queries.mjs). The [reporting acceptance guide](REPORT-ACCEPTANCE.md) maps each business question to its tables, inputs, formula and outputs, and supplies executable SQL, independent control totals and PDF checks for the defense. Owner-run database results and print evidence are pending.

Add occupancy, popularity and category share reports to lab even if beyond 19; prioritize assignment categories while ensuring all required reports included. No fake overlaps or expired payment inserted by bypassing integrity.

## Lab 4: 16 DDL/DML tasks (§4.4.1–16)

For >10/15, choose 3–5 related coursework tables, 16 tasks corresponding to categories; no extra variant task set needed according to method. Proposed fragment movie, movie_language, showtime, hall, cinema (external parent dependencies should be documented or copied into disposable test schema as required). Do all destructive experiments only in isolated disposable lab schema, no production/app data; not required as arbitrary dangerous UI. Check exact original headings before finalizing report.

| # | Operation | Example task |
|---|---|---|
|1|CREATE with constraints| cinema name/location constraints |
|2|CREATE with referential integrity| hall FK cinema (include required screen_type reference fixture) |
|3|CREATE from query| materialize disposable showtime summary via CTAS |
|4|ALTER constraints| add/drop test uniqueness/check |
|5|ALTER columns| add/change/remove a temporary hall attribute |
|6|View + select| movie/showtime joined view |
|7|Aggregate view| screening counts by cinema |
|8|Full INSERT| full valid cinema record |
|9|Partial INSERT| use active default with required fields |
|10|INSERT SELECT| copy subset into lab table |
|11|UPDATE without condition| change test field across disposable table |
|12|Conditional update multiple columns| update selected disposable cinema rows |
|13|UPDATE based on another table| eligible future screenings for inactive language (in disposable fragment, respect lifecycle) |
|14|Unconditional DELETE| clear disposable table without dependencies |
|15|Conditional DELETE| remove eligible unreferenced test records |
|16|DELETE based on other table| remove eligible test screenings with no bookings |

MySQL DDL often implicitly commits; do not pretend rollback protects destructive DDL. Lab report includes diagram fragment, table contents, category, task text, SQL text, actual result. Use CREATE VIEW or stored procedure/trigger evidence where appropriate. Current integrity script demonstrates actual programmatic SQL, but still provide each required category independently.

## Lab 5: search, sort, filter

2 tables for full/partial search (1–2 meaningful fields), sorting 2–3 key fields for web apps and filters 2–3 meaningful fields with list selection and lower/upper numeric bounds. Movie title, sort title/date, genre/rating selection and release range + duration numeric min/max; showtime title search, sort time/price, cinema/hall/screen/language/status lists, date and price range. Combined filter, clear/reset, empty state and persisted selected options. Web filtering results allowed; desktop row-highlight advice not a requirement for web. Capture screenshots of each function, combined result, reset, relevant handlers/SQL and conclusions. Test min-only/max-only, 0, invalid ranges, selected lists, partial/full, deterministic sort, pagination interactions.

## Demonstration sequence

Admin authenticate -> create film with actual related rows -> edit and demonstrate safe deletion on unreferenced fixture -> configure hall/seats and showtime/tariff -> reject overlap -> client discover using combined filters -> select seat/category -> reservation with deadline -> concurrent account conflict -> simulated payment -> ticket PDF QR -> admin lookup/use and reject second use -> 4 reports with actual sales and zero-occupancy rows -> print revenue PDF -> demonstrate protected history and role guards. Use disposable fixtures and actual results; no invented grading promises.
