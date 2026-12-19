-- Report only: group each gaming night by actual table opening after the 16:00 local boundary.
CREATE OR REPLACE FUNCTION apc_private.apc_operations_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); start_at timestamptz; end_at timestamptz; now_at timestamptz:=clock_timestamp(); result jsonb;
begin
 perform apc_private.apc_require_hall();
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('floor','admin')) then raise exception 'Raporti kërkon akses stafi.'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 or p_to>(now_at at time zone 'Europe/Tirane')::date then raise exception 'Zgjidh një periudhë deri sot, maksimumi 366 ditë.'; end if;
 -- A gaming day is labelled by its 16:00 local boundary, but starts at the
 -- first actual table opening. A stale room/staff shift cannot merge several days.
 select min(w.opened_at) into start_at from public.apc_table_windows w
 where ((w.opened_at at time zone 'Europe/Tirane')-interval '16 hours')::date between p_from and p_to
  and w.opened_at<=now_at;
 select least(coalesce(min(w.opened_at),now_at),now_at) into end_at from public.apc_table_windows w
 where ((w.opened_at at time zone 'Europe/Tirane')-interval '16 hours')::date>p_to and w.opened_at<=now_at;
 if start_at is null then end_at:=null;end if;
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
   (select count(distinct c.player_id) from clipped c where c.table_id=t.id) as unique_players,
   coalesce((select sum(extract(epoch from(least(coalesce(w.closed_at,now_at),end_at)-greatest(w.opened_at,start_at))))/60 from public.apc_table_windows w where w.table_id=t.id and w.opened_at<end_at and coalesce(w.closed_at,now_at)>start_at),0) as open_minutes,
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
 ), opening_days as (
  select ((w.opened_at at time zone 'Europe/Tirane')-interval '16 hours')::date as day,min(w.opened_at) as opened_at
  from public.apc_table_windows w where w.opened_at<=now_at group by 1
 ), opening_ranges as (
  select day,opened_at as day_start,least(lead(opened_at,1,now_at) over(order by day),now_at) as day_end from opening_days
 ), days as (
  select d::date as day,r.day_start,r.day_end
  from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d
  left join opening_ranges r on r.day=d::date
 ), daily as (
  select day,
   (select count(*) from visits v where v.seated_at>=day_start and v.seated_at<day_end) as visits,
   coalesce((select sum(extract(epoch from(least(c.end_at,day_end)-greatest(c.start_at,day_start))))/60 from clipped c where c.start_at<day_end and c.end_at>day_start),0) as minutes
  from days
 )
 select jsonb_build_object(
  'from',p_from,'to',p_to,'timezone','Europe/Tirane','generated_at',now_at,
  'day_basis','first_table_opening','day_boundary','16:00','period_start',start_at,'period_end',end_at,
  'coverage_since',(select min(created_at) from public.apc_audit where action='operations_v2_started'),
  'summary',jsonb_build_object(
   'visits',(select count(*) from visits),'unique_players',(select count(*) from player_ids),
   'new_players',(select count(*) from players where segment='new'),'returning_players',(select count(*) from players where segment='returning'),
   'registered_profiles',(select count(*) from public.apc_members where created_at>=start_at and created_at<end_at),
   'player_minutes',coalesce((select sum(extract(epoch from(c.end_at-c.start_at)))/60 from clipped c),0),
   'average_wait_minutes',(select avg(extract(epoch from(seated_at-created_at)))/60 from visits),
   'table_open_minutes',(select coalesce(sum(open_minutes),0) from table_data),'available_seat_minutes',(select coalesce(sum(available_seat_minutes),0) from table_data),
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
end;$function$
