-- Network policy is initially disabled; configure and enable after gateway spoof checks.
create table apc_private.apc_hall_network(id boolean primary key default true check(id),enabled boolean not null default false,allowed_ip inet);
alter table apc_private.apc_hall_network enable row level security;
revoke all on apc_private.apc_hall_network from public,anon,authenticated;
insert into apc_private.apc_hall_network(id) values(true);
-- Hosted *.supabase.co Data API is behind Cloudflare. Do not trust client-provided XFF.
-- Missing, malformed or list-valued CF-Connecting-IP fails closed. No browser-IP argument.
create function apc_private.apc_request_ip() returns inet language plpgsql stable set search_path='' as $$
declare raw text;
begin
 raw:=nullif(current_setting('request.headers',true),'')::jsonb->>'cf-connecting-ip';
 if raw is null or raw like '%,%' or raw like '%/%' or raw<>trim(raw) then return null;end if;
 return raw::inet;
exception when others then return null;
end;$$;
revoke all on function apc_private.apc_request_ip() from public,anon,authenticated;
create function apc_private.apc_network_status() returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg apc_private.apc_hall_network; ip inet:=apc_private.apc_request_ip();
begin
 if auth.uid() is null then raise exception 'Identifikohu me email dhe fjalëkalim.';end if;
 select * into cfg from apc_private.apc_hall_network where id;
 return jsonb_build_object('configured',cfg.enabled and cfg.allowed_ip is not null,'restricted',cfg.enabled,'allowed',not cfg.enabled or (ip is not null and ip=cfg.allowed_ip),'observedIP',host(ip),'notice',case when not cfg.enabled then 'Kontrolli i rrjetit po konfigurohet.' when ip=cfg.allowed_ip then 'Je në rrjetin e sallës APC.' else 'Lidhu me Wi-Fi të APC për të parë tavolinat, radhën dhe lojtarët.' end);
