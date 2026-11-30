# Roamora deployment — Cloudflare Pages (free tier)

## Git repository
- Source: `surbhibh/Roamora` (private).
- Framework: Vite.
- Production branch: `main` (only after pull request review and merge).
- Build command: `npm run build`.
- Build output directory: `dist`.
- Root directory: repository root.
- Node.js: 22, set `NODE_VERSION=22` if not detected.

## Environment variables
In Cloudflare Pages > project > Settings > Environment variables, add both as build-time variables:

`VITE_SUPABASE_URL=https://clpwvfxnxvtqdhumtysk.supabase.co`
`VITE_SUPABASE_PUBLISHABLE_KEY=<current Supabase publishable key>`

Find the publishable key at Supabase > Project Settings > API Keys. This key is designed to be exposed in the browser; never use a secret/service-role key.

Use the generated `*.pages.dev` domain, no custom domain required.

## Authentication redirects
After the Pages deployment reveals its exact URL, open Supabase > Authentication > URL Configuration:
- Site URL: exact deployed `https://<your-project>.pages.dev`
- Redirect URLs: exact deployed origin `https://<your-project>.pages.dev/**` (avoid broad wildcard domains).
- For preview deployments, add only the exact preview origins you use.
Keep email sign-in enabled. Confirm the project email limits and availability before inviting others.

## Acceptance test
1. Open Pages URL and request email sign-in.
2. Use the emailed sign-in link; verify it returns to Pages.
3. Create a trip; refresh and verify persistence.
4. Sign out and sign in again; verify the same trip appears.
5. Use a second account to verify another user's trips are inaccessible.
6. Ensure deployment logs and browser bundles never contain secret keys.

## Known limitations
Trip name, dates, and base currency work. Invitations, split settlement and full RLS multi-account tests are not complete. The database migration source is not fully checked into Git yet.
