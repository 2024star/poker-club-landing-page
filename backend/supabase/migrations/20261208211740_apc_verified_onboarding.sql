-- A pending registration is not a member. Only live provider decisions can complete it.
create table apc_private.apc_onboarding(
 id uuid primary key default gen_random_uuid(),actor uuid not null,mode text not null check(mode in ('test','live')),phone text not null,
 workflow uuid not null,session_id uuid unique,url text,status text not null default 'creating',created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),consent_version text not null,
 first_name text,last_name text,dob date,document_type text,expiry date,document_hash text,reason text,completed_at timestamptz
);
create index apc_onboarding_actor on apc_private.apc_onboarding(actor,created_at desc);
alter table apc_private.apc_onboarding enable row level security;
revoke all on apc_private.apc_onboarding from public,anon,authenticated;
create function apc_private.apc_onboarding_action(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r apc_private.apc_onboarding;v_mode text:=p_data->>'mode';v_status text;v_alias text;result jsonb;
begin
 if p_actor is null then raise exception 'Identifikohu përsëri.';end if;
 perform pg_catalog.pg_advisory_xact_lock(641205901);
 select * into r from apc_private.apc_onboarding where actor=p_actor order by created_at desc limit 1 for update;
 if p_action='read' then
  if r.id is null then return null;end if;return to_jsonb(r);
 elsif p_action='reserve' then
  if v_mode not in ('test','live') or p_data->>'consent'<>'apc-didit-v1' or coalesce(p_data->>'phone','')!~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Konfirmo telefonin dhe pëlqimin për verifikim.';end if;
  if exists(select 1 from public.apc_members where id=p_actor) then raise exception 'Profili ekziston tashmë.';end if;
  if r.id is not null and r.mode=v_mode and r.workflow=(p_data->>'workflow')::uuid and r.status in ('capture','approved','review','completed') and r.created_at>clock_timestamp()-interval '24 hours' then
   if r.phone<>p_data->>'phone' then raise exception 'Përfundo regjistrimin me numrin fillestar ose kontakto stafin.';end if;return to_jsonb(r);
  end if;
  if r.status='creating' and r.created_at>clock_timestamp()-interval '2 minutes' then raise exception 'Sesioni po hapet. Prit pak.';end if;
  if (select count(*) from apc_private.apc_onboarding where actor=p_actor and created_at>clock_timestamp()-interval '24 hours')>=3 then raise exception 'Ke arritur kufirin ditor. Kontakto stafin.';end if;
  -- Hard launch cap; no browser input can raise it. All reservations count, including retries.
  if v_mode='live' and (select count(*) from apc_private.apc_onboarding where mode='live' and created_at>=date_trunc('month',clock_timestamp()))>=30 then raise exception 'Është arritur kufiri i verifikimeve të këtij muaji. Kontakto stafin.';end if;
  insert into apc_private.apc_onboarding(actor,mode,phone,workflow,consent_version) values(p_actor,v_mode,p_data->>'phone',(p_data->>'workflow')::uuid,p_data->>'consent') returning * into r;
  insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'registration_verification_started',r.id::text,jsonb_build_object('provider','didit','mode',v_mode));return to_jsonb(r);
 elsif r.id is null or r.id<>(p_data->>'id')::uuid then raise exception 'Sesioni nuk njihet.';
 elsif p_action='attach' then
  if r.status<>'creating' or p_data->>'url'!~ '^https://verify\.didit\.me/([a-z]{2}(-[A-Za-z]{2})?/)?session/' then raise exception 'Sesioni është i pavlefshëm.';end if;
  update apc_private.apc_onboarding set session_id=(p_data->>'session_id')::uuid,url=p_data->>'url',status='capture',updated_at=clock_timestamp() where id=r.id;
 elsif p_action='failed' then
  update apc_private.apc_onboarding set status='creation_failed',updated_at=clock_timestamp() where id=r.id and status='creating';
 elsif p_action='decision' then
  if r.status in ('completed','declined','expired','revoked') then return to_jsonb(r);end if;
  if r.session_id is distinct from (p_data->>'session_id')::uuid then raise exception 'Sesioni nuk përputhet.';end if;
  v_status:=p_data->>'status';if v_status not in ('approved','review','declined','expired','abandoned','resubmission_requested') then raise exception 'Vendim i pavlefshëm.';end if;
  if v_status='approved' then
   if r.mode<>'live' then v_status:='review';result:=jsonb_build_object('reason','Rezultati i provës nuk lejon regjistrim real.');
   elsif coalesce(p_data->>'first_name','')='' or coalesce(p_data->>'last_name','')='' or coalesce(p_data->>'document_type','') not in ('ID_CARD','PASSPORT') or (p_data->>'dob')::date is null or (p_data->>'expiry')::date is null or (p_data->>'expiry')::date<current_date or (p_data->>'dob')::date>current_date-interval '18 years' or (p_data->>'dob')::date<current_date-interval '110 years' or coalesce(p_data->>'document_hash','')!~'^[a-f0-9]{64}$' then
    v_status:='review';result:=jsonb_build_object('reason','Të dhënat ose vlefshmëria e dokumentit kërkojnë kontroll.');
   elsif exists(select 1 from apc_private.apc_identity_documents where hash=p_data->>'document_hash' and player_id<>p_actor) then v_status:='review';result:=jsonb_build_object('reason','Dokumenti lidhet me një profil tjetër. Kontakto stafin.');
   end if;
  end if;
  update apc_private.apc_onboarding set status=v_status,first_name=left(p_data->>'first_name',100),last_name=left(p_data->>'last_name',100),dob=(p_data->>'dob')::date,document_type=p_data->>'document_type',expiry=(p_data->>'expiry')::date,document_hash=p_data->>'document_hash',reason=coalesce(result->>'reason',case when v_status='review' then 'Verifikimi kërkon kontroll nga stafi.' end),updated_at=clock_timestamp() where id=r.id;
 elsif p_action='complete' then
  if r.status='completed' and exists(select 1 from public.apc_members where id=p_actor) then return jsonb_build_object('ok',true);end if;
  if r.mode<>'live' or r.status<>'approved' or r.created_at<clock_timestamp()-interval '24 hours' then raise exception 'Përfundo fillimisht verifikimin real të identitetit.';end if;
  if r.expiry<current_date or r.dob>current_date-interval '18 years' or r.dob<current_date-interval '110 years' or r.document_hash is null then raise exception 'Dokumenti kërkon kontroll.';end if;
  if exists(select 1 from public.apc_members where id=p_actor) then raise exception 'Profili ekziston tashmë.';end if;
  if exists(select 1 from apc_private.apc_identity_documents where hash=r.document_hash and player_id<>p_actor) then raise exception 'Dokumenti është përdorur për një profil tjetër.';end if;
  v_alias:=trim(p_data->>'alias');if coalesce(length(v_alias),0) not between 2 and 40 then raise exception 'Pseudonimi duhet të ketë 2–40 karaktere.';end if;
  if exists(select 1 from public.apc_members where lower(alias)=lower(v_alias)) then raise exception 'Ky pseudonim është përdorur. Zgjidh një tjetër.';end if;
  insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,ranking_consent,verified,verification_method,verified_at,verified_by)
   values(p_actor,r.first_name||' '||r.last_name,v_alias,r.phone,r.dob,case when r.document_type='PASSPORT' then 'passport' else 'id' end,coalesce((p_data->>'ranking_consent')::boolean,false),true,'didit',clock_timestamp(),null);
  insert into apc_private.apc_identity_documents(hash,player_id) values(r.document_hash,p_actor);
  update apc_private.apc_onboarding set status='completed',completed_at=clock_timestamp(),updated_at=clock_timestamp() where id=r.id;
  insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'registration_verified_completed',p_actor::text,jsonb_build_object('provider','didit','session_id',r.session_id));return jsonb_build_object('ok',true);
 else raise exception 'Veprim i pavlefshëm.';end if;
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function apc_private.apc_onboarding_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function apc_private.apc_onboarding_action(uuid,text,jsonb) to service_role;
create function public.apc_onboarding_action(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_onboarding_action(p_actor,p_action,p_data);$$;
revoke all on function public.apc_onboarding_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.apc_onboarding_action(uuid,text,jsonb) to service_role;
