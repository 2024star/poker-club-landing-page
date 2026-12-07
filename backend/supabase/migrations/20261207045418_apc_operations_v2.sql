-- Operational history and segmented sessions; no GL import or point changes.
alter table public.apc_entries add column last_transfer_at timestamptz;
alter table public.apc_audit add column details jsonb not null default '{}'::jsonb;
create index apc_audit_time on public.apc_audit(created_at desc,id desc);
create table public.apc_session_segments (
 id uuid primary key default gen_random_uuid(), entry_id uuid not null references public.apc_entries(id),
 table_id uuid not null references public.apc_tables(id), started_at timestamptz not null, ended_at timestamptz,
 started_by uuid,ended_by uuid,backfilled boolean not null default false,
 check(ended_at is null or ended_at>=started_at)
);
create unique index apc_one_open_segment on public.apc_session_segments(entry_id) where ended_at is null;
create index apc_segment_period on public.apc_session_segments(table_id,started_at);
create index apc_segment_entry on public.apc_session_segments(entry_id,started_at);
create table public.apc_table_windows (
 id uuid primary key default gen_random_uuid(),table_id uuid not null references public.apc_tables(id),
 opened_at timestamptz not null,closed_at timestamptz,capacity integer not null check(capacity between 2 and 10),
 opened_by uuid,closed_by uuid,baseline boolean not null default false,
 check(closed_at is null or closed_at>=opened_at)
);
create unique index apc_one_open_window on public.apc_table_windows(table_id) where closed_at is null;
create index apc_window_period on public.apc_table_windows(table_id,opened_at);
alter table public.apc_session_segments enable row level security;
alter table public.apc_table_windows enable row level security;
revoke all on public.apc_session_segments,public.apc_table_windows from anon,authenticated;
insert into public.apc_session_segments(entry_id,table_id,started_at,ended_at,started_by,ended_by,backfilled)
 select id,table_id,seated_at,ended_at,seated_by,ended_by,true from public.apc_entries where seated_at is not null;
insert into public.apc_table_windows(table_id,opened_at,capacity,baseline) select id,clock_timestamp(),capacity,true from public.apc_tables where active;
insert into public.apc_audit(action,details) values('operations_v2_started','{"schema":"v2"}');

create function apc_private.apc_track_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare stamp timestamptz; event text; actor uuid:=auth.uid(); info jsonb;
begin
 if tg_op='INSERT' then event:='queue_added';
 elsif new.status='seated' and old.status<>'seated' then event:='player_seated';
 elsif new.status='seated' and old.status='seated' and new.table_id<>old.table_id then event:='player_transferred';
 elsif new.status<>old.status then
  event:=case new.status when 'called' then 'player_called' when 'finished' then 'session_finished' when 'cancelled' then 'queue_cancelled' when 'missed' then 'call_expired' else 'status_changed' end;
 else return new; end if;
 stamp:=case event when 'player_seated' then new.seated_at when 'player_transferred' then new.last_transfer_at when 'session_finished' then new.ended_at when 'queue_cancelled' then new.ended_at else clock_timestamp() end;
 stamp:=coalesce(stamp,clock_timestamp());
 if event='player_seated' then
  insert into public.apc_session_segments(entry_id,table_id,started_at,started_by) values(new.id,new.table_id,new.seated_at,coalesce(actor,new.seated_by));
 elsif event='player_transferred' then
  update public.apc_session_segments set ended_at=stamp,ended_by=actor where entry_id=new.id and ended_at is null;
  if not found then raise exception 'Segmenti aktiv i seancës mungon.'; end if;
  insert into public.apc_session_segments(entry_id,table_id,started_at,started_by) values(new.id,new.table_id,stamp,actor);
 elsif tg_op='UPDATE' and old.status='seated' and new.status<>'seated' then
  update public.apc_session_segments set ended_at=stamp,ended_by=coalesce(actor,new.ended_by) where entry_id=new.id and ended_at is null;
 end if;
 if event='call_expired' then actor:=null; end if;
 info:=jsonb_build_object('schema','v2','entry_id',new.id,'player_id',new.player_id,'table_id',new.table_id,'table_name',(select name from public.apc_tables where id=new.table_id),'alias',(select alias from public.apc_members where id=new.player_id),'status',new.status);
 if event='player_transferred' then info:=info||jsonb_build_object('from_table_id',old.table_id,'from_table_name',(select name from public.apc_tables where id=old.table_id)); end if;
 insert into public.apc_audit(actor,action,entity_id,created_at,details) values(actor,event,new.id::text,stamp,info);
 return new;
end;$$;
revoke all on function apc_private.apc_track_entry() from public,anon,authenticated;
create trigger apc_entry_tracking after insert or update on public.apc_entries for each row execute function apc_private.apc_track_entry();

