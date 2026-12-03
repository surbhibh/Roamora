# Roamora Supabase setup

Project reference: `clpwvfxnxvtqdhumtysk`
API URL: `https://clpwvfxnxvtqdhumtysk.supabase.co`
Region: `ap-south-1`

## Applied database migrations (2026-11-30)
- `20261130095717_roamora_core_foundation` — profiles, trips, trip_members, expenses and expense_splits; membership trigger, RLS policies and grants.
- `harden_member_join_and_rls_trigger` — removed direct membership insertion pending safe invitations and revoked execute on automatic RLS event-trigger helper.

The migrations were applied to the Supabase project through its management connection. **Full reproducible SQL migration files still need to be committed to this repository before we consider database setup complete.** Do not mark migrations as repository-reproducible yet.

## Verified
- Project ACTIVE_HEALTHY.
- All five public tables have RLS enabled.
- Supabase security advisor reported no findings after hardening.

## Pending
- Checked-in SQL migration scripts and migration replay test.
- Row-level multi-account negative and positive authorization tests.
- Invite acceptance flow, splitting sum consistency checks and settlement module.
- Auth UI and frontend connection using a publishable key only.
- Automatic backups/export, CI and hosting.

Never commit database passwords, service-role keys or other secrets.
