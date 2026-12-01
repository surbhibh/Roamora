revoke all on function public.rls_auto_enable() from public, anon, authenticated;
drop policy if exists members_owner_insert on public.trip_members;
-- Future onboarding must require an accepted invitation; until then only trip owner trigger creates a member.

