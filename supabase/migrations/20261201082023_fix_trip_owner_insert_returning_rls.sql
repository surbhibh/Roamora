-- Applied to Supabase project clpwvfxnxvtqdhumtysk on 2026-12-01.
-- Fix INSERT ... RETURNING when an AFTER INSERT trigger creates initial trip membership.
-- A trip's creator is allowed to read that trip even before membership insertion,
-- while other users still need explicit membership.
drop policy if exists trips_member_read on public.trips;
create policy trips_member_read on public.trips
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or private.is_trip_member(id, (select auth.uid()))
  );
