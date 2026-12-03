
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '',
 created_at timestamptz not null default now()
);
create table public.trips (
 id uuid primary key default gen_random_uuid(),
 created_by uuid not null references auth.users(id),
 name text not null check (length(trim(name)) between 1 and 120),
 base_currency text not null default 'INR' check (base_currency ~ '^[A-Z]{3}$'),
 starts_on date, ends_on date,
 created_at timestamptz not null default now(),
 constraint valid_trip_dates check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
create table public.trip_members (
 trip_id uuid not null references public.trips(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','member')),
 joined_at timestamptz not null default now(),
 primary key (trip_id,user_id)
);
create table public.expenses (
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.trips(id) on delete cascade,
 created_by uuid not null references auth.users(id),
 paid_by uuid not null references auth.users(id),
 title text not null check (length(trim(title)) between 1 and 200),
 amount_minor bigint not null check (amount_minor > 0),
 currency text not null check (currency ~ '^[A-Z]{3}$'),
 visibility text not null check (visibility in ('private','shared')),
 incurred_on date not null default current_date,
 created_at timestamptz not null default now(),
 unique(id,trip_id)
);
create table public.expense_splits (
 expense_id uuid not null,
 trip_id uuid not null,
 user_id uuid not null references auth.users(id),
 share_minor bigint not null check (share_minor >= 0),
 primary key (expense_id,user_id),
 foreign key (expense_id,trip_id) references public.expenses(id,trip_id) on delete cascade,
 foreign key (trip_id,user_id) references public.trip_members(trip_id,user_id)
);
create index expenses_trip_idx on public.expenses(trip_id,incurred_on desc);
create index expenses_creator_idx on public.expenses(created_by);
create index members_user_idx on public.trip_members(user_id);

-- Internal helpers only; guarded with the requesting user's authenticated identity.
create schema if not exists private;
create function private.is_trip_member(p_trip uuid,p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select (select auth.uid()) is not null and p_user=(select auth.uid())
 and exists(select 1 from public.trip_members m where m.trip_id=p_trip and m.user_id=p_user) $$;
create function private.is_trip_owner(p_trip uuid,p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select (select auth.uid()) is not null and p_user=(select auth.uid())
 and exists(select 1 from public.trips t where t.id=p_trip and t.created_by=p_user) $$;
revoke all on schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_trip_member(uuid,uuid) to authenticated;
grant execute on function private.is_trip_owner(uuid,uuid) to authenticated;

-- Membership is granted only through trip creation or explicit owner action.
create function private.add_trip_owner()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin
 insert into public.trip_members(trip_id,user_id,role) values(new.id,new.created_by,'owner');
 return new;
end $$;
revoke all on function private.add_trip_owner() from public, anon, authenticated;
create trigger add_trip_owner after insert on public.trips for each row execute function private.add_trip_owner();

alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

create policy profiles_self_read on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy profiles_self_insert on public.profiles for insert to authenticated with check (id=(select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated using (id=(select auth.uid())) with check(id=(select auth.uid()));

create policy trips_member_read on public.trips for select to authenticated using(private.is_trip_member(id,(select auth.uid())));
create policy trips_create on public.trips for insert to authenticated with check(created_by=(select auth.uid()));
create policy trips_owner_update on public.trips for update to authenticated using(private.is_trip_owner(id,(select auth.uid()))) with check(created_by=(select auth.uid()));
create policy trips_owner_delete on public.trips for delete to authenticated using(private.is_trip_owner(id,(select auth.uid())));

create policy members_read on public.trip_members for select to authenticated using(private.is_trip_member(trip_id,(select auth.uid())));
create policy members_owner_insert on public.trip_members for insert to authenticated with check(private.is_trip_owner(trip_id,(select auth.uid())) and role='member' and user_id <> (select auth.uid()));
create policy members_owner_delete on public.trip_members for delete to authenticated using(private.is_trip_owner(trip_id,(select auth.uid())) and role='member');

create policy expenses_read on public.expenses for select to authenticated using(private.is_trip_member(trip_id,(select auth.uid())) and (visibility='shared' or created_by=(select auth.uid())));
create policy expenses_insert on public.expenses for insert to authenticated with check(
 created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid()))
 and (paid_by=(select auth.uid()) or (visibility='shared' and exists(select 1 from public.trip_members m where m.trip_id=expenses.trip_id and m.user_id=expenses.paid_by)))
);
create policy expenses_update on public.expenses for update to authenticated
 using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())))
 with check(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid()))
  and (paid_by=(select auth.uid()) or (visibility='shared' and exists(select 1 from public.trip_members m where m.trip_id=expenses.trip_id and m.user_id=expenses.paid_by))));
create policy expenses_delete on public.expenses for delete to authenticated using(created_by=(select auth.uid()) and private.is_trip_member(trip_id,(select auth.uid())));

create policy splits_read on public.expense_splits for select to authenticated
 using(exists(select 1 from public.expenses e where e.id=expense_id and e.trip_id=expense_splits.trip_id));
create policy splits_insert on public.expense_splits for insert to authenticated
 with check(exists(select 1 from public.expenses e where e.id=expense_id and e.trip_id=expense_splits.trip_id and e.created_by=(select auth.uid()) and e.visibility='shared'));
create policy splits_update on public.expense_splits for update to authenticated
 using(exists(select 1 from public.expenses e where e.id=expense_id and e.trip_id=expense_splits.trip_id and e.created_by=(select auth.uid()) and e.visibility='shared'))
 with check(exists(select 1 from public.expenses e where e.id=expense_id and e.trip_id=expense_splits.trip_id and e.created_by=(select auth.uid()) and e.visibility='shared'));
create policy splits_delete on public.expense_splits for delete to authenticated
 using(exists(select 1 from public.expenses e where e.id=expense_id and e.trip_id=expense_splits.trip_id and e.created_by=(select auth.uid()) and e.visibility='shared'));

revoke all on public.profiles,public.trips,public.trip_members,public.expenses,public.expense_splits from anon;
grant select,insert,update on public.profiles to authenticated;
grant select,insert,update,delete on public.trips to authenticated;
grant select,insert,delete on public.trip_members to authenticated;
grant select,insert,update,delete on public.expenses,public.expense_splits to authenticated;

