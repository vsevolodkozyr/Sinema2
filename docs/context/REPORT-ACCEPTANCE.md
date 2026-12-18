# Milestone 6 · Reporting queries and owner acceptance

Administrators run one report at a time at `/admin/reports`. Both ends of the calendar picker are inclusive UTC dates. Each statement binds UTC midnight at the start and UTC midnight **after** the last date. A day therefore includes its last millisecond. Cinema-local times include the venue timezone and its offset or zone abbreviation at the screening instant. Daylight saving changes affect the displayed clock time. The reporting calendar stays UTC.

The owner selected Scheduled and Completed screenings for all four reports. Cancelled screenings are excluded. Both the booking and ticket must qualify for a sale. All amounts are USD from the saved ticket price and service fee. Changing a tariff, displaying an inactive language or deactivating a cinema has no effect on a historical sale. Cancellation excludes invalidated tickets from these sales figures. The database has no refund ledger.

## SQL for the defense

The four named exports in [queries.mjs](../../src/server/modules/reports/queries.mjs) are the executable statements. The [service](../../src/server/modules/reports/service.ts) checks administrator access on every call, validates the dates and binds two parameters. Each execution is one nonlocking SELECT. A single statement reads its details and totals together. Dashboard refreshes, report changes and PDF downloads each read again.

| Query and business question | Participating tables and calculation | Output and interpretation |
|---|---|---|
| `revenue` · How much did each movie earn? | Start with eligible `showtime` and its one `movie_language`. Join Paid `booking` and Active/Used `ticket`. Group by movie ID. Count ticket rows and sum price, fee and price + fee as DECIMAL. Aggregate the grouped rows once more for grand totals. Join `movie` for the label. | ID, title, sold, ticket prices, fees and combined revenue. Only movies with sales appear. A free ticket counts as one sale. The summary still exists for an empty period. Sort by combined revenue, then ID. |
| `showtimeOccupancy` · How full was each screening? | Use the same sales rows. Count tickets per showtime and active `seat` rows per distinct eligible hall independently. Left join both counts to each screening, then join `movie`, `hall` and `cinema`. | ID, movie, venue, local start, active capacity, sold, and `100 × sold / NULLIF(capacity, 0)`. Order by UTC start and ID. A missing count becomes zero. A zero denominator yields NULL. Sold above capacity is flagged and the original percentage is retained. |
| `popularity` · Which movies sold the most tickets, and how full were their screenings on average? | Reuse the occupancy CTE, group by movie ID, count screenings, sum sold and take `AVG(pct)`. Count zero-capacity and over-capacity screenings separately. Use `ROW_NUMBER()` over sold descending, mean descending and ID ascending. | Rank, movie, screenings, sold, mean and capacity issues. Every positive-capacity screening has equal weight. Zero sales contributes 0%. NULL is omitted from the average. An all-NULL group has an undefined mean. |
| `categories` · What proportion of tickets came from each category? | Group the shared sales rows by category ID. Count tickets and sum their combined snapshots. Compute the denominator across those groups. Join all `ticket_category` rows to the grouped results. | ID, label, sold, revenue, `100 × category sold / NULLIF(total sold, 0)`, and period totals. Unused categories appear with zero sales. With no valid tickets every share is undefined. Sort by sold, then ID. |

Genre, country and the movie’s other language versions never join to ticket facts. Historical capacity has a different limitation. The schema records the current active seats per hall. Existing application guards restrict layout edits after use. An external layout change can still change a past occupancy result. No historical capacity snapshot exists. Monetary aggregates remain fixed-point strings through rendering. SQL retains high decimal scale for divisions, and the dashboard rounds percentages to two places at display time.

## Owner-run MySQL checks

**Purpose and reason.** These checks establish actual MySQL behavior, independently calculated results and compatibility with your deployed schema. Offline tests exercise the application with an isolated driver double.

**Complete SQL.** From the repository root, run the following commands in PowerShell. Each command only prints SQL. Copy the full output of each command into a **fresh, dedicated MySQL 8 session** on your disposable test instance. Select the disposable application schema for the third command. A SQL editor can run each output as a whole script.

```powershell
node scripts/report-sql.mjs fixture
node scripts/report-sql.mjs large
node scripts/report-sql.mjs database
```

**Operation and impact.** The script sets two session variables, opens a repeatable-read, read-only consistent snapshot, runs the same four SELECTs as the application, then rolls back. The two fixture modes supply statement-local CTEs with all required input rows. Database mode reads existing domain records. No setup, inserts, trigger changes, credentials or schema changes are required.

**Risks and recovery.** Start in a new connection so that starting a transaction cannot commit earlier work. The million-ticket case can use substantial CPU or temporary disk on a small instance. Run it on a disposable instance with available resources. If you interrupt a script, execute `ROLLBACK;` in that session or close it. The fixture rows disappear at the end of each statement. No records need restoring.

### Ordinary fixture · 25 October 2026 UTC

Use the default bounds. Two distinct movies are both titled Echo. Movie 1 has two language versions, two genres and two countries. Current tariffs differ from its snapshots. The fixture contains records either side of midnight and synthetic invalid lifecycle combinations to exercise each predicate independently. These combinations exist only inside the SELECTs.

