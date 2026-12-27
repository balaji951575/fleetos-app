# FleetOS Restoration Point — 27 December 2026

This branch is a preserved source-code checkpoint for the FleetOS work completed up to 27 December 2026.

## Restore branch
`restore/fleetos-safe-point-2026-12-27`

## Source commit preserved
`4ce9cc0b93b45e38f2adc0b98c4283a303732167`

## Source branch
`fix/restore-driver-profile-docs-diesel-dashboard`

## Included work at this checkpoint
- FleetOS owner portal source and its existing features.
- Driver portal source and existing authentication / MFA work.
- Driver profile and private document workflows for Aadhaar, PAN, driving licence and bank details.
- Owner-side driver document review and bank profile visibility.
- Driver diesel expense recording and owner vehicle-wise diesel reporting work.
- Driver portal refresh/loading flicker and UI animation refinements.
- Black, white and green FleetOS visual theme.
- Existing project source/configuration as present at the preserved commit.

## Deployment state at checkpoint
- Vercel is the selected hosting provider.
- Owner and Driver production deployment updates were not yet confirmed live at this checkpoint.
- Do not treat this branch as a production release.
- Existing custom-domain routing was intentionally left unchanged.

## Important data and security boundaries
- This GitHub checkpoint preserves repository source code and tracked configuration only.
- It does NOT contain Supabase database rows, Storage file contents, Auth users, Cashfree credentials, Vercel environment-variable values, or other external service data.
- No production database reset or destructive data migration was performed.
- Keep secrets in the relevant provider's secure environment-variable settings; never commit them to Git.
- For a complete disaster-recovery backup, separately export Supabase database data and Storage objects using a secure backup process.

## How to restore source code
Use this branch as the source snapshot:
`restore/fleetos-safe-point-2026-12-27`

Review the code and run owner and driver production builds before promoting any deployment or changing domain aliases.
