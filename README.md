# FleetOS – updated React + TypeScript source

## Included
- Supabase email/password authentication and company workspace loading.
- Dashboard metrics from saved company data.
- Trips: create, edit, delete, search and view route/trip-count based records.
- Customers, Vehicles, Drivers, Expenses, Payments and EMI Accounts: create, edit, delete and search.
- Invoice design studio: company identity, logo/letterhead image, GSTIN, contact details, brand colour, invoice title and number prefix, bank/UPI details, payment terms, footer, signatory, display toggles and a live A4 preview.
- Invoice creation, invoice list and print / Save as PDF through the browser.
- Responsive layout for desktop and mobile.

## Local setup
1. Extract this ZIP.
2. Open a terminal in the `project` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in your local `.env`.
6. Run `npm run dev`; use the localhost URL shown by Vite.
7. Run `npm run build` before deployment.

Only use the Supabase publishable key in browser environment variables. Never put an `sb_secret_` key, service-role key or database password in a `VITE_` variable, source file, ZIP or Git repository.

## Required Supabase migration
Run `supabase/migrations/202612060001_invoice_templates.sql` in the Supabase SQL Editor before using invoice appearance settings. It creates `invoice_templates` and enables RLS. Verify its policies and test tenant isolation before production.

## Important limitations / production checklist
- Invoice design is stored as JSON in `invoice_templates`; uploaded image is embedded as a base64 data URL and limited to 1.5 MB. For production-scale usage, move images to a private Supabase Storage bucket with company-scoped policies.
- Browser print creates a printable invoice; choose “Save as PDF” in the print dialog.
- This build does not yet implement server-side transactional invoice creation, legally reviewed GST invoice fields/tax splitting, payment reconciliation, EMI amortisation schedules, Razorpay subscriptions/webhooks or platform Super Admin.
- Invoice creation currently accepts a manual description, quantity, rate, tax percentage and discount. Confirm GST treatment and required invoice fields with your accountant before issuing real tax invoices.
- The browser client uses a Supabase publishable key and relies on correct RLS. Test all table policies and prove one company cannot read or change another company's records before deployment.
- Existing company and customer data are not altered by this source update. Back up production data before applying schema changes.
- Keep your Hostinger email DNS records intact when deploying the website.
