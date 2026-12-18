# Milestone 5 owner acceptance

Run these checks only on your disposable Sinema2 copy. Use two customer accounts, two administrator browser sessions, and a future Scheduled screening with at least two selectable seats. Use test email addresses. Take a snapshot before starting. The Milestone 4 procedure covers preparing a test purchase. No setup SQL, migrations, trigger installations or cleanup jobs are required for Milestone 5.

## Customer account and documents

1. Open `/account` as a guest, follow sign-in, and check that the return page shows the signed-in customer's name, username and email. With a new account, both booking and ticket history should be empty.
2. Reserve two seats. Open the account using the header avatar. Resume the Pending booking from its history row, reload, and compare the countdown to the original deadline. The ticket history and direct ticket page must withhold the QR and PDF. Cancel a test reservation and let a separate hold expire. Check both histories and direct ticket/PDF access after each transition. An expired hold can still have a stored Reserved ticket before cleanup.
3. Pay a fresh two-seat reservation. Follow the receipt to each electronic ticket and return via booking history. Reload and compare the two distinct seat assignments, categories, local time, ticket prices and service fees with the receipt. Change the current tariff in the test admin UI after payment and confirm the saved amounts stay the same. On both a narrow screen and a desktop, open the code disclosure, download twice and check the printable layout, including Cyrillic labels. Scan the on-screen and printed QR for the same seat with a local decoder. Both must give precisely the same 64-character code. Avoid uploading real codes to a QR website.
4. Save the booking, ticket and PDF URLs. Open them as the second customer and as a guest in separate browser sessions. Expect no private information, HTTP 404 for the other customer's PDF and HTTP 401 for a guest PDF. A successful PDF response must carry `application/pdf`, attachment disposition and `Cache-Control: private, no-store`. Sign out and sign back in through a protected ticket link. Check that the signed-in account controls access after the return.
5. Interrupt a PDF request with browser offline mode. Reconnect and use the retry button. Compare the code fingerprint and booking status before and after. Use the same procedure with the history pages and staff search. Check keyboard navigation and preserved staff search/code input after recoverable errors.

## Staff search and one-time admission

1. Open `/admin/bookings` as an administrator. Look up a booking by number, entire contact email and a literal email fragment. Open the result and compare the seat list with the customer receipt. Check an empty result and a fragment containing `%` or `_`. With more than 20 matches, check the older-results link for distinct records. A customer session must be denied the staff pages and staff actions.
2. Enter or scan one purchased code. Verify that lookup displays the correct movie, cinema, hall, local time, row, seat, category and status. Repeat lookup and run the evidence query below. The ticket must still be Active with a null use timestamp. Malformed input and an unknown 64-character lowercase hex code must return different validation and lookup errors.
3. Verify the same code in two administrator sessions before admitting it. Press **Admit ticket holder** concurrently. Expect one success, one rejection, one saved use timestamp and a Paid booking. Scan the original printed PDF again. It must be rejected. Reload the owner's electronic ticket and request the PDF URL again. Expect Used history, no new QR, and HTTP 409 for the PDF. The other ticket on this booking remains independently eligible.
4. On another paid test screening, cancel the screening through the existing admin UI. The booking stays Paid and the tickets become Cancelled. Old printed codes must fail admission. On a completed or ended screening with an unused ticket, check the same denial. The policy permits a Scheduled screening from issuance until its duration-derived end, with equality at the end already closed. No automatic Completed write is required.
5. Interrupt the admission response after submitting. Verify the saved status before any retry. A second confirmation must never produce a second admission. Only a genuine simultaneous test on your InnoDB copy verifies deployed locking and trigger behavior.

## Confirmation mail

With `BOOKING_MAIL_MODE=preview` (the default), a newly committed purchase displays an expandable local message preview. Check the booking number, Paid status, ticket list, fee amounts and total. Nothing is sent to an external address. Viewing the receipt and replaying payment leave the codes and purchase unchanged and do not automatically send mail again. An explicit confirmation request is limited to one per minute per booking per running app instance.

For SMTP acceptance, configure your test app privately with `BOOKING_MAIL_MODE=smtp`, `BOOKING_MAIL_FROM`, `BOOKING_SMTP_HOST`, and optionally `BOOKING_SMTP_PORT` (default 587), `BOOKING_SMTP_USER` and `BOOKING_SMTP_PASSWORD`. Port 465 uses implicit TLS. Other ports require STARTTLS. Use a mailbox you control and a TLS-capable test transport. Verify that the receipt distinguishes SMTP acceptance from preview, then independently check the receiving inbox. Temporarily misconfigure the test transport, make a purchase, and confirm email failure leaves the Paid booking and issued tickets accessible. Restore the configuration and request confirmation from the receipt. Delivery state is transient. A process failure after payment can require an explicit retry. The schema has no durable mail outbox or delivery log.

## Read-only evidence

Replace `123` with the test booking number. Run the same SELECT before and after download, tariff edit, cancellation, or admission to compare saved states, amounts, code fingerprints and timestamps. It reads one booking and its tickets. It changes no data and requires no recovery.

```sql
SELECT b.booking_id, b.status AS booking_status, st.status AS screening_status,
       st.starts_at, DATE_ADD(st.starts_at, INTERVAL m.duration_minutes MINUTE) AS ends_at,
       t.ticket_id, t.status AS ticket_status, s.row_label, s.seat_number,
       tc.name AS category, t.price, t.service_fee, t.price + t.service_fee AS ticket_total,
       SHA2(t.ticket_code, 256) AS code_fingerprint, t.issued_at, t.used_at, t.deactivated_at
FROM booking b
JOIN showtime st ON st.showtime_id = b.showtime_id
JOIN movie_language ml ON ml.movie_language_id = st.movie_language_id
JOIN movie m ON m.movie_id = ml.movie_id
JOIN ticket t ON t.booking_id = b.booking_id
JOIN seat s ON s.seat_id = t.seat_id
JOIN ticket_category tc ON tc.category_id = t.category_id
WHERE b.booking_id = 123
ORDER BY t.ticket_id;
```

Booking, payment, tariff edits, admission and cancellation in the browser change real records on the disposable copy. Cancelling a screening affects all its tickets. Terminal states and recorded use times are intentionally irreversible through the application. Restore your snapshot after testing. Record outcomes without publishing email addresses or ticket codes.
