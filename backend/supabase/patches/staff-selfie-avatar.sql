-- Service-only context; the avatar endpoint authenticates the actor first.
create or replace function apc_private.apc_staff_avatar_context(p_actor uuid,p_member uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare session_value uuid;
begin
 if p_actor is null or not exists(select 1 from public.apc_staff where user_id=p_actor and role in ('floor','admin')) then raise exception 'Vetëm stafi mund të shohë foton.';end if;
 if not exists(select 1 from public.apc_members where id=p_member and verified and archived_at is null) then return null;end if;
 select session_id into session_value from apc_private.apc_identity_sessions
 where player_id=p_member and provider='didit' and mode='live' and status='approved' and session_id is not null order by decision_at desc nulls last,created_at desc limit 1;
 if session_value is null then return null;end if;
 insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'staff_selfie_avatar_opened',p_member::text,jsonb_build_object('side','selfie'));
 return jsonb_build_object('session_id',session_value,'player_id',p_member);
end;$$;
revoke all on function apc_private.apc_staff_avatar_context(uuid,uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_staff_avatar_context(uuid,uuid) to service_role;
create or replace function public.apc_staff_avatar_context(p_actor uuid,p_member uuid)
returns jsonb language sql security invoker set search_path=''
as $$select apc_private.apc_staff_avatar_context(p_actor,p_member);$$;
revoke all on function public.apc_staff_avatar_context(uuid,uuid) from public,anon,authenticated;
grant execute on function public.apc_staff_avatar_context(uuid,uuid) to service_role;
