-- Optional contact-email verification. These records never grant login or identity access.
create table apc_private.apc_email_checks(
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null references public.apc_members(id),
 email text not null, expected_contact text,
 status text not null default 'creating' check(status in('creating','sent','approved','failed','stale')),
 provider_reference text, created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '5 minutes',
 attempts integer not null default 0 check(attempts between 0 and 3), verified_at timestamptz
);
create index apc_email_checks_player_time on apc_private.apc_email_checks(player_id,created_at desc);
alter table apc_private.apc_email_checks enable row level security;
revoke all on apc_private.apc_email_checks from public,anon,authenticated;
create function apc_private.apc_email_check(p_actor uuid,p_action text,p_id uuid default null,p_email text default null,p_reference text default null,p_approved boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare m public.apc_members;c apc_private.apc_email_checks;current_email text;stamp timestamptz:=clock_timestamp();
begin
 select * into m from public.apc_members where id=p_actor and archived_at is null for update;
 if m.id is null or not m.phone_verified then raise exception 'Verifiko telefonin përpara emailit.';end if;
 current_email:=lower(nullif(trim(m.contact_email),''));
 if current_email is null then select lower(email) into current_email from auth.users where id=p_actor and email not like '%@player-login.albpoker.invalid';end if;
 if p_action='status' then
  select * into c from apc_private.apc_email_checks where player_id=p_actor and email=current_email and status='approved' order by verified_at desc limit 1;
  return jsonb_build_object('email',current_email,'verified',c.id is not null,'verified_at',c.verified_at);
 end if;
 if p_action='reserve' then
  p_email:=lower(trim(p_email));
  if p_email is null or length(p_email)>254 or p_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_email like '%@player-login.albpoker.invalid' then raise exception 'Shkruaj një email të vlefshëm.';end if;
  if current_email is not null and current_email<>p_email then raise exception 'Emaili ka ndryshuar. Rifresko profilin.';end if;
  if exists(select 1 from apc_private.apc_email_checks where player_id=p_actor and created_at>stamp-interval '60 seconds') then raise exception 'Prit një minutë përpara kodit të ri.';end if;
  if (select count(*) from apc_private.apc_email_checks where player_id=p_actor and created_at>stamp-interval '24 hours')>=3 then raise exception 'Ke arritur kufirin e kodeve për sot. Provo nesër.';end if;
  -- Didit checks codes by email: serialize active challenges across accounts for the same address.
  perform pg_advisory_xact_lock(hashtextextended(p_email,92514));
  if exists(select 1 from apc_private.apc_email_checks where email=p_email and player_id<>p_actor and status in('creating','sent') and expires_at>stamp) then raise exception 'Ky email ka një verifikim aktiv. Provo më vonë.';end if;
  update apc_private.apc_email_checks set status='stale' where player_id=p_actor and status in('creating','sent');
  insert into apc_private.apc_email_checks(player_id,email,expected_contact) values(p_actor,p_email,m.contact_email) returning * into c;
  insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'email_verification_requested',p_actor::text,jsonb_build_object('provider','didit','check_id',c.id));
  return jsonb_build_object('id',c.id,'email',c.email,'expires_at',c.expires_at);
 end if;
 select * into c from apc_private.apc_email_checks where id=p_id and player_id=p_actor for update;
 if c.id is null or c.expected_contact is distinct from m.contact_email or c.expires_at<stamp or exists(select 1 from apc_private.apc_email_checks n where n.player_id=p_actor and n.created_at>c.created_at) then raise exception 'Kodi ka skaduar. Kërko një kod të ri.';end if;
 if p_action='attach' then
  if c.status<>'creating' or p_reference is null or p_reference!~'^[a-f0-9-]{36}$' then raise exception 'Dërgimi nuk u konfirmua. Provo përsëri.';end if;
  update apc_private.apc_email_checks set status='sent',provider_reference=p_reference where id=c.id;
 elsif p_action='check' then
  if c.status<>'sent' or c.attempts>=3 then raise exception 'Kodi ka skaduar. Kërko një kod të ri.';end if;
  update apc_private.apc_email_checks set attempts=attempts+1 where id=c.id;
 elsif p_action='complete' then
  if c.status<>'sent' or c.attempts<1 or p_reference is distinct from c.provider_reference then raise exception 'Kodi nuk u konfirmua. Kërko një kod të ri.';end if;
  if p_approved then
   update apc_private.apc_email_checks set status='approved',verified_at=stamp where id=c.id;
   if current_email is null then update public.apc_members set contact_email=c.email where id=p_actor;end if;
   insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'contact_email_verified',p_actor::text,jsonb_build_object('provider','didit','check_id',c.id));
  end if;
 elsif p_action='fail' then
  update apc_private.apc_email_checks set status='failed' where id=c.id and status in('creating','sent');
 else raise exception 'Veprim i pavlefshëm.';end if;
 return jsonb_build_object('id',c.id,'email',c.email,'reference',c.provider_reference,'created_at',c.created_at,'expires_at',c.expires_at);
