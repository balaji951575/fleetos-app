# FleetOS Driver (Android)

Separate Android companion app for drivers already registered in FleetOS.

## Local setup

1. Install Node.js 22.13 or later.
2. Copy `.env.example` to `.env`.
3. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the existing FleetOS Production project values. Never use a Supabase service-role/secret key in this app.
4. Run `npm install`.
5. Run `npx expo install --check`.
6. Run `npx expo start` to test with Expo Go where supported, or use an Android development build.

## Cloud Android build

GitHub Actions can create the first EAS project when needed and run the Android preview build automatically when driver-app files are pushed to `feat/fleetos-driver-android`. The workflow also supports manual preview APK and production AAB runs.

1. Create/sign in to an Expo account.
2. From this directory run `npx eas-cli@latest login`.
3. Run `npx eas-cli@latest build:configure` and link the app to the Expo project. This writes the real EAS project ID into app config.
4. Run `npx eas-cli@latest build --platform android --profile preview` for an installable APK.
5. Run `npx eas-cli@latest build --platform android --profile production` for the Play Store Android App Bundle (AAB).

## Existing driver identity

The app signs in with email/password, then requires TOTP MFA. It resolves the already-linked driver row using `drivers.user_id = auth.uid()`. It does not create Auth users, driver rows, or alter driver IDs.

## Current driver scope

- Driver trip submission and trip history.
- Assigned vehicle display.
- No owner billing rates, trip totals, invoices, or company financial dashboards.
- Trip status visibility: submitted, approved, rejected.

## Release blockers

- Configure and verify the Expo EAS project and Android signing credentials.
- Add the production Supabase URL and publishable key as EAS environment variables.
- Validate driver-specific RLS and MFA against real test driver accounts.
- Publish the privacy policy at a public HTTPS URL and complete Play Console Data safety declarations.
- Prepare store icon, feature graphic, phone screenshots, content rating, and reviewer test credentials.
- Submit to an internal/closed Play test before requesting production access.

Do not upload this app to production until the RLS and MFA tests pass.


Supabase production project configuration is provisioned automatically in the EAS preview and production environments by the GitHub Android build workflow.
