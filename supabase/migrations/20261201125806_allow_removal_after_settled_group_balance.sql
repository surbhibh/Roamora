CREATE OR REPLACE FUNCTION private.remove_trip_member(p_trip uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if (select auth.uid()) is null or not private.is_trip_owner(p_trip,(select auth.uid())) then
   raise exception 'Only the trip owner may remove travellers';
 end if;
 if p_member=(select auth.uid()) then raise exception 'The trip owner cannot be removed'; end if;
 perform 1 from public.trips where id=p_trip for update;
 if not exists(select 1 from public.trip_members m
   where m.trip_id=p_trip and m.user_id=p_member and m.role='member' and m.removed_at is null)
 then raise exception 'Traveller is not an active trip member'; end if;
 if (
   coalesce((select sum(e.amount_minor) from public.expenses e where e.trip_id=p_trip and e.visibility='shared' and e.paid_by=p_member),0)
   - coalesce((select sum(s.share_minor) from public.expense_splits s where s.trip_id=p_trip and s.user_id=p_member),0)
   + coalesce((select sum(s.amount_minor) from public.settlements s where s.trip_id=p_trip and s.from_user=p_member),0)
   - coalesce((select sum(s.amount_minor) from public.settlements s where s.trip_id=p_trip and s.to_user=p_member),0)
 ) <> 0 then
   raise exception 'Settle this traveller''s outstanding group balance before removing them.';
 end if;
 update public.trip_members set removed_at=now() where trip_id=p_trip and user_id=p_member;
 return true;
end $function$
;

