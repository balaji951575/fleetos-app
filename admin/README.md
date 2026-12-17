# FleetOS Super Admin

Separate Vite application for `admin.balusolutions.in`.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set the FleetOS Supabase URL and publishable key.
3. Run `npm install`, then `npm run dev`.

## Cloudflare Pages deployment

- Cloudflare Pages project: `fleetos-superadmin`
- GitHub repository: `balaji951575/fleetos-app`
- Production branch: `feat/superadmin-console-2026-12-18`
- Root directory: `admin`
- Build command: `npm run build`
- Output directory: `dist`
- Required build environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- Path-based deployment filtering is disabled so commits to the configured production branch reliably trigger a build.

The publishable key is intended for browser use. Never add a Supabase service-role or secret key to the Pages environment or browser bundle.

## Security model

- Browser uses only the Supabase publishable key and a signed-in user session.
- Every global-data request goes through the `fleetos-superadmin` Edge Function.
- Edge Function JWT verification is enabled.
- The function validates the caller with Supabase Auth and checks the protected `app_metadata.fleetos_superadmin` claim (or `app_metadata.roles` containing `fleetos_superadmin`).
- The function uses the server-side service role key only after the role check. Never add a service-role key to this app's environment or browser bundle.
- User-editable `user_metadata` is never used to authorize platform access.

## Enable the first Super Admin

After the intended admin account exists in Supabase Auth, a project owner must grant the protected app-metadata claim using a trusted administrative process. Do not set it from the browser or let users edit it themselves.

Verify that exactly one intended account was updated. The user must sign out and sign in again to refresh the JWT claim.

## Current scope

- Platform overview: companies, users, vehicles, drivers, trips and subscription status.
- Workspace directory and contact information.
- Auth user directory and company membership counts.
- Subscription register with plan and billing periods.
- Audit-log view.
- Payment ledger is intentionally marked as not connected until a verified Razorpay payment/webhook ledger is added. Plan prices are not represented as collected cash.


Preview deployment trigger refresh: 2026-12-17T23:00:24.654Z
