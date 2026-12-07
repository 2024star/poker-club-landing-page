-- Provider identities and URLs are private; no biometrics or raw webhook bodies are stored.
alter table public.apc_members add column verification_method text,add column verified_at timestamptz,add column verified_by uuid;
create table apc_private.apc_identity_sessions(
 id uuid primary key default gen_random_uuid(),player_id uuid not null references public.apc_members(id),provider text not null default 'veriff' check(provider='veriff'),mode text not null check(mode in ('test','live')),
 status text not null default 'creating',session_id uuid unique,url text,created_at timestamptz not null default clock_timestamp(),consented_at timestamptz not null default clock_timestamp(),consent_version text not null,
 expected_name text not null,expected_dob date not null,provider_status text,document_name text,document_dob date,document_type text,document_expiry date,document_hash text,decision_at timestamptz,last_hash text,review_reason text,reviewed_at timestamptz,reviewed_by uuid
);
create index apc_identity_player on apc_private.apc_identity_sessions(player_id,created_at desc);
create table apc_private.apc_identity_receipts(hash text primary key,session_id uuid not null,received_at timestamptz not null default clock_timestamp());
alter table apc_private.apc_identity_sessions enable row level security;alter table apc_private.apc_identity_receipts enable row level security;
revoke all on apc_private.apc_identity_sessions,apc_private.apc_identity_receipts from public,anon,authenticated;
create table apc_private.apc_identity_documents(hash text primary key,player_id uuid not null unique references public.apc_members(id),created_at timestamptz not null default clock_timestamp());
alter table apc_private.apc_identity_documents enable row level security;
revoke all on apc_private.apc_identity_documents from public,anon,authenticated;
create function apc_private.apc_identity_reserve(p_actor uuid,p_mode text,p_consent text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.apc_members;r apc_private.apc_identity_sessions;
begin
 if p_actor is null or p_mode not in ('test','live') or p_consent<>'apc-veriff-v1' then raise exception 'Kërkesë e pavlefshme.';end if;
 select * into m from public.apc_members where id=p_actor for update;if m.id is null then raise exception 'Ruaj profilin përpara verifikimit.';end if;if m.verified then raise exception 'Profili është i verifikuar.';end if;
 select * into r from apc_private.apc_identity_sessions where player_id=p_actor order by created_at desc limit 1;
 if r.id is not null and r.mode=p_mode and r.status='capture' and r.created_at>clock_timestamp()-interval '24 hours' then return jsonb_build_object('id',r.id,'url',r.url,'existing',true);end if;
 if r.id is not null and r.status='creating' and r.created_at>clock_timestamp()-interval '2 minutes' then raise exception 'Verifikimi po hapet. Prit pak dhe provo përsëri.';end if;
 if r.id is not null and r.status in ('review','submitted') then raise exception 'Verifikimi është në kontroll. Prit rezultatin ose kontakto administratorin.';end if;
 if (select count(*) from apc_private.apc_identity_sessions where player_id=p_actor and created_at>clock_timestamp()-interval '24 hours')>=3 then raise exception 'Ke arritur kufirin ditor të tentativave. Kontakto administratorin.';end if;
 insert into apc_private.apc_identity_sessions(player_id,mode,consent_version,expected_name,expected_dob) values(p_actor,p_mode,p_consent,m.full_name,m.dob) returning * into r;
 insert into public.apc_audit(actor,action,entity_id,details) values(p_actor,'identity_started',p_actor::text,jsonb_build_object('provider','veriff','mode',p_mode,'consent_version',p_consent));
 return jsonb_build_object('id',r.id,'existing',false);
end;$$;
create function apc_private.apc_identity_attach(p_id uuid,p_session uuid,p_url text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_session is null or p_url !~ '^https://([a-zA-Z0-9-]+\.)*veriff\.com/' then raise exception 'Sesioni nuk u krijua.';end if;
 update apc_private.apc_identity_sessions set session_id=p_session,url=p_url,status='capture' where id=p_id and status='creating';if not found then raise exception 'Sesioni ka ndryshuar.';end if;return jsonb_build_object('ok',true);
end;$$;
create function apc_private.apc_identity_failed(p_id uuid) returns void language sql security definer set search_path='' as $$update apc_private.apc_identity_sessions set status='creation_failed' where id=p_id and status='creating';$$;
create function apc_private.apc_identity_decision(p_session uuid,p_reference uuid,p_status text,p_name text,p_dob date,p_document_type text,p_expiry date,p_decided_at timestamptz,p_hash text,p_live_auto boolean default false,p_document_hash text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare r apc_private.apc_identity_sessions;m public.apc_members; outcome text; reason text;stamp timestamptz:=clock_timestamp();
begin
 if p_status not in ('approved','declined','resubmission_requested','review','expired','abandoned') or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Vendim i pavlefshëm.';end if;
 -- Lock profile before session, consistently with reservation/manual review.
 select s.player_id into r.player_id from apc_private.apc_identity_sessions s where s.session_id=p_session and s.id=p_reference;
 if r.player_id is null then raise exception 'Sesioni nuk njihet.';end if;
 select * into m from public.apc_members where id=r.player_id for update;
 select * into r from apc_private.apc_identity_sessions where session_id=p_session and id=p_reference for update;
 if exists(select 1 from apc_private.apc_identity_receipts where hash=p_hash) then return jsonb_build_object('ok',true,'duplicate',true);end if;
 insert into apc_private.apc_identity_receipts(hash,session_id) values(p_hash,p_session);
 if r.id<>(select id from apc_private.apc_identity_sessions where player_id=m.id order by created_at desc limit 1) or r.status in ('approved','declined','manual_approved','manual_declined','revoked') or (r.decision_at is not null and (p_decided_at is null or p_decided_at<r.decision_at)) then return jsonb_build_object('ok',true,'ignored',true);end if;
 if p_status='approved' then
  outcome:='review';reason:='Kontroll manual i të dhënave.';
  if r.mode<>'live' then reason:='Rezultat testimi; nuk aktivizon lojtarin.';
  elsif not coalesce(p_live_auto,false) then reason:='Miratimi automatik nuk është aktiv.';
  elsif p_decided_at is null or p_decided_at<r.created_at-interval '5 minutes' or p_decided_at>stamp+interval '5 minutes' then reason:='Koha e vendimit kërkon kontroll.';
  elsif coalesce(length(trim(p_name)),0)<2 or p_dob is null or coalesce(p_document_type,'') not in ('ID_CARD','PASSPORT') or p_expiry is null or p_expiry<current_date then reason:='Dokumenti ose datëlindja kërkon kontroll.';
  elsif p_dob>current_date-interval '18 years' or p_dob<current_date-interval '110 years' then reason:='Mosha kërkon kontroll; mos aktivizo pa verifikim.';
  elsif lower(regexp_replace(trim(p_name),'\s+',' ','g'))<>lower(regexp_replace(trim(m.full_name),'\s+',' ','g')) or p_dob<>m.dob or m.full_name<>r.expected_name or m.dob<>r.expected_dob then reason:='Emri ose datëlindja nuk përputhet me profilin.';
  elsif coalesce(p_document_hash,'') !~ '^[a-f0-9]{64}$' then reason:='Mungon identifikuesi privat i dokumentit.';
  elsif exists(select 1 from apc_private.apc_identity_documents where hash=p_document_hash and player_id<>m.id) then reason:='Dokument i lidhur me një profil tjetër; kontroll për dublikatë.';
  elsif m.verified then reason:='Profili është verifikuar ndërkohë; kontroll manual.';
  else outcome:='approved';reason:=null;
   insert into apc_private.apc_identity_documents(hash,player_id) values(p_document_hash,m.id) on conflict(player_id) do update set hash=excluded.hash;
   update public.apc_members set verified=true,verification_method='veriff',verified_at=stamp,verified_by=null where id=m.id;
  end if;
 elsif p_status in ('declined','expired','abandoned') then outcome:=p_status;
 elsif p_status='resubmission_requested' then outcome:='resubmit';else outcome:='review';reason:='Shërbimi kërkon kontroll manual.';end if;
 update apc_private.apc_identity_sessions set status=outcome,provider_status=p_status,document_name=left(p_name,200),document_dob=p_dob,document_type=p_document_type,document_expiry=p_expiry,document_hash=p_document_hash,decision_at=p_decided_at,last_hash=p_hash,review_reason=reason where id=r.id;
 insert into public.apc_audit(actor,action,entity_id,details) values(null,'identity_result',m.id::text,jsonb_build_object('provider','veriff','status',outcome,'mode',r.mode));
 return jsonb_build_object('ok',true,'status',outcome);
end;$$;
-- Service-only adapters: actors/results never come from unauthenticated browser arguments.

revoke all on function apc_private.apc_identity_reserve(uuid,text,text) from public,anon,authenticated;
grant execute on function apc_private.apc_identity_reserve(uuid,text,text) to service_role;
create function public.apc_identity_reserve(p_actor uuid,p_mode text,p_consent text) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_reserve(p_actor,p_mode,p_consent);$$;
revoke all on function public.apc_identity_reserve(uuid,text,text) from public,anon,authenticated;
grant execute on function public.apc_identity_reserve(uuid,text,text) to service_role;

revoke all on function apc_private.apc_identity_attach(uuid,uuid,text) from public,anon,authenticated;
grant execute on function apc_private.apc_identity_attach(uuid,uuid,text) to service_role;
create function public.apc_identity_attach(p_id uuid,p_session uuid,p_url text) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_attach(p_id,p_session,p_url);$$;
revoke all on function public.apc_identity_attach(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.apc_identity_attach(uuid,uuid,text) to service_role;

revoke all on function apc_private.apc_identity_failed(uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_identity_failed(uuid) to service_role;
create function public.apc_identity_failed(p_id uuid) returns void language sql security invoker set search_path='' as $$select apc_private.apc_identity_failed(p_id);$$;
revoke all on function public.apc_identity_failed(uuid) from public,anon,authenticated;
grant execute on function public.apc_identity_failed(uuid) to service_role;

revoke all on function apc_private.apc_identity_decision(uuid,uuid,text,text,date,text,date,timestamptz,text,boolean,text) from public,anon,authenticated;
grant execute on function apc_private.apc_identity_decision(uuid,uuid,text,text,date,text,date,timestamptz,text,boolean,text) to service_role;
create function public.apc_identity_decision(p_session uuid,p_reference uuid,p_status text,p_name text,p_dob date,p_document_type text,p_expiry date,p_decided_at timestamptz,p_hash text,p_live_auto boolean default false,p_document_hash text default null) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_decision(p_session,p_reference,p_status,p_name,p_dob,p_document_type,p_expiry,p_decided_at,p_hash,p_live_auto,p_document_hash);$$;
revoke all on function public.apc_identity_decision(uuid,uuid,text,text,date,text,date,timestamptz,text,boolean,text) from public,anon,authenticated;
grant execute on function public.apc_identity_decision(uuid,uuid,text,text,date,text,date,timestamptz,text,boolean,text) to service_role;

create function apc_private.apc_identity_status() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();r apc_private.apc_identity_sessions;
begin
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.';end if;
 select * into r from apc_private.apc_identity_sessions where player_id=actor order by created_at desc limit 1;
 return case when r.id is null then jsonb_build_object('status','not_started') else jsonb_build_object('status',r.status,'mode',r.mode,'created_at',r.created_at,'updated_at',r.decision_at,'review_reason',r.review_reason) end;
end;$$;
revoke all on function apc_private.apc_identity_status() from public,anon;
grant execute on function apc_private.apc_identity_status() to authenticated;
create function public.apc_identity_status() returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_status();$$;
revoke all on function public.apc_identity_status() from public,anon;grant execute on function public.apc_identity_status() to authenticated;
create function apc_private.apc_identity_reviews() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.apc_staff where user_id=auth.uid() and role='admin') then raise exception 'Kërkohet administrator.';end if;
 perform apc_private.apc_require_hall();
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from (select r.id,r.player_id,r.mode,r.session_id,r.created_at,r.provider_status,r.document_name,r.document_dob,r.document_type,r.document_expiry,r.review_reason,m.full_name,m.dob,m.alias from apc_private.apc_identity_sessions r join public.apc_members m on m.id=r.player_id where r.status='review' and r.mode='live' and not m.verified order by r.created_at limit 100)t),'[]'::jsonb);
end;$$;
revoke all on function apc_private.apc_identity_reviews() from public,anon;grant execute on function apc_private.apc_identity_reviews() to authenticated;
create function public.apc_identity_reviews() returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_reviews();$$;
revoke all on function public.apc_identity_reviews() from public,anon;grant execute on function public.apc_identity_reviews() to authenticated;
create function apc_private.apc_identity_review(p_id uuid,p_approve boolean,p_reason text,p_checked boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();r apc_private.apc_identity_sessions;m public.apc_members;player uuid;
begin
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role='admin') then raise exception 'Kërkohet administrator.';end if;perform apc_private.apc_require_hall();
 if not exists(select 1 from public.apc_shift_members a join public.apc_shifts s on s.id=a.shift_id where a.user_id=actor and a.left_at is null and s.closed_at is null) then raise exception 'Bashkohu në turn përpara verifikimit.';end if;
 if p_approve is null or coalesce(length(trim(p_reason)),0) not between 5 and 500 or not coalesce(p_checked,false) then raise exception 'Konfirmo kontrollin fizik dhe shkruaj arsyen.';end if;
 select player_id into player from apc_private.apc_identity_sessions where id=p_id;
 select * into m from public.apc_members where id=player for update;select * into r from apc_private.apc_identity_sessions where id=p_id for update;
 if r.id is null or r.mode<>'live' or r.status<>'review' or m.verified then raise exception 'Ky rast nuk është më në pritje.';end if;
 if p_approve then
  if coalesce(r.document_hash,'') !~ '^[a-f0-9]{64}$' or exists(select 1 from apc_private.apc_identity_documents where hash=r.document_hash and player_id<>m.id) then raise exception 'Mungon identifikuesi i dokumentit ose ka dublikatë. Kontrollo me administratorin.';end if;
  if r.document_dob is null or r.document_dob<>m.dob or r.document_dob>current_date-interval '18 years' or r.document_dob<current_date-interval '110 years' or coalesce(r.document_type,'') not in ('ID_CARD','PASSPORT') or r.document_expiry is null or r.document_expiry<current_date or coalesce(lower(regexp_replace(trim(r.document_name),'\s+',' ','g')),'')<>lower(regexp_replace(trim(m.full_name),'\s+',' ','g')) then raise exception 'Të dhënat duhet të përputhen me dokumentin e vlefshëm përpara miratimit.';end if;
  insert into apc_private.apc_identity_documents(hash,player_id) values(r.document_hash,m.id) on conflict(player_id) do update set hash=excluded.hash;
  update public.apc_members set verified=true,verification_method='manual_after_veriff',verified_at=clock_timestamp(),verified_by=actor where id=m.id;
 end if;
 update apc_private.apc_identity_sessions set status=case when p_approve then 'manual_approved' else 'manual_declined' end,review_reason=trim(p_reason),reviewed_at=clock_timestamp(),reviewed_by=actor where id=p_id;
 insert into public.apc_audit(actor,action,entity_id,details) values(actor,'identity_reviewed',m.id::text,jsonb_build_object('approved',p_approve,'reason',trim(p_reason),'provider','veriff'));
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function apc_private.apc_identity_review(uuid,boolean,text,boolean) from public,anon;grant execute on function apc_private.apc_identity_review(uuid,boolean,text,boolean) to authenticated;
create function public.apc_identity_review(p_id uuid,p_approve boolean,p_reason text,p_checked boolean default false) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_identity_review(p_id,p_approve,p_reason,p_checked);$$;
revoke all on function public.apc_identity_review(uuid,boolean,text,boolean) from public,anon;grant execute on function public.apc_identity_review(uuid,boolean,text,boolean) to authenticated;

create function apc_private.apc_verified_metadata() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.verified is distinct from old.verified then
  if new.verified then
   new.verified_at:=clock_timestamp();
   if auth.uid() is not null then new.verified_by:=auth.uid();new.verification_method:=case when new.verification_method='manual_after_veriff' then 'manual_after_veriff' else 'manual' end;end if;
  else new.verified_at:=null;new.verified_by:=null;new.verification_method:=null;
   update apc_private.apc_identity_sessions set status='revoked' where player_id=new.id and status not in ('declined','manual_declined','expired','abandoned');
  end if;
 end if;return new;
end;$$;
revoke all on function apc_private.apc_verified_metadata() from public,anon,authenticated;
create trigger apc_member_verification_metadata before update of verified on public.apc_members for each row execute function apc_private.apc_verified_metadata();
