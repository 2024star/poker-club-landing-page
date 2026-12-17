-- Applied to APC Player Registry; recovery grants must be set by an administrator.
-- No phone is marked verified until Didit OTP proof passes in the service-only flow.
CREATE OR REPLACE FUNCTION apc_private.apc_phone_login_action(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r apc_private.apc_phone_logins; target uuid; n int; v_phone text:=p_data->>'phone'; purpose text:=coalesce(p_data->>'purpose','login'); who uuid:=(p_data->>'actor')::uuid; first_name text; last_name text; nickname text; contact text;
begin

 if p_action='reserve' then
  if purpose='register' and who is not null and exists(select 1 from public.apc_members where id=who and archived_at is null) then
   return jsonb_build_object('existing_account',true);
  end if;
 
  if purpose not in ('login','register') or (purpose='register' and (who is null or exists(select 1 from public.apc_staff where user_id=who) or exists(select 1 from public.apc_members where id=who))) then raise exception 'Regjistrim i pavlefshëm.';end if;
  if coalesce(v_phone,'')!~'^\+3556[789][0-9]{7}$' or coalesce(p_data->>'secret_hash','')!~'^[a-f0-9]{64}$' or coalesce(p_data->>'ip_hash','')!~'^[a-f0-9]{64}$' then raise exception 'Kërkesë e pavlefshme.';end if;
  perform pg_catalog.pg_advisory_xact_lock(641205903);
  if purpose='register' and exists(
   select 1 from public.apc_members m where m.phone=v_phone and m.archived_at is null
  ) then
   return jsonb_build_object('existing_account',true);
  end if;
 
  if (select count(*) from apc_private.apc_phone_logins where created_at>clock_timestamp()-interval '1 day')>=500
   or (select count(*) from apc_private.apc_phone_logins where phone=v_phone and created_at>clock_timestamp()-interval '15 minutes')>=8
   or exists(select 1 from apc_private.apc_phone_logins where phone=v_phone and created_at>clock_timestamp()-interval '30 seconds')
   or (select count(*) from apc_private.apc_phone_logins where ip_hash=p_data->>'ip_hash' and created_at>clock_timestamp()-interval '15 minutes')>=60 then
   
   return jsonb_build_object('limited',true,'retry_after',greatest(1,ceil(extract(epoch from greatest(
    coalesce((select max(created_at)+interval '30 seconds' from apc_private.apc_phone_logins where phone=v_phone),clock_timestamp()),
    coalesce((select created_at+interval '15 minutes' from apc_private.apc_phone_logins where phone=v_phone and created_at>clock_timestamp()-interval '15 minutes' order by created_at desc offset 7 limit 1),clock_timestamp()),
    coalesce((select created_at+interval '15 minutes' from apc_private.apc_phone_logins where ip_hash=p_data->>'ip_hash' and created_at>clock_timestamp()-interval '15 minutes' order by created_at desc offset 59 limit 1),clock_timestamp()),
    coalesce((select created_at+interval '1 day' from apc_private.apc_phone_logins where created_at>clock_timestamp()-interval '1 day' order by created_at desc offset 499 limit 1),clock_timestamp())
   )-clock_timestamp()))));
 
  end if;
  -- Ambiguous numbers and staff accounts never authenticate through the player route.
  select count(*),(array_agg(m.id))[1] into n,target from public.apc_members m
   where m.phone=v_phone and m.archived_at is null and (m.phone_verified or exists (
     select 1 from auth.users u where u.id=m.id
      and u.raw_app_meta_data->'apc_phone_recovery'->>'phone'=m.phone
      and u.raw_app_meta_data->'apc_phone_recovery'->>'expires_at'>to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
    )) and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 or purpose='register' then target:=null;end if;
  update apc_private.apc_phone_logins set state='failed' where phone=v_phone and state in ('creating','pending','checking');
  insert into apc_private.apc_phone_logins(secret_hash,phone,ip_hash,member_id,purpose,actor_id)
   values(p_data->>'secret_hash',v_phone,p_data->>'ip_hash',target,purpose,case when purpose='register' then who end) returning * into r;
  return to_jsonb(r);
 end if;
 select * into r from apc_private.apc_phone_logins where secret_hash=p_data->>'secret_hash' for update;
 if r.id is null or (r.purpose='register' and r.actor_id is distinct from who) then return null;end if;
 if p_action='complete' and r.state='completed' and exists(select 1 from public.apc_members where id=r.actor_id and archived_at is null) then return jsonb_build_object('ok',true,'member_id',r.actor_id);end if;

 if r.purpose='register' and p_action in ('attempt','complete','verified_registration') and exists(select 1 from public.apc_members where phone=r.phone and archived_at is null) then
  return jsonb_build_object('existing_account',true);
 end if;
  if r.expires_at<clock_timestamp() or r.state in ('consumed','failed','completed') then return null;end if;
 if p_action='complete' and r.purpose='register' and r.state='verified' and r.phone_verified_at is not null then
  perform pg_catalog.pg_advisory_xact_lock(641205901);
  if exists(select 1 from public.apc_members where phone=r.phone and archived_at is null) then raise exception 'Ky numër ka llogari. Përdor Kam llogari ose kontakto stafin.';end if;
  if exists(select 1 from public.apc_members where id=who) then raise exception 'Profili ekziston tashmë.';end if;
  first_name:=trim(p_data->>'first_name');last_name:=trim(p_data->>'last_name');nickname:=trim(p_data->>'alias');contact:=nullif(lower(trim(p_data->>'email')),'');
  if coalesce(length(first_name),0) not between 1 and 48 or coalesce(length(last_name),0) not between 1 and 48 or coalesce(length(nickname),0) not between 2 and 40 then raise exception 'Plotëso emrin, mbiemrin dhe pseudonimin (2–40 karaktere).';end if;
  if contact is not null and (length(contact)>254 or contact!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Kontrollo emailin ose lëre bosh.';end if;
  if exists(select 1 from public.apc_members where lower(alias)=lower(nickname) and archived_at is null) then raise exception 'Ky pseudonim është përdorur.';end if;
  insert into public.apc_members(id,full_name,first_name,last_name,alias,phone,phone_verified,verified,contact_email,ranking_consent)
   values(who,first_name||' '||last_name,first_name,last_name,nickname,r.phone,true,false,contact,coalesce((p_data->>'ranking_consent')::boolean,false));
  update apc_private.apc_phone_logins set state='completed',member_id=who where id=r.id;
  insert into public.apc_audit(actor,action,entity_id,details) values(who,'phone_registration_completed',who::text,jsonb_build_object('provider','didit','phone_verified',true,'identity_verified',false));
  return jsonb_build_object('ok',true,'member_id',who);
 elsif p_action='verified_registration' and r.purpose='register' and r.state='checking' then
  update apc_private.apc_phone_logins set state='verified',phone_verified_at=clock_timestamp(),expires_at=clock_timestamp()+interval '30 minutes' where id=r.id;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='attach' and r.state='creating' then
  update apc_private.apc_phone_logins set state='pending',provider_request=(p_data->>'request_id')::uuid,provider_verification=(p_data->>'verification_id')::uuid where id=r.id;
  return jsonb_build_object('ok',true);
 elsif p_action='attempt' and r.state='pending' and r.attempts<3 and r.provider_request is not null and r.provider_verification is not null and (r.member_id is not null or r.purpose='register') then
  update apc_private.apc_phone_logins set state='checking',attempts=attempts+1 where id=r.id;
  return to_jsonb(r);
 elsif p_action='retry' and r.state='checking' then
  update apc_private.apc_phone_logins set state=case when attempts>=3 then 'failed' else 'pending' end where id=r.id;
  return jsonb_build_object('ok',true);
 elsif p_action='fail' then
  update apc_private.apc_phone_logins set state='failed' where id=r.id;return jsonb_build_object('ok',true);
 elsif p_action='consume' and r.state='checking' and r.purpose='login' then
  select count(*),(array_agg(m.id))[1] into n,target from public.apc_members m where m.phone=r.phone and m.archived_at is null and (m.phone_verified or exists (
     select 1 from auth.users u where u.id=m.id
      and u.raw_app_meta_data->'apc_phone_recovery'->>'phone'=m.phone
      and u.raw_app_meta_data->'apc_phone_recovery'->>'expires_at'>to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
    ))
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 or target is distinct from r.member_id then update apc_private.apc_phone_logins set state='failed' where id=r.id;return null;end if;
  -- Only reached after the Edge Function has validated the provider's OTP proof.
  -- Recovery grants are private, bound to this exact phone and time limited.
  if exists(select 1 from public.apc_members where id=target and not phone_verified) then
   update public.apc_members set phone_verified=true where id=target and phone=r.phone;
   update auth.users set raw_app_meta_data=raw_app_meta_data-'apc_phone_recovery' where id=target;
   insert into public.apc_audit(actor,action,entity_id,details)
    values(target,'phone_recovery_verified',target::text,jsonb_build_object('provider','didit','challenge_id',r.id,'identity_verified_changed',false));
  end if;
  update apc_private.apc_phone_logins set state='consumed' where id=r.id;
  insert into public.apc_audit(actor,action,entity_id,details) values(target,'player_whatsapp_login',target::text,jsonb_build_object('provider','didit','challenge_id',r.id));
  return jsonb_build_object('member_id',target);
 end if;
 return null;
end;$function$
