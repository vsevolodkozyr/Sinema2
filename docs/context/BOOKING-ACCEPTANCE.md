# Milestone 4 owner acceptance

**Status on 2026-12-06.** The owner confirmed both deployed identity foreign keys. Real MySQL locking, installed triggers, checkout in the browser and the expiry command await the exercises below.

## Test setup and evidence

Use an isolated, restorable copy of the populated database. Point the application and any cleanup command at that copy before starting them yourself. Use two customer browser profiles, A and B, and one administrator. Create a future Scheduled screening using the admin UI with active parents, at least three active seats of a priced type, two categories, an inactive seat and a seat type with no tariff. Use a second hall for the cross-hall case. For timing tests, use a separate screening. Use fresh seats or fixtures for independent cases.

The browser steps create real test bookings and tickets, issue codes, cancel holds, or change the selected test screening and tariffs. A screening cancellation can invalidate every ticket for it. Preserve the snapshot so you can restore the disposable copy afterward. Terminal statuses and immutable ticket history make compensating deletes inappropriate. The evidence queries below only read data and set connection-local variables. Keep real contact details and admission codes out of screenshots and logs.

Set the two IDs from your test fixtures, then run these statements before and after each case. The first result identifies physical seats. The second shows current offers. The third shows the booking and ticket states, per-seat snapshots, derived deadline and an irreversible ticket-code fingerprint for before/after comparison. Replace the numeric literals with the actual IDs.

```sql
SET @m4_show = 123;
SET @m4_other_show = 124;

SELECT st.showtime_id, st.status, st.starts_at, h.name AS hall,
       se.seat_id, se.row_label, se.seat_number, se.is_active, ty.name AS seat_type
FROM showtime st JOIN hall h USING (hall_id) JOIN seat se USING (hall_id)
JOIN seat_type ty USING (seat_type_id)
WHERE st.showtime_id IN (@m4_show,@m4_other_show)
ORDER BY st.showtime_id,se.row_label,se.seat_number;

SELECT p.seat_type_id, p.category_id, tc.name, p.price, p.service_fee
FROM showtime_price p JOIN ticket_category tc USING (category_id)
WHERE p.showtime_id=@m4_show ORDER BY p.seat_type_id,p.category_id;

SELECT b.booking_id, b.status AS booking_status, b.created_at, UTC_TIMESTAMP(3) AS now_utc,
       LEAST(st.starts_at,b.created_at + INTERVAL 10 MINUTE) AS deadline_utc,
       t.ticket_id, t.seat_id, t.category_id, t.status AS ticket_status, t.price, t.service_fee,
       t.issued_at, t.used_at, t.deactivated_at, SHA2(t.ticket_code,256) AS code_fingerprint
FROM booking b JOIN showtime st USING (showtime_id) LEFT JOIN ticket t USING (booking_id)
WHERE b.showtime_id=@m4_show ORDER BY b.booking_id,t.ticket_id;
```

These audits should return zero rows on a consistent fixture. Record any pre-existing discrepancy before starting. The first query detects competing effective claims, including stale stored Pending rows. The second detects empty bookings and lifecycle mismatches. Paid tickets may have been invalidated by an administrator. The last query checks that issued tickets have distinct codes of the required format without revealing any code.

```sql
SELECT t.seat_id, COUNT(*) AS blocking_tickets
FROM ticket t JOIN booking b USING (booking_id) JOIN showtime st USING (showtime_id)
WHERE b.showtime_id=@m4_show
  AND (t.status IN ('Active','Used') OR
    (t.status='Reserved' AND b.status='Pending' AND
     LEAST(st.starts_at,b.created_at + INTERVAL 10 MINUTE)>UTC_TIMESTAMP(3)))
GROUP BY t.seat_id HAVING COUNT(*)>1;

SELECT b.booking_id,b.status
FROM booking b LEFT JOIN ticket t USING (booking_id)
WHERE b.showtime_id=@m4_show GROUP BY b.booking_id,b.status
HAVING COUNT(t.ticket_id)=0 OR
  SUM(CASE WHEN b.status='Pending' AND t.status<>'Reserved' THEN 1
           WHEN b.status='Paid' AND t.status NOT IN ('Active','Used','Cancelled') THEN 1
           WHEN b.status IN ('Expired','Cancelled') AND t.status<>'Cancelled' THEN 1
           ELSE 0 END)>0;

SELECT b.booking_id
FROM booking b JOIN ticket t USING (booking_id)
WHERE b.showtime_id=@m4_show AND b.status='Paid'
GROUP BY b.booking_id
HAVING COUNT(t.ticket_id)<>COUNT(DISTINCT t.ticket_code)
   OR SUM(CASE WHEN t.issued_at IS NULL OR NOT REGEXP_LIKE(t.ticket_code,'^[0-9a-f]{64}$','c')
               THEN 1 ELSE 0 END)>0;
```

