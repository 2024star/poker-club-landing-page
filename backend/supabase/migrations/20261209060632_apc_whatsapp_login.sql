-- Service-only OTP challenges. No OTP codes or bearer tokens are stored.
create table apc_private.apc_phone_logins (
 id uuid primary key default gen_random_uuid(), secret_hash text not null unique,
 phone text not null, ip_hash text not null, member_id uuid references public.apc_members(id),
 provider_request uuid, provider_verification uuid,
 state text not null default 'creating' check(state in ('creating','pending','checking','failed','consumed')),
 attempts int not null default 0, created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '5 minutes'
);
alter table apc_private.apc_phone_logins enable row level security;
revoke all on apc_private.apc_phone_logins from public,anon,authenticated;
create index apc_phone_login_recent on apc_private.apc_phone_logins(created_at);
create index apc_phone_login_phone on apc_private.apc_phone_logins(phone,created_at);
create index apc_phone_login_ip on apc_private.apc_phone_logins(ip_hash,created_at);
create function apc_private.apc_phone_login_action(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r apc_private.apc_phone_logins; target uuid; n int; v_phone text:=p_data->>'phone';
begin
 if p_action='reserve' then
  if coalesce(v_phone,'')!~'^\+[1-9][0-9]{7,14}$' or coalesce(p_data->>'secret_hash','')!~'^[a-f0-9]{64}$' or coalesce(p_data->>'ip_hash','')!~'^[a-f0-9]{64}$' then raise exception 'Kërkesë e pavlefshme.';end if;
  perform pg_catalog.pg_advisory_xact_lock(641205903);
  if (select count(*) from apc_private.apc_phone_logins where created_at>clock_timestamp()-interval '1 day')>=100
   or (select count(*) from apc_private.apc_phone_logins where phone=v_phone and created_at>clock_timestamp()-interval '15 minutes')>=3
   or exists(select 1 from apc_private.apc_phone_logins where phone=v_phone and created_at>clock_timestamp()-interval '60 seconds')
   or (select count(*) from apc_private.apc_phone_logins where ip_hash=p_data->>'ip_hash' and created_at>clock_timestamp()-interval '15 minutes')>=10 then
   return jsonb_build_object('limited',true);
  end if;
  -- Ambiguous numbers and staff accounts never authenticate through the player route.
  select count(*),(array_agg(m.id))[1] into n,target from public.apc_members m
   where m.phone=v_phone and m.verified and m.phone_verified and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 then target:=null;end if;
  update apc_private.apc_phone_logins set state='failed' where phone=v_phone and state in ('creating','pending','checking');
  insert into apc_private.apc_phone_logins(secret_hash,phone,ip_hash,member_id)
   values(p_data->>'secret_hash',v_phone,p_data->>'ip_hash',target) returning * into r;
  return to_jsonb(r);
 end if;
 select * into r from apc_private.apc_phone_logins where secret_hash=p_data->>'secret_hash' for update;
 if r.id is null or r.expires_at<clock_timestamp() or r.state in ('consumed','failed') then return null;end if;
 if p_action='attach' and r.state='creating' then
  update apc_private.apc_phone_logins set state='pending',provider_request=(p_data->>'request_id')::uuid,provider_verification=(p_data->>'verification_id')::uuid where id=r.id;
  return jsonb_build_object('ok',true);
 elsif p_action='attempt' and r.state='pending' and r.attempts<3 and r.provider_request is not null and r.provider_verification is not null and r.member_id is not null then
  update apc_private.apc_phone_logins set state='checking',attempts=attempts+1 where id=r.id;
  return to_jsonb(r);
 elsif p_action='retry' and r.state='checking' then
  update apc_private.apc_phone_logins set state=case when attempts>=3 then 'failed' else 'pending' end where id=r.id;
  return jsonb_build_object('ok',true);
 elsif p_action='fail' then
  update apc_private.apc_phone_logins set state='failed' where id=r.id;return jsonb_build_object('ok',true);
 elsif p_action='consume' and r.state='checking' then
  select count(*),(array_agg(m.id))[1] into n,target from public.apc_members m where m.phone=r.phone and m.verified and m.phone_verified
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 or target is distinct from r.member_id then update apc_private.apc_phone_logins set state='failed' where id=r.id;return null;end if;
  update apc_private.apc_phone_logins set state='consumed' where id=r.id;
  insert into public.apc_audit(actor,action,entity_id,details) values(target,'player_whatsapp_login',target::text,jsonb_build_object('provider','didit','challenge_id',r.id));
  return jsonb_build_object('member_id',target);
 end if;
 return null;
end;$$;
revoke all on function apc_private.apc_phone_login_action(text,jsonb) from public,anon,authenticated;
grant execute on function apc_private.apc_phone_login_action(text,jsonb) to service_role;
create function public.apc_phone_login_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select apc_private.apc_phone_login_action(p_action,p_data)$$;
revoke all on function public.apc_phone_login_action(text,jsonb) from public,anon,authenticated;
grant execute on function public.apc_phone_login_action(text,jsonb) to service_role;
