# Gym Owner PWA

React + TypeScript + Vite + Tailwind CSS + Framer Motion + Zustand + React Router, with Bun. The application lives in `apps/owner-pwa`. It imports `@gym/shared` directly from the adjacent Admin workspace; auth and JSON API behavior are not duplicated.

## Run

```powershell
bun install
bun run dev
```

Open http://localhost:5174. The development proxy sends `/api` to http://localhost:3000. Copy `apps/owner-pwa/.env.example` to `.env` in that app only if overriding the API base URL.

The existing `GYM admin/apps/owner-pwa` directory is a Windows junction to this app, so it is also registered in the Admin workspace's existing `apps/*` glob. From that workspace run `bun run --filter '@gym/owner-pwa' dev`. On another machine, place this app alongside `admin-web` and use `@gym/shared: workspace:*`, or retain the adjacent-folder arrangement and local package dependency.

The backend must be running with MongoDB configured. Allow `http://localhost:5174` and `http://localhost:4174` in `ALLOWED_ORIGINS` alongside the Admin origin. Restart after changing environment variables. These localhost origins were added to the local backend configuration during implementation.

## Build and install

```powershell
bun run typecheck
bun run build
bun test apps/owner-pwa/src/domain.test.ts
bun run --cwd apps/owner-pwa preview
```

If Windows' Node shim stalls, invoke the tools through Bun from `apps/owner-pwa`:

```powershell
bun node_modules/typescript/bin/tsc --noEmit
bun node_modules/vite/bin/vite.js build
```

Deploy `apps/owner-pwa/dist` as static files with an SPA fallback to `index.html`. Proxy `/api/v1` to the backend on the same site, configure that exact HTTPS origin in the backend, and serve `sw.js` with revalidation. Do not put the API behind an offline or CDN response cache. Install through your browser's Install app action, or Safari's Share → Add to Home Screen. Camera access requires HTTPS or localhost; plain HTTP LAN addresses do not qualify on a phone.

The production-only service worker caches allowlisted hashed JS/CSS/font assets and offline/icon files. It never caches navigation pages, API responses, auth requests, proof images, or QR tokens. Offline navigation shows a dedicated reconnect screen. No sensitive data is persisted in localStorage, IndexedDB, or Zustand persistence. Access tokens and invitations remain in memory. Refresh authentication uses the backend's HttpOnly cookie.

## Backend compatibility changes

Two fields were added to `GYM backend/serializers/index.ts`:

- `gymUserView.gymId`: required to associate `/me/gyms` records with bootstrap endpoints. It was missing from the supplied serializer.
- `gymView.reminderLeadDays`: exposes the saved setting so owners can edit and reload it accurately.

No new endpoints or authorization bypasses were added. Backend TypeScript checking passed.

## Behavior and limits

- Only active OWNER affiliations enter the app. Other accounts receive setup guidance. A separate enrollment form accepts manually delivered invitation tokens without placing them in URLs. Copying a newly created invitation clears its token from component state; closing or navigating away also drops it.
- Every gym subtree is keyed by user and gym. Switching clears the old subtree immediately, aborts list loads, resets theme, stops cameras, and discards local forms. Late branding saves cannot replace the newly selected gym.
- Lists walk the existing cursor API to completion before presenting gym-wide totals. Directory search and displayed attendance filters are applied locally to that complete result; no unsupported server filters are sent. This suits an MVP; large gyms would benefit from backend search and aggregate endpoints.
- Payments use immutable submission details and one idempotency key per intent. Retry retains any uploaded proof. A failed submission keeps its form visible. If you close an uncertain submission, inspect the ledger before creating another payment.
- Raw PNG/JPEG/WebP uploads are checked for MIME and size client-side and validated again by the server. Bank proof is required. Private receipt URLs are revoked after use. Catalog assets are published before a public catalog record references them; workout images are attached to ordered guide steps.
- Session input uses the gym's IANA timezone, converts to UTC, and rejects skipped/ambiguous DST wall times. Money uses each currency's minor-unit precision.
- Notifications use explicit selection of 1–100 active members. Scheduled expiry messages require `bun run jobs` in the backend on a schedule (for example every five minutes). No automatic email delivery is available.
- Unsupported operations are not exposed: password reset, pending-invitation listing/revocation, arbitrary member profile edits, resource deletion, refunds, split tender, and changing provisioned currency. Merchandise uses Archive (`active: false`).

## Verification

See [VERIFICATION.md](VERIFICATION.md) for results, test record IDs, and remaining device/multi-gym checks. `scripts/verify-api.ts` is a separate opt-in live API runner, never part of the application bundle. It requires `TEST_OWNER_EMAIL` and `TEST_OWNER_PASSWORD`, creates labeled test records, and runs reminder jobs. Do not run it against production.
