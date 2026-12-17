-- Accept driving licences after the same provider, age, validity and uniqueness checks.
alter table public.apc_members drop constraint apc_members_doc_type_check;
alter table public.apc_members add constraint apc_members_doc_type_check check (doc_type in ('id','passport','driving_license'));

CREATE OR REPLACE FUNCTION apc_private.apc_didit_decision(p_session uuid, p_reference uuid, p_status text, p_name text, p_dob date, p_document_type text, p_expiry date, p_decided_at timestamp with time zone, p_hash text, p_live_auto boolean, p_document_hash text, p_first_name text, p_last_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r apc_private.apc_identity_sessions;m public.apc_members; outcome text; reason text;stamp timestamptz:=clock_timestamp();
begin
 if p_status not in ('approved','declined','resubmission_requested','review','expired','abandoned') or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Vendim i pavlefshëm.';end if;
 -- Lock profile before session, consistently with reservation/manual review.
 select s.player_id into r.player_id from apc_private.apc_identity_sessions s where s.session_id=p_session and s.id=p_reference and s.provider='didit';
 if r.player_id is null then raise exception 'Sesioni nuk njihet.';end if;
 select * into m from public.apc_members where id=r.player_id for update;
 select * into r from apc_private.apc_identity_sessions where session_id=p_session and id=p_reference for update;
 if exists(select 1 from apc_private.apc_identity_receipts where hash=p_hash) then return jsonb_build_object('ok',true,'duplicate',true);end if;
 insert into apc_private.apc_identity_receipts(hash,session_id) values(p_hash,p_session);
 if r.id<>(select id from apc_private.apc_identity_sessions where player_id=m.id order by created_at desc limit 1) or r.status in ('approved','declined','manual_approved','manual_declined','revoked') or (r.decision_at is not null and (p_decided_at is null or p_decided_at<r.decision_at)) then return jsonb_build_object('ok',true,'ignored',true);end if;
 if m.id is null or m.archived_at is not null then return jsonb_build_object('ok',true,'ignored',true);end if;
 if p_status='approved' then
  outcome:='review';reason:='Kontroll manual i të dhënave.';
  if r.mode<>'live' then reason:='Rezultat testimi; nuk aktivizon lojtarin.';
  elsif not coalesce(p_live_auto,false) then reason:='Miratimi automatik nuk është aktiv.';
  elsif p_decided_at is null or p_decided_at<r.created_at-interval '5 minutes' or p_decided_at>stamp+interval '5 minutes' then reason:='Koha e vendimit kërkon kontroll.';
  elsif coalesce(length(trim(p_first_name)),0)<1 or coalesce(length(trim(p_last_name)),0)<1 or length(trim(p_first_name)||' '||trim(p_last_name))>100 then reason:='Emri ose mbiemri mungon në dokument; kërkohet kontroll.';
  elsif coalesce(length(trim(p_name)),0)<2 or p_dob is null or coalesce(p_document_type,'') not in ('ID_CARD','PASSPORT','DRIVING_LICENSE') or p_expiry is null or p_expiry<current_date then reason:='Dokumenti ose datëlindja kërkon kontroll.';
  elsif p_dob>current_date-interval '18 years' or p_dob<current_date-interval '110 years' then reason:='Mosha kërkon kontroll; mos aktivizo pa verifikim.';
  elsif m.full_name is distinct from r.expected_name or m.dob is distinct from r.expected_dob then reason:='Profili ndryshoi gjatë verifikimit; kërkohet kontroll.';
  elsif coalesce(p_document_hash,'') !~ '^[a-f0-9]{64}$' then reason:='Mungon identifikuesi privat i dokumentit.';
  elsif exists(select 1 from apc_private.apc_identity_documents where hash=p_document_hash and player_id<>m.id) then reason:='Dokument i lidhur me një profil tjetër; kontroll për dublikatë.';
  elsif m.verified then reason:='Profili është verifikuar ndërkohë; kontroll manual.';
  else outcome:='approved';reason:=null;
   insert into apc_private.apc_identity_documents(hash,player_id) values(p_document_hash,m.id) on conflict(player_id) do update set hash=excluded.hash;
   update public.apc_members set full_name=trim(p_first_name)||' '||trim(p_last_name),first_name=trim(p_first_name),last_name=trim(p_last_name),dob=p_dob,doc_type=case when p_document_type='PASSPORT' then 'passport' when p_document_type='DRIVING_LICENSE' then 'driving_license' else 'id' end,verified=true,verification_method='didit',verified_at=stamp,verified_by=null where id=m.id;
  end if;
 elsif p_status in ('declined','expired','abandoned') then outcome:=p_status;
 elsif p_status='resubmission_requested' then outcome:='resubmit';else outcome:='review';reason:='Shërbimi kërkon kontroll manual.';end if;
 update apc_private.apc_identity_sessions set status=outcome,provider_status=p_status,document_name=left(p_name,200),document_dob=p_dob,document_type=p_document_type,document_expiry=p_expiry,document_hash=p_document_hash,decision_at=p_decided_at,last_hash=p_hash,review_reason=reason where id=r.id;
 insert into public.apc_audit(actor,action,entity_id,details) values(null,'identity_result',m.id::text,jsonb_build_object('provider','didit','status',outcome,'mode',r.mode));
 return jsonb_build_object('ok',true,'status',outcome);
end;$function$;

CREATE OR REPLACE FUNCTION apc_private.apc_identity_review(p_id uuid, p_approve boolean, p_reason text, p_checked boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if r.document_dob is null or r.document_dob<>m.dob or r.document_dob>current_date-interval '18 years' or r.document_dob<current_date-interval '110 years' or coalesce(r.document_type,'') not in ('ID_CARD','PASSPORT','DRIVING_LICENSE') or r.document_expiry is null or r.document_expiry<current_date or coalesce(lower(regexp_replace(trim(r.document_name),'\s+',' ','g')),'')<>lower(regexp_replace(trim(m.full_name),'\s+',' ','g')) then raise exception 'Të dhënat duhet të përputhen me dokumentin e vlefshëm përpara miratimit.';end if;
  insert into apc_private.apc_identity_documents(hash,player_id) values(r.document_hash,m.id) on conflict(player_id) do update set hash=excluded.hash;
  update public.apc_members set verified=true,verification_method='manual_after_veriff',verified_at=clock_timestamp(),verified_by=actor where id=m.id;
 end if;
 update apc_private.apc_identity_sessions set status=case when p_approve then 'manual_approved' else 'manual_declined' end,review_reason=trim(p_reason),reviewed_at=clock_timestamp(),reviewed_by=actor where id=p_id;
 insert into public.apc_audit(actor,action,entity_id,details) values(actor,'identity_reviewed',m.id::text,jsonb_build_object('approved',p_approve,'reason',trim(p_reason),'provider','veriff'));
 return jsonb_build_object('ok',true);
end;$function$;
