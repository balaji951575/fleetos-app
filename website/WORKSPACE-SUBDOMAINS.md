# FleetOS workspace subdomain and onboarding design

## Customer experience

After an order is paid and Balu Solutions verifies the payment, the provisioning workflow will:

1. Create or activate the customer company workspace.
2. Assign a unique, validated workspace slug.
3. Reserve the hostname `{slug}.balusolutions.in`.
4. Create the owner login and send an onboarding email.
5. Email the workspace URL, login email/mobile identifier and a short-lived temporary credential or one-time password-setup link.
6. Require the owner to set a new password on first login.
7. Let the owner add drivers and invite users to the same workspace.

Examples:
- `tharuntransport.balusolutions.in`
- `abc-logistics.balusolutions.in`

The generic `workspace.balusolutions.in` is not the correct address for every tenant; each customer needs a unique slug.

## Routing and security design

- Configure one wildcard DNS record for `*.balusolutions.in` to the Vercel project, then add/verify the wildcard domain in Vercel. This is a single DNS configuration, not one DNS record per customer.
- The app reads the request hostname, extracts the tenant slug and resolves it to a company.
- The tenant hostname is a routing hint only, never an authorization mechanism.
- Supabase Auth still authenticates the user. After authentication, the app verifies that the user has an active `company_members` row for the company resolved from the hostname.
- Every database query continues to be protected by RLS and company_id scoping. A user must not be able to switch tenants merely by changing the URL.
- Reserve system slugs such as `www`, `app`, `admin`, `api`, `auth`, `billing`, `support`, `mail`, `ftp`, `preview`, `staging`, `status`, `docs`, `help`, `assets`, and `static`.
- Slug assignment must be unique, lowercase, URL-safe, and immutable by ordinary workspace members. Platform administrators can manage a rename with redirect/verification logic.

## Authentication flow

1. Owner opens their emailed workspace URL.
2. Enters registered email/mobile and password.
3. Password is checked.
4. A second-factor OTP is sent to the registered mobile number.
5. OTP is verified before a session is granted.
6. On first sign-in, force a password change before access to workspace data.
7. Driver sign-in uses the same tenant host and driver role restrictions.

Do not trust a browser-supplied company ID. Tenant resolution and membership verification must happen server-side or through a narrowly scoped, safe lookup, with RLS as the final boundary.

## Subscription and payment provisioning

- Razorpay payment confirmation must be verified server-side using the signature and provider API/webhook, never by trusting a browser success redirect.
- Keep new workspace state as pending until payment verification and platform-admin approval are complete.
- Only after approval should the workspace be activated and onboarding credentials/link sent.
- Make provisioning idempotent so duplicate webhook deliveries cannot create duplicate companies, memberships, slugs or emails.
- Do not send long-lived passwords by email. Prefer a short-lived one-time password-setup link; if a temporary password is used, force immediate reset and expire it.

## Rollout status

- Public website now explains the per-company workspace URL concept.
- Database migration adds a nullable unique `workspace_slug` field. It is staged in Git only and has not been applied to production.
- Wildcard DNS, Vercel wildcard domain, hostname routing, tenant-aware login, MFA, Razorpay and automated provisioning are not yet enabled.
- Do not change the live Hostinger DNS or production domain until app routing and authentication are implemented and tested.


## Owner portal and mobile apps

- The public website's owner sign-in destination is `https://owner.balusolutions.in/`.
- This is the central browser-based owner portal. After authentication, the application must resolve the signed-in user's active `company_members` memberships and load only authorised workspace data under RLS.
- Do not use `app.balusolutions.in` as the owner portal hostname; reserve app distribution and future mobile app-related endpoints separately.
- Driver/field mobile apps are a separate product surface and will be packaged and distributed through the relevant app stores when ready. The owner portal URL is not a Play Store app link.
- DNS, Vercel domain assignment, production routing and end-to-end sign-in on `owner.balusolutions.in` still need to be configured and verified before announcing the address as live.