create function apc_private.apc_track_table() returns trigger language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=clock_timestamp(); actor uuid:=auth.uid();
begin
 if tg_op='INSERT' then
  if new.active then insert into public.apc_table_windows(table_id,opened_at,capacity,opened_by) values(new.id,stamp,new.capacity,actor); end if;
 elsif old.active and (not new.active or old.capacity<>new.capacity) then
  update public.apc_table_windows set closed_at=stamp,closed_by=actor where table_id=new.id and closed_at is null;
  if new.active then insert into public.apc_table_windows(table_id,opened_at,capacity,opened_by) values(new.id,stamp,new.capacity,actor); end if;
 elsif not old.active and new.active then
  insert into public.apc_table_windows(table_id,opened_at,capacity,opened_by) values(new.id,stamp,new.capacity,actor);
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_track_table() from public,anon,authenticated;
create trigger apc_table_tracking after insert or update on public.apc_tables for each row execute function apc_private.apc_track_table();

create function apc_private.apc_transfer_player(p_entry_id uuid,p_target_id uuid,p_present boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); e public.apc_entries; source_id uuid; target public.apc_tables; occupied integer; stamp timestamptz;
begin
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
revoke all on function apc_private.apc_transfer_player(uuid,uuid,boolean) from public,anon;
grant execute on function apc_private.apc_transfer_player(uuid,uuid,boolean) to authenticated;
create function public.apc_transfer_player(p_entry_id uuid,p_target_id uuid,p_present boolean) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_transfer_player(p_entry_id,p_target_id,p_present);$$;
revoke all on function public.apc_transfer_player(uuid,uuid,boolean) from public,anon;
grant execute on function public.apc_transfer_player(uuid,uuid,boolean) to authenticated;

create function apc_private.apc_activity(p_from date,p_to date,p_before bigint default null,p_search text default '',p_limit integer default 50) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); answer jsonb; start_at timestamptz; end_at timestamptz;
begin
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('floor','admin')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 or length(coalesce(p_search,''))>80 or p_limit is null or p_limit not between 1 and 100 then raise exception 'Periudhë ose kërkim i pavlefshëm.'; end if;
 start_at:=p_from::timestamp at time zone 'Europe/Tirane';end_at:=(p_to+1)::timestamp at time zone 'Europe/Tirane';
 with events as (
  select a.*,coalesce(m.full_name,case s.role when 'admin' then 'Administrator' when 'floor' then 'Floorman' end,case when a.actor is null then 'Sistemi' else 'Llogari lojtari' end) as actor_name,
   coalesce(a.details->>'alias',p.alias) as player_alias, p.full_name as player_name,
   coalesce(a.details->>'table_name',t.name) as table_name
  from public.apc_audit a left join public.apc_members m on m.id=a.actor left join public.apc_staff s on s.user_id=a.actor
  left join public.apc_entries e on e.id::text=a.entity_id
  left join public.apc_members p on p.id::text=coalesce(a.details->>'player_id',e.player_id::text,a.entity_id)
  left join public.apc_tables t on t.id::text=coalesce(a.details->>'table_id',e.table_id::text,a.entity_id)
  where a.created_at>=start_at and a.created_at<end_at and (p_before is null or a.id<p_before)
   and a.action<>'operations_v2_started'
   and (a.details->>'schema'='v2' or a.action not in ('call','seat','finish','remove','leave','staff_enqueued_player','staff_seated_player') or a.id<(select min(id) from public.apc_audit where action='operations_v2_started'))
 ), filtered as (
  select * from events where coalesce(p_search,'')='' or lower(coalesce(actor_name,'')||' '||coalesce(player_alias,'')||' '||coalesce(player_name,'')||' '||coalesce(table_name,'')) like '%'||lower(p_search)||'%'
  order by id desc limit p_limit+1
 ), page as (select * from filtered order by id desc limit p_limit)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page) order by id desc) from page),'[]'::jsonb),'next_before',case when (select count(*) from filtered)>p_limit then (select min(id) from page) end) into answer;
 return answer;
end;$$;
revoke all on function apc_private.apc_activity(date,date,bigint,text,integer) from public,anon;
grant execute on function apc_private.apc_activity(date,date,bigint,text,integer) to authenticated;
create function public.apc_activity(p_from date,p_to date,p_before bigint default null,p_search text default '',p_limit integer default 50) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_activity(p_from,p_to,p_before,p_search,p_limit);$$;
revoke all on function public.apc_activity(date,date,bigint,text,integer) from public,anon;
grant execute on function public.apc_activity(date,date,bigint,text,integer) to authenticated;

create function apc_private.apc_operations_report(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); start_at timestamptz; end_at timestamptz; now_at timestamptz:=clock_timestamp(); result jsonb;
begin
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
revoke all on function apc_private.apc_operations_report(date,date) from public,anon;
grant execute on function apc_private.apc_operations_report(date,date) to authenticated;
create function public.apc_operations_report(p_from date,p_to date) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_operations_report(p_from,p_to);$$;
revoke all on function public.apc_operations_report(date,date) from public,anon;
grant execute on function public.apc_operations_report(date,date) to authenticated;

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
 return result;
end;$$;
revoke all on function apc_private.apc_snapshot(uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_snapshot(uuid) to service_role;


