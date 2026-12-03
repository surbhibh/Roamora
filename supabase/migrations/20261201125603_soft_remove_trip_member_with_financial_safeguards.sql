-- Soft-remove trip members without deleting historical financial records.
alter table public.trip_members add column removed_at timestamptz;
revoke delete on public.trip_members from authenticated;
drop policy if exists members_owner_delete on public.trip_members;

create function private.remove_trip_member(p_trip uuid,p_member uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
 if (select auth.uid()) is null or not private.is_trip_owner(p_trip,(select auth.uid())) then
   raise exception 'Only the trip owner may remove travellers';
 end if;
 if p_member=(select auth.uid()) then raise exception 'The trip owner cannot be removed'; end if;
 perform 1 from public.trips where id=p_trip for update;
 if not exists(select 1 from public.trip_members m
   where m.trip_id=p_trip and m.user_id=p_member and m.role='member' and m.removed_at is null)
 then raise exception 'Traveller is not an active trip member'; end if;
 if exists(select 1 from public.expenses e where e.trip_id=p_trip and e.visibility='shared' and e.paid_by=p_member)
 or exists(select 1 from public.expense_splits s where s.trip_id=p_trip and s.user_id=p_member)
 or exists(select 1 from public.settlements s where s.trip_id=p_trip and (s.from_user=p_member or s.to_user=p_member))
 then raise exception 'This traveller has financial history. Settle and archive their history before removing them; removal is blocked to preserve accounting.';
 end if;
 update public.trip_members set removed_at=now() where trip_id=p_trip and user_id=p_member;
 return true;
end $$;
revoke all on function private.remove_trip_member(uuid,uuid) from public,anon,authenticated;
grant execute on function private.remove_trip_member(uuid,uuid) to authenticated;
create function public.remove_trip_member(p_trip uuid,p_member uuid)
returns boolean language sql security invoker set search_path = '' as $$
select private.remove_trip_member(p_trip,p_member); $$;
revoke all on function public.remove_trip_member(uuid,uuid) from public,anon;
grant execute on function public.remove_trip_member(uuid,uuid) to authenticated;

-- Settlement creation serializes on the trip and rejects removed participants.
create function private.check_active_settlement()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
 perform 1 from public.trips where id=new.trip_id for update;
 if not exists(select 1 from public.trip_members where trip_id=new.trip_id and user_id=new.from_user and removed_at is null)
 or not exists(select 1 from public.trip_members where trip_id=new.trip_id and user_id=new.to_user and removed_at is null)
 then raise exception 'Settlement requires active trip members'; end if;
 return new;
end $$;
revoke all on function private.check_active_settlement() from public,anon,authenticated;
create trigger check_active_settlement before insert on public.settlements
 for each row execute function private.check_active_settlement();
CREATE OR REPLACE FUNCTION private.is_trip_member(p_trip uuid, p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select (select auth.uid()) is not null and p_user=(select auth.uid())
 and exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=p_user and m.removed_at is null) $function$
;
CREATE OR REPLACE FUNCTION private.add_shared_expense(p_trip uuid, p_title text, p_amount_minor bigint, p_paid_by uuid, p_participants uuid[], p_date date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_currency text; v_count int; v_base bigint; v_rem int; v_person uuid; v_i int:=0;
begin
 perform 1 from public.trips where id=p_trip for update;
 if (select auth.uid()) is null or not private.is_trip_member(p_trip,(select auth.uid())) then raise exception 'Not a trip member'; end if;
 if length(btrim(p_title)) not between 1 and 200 or p_amount_minor is null or p_amount_minor<=0 then raise exception 'Invalid expense'; end if;
 if p_date is null then raise exception 'Date required'; end if;
 if p_participants is null or cardinality(p_participants)=0 or cardinality(p_participants)>50 then raise exception 'Choose 1 to 50 participants'; end if;
 if (select count(distinct x) from unnest(p_participants) as x) <> cardinality(p_participants) then raise exception 'Duplicate participant'; end if;
 select base_currency into v_currency from public.trips where id=p_trip;
 if v_currency is null or not exists(select 1 from public.trip_members where trip_id=p_trip and user_id=p_paid_by and removed_at is null)
 or exists(select 1 from unnest(p_participants) x where not exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=x and m.removed_at is null))
 then raise exception 'Payer or participant is not a trip member'; end if;
 v_count:=cardinality(p_participants);v_base:=p_amount_minor/v_count;v_rem:=(p_amount_minor%v_count)::int;
 insert into public.expenses(trip_id,created_by,paid_by,title,amount_minor,currency,visibility,incurred_on)
 values(p_trip,(select auth.uid()),p_paid_by,btrim(p_title),p_amount_minor,v_currency,'shared',p_date)
 returning id into v_id;
 foreach v_person in array p_participants loop
   v_i:=v_i+1;
   insert into public.expense_splits(expense_id,trip_id,user_id,share_minor)
   values(v_id,p_trip,v_person,v_base+case when v_i<=v_rem then 1 else 0 end);
 end loop;
 return v_id;
end $function$
;
CREATE OR REPLACE FUNCTION private.add_custom_shared_expense(p_trip uuid, p_title text, p_amount_minor bigint, p_paid_by uuid, p_participants uuid[], p_shares bigint[], p_date date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_currency text; v_i integer;
begin
 perform 1 from public.trips where id=p_trip for update;
 if (select auth.uid()) is null or not private.is_trip_member(p_trip,(select auth.uid()))
 then raise exception 'Not a trip member'; end if;
 if length(btrim(p_title)) not between 1 and 200 or p_amount_minor is null or p_amount_minor<=0
 or p_date is null then raise exception 'Invalid expense'; end if;
 if p_participants is null or p_shares is null or cardinality(p_participants) not between 1 and 50
 or cardinality(p_participants)<>cardinality(p_shares)
 or (select count(distinct x) from unnest(p_participants) x)<>cardinality(p_participants)
 then raise exception 'Invalid participants'; end if;
 if exists(select 1 from unnest(p_shares) x where x is null or x<0)
 or (select sum(x) from unnest(p_shares) x) <> p_amount_minor
 then raise exception 'Split shares must equal expense amount'; end if;
 select base_currency into v_currency from public.trips where id=p_trip;
 if v_currency is null or not exists(select 1 from public.trip_members where trip_id=p_trip and user_id=p_paid_by and removed_at is null)
 or exists(select 1 from unnest(p_participants) x where not exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=x and m.removed_at is null))
 then raise exception 'Payer or participant is not a trip member'; end if;
 insert into public.expenses(trip_id,created_by,paid_by,title,amount_minor,currency,visibility,incurred_on)
 values(p_trip,(select auth.uid()),p_paid_by,btrim(p_title),p_amount_minor,v_currency,'shared',p_date)
 returning id into v_id;
 for v_i in 1..cardinality(p_participants) loop
 insert into public.expense_splits(expense_id,trip_id,user_id,share_minor)
 values(v_id,p_trip,p_participants[v_i],p_shares[v_i]);
 end loop;
 return v_id;
end $function$
;

