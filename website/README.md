# FleetOS public website

A responsive, multi-page static marketing website for FleetOS by Balu Solutions.

## Pages
- `index.html` — Home
- `features.html` — Product features
- `plans.html` — Subscription plans and INR pricing
- `about.html` — About Balu Solutions / FleetOS
- `contact.html` — Contact/enquiry form

## Assets
Shared styles and navigation/footer behavior live in `assets/site.css` and `assets/site.js`.

## Hostinger Business deployment
This website is configured for Hostinger shared hosting (PHP 8.1+ and cURL enabled).

1. Download this branch as a ZIP from GitHub and open the `website/` directory inside the archive.
2. Upload the **contents** of `website/` (not the enclosing `website` folder) into the domain's `public_html/` directory.
3. In `public_html/api/`, copy `config.example.php` to `config.php`.
4. Edit `public_html/api/config.php` and replace the placeholder with a newly generated, restricted Resend sending API key for `alerts.balusolutions.in`. Never commit the real key to GitHub.
5. Confirm `public_html/api/.htaccess` is present. It prevents direct web access to the config files.
6. Open `https://balusolutions.in/contact.html` and submit a test enquiry. Confirm it arrives at `care@balusolutions.in`.

The contact form posts to `/api/contact.php`, which sends the enquiry through Resend. It requires PHP cURL support and outbound HTTPS access.

## Pricing
- Starter: 5 vehicles, ₹1,499/month, ₹14,985/year
- Growth: 15 vehicles, ₹4,499/month, ₹44,985/year
- Business: 50 vehicles, ₹14,999/month, ₹1,49,985/year
- Enterprise: custom

Annual prices are billed upfront. No free trial is advertised.

## Important
- Keep the Owner, Driver and Super Admin application subdomains and their DNS records unchanged.
- Do not upload the FleetOS React application here; this package is only the public marketing website.
- Keep the real Resend API key only in `api/config.php` on the server. Do not upload it to GitHub.
