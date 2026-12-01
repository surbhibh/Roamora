
-- Roamora collaboration v0.3: invitations, atomic shared splits, settlements, budgets, itinerary.
create table public.trip_invitations (
 token uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 email text not null check (position('@' in email) > 1),
 invited_by uuid not null references auth.users(id),
 expires_at timestamptz not null default now() + interval '7 days',
 accepted_by uuid references auth.users(id),
 accepted_at timestamptz,
 created_at timestamptz not null default now(),
 constraint invite_accept_consistency check ((accepted_by is null) = (accepted_at is null))
);
create index trip_invites_trip_idx on public.trip_invitations(trip_id);
alter table public.trip_invitations enable row level security;
revoke all on public.trip_invitations from anon, authenticated;

create table public.settlements (
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 from_user uuid not null,
 to_user uuid not null,
 amount_minor bigint not null check (amount_minor > 0),
 currency text not null check (currency ~ '^[A-Z]{3}$'),
 settled_on date not null default current_date,
 created_at timestamptz not null default now(),
 check(from_user <> to_user),
 foreign key (trip_id,from_user) references public.trip_members(trip_id,user_id),
 foreign key (trip_id,to_user) references public.trip_members(trip_id,user_id)
);
alter table public.settlements enable row level security;
create policy settlements_read on public.settlements for select to authenticated
 using(private.is_trip_member(trip_id,(select auth.uid())));
create policy settlements_add on public.settlements for insert to authenticated
 with check(from_user=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid()))
   and currency=(select base_currency from public.trips where id=settlements.trip_id));
grant select,insert on public.settlements to authenticated;

create table public.budgets (
 trip_id uuid not null references public.trips(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 amount_minor bigint not null check(amount_minor >= 0),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 updated_at timestamptz not null default now(),
 primary key(trip_id,user_id),
 foreign key(trip_id,user_id) references public.trip_members(trip_id,user_id)
);
alter table public.budgets enable row level security;
create policy budgets_self_read on public.budgets for select to authenticated using(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy budgets_self_insert on public.budgets for insert to authenticated with check(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())) and currency=(select base_currency from public.trips where id=budgets.trip_id));
create policy budgets_self_update on public.budgets for update to authenticated using(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid()))) with check(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())) and currency=(select base_currency from public.trips where id=budgets.trip_id));
grant select,insert,update on public.budgets to authenticated;

create table public.itinerary_items (
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 created_by uuid not null references auth.users(id),
 activity_date date not null,
 start_time time,
 title text not null check(length(trim(title)) between 1 and 200),
 location text not null default '',
 notes text not null default '',
 created_at timestamptz not null default now()
);
create index itinerary_by_trip_day on public.itinerary_items(trip_id,activity_date,start_time);
alter table public.itinerary_items enable row level security;
create policy itinerary_read on public.itinerary_items for select to authenticated using(private.is_trip_member(trip_id,(select auth.uid())));
create policy itinerary_add on public.itinerary_items for insert to authenticated with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy itinerary_edit on public.itinerary_items for update to authenticated using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid()))) with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy itinerary_remove on public.itinerary_items for delete to authenticated using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
grant select,insert,update,delete on public.itinerary_items to authenticated;

-- Existing expense table: prevent direct client modification of shared entries.
drop policy if exists expenses_insert on public.expenses;
create policy expenses_insert on public.expenses for insert to authenticated
 with check(created_by=(select auth.uid()) and paid_by=(select auth.uid())
  and visibility='private' and private.is_trip_member(trip_id,(select auth.uid())));
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to authenticated
 using(created_by=(select auth.uid()) and visibility='private' and private.is_trip_member(trip_id,(select auth.uid())))
 with check(created_by=(select auth.uid()) and paid_by=(select auth.uid())
  and visibility='private' and private.is_trip_member(trip_id,(select auth.uid())));
drop policy if exists expenses_delete on public.expenses;
create policy expenses_delete on public.expenses for delete to authenticated
 using(created_by=(select auth.uid()) and visibility='private' and private.is_trip_member(trip_id,(select auth.uid())));
-- Never expose direct split editing because it could unbalance expenses.
revoke insert,update,delete on public.expense_splits from authenticated;

-- Owner-generated email-bound invite links.
create function public.create_trip_invite(p_trip uuid,p_email text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_token uuid; v_email text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if not private.is_trip_owner(p_trip,(select auth.uid())) then raise exception 'Only trip owner can invite'; end if;
 v_email:=lower(btrim(p_email));
 if length(v_email)>254 or v_email not like '%_@_%._%' then raise exception 'Invalid invite email'; end if;
 insert into public.trip_invitations(trip_id,email,invited_by)
 values(p_trip,v_email,(select auth.uid())) returning token into v_token;
 return v_token;
end $$;
revoke all on function public.create_trip_invite(uuid,text) from public,anon;
grant execute on function public.create_trip_invite(uuid,text) to authenticated;

-- Invitation is only accepted by the signed-in holder of the matching email.
create function public.accept_trip_invite(p_token uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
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
end $$;
revoke all on function public.accept_trip_invite(uuid) from public,anon;
grant execute on function public.accept_trip_invite(uuid) to authenticated;

-- Equal splits are calculated transactionally with integer minor units.
create function public.add_shared_expense(p_trip uuid,p_title text,p_amount_minor bigint,
 p_paid_by uuid,p_participants uuid[],p_date date default current_date)
returns uuid language plpgsql security definer set search_path = ''
as $$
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
end $$;
revoke all on function public.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) from public,anon;
grant execute on function public.add_shared_expense(uuid,text,bigint,uuid,uuid[],date) to authenticated;

