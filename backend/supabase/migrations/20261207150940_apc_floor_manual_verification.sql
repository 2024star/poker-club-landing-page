-- Manual floor verification; unverified profiles may wait in the hall queue.
create function apc_private.apc_staff_verification_access(p_member uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();m public.apc_members;
begin
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('floor','admin')) then raise exception 'Kërkohet staf i autorizuar.';end if;
 perform apc_private.apc_require_hall();
 if not exists(select 1 from public.apc_shift_members sm join public.apc_shifts s on s.id=sm.shift_id where sm.user_id=actor and sm.left_at is null and s.closed_at is null) then raise exception 'Bashkohu në turn përpara verifikimit.';end if;
 select * into m from public.apc_members where id=p_member;if m.id is null then raise exception 'Profili nuk ekziston.';end if;
 return jsonb_build_object('id',m.id,'full_name',m.full_name,'dob',m.dob,'doc_type',m.doc_type,'verified',m.verified,'has_document',m.doc_key is not null,'verification_method',m.verification_method,'verified_at',m.verified_at);
end;$$;
revoke all on function apc_private.apc_staff_verification_access(uuid) from public,anon;grant execute on function apc_private.apc_staff_verification_access(uuid) to authenticated;
create function public.apc_staff_verification_access(p_member uuid) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_verification_access(p_member);$$;
revoke all on function public.apc_staff_verification_access(uuid) from public,anon;grant execute on function public.apc_staff_verification_access(uuid) to authenticated;
create function apc_private.apc_manual_verify(p_member uuid,p_verified boolean,p_checked boolean,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();m public.apc_members;
begin
 perform pg_catalog.pg_advisory_xact_lock(641205002);
 perform apc_private.apc_staff_verification_access(p_member);
 if p_verified is null or not coalesce(p_checked,false) or coalesce(length(trim(p_reason)),0) not between 5 and 500 then raise exception 'Konfirmo kontrollin dhe shkruaj një shënim me 5–500 karaktere.';end if;
 select * into m from public.apc_members where id=p_member for update;
 if p_verified then
  if m.dob>current_date-interval '18 years' or m.dob<current_date-interval '110 years' then raise exception 'Datëlindja kërkon kontroll; profili nuk mund të verifikohet.';end if;
  if m.doc_key is null or not exists(select 1 from storage.objects where bucket_id='apc-identities' and name=m.doc_key) then raise exception 'Ngarko dokumentin përpara verifikimit.';end if;
 end if;
 update public.apc_members set verified=p_verified,verification_method=case when p_verified then 'manual' end,verified_at=case when p_verified then clock_timestamp() end,verified_by=case when p_verified then actor end where id=p_member;
 insert into public.apc_audit(actor,action,entity_id,details) values(actor,'identity_manual_verified',p_member::text,jsonb_build_object('verified',p_verified,'reason',trim(p_reason),'method','manual','player_id',p_member));
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function apc_private.apc_manual_verify(uuid,boolean,boolean,text) from public,anon;grant execute on function apc_private.apc_manual_verify(uuid,boolean,boolean,text) to authenticated;
create function public.apc_manual_verify(p_member uuid,p_verified boolean,p_checked boolean,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_manual_verify(p_member,p_verified,p_checked,p_reason);$$;
revoke all on function public.apc_manual_verify(uuid,boolean,boolean,text) from public,anon;grant execute on function public.apc_manual_verify(uuid,boolean,boolean,text) to authenticated;
create or replace function apc_private.apc_document_key(p_actor uuid,p_member uuid) returns text language plpgsql security definer set search_path='' as $$
declare k text;
begin
 if p_actor is null then raise exception 'Identifikohu.'; end if;
 if p_actor<>p_member and not exists(select 1 from public.apc_staff where user_id=p_actor and role in ('floor','admin')) then raise exception 'Akses i kufizuar.'; end if;
 if p_actor<>p_member and not exists(select 1 from public.apc_shift_members sm join public.apc_shifts s on s.id=sm.shift_id where sm.user_id=p_actor and sm.left_at is null and s.closed_at is null) then raise exception 'Bashkohu në turn për të parë dokumentin.';end if;
 select doc_key into k from public.apc_members where id=p_member;
 return k;
end;$$;
create or replace function apc_private.apc_staff_queue(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member public.apc_members; entry public.apc_entries; table_id uuid; entry_id uuid;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('admin','floor')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if coalesce((p_data->>'present')::boolean,false) is not true then raise exception 'Konfirmo që lojtari ndodhet fizikisht në sallë.'; end if;
 if p_action='enqueue' then
  table_id:=(p_data->>'table_id')::uuid;
  perform 1 from public.apc_tables where id=table_id and active for update;
  if not found then raise exception 'Tavolina nuk është aktive.'; end if;
  select * into member from public.apc_members where id=(p_data->>'member_id')::uuid for update;
  if member.id is null then raise exception 'Zgjidh një lojtar të regjistruar.'; end if;
  update public.apc_entries set status='missed',ended_at=clock_timestamp() where player_id=member.id and status='called' and expires_at<=clock_timestamp();
  if exists(select 1 from public.apc_entries where player_id=member.id and status in ('waiting','called','seated')) then raise exception 'Lojtari është tashmë në radhë ose në tavolinë.'; end if;
  insert into public.apc_entries(player_id,table_id,confirmed_at) values(member.id,table_id,clock_timestamp()) returning id into entry_id;
  insert into public.apc_audit(actor,action,entity_id) values(actor,'staff_enqueued_player',entry_id::text);
 elsif p_action='confirm_presence' then
  entry_id:=(p_data->>'entry_id')::uuid;
  select e.table_id into table_id from public.apc_entries e where e.id=entry_id;
  perform 1 from public.apc_tables where id=table_id and active for update;
  if not found then raise exception 'Tavolina nuk është aktive.'; end if;
  select * into entry from public.apc_entries where id=entry_id for update;
  if entry.id is null or entry.status<>'called' or entry.expires_at<=clock_timestamp() then raise exception 'Thirrja nuk është më aktive. Rifresko radhën.'; end if;
  if not exists(select 1 from public.apc_members where id=entry.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
  update public.apc_entries set confirmed_at=clock_timestamp() where id=entry.id;
  insert into public.apc_audit(actor,action,entity_id) values(actor,'staff_presence_confirmed',entry.id::text);
 else raise exception 'Veprim i panjohur.';
 end if;
 return jsonb_build_object('ok',true,'entry_id',entry_id);
end;$$;
create or replace function apc_private.apc_portal_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.apc_members; result jsonb; staff_role text;
begin
 if p_action in ('table','call','seat','finish','remove','verify','link_gl') then perform apc_private.apc_require_hall();end if;
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 select role into staff_role from public.apc_staff where user_id=actor;
 if p_action in ('join','reconfirm') then
  perform apc_private.apc_require_hall();
  if not coalesce((apc_private.apc_network_status()->>'configured')::boolean,false) then raise exception 'Rrjeti i sallës nuk është aktivizuar.';end if;
  if staff_role is not null then raise exception 'Përdor panelin e stafit për shtimin në radhë.';end if;
  if p_action='join' then
   if not exists(select 1 from public.apc_members where id=actor) then raise exception 'Ruaj profilin përpara radhës.';end if;
   perform 1 from public.apc_tables where id=(p_data->>'table_id')::uuid and active for update;
   if not found then raise exception 'Tavolina nuk është aktive.';end if;
   if exists(select 1 from public.apc_entries where player_id=actor and status in ('waiting','called','seated')) then raise exception 'Je tashmë në radhë ose në tavolinë.';end if;
   insert into public.apc_entries(player_id,table_id,confirmed_at) values(actor,(p_data->>'table_id')::uuid,clock_timestamp());
   return jsonb_build_object('ok',true);
  end if;
  return apc_private.apc_action(actor,'reconfirm','{}'::jsonb);
 end if;
 if p_action='document' then raise exception 'Ky veprim kërkon shërbimin e autorizuar të sallës.'; end if;
 if p_action='profile' then
  if coalesce(p_data->>'phone','') !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Vendos numër telefoni me prefiks shteti.'; end if;
  select * into existing from public.apc_members where id=actor for update;
  if existing.id is not null then
   if existing.verified then raise exception 'Për korrigjimin e profilit të verifikuar kontakto stafin.'; end if;
   if coalesce(length(trim(p_data->>'full_name')),0) not between 2 and 100 or coalesce(length(trim(p_data->>'alias')),0) not between 2 and 40 then raise exception 'Plotëso emrin dhe pseudonimin.'; end if;
   if (p_data->>'dob')::date is null or (p_data->>'dob')::date>current_date-interval '18 years' or (p_data->>'dob')::date<current_date-interval '110 years' then raise exception 'Datëlindje e pavlefshme.'; end if;
   update public.apc_members set full_name=trim(p_data->>'full_name'),alias=trim(p_data->>'alias'),phone=p_data->>'phone',phone_verified=false,dob=(p_data->>'dob')::date,doc_type=p_data->>'doc_type',ranking_consent=coalesce((p_data->>'ranking_consent')::boolean,false) where id=actor;
   insert into public.apc_audit(actor,action,entity_id) values(actor,'profile_updated',actor::text);
   return jsonb_build_object('ok',true);
  end if;
 elsif p_action not in ('consent','delete_request','leave','table','verify','link_gl','call','seat','finish','remove') then raise exception 'Veprim i panjohur.';
 end if;
 if p_action='verify' then raise exception 'Përdor verifikimin manual të floormanit.';end if;
 if p_action='verify' and coalesce((p_data->>'verified')::boolean,false) then
  if not exists(select 1 from public.apc_members m join storage.objects o on o.bucket_id='apc-identities' and o.name=m.doc_key where m.id=(p_data->>'member_id')::uuid) then raise exception 'Dokumenti nuk ekziston në ruajtjen private.'; end if;
 end if;
 result:=apc_private.apc_action(actor,p_action,p_data);
 return result;
end;$$;
create or replace function apc_private.apc_snapshot(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.apc_members; r text; result jsonb;
begin
 select * into m from public.apc_members where id=p_actor;
 select role into r from public.apc_staff where user_id=p_actor;
 -- Expiration changes are durable, independent of a phone remaining awake.
 update public.apc_entries set status='missed',ended_at=clock_timestamp() where status='called' and expires_at<=clock_timestamp();
 select jsonb_build_object(
 'role',r,
 'closed_tables',case when r in ('admin','floor') then coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from public.apc_tables t where not t.active),'[]'::jsonb) else '[]'::jsonb end,
 'me',case when m.id is null then null else to_jsonb(m)-'doc_key'||jsonb_build_object('has_document',m.doc_key is not null) end,
 'tables',coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from public.apc_tables t where t.active),'[]'::jsonb),
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'player_id',e.player_id,'table_id',e.table_id,'alias',p.alias,'verified',p.verified,'status',e.status,'called_at',e.called_at,'created_at',e.created_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at,'seated_at',e.seated_at) order by e.created_at,e.id) from public.apc_entries e join public.apc_members p on p.id=e.player_id where e.status in ('waiting','called','seated')),'[]'::jsonb),
 'balance',(select points from public.apc_gl_players where gl_id=m.gl_id),
 'points_as_of',(select as_of from public.apc_gl_players where gl_id=m.gl_id),
 'board',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'alias',p.alias,'score',g.points,'as_of',g.as_of) order by g.points desc,p.alias,p.id) from public.apc_members p join public.apc_gl_players g on g.gl_id=p.gl_id where p.verified and p.ranking_consent),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc) from (select amount,note,created_at,id from public.apc_point_history where gl_id=m.gl_id order by created_at desc,id desc limit 50) h),'[]'::jsonb),
 'player_summary',jsonb_build_object('visits',(select count(*) from public.apc_entries where player_id=p_actor and seated_at is not null),'minutes',(select coalesce(sum(extract(epoch from(coalesce(ended_at,clock_timestamp())-seated_at)))/60,0) from public.apc_entries where player_id=p_actor and seated_at is not null)),
 'staff_summary',case when r in ('floor','admin') then jsonb_build_object('waiting',(select count(*) from public.apc_entries where status='waiting'),'called',(select count(*) from public.apc_entries where status='called'),'seated',(select count(*) from public.apc_entries where status='seated'),'tables',(select count(*) from public.apc_tables where active)) end,
 'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.seated_at desc) from (
  select e.id,t.name,e.seated_at,e.ended_at,e.status,
   (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'table_name',gt.name,'started_at',g.started_at,'ended_at',g.ended_at) order by g.started_at,g.id),'[]'::jsonb) from public.apc_session_segments g join public.apc_tables gt on gt.id=g.table_id where g.entry_id=e.id) as segments
  from public.apc_entries e join public.apc_tables t on t.id=e.table_id where e.player_id=p_actor and e.seated_at is not null order by e.seated_at desc limit 30
 ) s),'[]'::jsonb),
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((case when r='admin' then (to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) else jsonb_build_object('id',p.id,'full_name',p.full_name,'alias',p.alias,'phone',p.phone,'verified',p.verified,'has_document',p.doc_key is not null,'verified_at',p.verified_at,'gl_id',p.gl_id) end)||jsonb_build_object('points',g.points,'points_as_of',g.as_of) order by p.created_at desc) from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id),'[]'::jsonb) end,
 'gl_players',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(g) order by g.gl_id) from public.apc_gl_players g),'[]'::jsonb) else '[]'::jsonb end,
 'requests',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(q)) from public.apc_requests q where q.status='open'),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 result:=result||jsonb_build_object('network',apc_private.apc_network_status());
 if not coalesce((result->'network'->>'allowed')::boolean,false) then
  result:=result||jsonb_build_object('tables','[]'::jsonb,'closed_tables','[]'::jsonb,'queue','[]'::jsonb,'players','[]'::jsonb,'gl_players','[]'::jsonb,'requests','[]'::jsonb,'staff_summary',null,
   'sessions',coalesce((select jsonb_agg(x) from jsonb_array_elements(result->'sessions') x where x->>'ended_at' is not null),'[]'::jsonb));
 end if;
 return result;
