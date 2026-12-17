# FleetOS Super Admin

Separate Vite application for `admin.balusolutions.in`. Vercel project root directory: `admin`.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set the production FleetOS Supabase URL and publishable key.
3. Run `npm install`, then `npm run dev`.

## Security model

- Browser uses only the Supabase publishable key and a signed-in user session.
- Every global-data request goes through the `fleetos-superadmin` Edge Function.
- Edge Function JWT verification is enabled.
- The function validates the caller with Supabase Auth and checks the protected `app_metadata.fleetos_superadmin` claim (or `app_metadata.roles` containing `fleetos_superadmin`).
- The function uses the server-side service role key only after the role check. Never add a service-role key to this app's environment or browser bundle.
- User-editable `user_metadata` is never used to authorize platform access.

## Enable the first Super Admin

After the intended admin account exists in Supabase Auth, a project owner must grant the protected app-metadata claim using a trusted administrative process. Do not set it from the browser or let users edit it themselves.

Example SQL for a project owner to run after replacing the email with the explicitly approved admin account:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('fleetos_superadmin', true)
where lower(email) = lower('APPROVED_ADMIN_EMAIL');
```

Verify that exactly one intended account was updated. The user must sign out and sign in again to refresh the JWT claim.

## Current scope

- Platform overview: companies, users, vehicles, drivers, trips and subscription status.
- Workspace directory and contact information.
- Auth user directory and company membership counts.
- Subscription register with plan and billing periods.
- Audit-log view.
- Payment ledger is intentionally marked as not connected until a verified Razorpay payment/webhook ledger is added. Plan prices are not represented as collected cash.

## Deployment

- Vercel project: `fleetos-superadmin`
- Root directory: `admin`
- Domain: `admin.balusolutions.in`
- Required Vercel environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
