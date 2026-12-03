-- Allow an explicitly re-invited former member to rejoin without losing historical records.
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
 values(v_inv.trip_id,(select auth.uid()),'member') on conflict (trip_id,user_id) do update set removed_at=null where public.trip_members.role='member';
 update public.trip_invitations set accepted_by=(select auth.uid()),accepted_at=now() where token=p_token;
 return v_inv.trip_id;
end $function$
;

