# Verification — 4 December 2026

## Automated checks

- Owner app TypeScript: passed.
- Backend TypeScript after serializer changes: passed.
- Vite production build: passed.
- Bun domain tests: 4 passed, 9 assertions (gym-local UTC conversion, DST gaps/ambiguities, currency minor units, contrast choice).

## Running API

Verified against the user's running API and Admin-created **Example gym**, using the supplied test owner account. Credentials and tokens are not saved in source or fixtures.

1. Owner sign-in.
2. Refresh-cookie rotation and authenticated session restoration.
3. Existing theme saved and read back unchanged.
4. Member invitation returns PENDING and expiry.
5. New test member successfully redeems invitation.
6. Raw PNG upload and bank payment using returned proof asset ID.
7. Repeating the identical payment with its original idempotency key returns the same payment ID.
8. Authenticated receipt fetch returns image bytes and `Cache-Control: private, no-store`.
9. Member QR check-in succeeds; manual duplicate returns the same attendance record.
10. Session created as DRAFT, updated to PUBLISHED.
11. Backend jobs run successfully; owner inbox contains the gym's EXPIRY notification. Reminder lead days were restored after the test.

Test records are intentionally labeled PWA Test / PWA verification and remain in the test gym for inspection. No fixtures are injected into application screens.

| Record | ID |
| --- | --- |
| Gym | `6b0d76e8e2c6f12356de200d` |
| Member gym affiliation | `6b1322e0aba16001ef7f3384` |
| One-day plan | `6b1322e23ae39c9d57ef4796` |
| Recorded bank payment | `6b1322e73ae39c9d57ef47b4` |
| Published session | `6b1322ef3ae39c9d57ef47dd` |

## Browser checks

- Owner sign-in on localhost:5174, real gym bootstrap/theme, dashboard data.
- Responsive navigation and layouts at phone (390 px) and desktop (1366 px) widths.
- Real payment report totals and labeled range.
- Private receipt image displayed in a dialog; Escape dismissal.
- Backend restarted to load the Owner app's allowed localhost origins.

## Pending

- Second-gym switching against live data: the supplied owner has one affiliation. A second gym must be assigned through Admin. Code isolation is implemented by user/gym keyed remounts, aborted list loads, immediate clearing, and late-save guards, but this is not a substitute for a live two-gym test.
- Physical mobile camera permission, live-camera QR scanning, and OS-level PWA installation. Manual/token paths are implemented; QR validation was exercised directly against the API.
- Extended browser coverage of every CRUD editor and production HTTPS deployment.

## API gaps

The supplied API omitted `gymId` from affiliation serialization and `reminderLeadDays` from gym serialization. Both fields were added locally; no additional endpoints were required. Unsupported operations (password reset, invitation history/revoke, broad person-profile editing, deletion/refunds/currency changes) are omitted from controls and documented in README.
