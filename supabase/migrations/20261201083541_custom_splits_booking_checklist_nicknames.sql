
alter table public.trip_members add column display_name text not null default '' check(length(display_name)<=80);
create policy member_own_nickname on public.trip_members for update to authenticated
 using(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())))
 with check(user_id=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
grant update(display_name) on public.trip_members to authenticated;

create table public.reservations(
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 created_by uuid not null references auth.users(id),
 kind text not null check(kind in ('flight','hotel','train','activity','transfer','other')),
 title text not null check(length(trim(title)) between 1 and 200),
 reference text not null default '',
 starts_at timestamptz,
 ends_at timestamptz,
 notes text not null default '',
 visibility text not null default 'shared' check(visibility in ('private','shared')),
 created_at timestamptz not null default now(),
 check(ends_at is null or starts_at is null or starts_at<=ends_at)
);
alter table public.reservations enable row level security;
create policy reservations_read on public.reservations for select to authenticated
 using(private.is_trip_member(trip_id,(select auth.uid())) and (visibility='shared' or created_by=(select auth.uid())));
create policy reservations_insert on public.reservations for insert to authenticated
 with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy reservations_update on public.reservations for update to authenticated
 using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())))
 with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy reservations_delete on public.reservations for delete to authenticated
 using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
grant select,insert,update,delete on public.reservations to authenticated;

create table public.checklist_items(
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 created_by uuid not null references auth.users(id),
 label text not null check(length(trim(label)) between 1 and 200),
 completed boolean not null default false,
 visibility text not null default 'shared' check(visibility in ('private','shared')),
 created_at timestamptz not null default now()
);
alter table public.checklist_items enable row level security;
create policy checklist_read on public.checklist_items for select to authenticated
 using(private.is_trip_member(trip_id,(select auth.uid())) and (visibility='shared' or created_by=(select auth.uid())));
create policy checklist_insert on public.checklist_items for insert to authenticated
 with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy checklist_update on public.checklist_items for update to authenticated
 using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())))
 with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
create policy checklist_delete on public.checklist_items for delete to authenticated
 using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));
grant select,insert,update,delete on public.checklist_items to authenticated;

create function public.add_custom_shared_expense(
 p_trip uuid,p_title text,p_amount_minor bigint,p_paid_by uuid,
 p_participants uuid[],p_shares bigint[],p_date date default current_date
) returns uuid language plpgsql security definer set search_path = ''
as $$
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
end $$;
revoke all on function public.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) from public,anon;
grant execute on function public.add_custom_shared_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) to authenticated;

