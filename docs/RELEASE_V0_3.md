# Roamora V0.3 — Development release

## Available features
- Email magic-link login and dynamic trips.
- Open a trip; add private expenses in the trip's base currency.
- Trip owner generates a seven-day, email-bound invitation URL; recipient must sign in with the invited email and open that link.
- Traveller aliases per trip (visible to trip members).
- Shared expenses: choose the payer and selected travellers, split equally or enter exact custom shares. Integer minor-unit allocation and share sum validation run in a single database transaction.
- Net group balances and suggested payments; manually record settlements sent by the current user.
- Personal budget and budget utilisation; daily spending analytics and CSV export.
- Shared itinerary, private/shared reservation notes, and private/shared packing checklist.
- Original responsive UI, deployed through GitHub Actions to Cloudflare Pages (deployment must be checked per commit).

## Security model
- RLS on every application table, with invitation rows having no direct client access.
- Authenticated and email-matched invite acceptance only; owners create invitation links.
- Private expenses/bookings/checklist items readable by creator only.
- Shared data readable by authorized trip members.
- Shared expense and split creation validated transactionally in privileged functions in the private database schema, accessed through invoker wrappers.
- Expense amount stored as integer minor units. No currency conversion is performed; an expense uses the trip's base currency.

## Tests run
- GitHub Actions TypeScript/Vite build: passed at commit be4c8a7e96e89cb6fdaf9779d51dedd7647bd03a (earlier checks); latest commit must be verified.
- SQL rollback tests: equal and custom shares sum to total; owner-created invite accepted by a matching account; itinerary, booking, checklist and budget writes succeed.
- Simulated outsider RLS reads of trips, membership, expenses, itinerary and settlements returned zero rows.
- SQL test transactions were rolled back.

## Acceptance testing still required
1. Open deployed URL on mobile and desktop; verify updated tabs.
2. Invite an actual **different** email/account; accept link after email magic-link sign-in.
3. Verify both accounts see shared expenses but not one another's private expenses.
4. Enter a three-person equal split and an unequal split, then check suggested settlement totals.
5. Record actual settlement and check the remaining balances.
6. Verify itinerary, budget, bookings, packing list and CSV export.
7. Confirm deployed commit in Cloudflare/GitHub Actions.
8. Test narrow mobile view and error states.

## Not yet implemented
- Automatic email sending of trip invitations (share link manually).
- Exchange-rate conversion between different currencies.
- Receipt/document uploads.
- Maps and routing.
- Full offline support / background synchronization.
- Editing/deleting all expense and reservation records, advanced split edit history.
- Full multi-user test suite, hardened production monitoring, app-store distribution, AI assistant.

## Operational notes
- All work is on `feature/project-foundation`; PR #1 stays draft until QA.
- Cloudflare deployment URL: https://roamora-xwh.pages.dev/
- Project remains free-tier-first; verify quotas continuously.
- Public GitHub repository visibility is temporary. Switch back to private after ensuring GitHub Actions deployments still work.