end;$body$;
create function public.apc_email_check(p_actor uuid,p_action text,p_id uuid default null,p_email text default null,p_reference text default null,p_approved boolean default false)
returns jsonb language sql set search_path='' as $body$select apc_private.apc_email_check(p_actor,p_action,p_id,p_email,p_reference,p_approved);$body$;
revoke all on function apc_private.apc_email_check(uuid,text,uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.apc_email_check(uuid,text,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function apc_private.apc_email_check(uuid,text,uuid,text,text,boolean) to service_role;
grant execute on function public.apc_email_check(uuid,text,uuid,text,text,boolean) to service_role;

-- Explicit retry creates a fresh, unverified attempt; old outcomes remain in the audit/history.
create function apc_private.apc_didit_retry_reserve(p_actor uuid,p_mode text,p_consent text)
returns jsonb language plpgsql security definer set search_path='' as $body$
declare m public.apc_members;r apc_private.apc_identity_sessions;old_status text;old_id uuid;
begin
 if p_actor is null or p_mode is null or p_mode not in('test','live') or p_consent is distinct from 'apc-didit-v1' then raise exception 'Kërkesë e pavlefshme.';end if;
 select * into m from public.apc_members where id=p_actor and archived_at is null for update;
 if m.id is null or not m.phone_verified then raise exception 'Verifiko telefonin përpara ID-së.';end if;
 if m.verified then raise exception 'Profili është i verifikuar.';end if;
 select * into r from apc_private.apc_identity_sessions where player_id=p_actor and provider='didit' order by created_at desc limit 1 for update;
 if r.id is null then return apc_private.apc_didit_reserve(p_actor,p_mode,p_consent);end if;
 if r.mode<>p_mode or r.status not in('review','submitted','declined','resubmit','expired','abandoned','failed','capture','manual_declined','revoked','superseded') then raise exception 'Verifikimi po përpunohet. Provo përsëri pas pak.';end if;
 if r.created_at>clock_timestamp()-interval '2 minutes' then raise exception 'Prit dy minuta përpara riprovimit.';end if;
 if (select count(*) from apc_private.apc_identity_sessions where player_id=p_actor and created_at>clock_timestamp()-interval '24 hours')>=3 then raise exception 'Ke arritur kufirin ditor të tentativave. Kontakto stafin.';end if;
 old_id:=r.id;old_status:=r.status;
 update apc_private.apc_identity_sessions set status='superseded' where id=r.id and status in('review','submitted','resubmit','capture');
 insert into apc_private.apc_identity_sessions(provider,player_id,mode,consent_version,expected_name,expected_dob) values('didit',p_actor,p_mode,p_consent,m.full_name,m.dob) returning * into r;
 insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'identity_retry_requested',p_actor::text,jsonb_build_object('provider','didit','previous_id',old_id,'previous_status',old_status,'new_id',r.id));
 return jsonb_build_object('id',r.id,'existing',false);
end;$body$;
create function public.apc_didit_retry_reserve(p_actor uuid,p_mode text,p_consent text) returns jsonb language sql set search_path='' as $body$select apc_private.apc_didit_retry_reserve(p_actor,p_mode,p_consent);$body$;
revoke all on function apc_private.apc_didit_retry_reserve(uuid,text,text) from public,anon,authenticated;
revoke all on function public.apc_didit_retry_reserve(uuid,text,text) from public,anon,authenticated;
grant execute on function apc_private.apc_didit_retry_reserve(uuid,text,text) to service_role;
grant execute on function public.apc_didit_retry_reserve(uuid,text,text) to service_role;
