-- Phone proof grants a basic account; identity proof separately unlocks scores.
alter table public.apc_members alter column dob drop not null;
alter table public.apc_members alter column doc_type drop not null;
alter table public.apc_members add column first_name text, add column last_name text;
alter table apc_private.apc_identity_sessions alter column expected_dob drop not null;
alter table apc_private.apc_phone_logins add column purpose text not null default 'login' check(purpose in ('login','register')), add column actor_id uuid, add column phone_verified_at timestamptz;
alter table apc_private.apc_phone_logins drop constraint apc_phone_logins_state_check;
alter table apc_private.apc_phone_logins add constraint apc_phone_logins_state_check check(state in ('creating','pending','checking','failed','consumed','verified','completed'));
create or replace function apc_private.apc_phone_login_action(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r apc_private.apc_phone_logins; target uuid; n int; v_phone text:=p_data->>'phone'; purpose text:=coalesce(p_data->>'purpose','login'); who uuid:=(p_data->>'actor')::uuid; first_name text; last_name text; nickname text; contact text;
begin
 if p_action='reserve' then
  if purpose not in ('login','register') or (purpose='register' and (who is null or exists(select 1 from public.apc_staff where user_id=who) or exists(select 1 from public.apc_members where id=who))) then raise exception 'Regjistrim i pavlefshëm.';end if;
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
   where m.phone=v_phone and m.phone_verified and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 or purpose='register' then target:=null;end if;
  update apc_private.apc_phone_logins set state='failed' where phone=v_phone and state in ('creating','pending','checking');
  insert into apc_private.apc_phone_logins(secret_hash,phone,ip_hash,member_id,purpose,actor_id)
   values(p_data->>'secret_hash',v_phone,p_data->>'ip_hash',target,purpose,case when purpose='register' then who end) returning * into r;
  return to_jsonb(r);
 end if;
 select * into r from apc_private.apc_phone_logins where secret_hash=p_data->>'secret_hash' for update;
 if r.id is null or (r.purpose='register' and r.actor_id is distinct from who) then return null;end if;
 if p_action='complete' and r.state='completed' and exists(select 1 from public.apc_members where id=r.actor_id) then return jsonb_build_object('ok',true,'member_id',r.actor_id);end if;
 if r.expires_at<clock_timestamp() or r.state in ('consumed','failed','completed') then return null;end if;
 if p_action='complete' and r.purpose='register' and r.state='verified' and r.phone_verified_at is not null then
  perform pg_catalog.pg_advisory_xact_lock(641205901);
  if exists(select 1 from public.apc_members where phone=r.phone) then raise exception 'Ky numër ka llogari. Përdor Kam llogari ose kontakto stafin.';end if;
  if exists(select 1 from public.apc_members where id=who) then raise exception 'Profili ekziston tashmë.';end if;
  first_name:=trim(p_data->>'first_name');last_name:=trim(p_data->>'last_name');nickname:=trim(p_data->>'alias');contact:=nullif(lower(trim(p_data->>'email')),'');
  if coalesce(length(first_name),0) not between 1 and 48 or coalesce(length(last_name),0) not between 1 and 48 or coalesce(length(nickname),0) not between 2 and 40 then raise exception 'Plotëso emrin, mbiemrin dhe pseudonimin (2–40 karaktere).';end if;
  if contact is not null and (length(contact)>254 or contact!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Kontrollo emailin ose lëre bosh.';end if;
  if exists(select 1 from public.apc_members where lower(alias)=lower(nickname)) then raise exception 'Ky pseudonim është përdorur.';end if;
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
  select count(*),(array_agg(m.id))[1] into n,target from public.apc_members m where m.phone=r.phone and m.phone_verified
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id);
  if n<>1 or target is distinct from r.member_id then update apc_private.apc_phone_logins set state='failed' where id=r.id;return null;end if;
  update apc_private.apc_phone_logins set state='consumed' where id=r.id;
  insert into public.apc_audit(actor,action,entity_id,details) values(target,'player_whatsapp_login',target::text,jsonb_build_object('provider','didit','challenge_id',r.id));
  return jsonb_build_object('member_id',target);
 end if;
 return null;
end;$$;

do $patch$
declare src text; patched text; name text;
begin
 -- ID verification no longer expects DOB before reading the ID.
 src:=pg_get_functiondef('apc_private.apc_didit_decision(uuid,uuid,text,text,date,text,date,timestamptz,text,boolean,text)'::regprocedure);
 patched:=replace(src,'or p_dob<>m.dob or m.full_name<>r.expected_name or m.dob<>r.expected_dob', 'or (r.expected_dob is not null and p_dob is distinct from r.expected_dob) or m.full_name is distinct from r.expected_name or m.dob is distinct from r.expected_dob');
 if patched=src then raise exception 'Missing identity binding guard';end if;
 patched:=replace(patched,$str$set verified=true,verification_method='didit'$str$, $str$set full_name=trim(p_name),dob=p_dob,doc_type=case when p_document_type='PASSPORT' then 'passport' else 'id' end,verified=true,verification_method='didit'$str$);
 execute patched;
 -- Support Didit's localized URL while keeping its exact HTTPS host restriction.
 src:=pg_get_functiondef('apc_private.apc_didit_attach(uuid,uuid,text)'::regprocedure);
 patched:=replace(src,'(en/)?session/', '([a-z]{2}(-[A-Za-z]{2})?/)?session/');
 if patched=src then raise exception 'Missing Didit URL guard';end if;execute patched;
 -- Profile ID sessions need verified phone; retain per-player attempts and monthly launch cap.
 src:=pg_get_functiondef('apc_private.apc_didit_reserve(uuid,text,text)'::regprocedure);
 patched:=replace(src,$str$if m.verified then$str$, $str$if not m.phone_verified then raise exception 'Verifiko telefonin përpara ID-së.';end if;if m.verified then$str$);
 patched:=replace(patched,$str$ insert into apc_private.apc_identity_sessions$str$, $str$ if p_mode='live' and (select count(*) from apc_private.apc_identity_sessions where mode='live' and created_at>=date_trunc('month',clock_timestamp()))>=30 then raise exception 'Është arritur kufiri mujor i verifikimeve. Kontakto stafin.';end if;
 insert into apc_private.apc_identity_sessions$str$);
 if patched=src then raise exception 'Missing identity reservation guard';end if;execute patched;
 -- Only the optional identity phase gates personal points and scorecard data.
 src:=pg_get_functiondef('apc_private.apc_snapshot(uuid)'::regprocedure);
 patched:=replace(src,' return result;', $score$
 if r is null or r not in ('admin','floor') then
  if not coalesce(m.verified,false) then
   result:=result||jsonb_build_object('balance',null,'points_as_of',null,'history','[]'::jsonb,'board','[]'::jsonb,'scorecard_locked',true);
  else result:=result||jsonb_build_object('scorecard_locked',false);end if;
 end if;
 return result;$score$);
 if patched=src then raise exception 'Missing snapshot return';end if;execute patched;
 -- Player queue join requires phone ownership, not an ID; keep hall checks.
 src:=pg_get_functiondef('apc_private.apc_portal_action(text,jsonb)'::regprocedure);
 patched:=replace(src,$str$where id=actor) then raise exception 'Ruaj profilin përpara radhës.'$str$, $str$where id=actor and phone_verified) then raise exception 'Verifiko telefonin përpara radhës.'$str$);
 if patched=src then raise exception 'Missing join phone guard';end if;execute patched;
 -- Operations accept phone-verified basic accounts and existing ID-verified legacy players.
 foreach name in array array['apc_private.apc_staff_queue(text,jsonb)','apc_private.apc_staff_seat(uuid,boolean)','apc_private.apc_action(uuid,text,jsonb)','apc_private.apc_transfer_player(uuid,uuid,boolean)'] loop
  src:=pg_get_functiondef(name::regprocedure);
  patched:=replace(src,'not member.verified','not (member.verified or member.phone_verified)');
  patched:=replace(patched,'and verified)','and (verified or phone_verified))');
  patched:=replace(patched,'and verified) then','and (verified or phone_verified)) then');
  if patched=src then raise exception 'Missing operations guard %',name;end if;execute patched;
 end loop;
end;$patch$;
