-- Read-only state for the signed-in player's own device; no other endpoints,
-- keys or player identities are exposed.
create or replace function apc_private.apc_push_device_status(p_endpoint text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null or not exists(select 1 from public.apc_members where id=actor and phone_verified and archived_at is null)
 or exists(select 1 from public.apc_staff where user_id=actor) then raise exception 'Identifikohu si lojtar.';end if;
 select jsonb_build_object('registered',true,'enabled',s.enabled,'notice_ready',s.notice_ready,
 'expired',exists(select 1 from apc_private.apc_push_jobs j where j.subscription_id=s.id and j.last_code in (404,410))) into result
 from apc_private.apc_push_subscriptions s where s.player_id=actor and s.endpoint=p_endpoint;
 return coalesce(result,jsonb_build_object('registered',false,'expired',false));
end;$$;
revoke all on function apc_private.apc_push_device_status(text) from public,anon;
grant execute on function apc_private.apc_push_device_status(text) to authenticated,service_role;
create or replace function public.apc_push_device_status(p_endpoint text)
returns jsonb language sql security invoker set search_path=''
as $$select apc_private.apc_push_device_status(p_endpoint);$$;
revoke all on function public.apc_push_device_status(text) from public,anon;
grant execute on function public.apc_push_device_status(text) to authenticated,service_role;