end;$$;
revoke all on function apc_private.apc_network_status() from public,anon;
grant execute on function apc_private.apc_network_status() to authenticated;
create function public.apc_network_status() returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_network_status();$$;
revoke all on function public.apc_network_status() from public,anon;
grant execute on function public.apc_network_status() to authenticated;
create function apc_private.apc_require_hall() returns void language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((apc_private.apc_network_status()->>'allowed')::boolean,false) then raise exception 'Lidhu me Wi-Fi të APC për këtë veprim.';end if;
end;$$;
revoke all on function apc_private.apc_require_hall() from public,anon,authenticated;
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
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'player_id',e.player_id,'table_id',e.table_id,'alias',p.alias,'status',e.status,'called_at',e.called_at,'created_at',e.created_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at,'seated_at',e.seated_at) order by e.created_at,e.id) from public.apc_entries e join public.apc_members p on p.id=e.player_id where e.status in ('waiting','called','seated')),'[]'::jsonb),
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
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((case when r='admin' then (to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) else jsonb_build_object('id',p.id,'full_name',p.full_name,'alias',p.alias,'phone',p.phone,'verified',p.verified,'gl_id',p.gl_id) end)||jsonb_build_object('points',g.points,'points_as_of',g.as_of) order by p.created_at desc) from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id),'[]'::jsonb) end,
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
create or replace function apc_private.apc_portal_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); payload jsonb;
begin
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 payload:=apc_private.apc_snapshot(actor);
 return payload || jsonb_build_object('email',auth.jwt()->>'email','phone',coalesce(payload->'me'->>'phone',''),'server_time',clock_timestamp());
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
  if member.id is null or not member.verified then raise exception 'Zgjidh një lojtar me profil të verifikuar.'; end if;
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
create or replace function apc_private.apc_staff_seat(p_entry_id uuid,p_present boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_table_id uuid; t public.apc_tables; e public.apc_entries; occupied integer;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('admin','floor')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_present is not true then raise exception 'Konfirmo që lojtari ndodhet fizikisht në sallë.'; end if;
 select table_id into v_table_id from public.apc_entries where id=p_entry_id;
 select * into t from public.apc_tables where id=v_table_id for update;
 if t.id is null or not t.active then raise exception 'Tavolina nuk është aktive.'; end if;
 select * into e from public.apc_entries where id=p_entry_id for update;
 if e.id is null or e.status not in ('waiting','called') then raise exception 'Lojtari nuk është më në radhë. Rifresko listën.'; end if;
 if e.status='called' and (e.expires_at is null or e.expires_at<=clock_timestamp()) then raise exception 'Thirrja ka skaduar. Rifresko listën.'; end if;
 if not exists(select 1 from public.apc_members where id=e.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
 if e.status='waiting' and e.id<>(select id from public.apc_entries where table_id=t.id and status='waiting' order by created_at,id limit 1) then raise exception 'Ka një lojtar përpara në radhë.'; end if;
 -- Count occupied and still reserved seats, excluding this player's own reservation.
 select count(*) into occupied from public.apc_entries where table_id=t.id and id<>e.id and (status='seated' or (status='called' and expires_at>clock_timestamp()));
 if occupied>=t.capacity then raise exception 'Tavolina është plot ose vendet janë të rezervuara.'; end if;
 update public.apc_entries set status='seated',confirmed_at=clock_timestamp(),seated_at=clock_timestamp(),seated_by=actor,expires_at=null where id=e.id;
 insert into public.apc_audit(actor,action,entity_id) values(actor,'staff_seated_player',e.id::text);
 return jsonb_build_object('ok',true,'entry_id',e.id);
end;$$;
create or replace function apc_private.apc_staff_table(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); t public.apc_tables; v_id uuid; v_capacity integer; v_stamp timestamptz; v_finished integer:=0; v_cancelled integer:=0;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('admin','floor')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_action='create' then
  if coalesce(length(trim(p_data->>'name')),0) not between 1 and 80 or coalesce(length(trim(p_data->>'game')),0) not between 1 and 80 then raise exception 'Plotëso emrin dhe lojën e tavolinës.'; end if;
  v_capacity:=(p_data->>'capacity')::integer;
  if v_capacity is null or v_capacity not between 2 and 10 then raise exception 'Tavolina duhet të ketë nga 2 deri në 10 vende.'; end if;
  -- Serialize creation/reopening to avoid duplicate active names.
  perform pg_catalog.pg_advisory_xact_lock(641205001);
  if exists(select 1 from public.apc_tables where active and lower(trim(name))=lower(trim(p_data->>'name'))) then raise exception 'Ekziston një tavolinë aktive me këtë emër.'; end if;
  insert into public.apc_tables(name,game,capacity) values(trim(p_data->>'name'),trim(p_data->>'game'),v_capacity) returning id into v_id;
 elsif p_action in ('close','open') then
  if p_action='open' then perform pg_catalog.pg_advisory_xact_lock(641205001); end if;
  select * into t from public.apc_tables where id=(p_data->>'table_id')::uuid for update;
  if t.id is null then raise exception 'Tavolina nuk ekziston.'; end if;
  v_id:=t.id;
  if p_action='close' then
   if p_data->>'confirm' is distinct from 'true' then raise exception 'Konfirmo mbylljen e tavolinës dhe seancave.'; end if;
   if not t.active then raise exception 'Tavolina është mbyllur tashmë.'; end if;
   v_stamp:=clock_timestamp();
   update public.apc_entries set status='finished',ended_at=v_stamp,ended_by=actor,expires_at=null where table_id=t.id and status='seated';
   get diagnostics v_finished=row_count;
   update public.apc_entries set status='cancelled',ended_at=v_stamp,ended_by=actor,expires_at=null where table_id=t.id and status in ('waiting','called');
   get diagnostics v_cancelled=row_count;
   update public.apc_tables set active=false where id=t.id;
  else
   if t.active then raise exception 'Tavolina është hapur tashmë.'; end if;
   if exists(select 1 from public.apc_tables where active and id<>t.id and lower(trim(name))=lower(trim(t.name))) then raise exception 'Ekziston një tavolinë aktive me këtë emër.'; end if;
   update public.apc_tables set active=true where id=t.id;
  end if;
 else raise exception 'Veprim i panjohur.';
 end if;
 insert into public.apc_audit(actor,action,entity_id) values(actor,'staff_table_'||p_action,v_id::text);
 return jsonb_build_object('ok',true,'table_id',v_id,'finished',v_finished,'cancelled',v_cancelled);
end;$$;
create or replace function apc_private.apc_transfer_player(p_entry_id uuid,p_target_id uuid,p_present boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); e public.apc_entries; source_id uuid; target public.apc_tables; occupied integer; stamp timestamptz;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('floor','admin')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_present is not true then raise exception 'Konfirmo praninë e lojtarit.'; end if;
 select table_id into source_id from public.apc_entries where id=p_entry_id;
 if source_id is null or source_id=p_target_id then raise exception 'Zgjidh një tavolinë tjetër aktive.'; end if;
 -- All transfers lock both tables in a deterministic order, then the session.
 perform 1 from public.apc_tables where id in (source_id,p_target_id) order by id for update;
 select * into e from public.apc_entries where id=p_entry_id for update;
 if e.status is distinct from 'seated' or e.table_id<>source_id then raise exception 'Seanca ka ndryshuar. Rifresko listën.'; end if;
 select * into target from public.apc_tables where id=p_target_id and active;
 if target.id is null or not exists(select 1 from public.apc_tables where id=source_id and active) then raise exception 'Tavolina nuk është aktive.'; end if;
 if not exists(select 1 from public.apc_members where id=e.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
 if exists(select 1 from public.apc_entries where table_id=target.id and status='waiting') then raise exception 'Tavolina pritëse ka lojtarë në radhë. Respekto radhën përpara transferimit.'; end if;
 select count(*) into occupied from public.apc_entries where table_id=target.id and (status='seated' or (status='called' and expires_at>clock_timestamp()));
 if occupied>=target.capacity then raise exception 'Tavolina pritëse është plot ose ka vende të rezervuara.'; end if;
 stamp:=clock_timestamp();
 update public.apc_entries set table_id=target.id,last_transfer_at=stamp where id=e.id;
 return jsonb_build_object('ok',true,'entry_id',e.id,'transferred_at',stamp);
end;$$;
create or replace function apc_private.apc_activity(p_from date,p_to date,p_before bigint default null,p_search text default '',p_limit integer default 50) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); answer jsonb; start_at timestamptz; end_at timestamptz;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('floor','admin')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 or length(coalesce(p_search,''))>80 or p_limit is null or p_limit not between 1 and 100 then raise exception 'Periudhë ose kërkim i pavlefshëm.'; end if;
 start_at:=p_from::timestamp at time zone 'Europe/Tirane';end_at:=(p_to+1)::timestamp at time zone 'Europe/Tirane';
 with events as (
  select a.*,coalesce(a.details->>'actor_username',s.username) as actor_username,sh.number as shift_number,coalesce(a.details->>'actor_name',s.display_name,m.full_name,case s.role when 'admin' then 'Administrator' when 'floor' then 'Floorman' end,case when a.actor is null then 'Sistemi' else 'Llogari lojtari' end) as actor_name,
   coalesce(a.details->>'alias',p.alias) as player_alias, p.full_name as player_name,
   coalesce(a.details->>'table_name',t.name) as table_name
  from public.apc_audit a left join public.apc_members m on m.id=a.actor left join public.apc_staff s on s.user_id=a.actor
  left join public.apc_entries e on e.id::text=a.entity_id
  left join public.apc_shifts sh on sh.id=a.shift_id
  left join public.apc_members p on p.id::text=coalesce(a.details->>'player_id',e.player_id::text,a.entity_id)
  left join public.apc_tables t on t.id::text=coalesce(a.details->>'table_id',e.table_id::text,a.entity_id)
  where a.created_at>=start_at and a.created_at<end_at and (p_before is null or a.id<p_before)
   and a.action<>'operations_v2_started'
   and (a.details->>'schema'='v2' or a.action not in ('call','seat','finish','remove','leave','staff_enqueued_player','staff_seated_player') or a.id<(select min(id) from public.apc_audit where action='operations_v2_started'))
 ), filtered as (
  select * from events where coalesce(p_search,'')='' or lower(coalesce(actor_name,'')||' '||coalesce(actor_username,'')||' '||coalesce(shift_number::text,'')||' '||coalesce(player_alias,'')||' '||coalesce(player_name,'')||' '||coalesce(table_name,'')) like '%'||lower(p_search)||'%'
  order by id desc limit p_limit+1
 ), page as (select * from filtered order by id desc limit p_limit)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by id desc) from page),'[]'::jsonb),'next_before',case when (select count(*) from filtered)>p_limit then (select min(id) from page) end) into answer;
 return answer;