end;$$;
create or replace function apc_private.apc_identity_reserve(p_actor uuid,p_mode text,p_consent text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.apc_members;r apc_private.apc_identity_sessions;
begin
 raise exception 'APC përdor verifikimin manual nga floormani.';
end;$$;
create or replace function apc_private.apc_identity_decision(p_session uuid,p_reference uuid,p_status text,p_name text,p_dob date,p_document_type text,p_expiry date,p_decided_at timestamptz,p_hash text,p_live_auto boolean default false,p_document_hash text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare r apc_private.apc_identity_sessions;m public.apc_members; outcome text; reason text;stamp timestamptz:=clock_timestamp();
begin
 return jsonb_build_object('ok',true,'ignored',true,'mode','manual');
end;$$;

-- The document Edge Function's database call originates from its server, not the phone.
-- A short-lived, single-use ticket carries the hall check made on the phone's Data API request.
create table apc_private.apc_document_tickets(id uuid primary key default gen_random_uuid(),actor uuid not null,member uuid not null,network_ip inet,expires_at timestamptz not null default clock_timestamp()+interval '15 seconds');
alter table apc_private.apc_document_tickets enable row level security;
revoke all on apc_private.apc_document_tickets from public,anon,authenticated;
create function apc_private.apc_staff_document_ticket(p_member uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare ticket uuid;info jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(641205002);info:=apc_private.apc_staff_verification_access(p_member);
 if not (info->>'has_document')::boolean then raise exception 'Dokumenti mungon.';end if;
 delete from apc_private.apc_document_tickets where expires_at<clock_timestamp();
 insert into apc_private.apc_document_tickets(actor,member,network_ip) values(auth.uid(),p_member,apc_private.apc_request_ip()) returning id into ticket;
 insert into public.apc_audit(actor,action,entity_id,details) values(auth.uid(),'identity_document_opened',p_member::text,jsonb_build_object('player_id',p_member));
 return ticket;
end;$$;
revoke all on function apc_private.apc_staff_document_ticket(uuid) from public,anon;grant execute on function apc_private.apc_staff_document_ticket(uuid) to authenticated;
create function public.apc_staff_document_ticket(p_member uuid) returns uuid language sql security invoker set search_path='' as $$select apc_private.apc_staff_document_ticket(p_member);$$;
revoke all on function public.apc_staff_document_ticket(uuid) from public,anon;grant execute on function public.apc_staff_document_ticket(uuid) to authenticated;
create function apc_private.apc_redeem_document_ticket(p_actor uuid,p_member uuid,p_ticket uuid) returns text language plpgsql security definer set search_path='' as $$
declare t apc_private.apc_document_tickets;k text;cfg apc_private.apc_hall_network;
begin
 if p_actor is null or not exists(select 1 from public.apc_staff where user_id=p_actor and role in ('floor','admin')) or not exists(select 1 from public.apc_shift_members sm join public.apc_shifts s on s.id=sm.shift_id where sm.user_id=p_actor and sm.left_at is null and s.closed_at is null) then raise exception 'Aksesi i stafit nuk është aktiv.';end if;
 delete from apc_private.apc_document_tickets where id=p_ticket and actor=p_actor and member=p_member and expires_at>clock_timestamp() returning * into t;
 if t.id is null then raise exception 'Aksesi i dokumentit ka skaduar. Hape përsëri nga Wi-Fi i sallës.';end if;
 select * into cfg from apc_private.apc_hall_network where id;
 if cfg.enabled and (t.network_ip is null or t.network_ip is distinct from cfg.allowed_ip) then raise exception 'Rrjeti i sallës ka ndryshuar.';end if;
 select doc_key into k from public.apc_members where id=p_member;
 return k;
end;$$;
revoke all on function apc_private.apc_redeem_document_ticket(uuid,uuid,uuid) from public,anon,authenticated;grant execute on function apc_private.apc_redeem_document_ticket(uuid,uuid,uuid) to service_role;
create function public.apc_redeem_document_ticket(p_actor uuid,p_member uuid,p_ticket uuid) returns text language sql security invoker set search_path='' as $$select apc_private.apc_redeem_document_ticket(p_actor,p_member,p_ticket);$$;
revoke all on function public.apc_redeem_document_ticket(uuid,uuid,uuid) from public,anon,authenticated;grant execute on function public.apc_redeem_document_ticket(uuid,uuid,uuid) to service_role;
