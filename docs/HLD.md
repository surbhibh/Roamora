# Architecture

React + TypeScript + Vite PWA hosted on Cloudflare Pages; Supabase Auth and PostgreSQL with RLS. IndexedDB for offline queue. GitHub Actions for checks. Free-tier quotas must be verified before deployment.

Modules: auth, trips, members, invitations, expenses, splits, settlements, budgets, itinerary. Store money as integer minor units with currency and recorded conversion rate; enforce split sums transactionally. Use UUIDs and idempotency keys. Membership and ownership checks at database level, not just UI. Never expose service-role credentials to clients. Backups and export required.

No paid services or public registration initially. Original visual identity; forest green and warm ivory are provisional.
