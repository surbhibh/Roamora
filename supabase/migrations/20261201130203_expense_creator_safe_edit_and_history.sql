
create table public.expense_edit_history(
 id bigint generated always as identity primary key,
 expense_id uuid not null references public.expenses(id) on delete cascade,
 trip_id uuid not null references public.trips(id) on delete cascade,
 edited_by uuid not null references auth.users(id),
 edited_at timestamptz not null default now(),
 before_state jsonb not null,
 after_state jsonb not null
);
alter table public.expense_edit_history enable row level security;
create policy expense_edit_history_read on public.expense_edit_history for select to authenticated
 using(private.is_trip_member(trip_id,(select auth.uid())) and exists(
   select 1 from public.expenses e where e.id=expense_id
     and (e.visibility='shared' or e.created_by=(select auth.uid()))
 ));
grant select on public.expense_edit_history to authenticated;

create function private.edit_own_expense(
 p_expense uuid,
 p_title text,
 p_amount_minor bigint,
 p_paid_by uuid,
 p_participants uuid[],
 p_shares bigint[],
 p_date date
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
 v_exp public.expenses%rowtype;
 v_part_count integer;
 v_each bigint;
 v_remainder int;
 v_i int;
 v_person uuid;
 v_share bigint;
 v_before jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v_exp from public.expenses where id=p_expense;
 if not found then raise exception 'Expense not found'; end if;
 -- Serialize edits, new payments and removals on a common trip row.
 perform 1 from public.trips where id=v_exp.trip_id for update;
 select * into v_exp from public.expenses where id=p_expense for update;
 if v_exp.created_by<>auth.uid() or not private.is_trip_member(v_exp.trip_id,auth.uid())
 then raise exception 'Only the expense creator may edit it'; end if;
 if p_title is null or length(btrim(p_title)) not between 1 and 200
    or p_amount_minor is null or p_amount_minor<=0 or p_date is null
 then raise exception 'Invalid expense details'; end if;
 v_before=to_jsonb(v_exp) || jsonb_build_object('splits',(
  select coalesce(jsonb_agg(jsonb_build_object('user_id',user_id,'share_minor',share_minor)),'[]'::jsonb)
  from public.expense_splits where expense_id=p_expense
 ));
 if v_exp.visibility='private' then
   if p_paid_by<>auth.uid() then raise exception 'Private expense payer must be its creator'; end if;
   update public.expenses set title=btrim(p_title),amount_minor=p_amount_minor,
     incurred_on=p_date where id=p_expense;
 else
   if p_paid_by is null or not exists(select 1 from public.trip_members
      where trip_id=v_exp.trip_id and user_id=p_paid_by and removed_at is null)
   then raise exception 'Payer must be an active traveller'; end if;
   v_part_count=cardinality(p_participants);
   if v_part_count is null or v_part_count not between 1 and 50 or
       (select count(distinct person) from unnest(p_participants) person)<>v_part_count
   then raise exception 'Choose unique participants'; end if;
   if exists(select 1 from unnest(p_participants) person where not exists(
      select 1 from public.trip_members m where m.trip_id=v_exp.trip_id
       and m.user_id=person and m.removed_at is null))
   then raise exception 'Participants must be active travellers'; end if;
   if p_shares is not null then
     if cardinality(p_shares)<>v_part_count
       or exists(select 1 from unnest(p_shares) amount where amount is null or amount<0)
       or (select sum(amount) from unnest(p_shares) amount)<>p_amount_minor
     then raise exception 'Custom shares must sum to total'; end if;
   end if;
   update public.expenses set title=btrim(p_title),amount_minor=p_amount_minor,
     paid_by=p_paid_by,incurred_on=p_date where id=p_expense;
   delete from public.expense_splits where expense_id=p_expense;
   v_each=p_amount_minor/v_part_count; v_remainder=(p_amount_minor%v_part_count)::int;
   for v_i in 1..v_part_count loop
     v_person=p_participants[v_i];
     if p_shares is null then
       v_share=v_each+case when v_i<=v_remainder then 1 else 0 end;
     else
       v_share=p_shares[v_i];
     end if;
     insert into public.expense_splits(expense_id,trip_id,user_id,share_minor)
       values(p_expense,v_exp.trip_id,v_person,v_share);
   end loop;
 end if;
 insert into public.expense_edit_history(expense_id,trip_id,edited_by,before_state,after_state)
 values(p_expense,v_exp.trip_id,auth.uid(),v_before,
    (select to_jsonb(e) || jsonb_build_object('splits',(
      select coalesce(jsonb_agg(jsonb_build_object('user_id',user_id,'share_minor',share_minor)),'[]'::jsonb)
      from public.expense_splits where expense_id=p_expense))
     from public.expenses e where e.id=p_expense));
 return p_expense;
end $$;
revoke all on function private.edit_own_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) from public,anon,authenticated;
grant execute on function private.edit_own_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) to authenticated;
create function public.edit_own_expense(
 p_expense uuid,p_title text,p_amount_minor bigint,p_paid_by uuid,
 p_participants uuid[],p_shares bigint[],p_date date
) returns uuid language sql security invoker set search_path = '' as $$
select private.edit_own_expense(p_expense,p_title,p_amount_minor,p_paid_by,p_participants,p_shares,p_date);
$$;
revoke all on function public.edit_own_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) from public,anon;
grant execute on function public.edit_own_expense(uuid,text,bigint,uuid,uuid[],bigint[],date) to authenticated;