end;$$;
create or replace function apc_private.apc_operations_report(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); start_at timestamptz; end_at timestamptz; now_at timestamptz:=clock_timestamp(); result jsonb;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role='admin') then raise exception 'Raporti kërkon akses administratori.'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 or p_to>(now_at at time zone 'Europe/Tirane')::date then raise exception 'Zgjidh një periudhë deri sot, maksimumi 366 ditë.'; end if;
 start_at:=p_from::timestamp at time zone 'Europe/Tirane';end_at:=least((p_to+1)::timestamp at time zone 'Europe/Tirane',now_at);
 with first_visits as (
  select player_id,min(seated_at) as first_at from public.apc_entries where seated_at is not null group by player_id
 ), visits as (
  select e.* from public.apc_entries e where seated_at>=start_at and seated_at<end_at
 ), clipped as (
  select e.player_id,s.entry_id,s.table_id,greatest(s.started_at,start_at) as start_at,least(coalesce(s.ended_at,now_at),end_at) as end_at
  from public.apc_session_segments s join public.apc_entries e on e.id=s.entry_id
  where s.started_at<end_at and coalesce(s.ended_at,now_at)>start_at
 ), player_ids as (
  select player_id from visits union select player_id from clipped
 ), table_data as (
  select t.id,t.name,t.game,t.capacity,t.active,
   coalesce((select sum(extract(epoch from(c.end_at-c.start_at)))/60 from clipped c where c.table_id=t.id),0) as player_minutes,
   (select count(distinct entry_id) from clipped c where c.table_id=t.id) as sessions,
   coalesce((select sum(extract(epoch from(least(coalesce(w.closed_at,now_at),end_at)-greatest(w.opened_at,start_at)))*w.capacity)/60 from public.apc_table_windows w where w.table_id=t.id and w.opened_at<end_at and coalesce(w.closed_at,now_at)>start_at),0) as available_seat_minutes,
   coalesce((select sum(extract(epoch from(least(c.end_at,coalesce(w.closed_at,now_at))-greatest(c.start_at,w.opened_at))))/60 from clipped c join public.apc_table_windows w on w.table_id=c.table_id and w.opened_at<c.end_at and coalesce(w.closed_at,now_at)>c.start_at where c.table_id=t.id),0) as measured_player_minutes
  from public.apc_tables t
 ), players as (
  select p.id,p.full_name,p.alias,f.first_at,
   (select count(*) from visits v where v.player_id=p.id) as visits,
   coalesce((select sum(extract(epoch from(c.end_at-c.start_at)))/60 from clipped c where c.player_id=p.id),0) as minutes,
   case when f.first_at>=start_at then 'new' else 'returning' end as segment
  from public.apc_members p join player_ids x on x.player_id=p.id join first_visits f on f.player_id=p.id
 ), days as (
  select d::date as day,d::timestamp at time zone 'Europe/Tirane' as day_start,(d::date+1)::timestamp at time zone 'Europe/Tirane' as day_end from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d
 ), daily as (
  select day,
   (select count(*) from visits v where v.seated_at>=day_start and v.seated_at<day_end) as visits,
   coalesce((select sum(extract(epoch from(least(c.end_at,day_end)-greatest(c.start_at,day_start))))/60 from clipped c where c.start_at<day_end and c.end_at>day_start),0) as minutes
  from days
 )
 select jsonb_build_object(
  'from',p_from,'to',p_to,'timezone','Europe/Tirane','generated_at',now_at,
  'coverage_since',(select min(created_at) from public.apc_audit where action='operations_v2_started'),
  'summary',jsonb_build_object(
   'visits',(select count(*) from visits),'unique_players',(select count(*) from player_ids),
   'new_players',(select count(*) from players where segment='new'),'returning_players',(select count(*) from players where segment='returning'),
   'registered_profiles',(select count(*) from public.apc_members where created_at>=start_at and created_at<end_at),
   'player_minutes',coalesce((select sum(extract(epoch from(c.end_at-c.start_at)))/60 from clipped c),0),
   'average_wait_minutes',(select avg(extract(epoch from(seated_at-created_at)))/60 from visits),
   'available_seat_minutes',(select coalesce(sum(available_seat_minutes),0) from table_data),
   'occupancy_pct',(select case when sum(available_seat_minutes)>0 then 100*sum(measured_player_minutes)/sum(available_seat_minutes) end from table_data),
   'active_sessions',(select count(*) from public.apc_entries where status='seated'),
   'waiting_now',(select count(*) from public.apc_entries where status in ('waiting','called')),
   'tables_open_now',(select count(*) from public.apc_tables where active)
  ),
  'tables',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('occupancy_pct',case when available_seat_minutes>0 then 100*measured_player_minutes/available_seat_minutes end) order by t.name) from table_data t),'[]'::jsonb),
  'players',coalesce((select jsonb_agg(to_jsonb(p) order by p.minutes desc,p.full_name,p.id) from players p),'[]'::jsonb),
  'daily',coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from daily d),'[]'::jsonb)
 ) into result;
 return result;
end;$$;
create or replace function apc_private.apc_portal_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.apc_members; result jsonb; staff_role text;
begin
 if p_action in ('table','call','seat','finish','remove','verify','link_gl') then perform apc_private.apc_require_hall();end if;
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 select role into staff_role from public.apc_staff where user_id=actor;
 if p_action in ('join','reconfirm','document') then raise exception 'Ky veprim kërkon shërbimin e autorizuar të sallës.'; end if;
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
 if p_action='verify' and coalesce((p_data->>'verified')::boolean,false) then
  if not exists(select 1 from public.apc_members m join storage.objects o on o.bucket_id='apc-identities' and o.name=m.doc_key where m.id=(p_data->>'member_id')::uuid) then raise exception 'Dokumenti nuk ekziston në ruajtjen private.'; end if;
 end if;
 result:=apc_private.apc_action(actor,p_action,p_data);
 return result;
end;$$;