## Coordinating competing requests

Open each form first. In a separate SQL session against the copy, replace the example ID and acquire the screening lock. Submit the two browser operations while the lock is held. Release promptly using the second block. Repeat with the submission order swapped and fresh fixtures. This temporarily delays competing requests for the chosen screening and changes no records. A rollback or closing the SQL session also releases the lock.

```sql
SET @m4_show = 123;
START TRANSACTION;
SELECT showtime_id FROM showtime WHERE showtime_id=@m4_show FOR UPDATE;
```

```sql
COMMIT;
```

For request validation cases that the form prevents, use an owner-controlled local test build and a debugger at the call to `reserveSeats` in the seat form. Supply the listed test values and keep the normal server action, guard and transaction in place. Restore the original inputs between cases. For lost responses, use a debugger at the client success branch, after the awaited action returns and before navigation or updating the receipt. Reload that tab there. This simulates losing the acknowledgement after a real commit. Browser offline mode before submission also exercises connection failure, but cannot by itself establish that the transaction committed.

## Cases and expected outcomes

| Exercise | Expected persisted state | Expected server and browser behavior |
|---|---|---|
| A and B reserve the same seat. Repeat with groups {1,2} and {2,3}. | One complete Pending booking with its Reserved tickets. The loser owns no new booking or tickets. | One booking number. The other action returns a seat conflict and updated map. The unaffected choice stays selected. |
| Choose an empty list, repeat one seat ID, then supply a seat ID from the other hall. | No new rows in either table. | Empty and duplicate lists yield validation errors. The foreign seat yields a seat conflict. No success screen. |
| B reserves A’s selected seat before A confirms. Repeat after A’s map has refreshed. | Only B holds that seat. | The refresh marks the changed seat. A stale submission rejects the entire basket. A can remove the conflict and keep the remaining seats and email. |
| Before reserving, edit the fee, change price and fee in opposite directions with identical total, or submit a different expected amount. | No booking at an unconfirmed tariff. | Price conflict returns the current offers. Review the revised amounts and accept the quote before resubmitting. A malformed decimal is rejected as validation. |
| Remove the selected category’s tariff. Try an unpriced type, inactive seat and a zero-price offer. | Only a genuinely offered active seat can create a ticket. Zero and its actual fee are preserved. | Missing categories must be reselected. A seat with no offer is disabled. A zero price is selectable. |
| After reserving, change or remove its tariff, then pay. | Paid with original ticket prices and fees. Each ticket has one code and issuance timestamp. | Receipt total matches the reservation exactly. |
| Two tabs for A confirm payment on the same booking. Repeat with a lost payment response. | One Paid booking, identical ticket IDs, fingerprints and issuance times across retries. | Both reads show the same purchase. Reloading the receipt resolves the outcome. |
| Lose a reservation response. Reopen the selection URL including its `after` parameter, then try the original action again. Repeat after expiry. | At most one booking from that attempt, including after its hold has expired. | Recovery finds the first subsequent owner booking for that screening. A stale submission gets a conflict. Review the saved seats before starting a new purchase. |
| Refresh an active reservation, navigate away and return, or sign out and back in to the receipt. | Same booking number, creation time, deadline and snapshots throughout. | The countdown resumes from database time. Signing in to an authorized customer account restores the receipt. |
| Observe availability after the deadline with the sweeper disabled, then attempt payment. Also reserve shortly before the screening starts. | An overdue hold ceases blocking immediately. On checkout/cleanup it becomes Expired with Cancelled tickets and deactivation times. The deadline is capped at screening start. | Payment returns an expiry error. A new customer can reserve after a TTL expiry while the screening is still open. Started screenings close sales. |
| Submit payment near the deadline while the cleanup command runs. Vary timing around equality. | A payment decision before the deadline commits Paid with all tickets issued. An expiry decision commits Expired with all tickets cancelled. The sweep cannot invalidate a paid booking. | The receipt reports the committed outcome. A zero countdown triggers a server check. |
| A pays and cancels in separate tabs. Also cancel a fresh hold without paying. | Exactly one terminal transition. A clean cancellation releases every seat and leaves issuance fields null. | The loser sees the terminal status or an invalid-state error. Repeated cancellation of a cancelled hold is harmless. |
| Admin cancels the screening while A reserves. | If cancellation wins, there is no new booking. If the reservation wins, cancellation of the refreshed screening invalidates the hold. | A stale admin revision can return a conflict and require reload. Once cancellation commits, sales close. |
| Admin changes a seat or a tariff during A’s reservation. Also change the start or language before a first reservation. | Seat edit first means A must use the current layout. A booking first protects the layout. Tariffs affect future reservations only. | The losing request rechecks eligibility, slot or quote. An admin with an outdated revision reloads. Changing the slot requires fresh customer confirmation. |
| Sell out the screening, close it, or remove all offers. Browse the map as a guest. | Browsing creates no bookings. | The UI explains the condition. Public availability contains physical seat/type and offer information. Inspect the response for absence of owner, contact, booking IDs and codes. |
| B opens A’s receipt or submits a booking action for it. Repeat as a guest and an administrator. | No changes to A’s booking or tickets. | B receives the same not-found result as a missing booking. Guest gets an authentication prompt, admin needs a customer account. |
| On the test build only, inject an exception after booking insertion, then separately after the first issuance in a two-seat payment. Restore the code after each trial. | Failed reserve leaves no booking. Failed payment leaves both tickets Reserved without codes and the booking Pending. | The error is sanitized. Checking the saved state allows an explicit retry. |
| Hold the test screening lock past the application's current lock-wait timeout, release it and check the checkout again. Repeat with the deadlock exercise below. | A rolled-back application transaction leaves no partial writes. | Retryable conflict followed by a state check if the application is the victim. |
| Test keyboard selection, pan versus click, zoom, a narrow viewport and an interrupted refresh. | Only confirmed operations change sales records. | The map matches the physical row labels and gaps. A drag leaves selection intact. Reconnect and refresh without losing unaffected choices. |