| Revenue by movie | Sold | Ticket prices | Fees | Combined |
|---|---:|---:|---:|---:|
| Echo #2 | 2 | 100,000,001.00 | 0.10 | 100,000,001.10 |
| Echo #1 | 70 | 456.80 | 44.20 | 501.00 |
| **Grand total** | **72** | **100,000,457.80** | **44.30** | **100,000,502.10** |

Movie 1 sells 20 tickets at 10.10 + 0.25, 49 at 5.20 + 0.80 and one free ticket. Movie 2 sells one at 99,999,999.99 + 0.01 and one at 1.01 + 0.09. Earlier booking dates have no effect.

| Screening | Movie | Active seats | Sold | Occupancy |
|---|---:|---:|---:|---|
| 11 · inclusive first instant | 1 | 20 | 20 | 100% |
| 12 | 1 | 100 | 50 | 50% |
| 13 | 2 | 1 | 2 | 200%, over capacity |
| 14 | 2 | 1 | 0 | 0% |
| 15 · last included millisecond | 2 | 0 | 0 | NULL |

The first two screenings occur at 03:00 in Kyiv with different offsets, UTC+03 then UTC+02. IDs 16–18 are excluded by cancellation or the date boundaries. Movie 1 ranks first with 2 screenings, 70 sold and a mean of (100 + 50) / 2 = **75%**. Movie 2 ranks second with 3 screenings, 2 sold and a mean of (200 + 0) / 2 = **100%**, with one undefined and one over-capacity screening.

| Category | Sold | Combined revenue | Share displayed |
|---|---:|---:|---:|
| Student #2 | 50 | 294.00 | 69.44% |
| Adult #1 | 22 | 100,000,208.10 | 30.56% |
| Child #3 | 0 | 0.00 | 0.00% |

Verify that 50 + 22 = 72 and that both reports total 100,000,502.10. Raw SQL returns additional percentage digits. On an empty revenue result, the raw query returns one summary row with a NULL movie ID. The service removes that placeholder from the movie list.

### Additional verification

| Run | Expected result |
|---|---|
| Fixture with bounds 2026-10-26 through the exclusive boundary 2026-10-27 | Only screening 18, one ticket, 9.99 price + 0.99 fee = 10.98. This was the excluded upper boundary of the first run. |
| Fixture with bounds 2026-10-27 through the exclusive boundary 2026-10-28 | Two eligible screenings and zero sales. Occupancy is 0% for #19 and NULL for #20. Movie 1 has a 0% mean, movie 2 an undefined mean. Both movie ranks use the stated tie-break. Category shares are NULL. |
| Fixture with bounds 2026-10-28 through the exclusive boundary 2026-10-29 | Zero eligible screenings, no occupancy or popularity details, zero revenue and undefined category shares. |
| Large mode with the default bounds | One million tickets at 99,999,999.99 each. Fees are 0.02 each plus one extra cent. Exact totals are 99,999,999,990,000.00 price, 20,000.01 fees and **100,000,000,010,000.01** combined. One movie, one category, 100% occupancy, mean and share. |
| Database mode on a quiet disposable copy | Set both boundaries to a period with known paid tickets. Compare its four result sets with the dashboard for the same inclusive UTC dates. Compare the revenue PDF row by row. For production-like query plans, prefix each emitted `WITH` statement with `EXPLAIN` and inspect access to showtime/start, booking/showtime, ticket/booking and seat/hall. |

For an independent check on the real-record results, use the same bounds on that quiet copy. This control sum joins only the three fact tables and reads the saved amounts directly.

```sql
SELECT COUNT(*) AS sold, COALESCE(SUM(t.price), 0.00) AS ticket_prices,
       COALESCE(SUM(t.service_fee), 0.00) AS service_fees,
       COALESCE(SUM(t.price + t.service_fee), 0.00) AS combined
FROM ticket AS t
JOIN booking AS b ON b.booking_id = t.booking_id
JOIN showtime AS s ON s.showtime_id = b.showtime_id
WHERE s.starts_at >= @from_utc AND s.starts_at < @until_utc
  AND s.status IN ('Scheduled', 'Completed') AND b.status = 'Paid'
  AND t.status IN ('Active', 'Used');
```

### Browser and print acceptance

1. As an administrator, open **Reports**, run each statistic, refresh it, and compare the rows and order with database mode. Try a single day, a reversed interval, an empty period and a period with screenings but no sales. Check keyboard navigation and horizontal table scrolling at a narrow viewport.
2. Run revenue and change the draft dates without running it again. The result heading and PDF must still use the displayed period. Download the file, check the date-based filename, generation time, amounts, totals and USD label. Print or preview at actual A4 landscape size. For a period spanning several printed pages, check long titles, repeated headers, page numbers and one grand total. Compare on a quiet copy since a new sale between requests can legitimately change the PDF.
3. Use the same PDF URL with no session and with a client session. Expect private JSON errors with HTTP 401 and 403 respectively. Check the admin page in both sessions. On the disposable instance, expire an admin session after opening the dashboard, then run a report again. Access must be denied.
4. Interrupt a report request and a PDF download using browser offline mode. Restore connectivity and retry. The period inputs and previous result retain their labels. A failed operation must never show a success message. A PDF request with a missing, repeated or invalid date should return HTTP 400 to an administrator.

Record the MySQL version, selected UTC dates, observed totals, PDF print outcome and any sanitized discrepancy. **Owner acceptance is pending.**
