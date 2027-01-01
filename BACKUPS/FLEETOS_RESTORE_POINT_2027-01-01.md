# FleetOS production restore point — 2027-01-01

This branch is a GitHub source-code restore point created from `website-production`.

## Restore point
- Branch: `restore/2027-01-01-fleetos-checkpoint`
- Source branch: `website-production`
- Hosting provider: Vercel only (AWS Amplify is not part of the deployment path)
- Supabase project ref: `pwjytyzhpzpoijpyglzx` (external production service; do not reset or replace)

## Verified production deployments at checkpoint
- Owner Portal: Vercel deployment READY, commit `f2c3ea3ca68e5807a81a2c85ceff3bc41d4f5ee9`, alias `owner.balusolutions.in`.
- Driver Portal: Vercel deployment READY, commit `25a2d32fc2b31665192b412826fb2b4e264b314e`, alias `driver.balusolutions.in`.

## Owner Portal changes
- Authenticator/TOTP 2FA setup UI in ProfileManager, placed immediately after Personal Details.
- Owner login MFA challenge flow added; users must individually enroll their authenticator.
- Existing profile, email and password workflows retained.

## Driver Portal changes
- Separate navigation menu pages: Dashboard, Trips, Start Trip, Diesel Expense, Documents, Profile and Security.
- Dashboard overview and quick actions.
- Mobile-responsive menu styling.
- Existing driver workflows retained.

## Existing FleetOS capabilities to preserve
- Multi-tenant workspace and Supabase Auth/data.
- Owner and driver portals, superadmin portal and public website.
- Trips, customers, vehicles, invoices, payments, expenses, EMI tracking, notifications and document review.
- Driver document uploads and profile/security flows.
- Cashfree billing integration and existing Supabase Edge Functions/storage.
- Black, green and white FleetOS visual theme.

## Important backup limitations
This Git branch preserves source code and repository history at its creation point. It is NOT a full production data backup.
It does not export Supabase database rows, Auth users, Storage object contents, secrets, Vercel environment-variable values, DNS registrar configuration, or Cashfree credentials.
Create separate encrypted/offline exports for database and storage, and securely preserve secrets outside GitHub. Never commit service-role keys, database passwords, access tokens, or payment secrets.

## Recovery
1. Clone the repository and checkout this branch.
2. Restore required environment variables from the separately secured production configuration inventory.
3. Keep the existing Supabase project and its production data; do not run destructive migrations.
4. Deploy the correct app roots/projects through Vercel and verify each domain.
5. Restore database and storage only from separately generated verified exports.