### Verifying a physical seat change

For the administrative seat-change case, open A’s seat picker in a hall without booking history, select a seat and category, then use the admin editor to change its row or number while retaining its seat ID and tariff. Submit the original selection before the next refresh. Expect a conflict, the updated physical location, and zero newly inserted bookings or tickets. Repeat with an identically priced seat type. Check that the other seats in the basket remain selected. If rotation between two customer accounts is part of the browser test, also verify that checkout offers the signed-in customer’s contact email and owned reservation link after reauthentication.

### Exercising a real deadlock on the disposable copy

Use an unexpired two-seat booking and enter its receipt ID below. The control session temporarily holds one ticket row while the application takes its normal screening and booking locks. Submit simulated payment in the browser after the first SQL block. Once the payment is waiting on the ticket, execute the second block in the same SQL session.

```sql
SET @m4_booking = 123;
SELECT showtime_id INTO @m4_show FROM booking WHERE booking_id=@m4_booking;
START TRANSACTION;
SELECT ticket_id FROM ticket WHERE booking_id=@m4_booking ORDER BY ticket_id LIMIT 1 FOR UPDATE;
```

```sql
SELECT showtime_id FROM showtime WHERE showtime_id=@m4_show FOR UPDATE;
ROLLBACK;
```

InnoDB chooses the deadlock victim. If the control session receives the error, release it and expect payment to complete once. If payment receives the error, expect a retryable conflict and the original Pending/Reserved state, provided the hold is still live. The control session makes no data edits. Release it promptly even if a statement errors. Use the state and fingerprint queries to confirm the outcome before retrying.

## Expiring unattended holds

Logical expiry and checkout work immediately. To materialize abandoned holds during idle periods, the owner can run `npm run bookings:expire` once against the disposable copy or schedule it every minute on the application host. It uses the project database settings and Node 22.12 or newer. The command was syntax-checked only. No schedule has been installed.

The command scans Pending bookings by screening, processes one screening per transaction and skips a screening being changed. A subsequent pass can process skipped rows. Each transition rechecks the database clock and status after acquiring the lock. The complete scan, lock and transaction statements are in [the command](../../scripts/expire-bookings.mjs) and the shared booking/ticket updates are in [the expiry module](../../src/server/modules/booking/expiry.mjs). No migration, event or trigger installation is required.

To verify, let a test hold expire without visiting its checkout, run the command, and repeat the state queries above. Expect Expired/Cancelled, null issuance, and a deactivation time. Run the command again with no newly expired fixtures and expect zero additional transitions. The command covers **every eligible screening in the configured database**. Stopping a scheduler prevents future passes. Committed expirations retain history and are terminal. Restore the disposable snapshot to repeat the exercise.

