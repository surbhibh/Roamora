-- Harden callable RPC entrypoints: expose invoker wrappers, keep privileged implementations in non-exposed private schema.
CREATE OR REPLACE FUNCTION private.accept_trip_invite(p_token uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_inv public.trip_invitations%rowtype; v_email text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 select lower(email) into v_email from auth.users where id=(select auth.uid());
 select * into v_inv from public.trip_invitations where token=p_token for update;
 if not found or v_inv.expires_at<=now() or v_inv.accepted_at is not null or v_inv.email is distinct from v_email then
   raise exception 'Invitation invalid, expired or not addressed to this account';
 end if;
 insert into public.trip_members(trip_id,user_id,role)
 values(v_inv.trip_id,(select auth.uid()),'member') on conflict do nothing;
 update public.trip_invitations set accepted_by=(select auth.uid()),accepted_at=now() where token=p_token;
 return v_inv.trip_id;
end $function$
;
revoke all on function private.accept_trip_invite(uuid) from public,anon,authenticated;
grant execute on function private.accept_trip_invite(uuid) to authenticated;
create or replace function public.accept_trip_invite(p_token uuid) returns uuid language sql security invoker set search_path = '' as $$ select private.accept_trip_invite(p_token); $$;
revoke all on function public.accept_trip_invite(uuid) from public,anon;
grant execute on function public.accept_trip_invite(uuid) to authenticated;
CREATE OR REPLACE FUNCTION private.add_custom_shared_expense(p_trip uuid, p_title text, p_amount_minor bigint, p_paid_by uuid, p_participants uuid[], p_shares bigint[], p_date date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_currency text; v_i integer;
begin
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
 if v_currency is null or not exists(select 1 from public.trip_members where trip_id=p_trip and user_id=p_paid_by)
 or exists(select 1 from unnest(p_participants) x where not exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=x))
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
revoke all on function private.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) from public,anon,authenticated;
grant execute on function private.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) to authenticated;
create or replace function public.add_custom_shared_expense(p_trip uuid,p_title text,p_amount_minor bigint,p_paid_by uuid,p_participants uuid[],p_shares bigint[],p_date date default current_date) returns uuid language sql security invoker set search_path = '' as $$ select private.add_custom_shared_expense(p_trip,p_title,p_amount_minor,p_paid_by,p_participants,p_shares,p_date); $$;
revoke all on function public.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) from public,anon;
grant execute on function public.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) to authenticated;
CREATE OR REPLACE FUNCTION private.add_shared_expense(p_trip uuid, p_title text, p_amount_minor bigint, p_paid_by uuid, p_participants uuid[], p_date date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_currency text; v_count int; v_base bigint; v_rem int; v_person uuid; v_i int:=0;
begin
 if (select auth.uid()) is null or not private.is_trip_member(p_trip,(select auth.uid())) then raise exception 'Not a trip member'; end if;
 if length(btrim(p_title)) not between 1 and 200 or p_amount_minor is null or p_amount_minor<=0 then raise exception 'Invalid expense'; end if;
 if p_date is null then raise exception 'Date required'; end if;
 if p_participants is null or cardinality(p_participants)=0 or cardinality(p_participants)>50 then raise exception 'Choose 1 to 50 participants'; end if;
 if (select count(distinct x) from unnest(p_participants) as x) <> cardinality(p_participants) then raise exception 'Duplicate participant'; end if;
 select base_currency into v_currency from public.trips where id=p_trip;
 if v_currency is null or not exists(select 1 from public.trip_members where trip_id=p_trip and user_id=p_paid_by)
 or exists(select 1 from unnest(p_participants) x where not exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=x))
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
revoke all on function private.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) from public,anon,authenticated;
grant execute on function private.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) to authenticated;
create or replace function public.add_shared_expense(p_trip uuid,p_title text,p_amount_minor bigint,p_paid_by uuid,p_participants uuid[],p_date date default current_date) returns uuid language sql security invoker set search_path = '' as $$ select private.add_shared_expense(p_trip,p_title,p_amount_minor,p_paid_by,p_participants,p_date); $$;
revoke all on function public.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) from public,anon;
grant execute on function public.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) to authenticated;
CREATE OR REPLACE FUNCTION private.create_trip_invite(p_trip uuid, p_email text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_token uuid; v_email text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if not private.is_trip_owner(p_trip,(select auth.uid())) then raise exception 'Only trip owner can invite'; end if;
 v_email:=lower(btrim(p_email));
 if length(v_email)>254 or v_email not like '%_@_%._%' then raise exception 'Invalid invite email'; end if;
 insert into public.trip_invitations(trip_id,email,invited_by)
 values(p_trip,v_email,(select auth.uid())) returning token into v_token;
 return v_token;
end $function$
;
revoke all on function private.create_trip_invite(uuid,text) from public,anon,authenticated;
grant execute on function private.create_trip_invite(uuid,text) to authenticated;
create or replace function public.create_trip_invite(p_trip uuid,p_email text) returns uuid language sql security invoker set search_path = '' as $$ select private.create_trip_invite(p_trip,p_email); $$;
revoke all on function public.create_trip_invite(uuid,text) from public,anon;
grant execute on function public.create_trip_invite(uuid,text) to authenticated;

