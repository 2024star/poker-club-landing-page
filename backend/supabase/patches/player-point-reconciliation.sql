-- Personal balance reconciliation. The private baseline changes no GL imports or adjustment history.
-- A personal baseline persists across month boundaries; subsequent staff additions/subtractions apply.
create or replace function apc_private.apc_reconciled_points(p_gl text,p_player uuid default null)
returns numeric language sql stable security invoker set search_path='' as $function$
 select o.personal_points+coalesce((
  select sum(a.delta)::numeric from apc_private.apc_staff_point_adjustments a
  join public.apc_members m on m.id=a.player_id
  where ((p_player is not null and m.id=p_player) or (p_player is null and m.gl_id=p_gl))
   and a.id>o.app_after_id and a.created_at<=statement_timestamp()
 ),0)
 from apc_private.apc_scorecard_month_baselines o
 where (
  (p_player is not null and o.player_id=p_player)
  or (o.player_id is null and o.gl_id=p_gl)
  or (p_player is null and o.gl_id=p_gl and exists(select 1 from public.apc_members m where m.id=o.player_id and m.gl_id=p_gl))
 ) and o.personal_points is not null and o.effective_at<=statement_timestamp()
 order by o.effective_at desc,o.id desc limit 1;
$function$;
revoke all on function apc_private.apc_reconciled_points(text,uuid) from public,anon,authenticated;

create or replace function apc_private.apc_effective_points(p_player uuid)
returns numeric language sql stable security invoker set search_path='' as $function$
 select coalesce(apc_private.apc_reconciled_points(m.gl_id,m.id),coalesce(g.points,0)+coalesce(a.points,0))
 from public.apc_members m left join public.apc_gl_players g on g.gl_id=m.gl_id
 left join apc_private.apc_staff_point_totals a on a.player_id=m.id where m.id=p_player;
$function$;

CREATE OR REPLACE FUNCTION apc_private.apc_snapshot(p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'player_id',e.player_id,'table_id',e.table_id,'alias',p.alias,'verified',p.verified,'phone_verified',p.phone_verified,'status',e.status,'called_at',e.called_at,'created_at',e.created_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at,'seated_at',e.seated_at) order by e.queue_order,e.id) from public.apc_entries e join public.apc_members p on p.id=e.player_id where e.status in ('waiting','called','seated')),'[]'::jsonb),
 'balance',(select points from public.apc_gl_players where gl_id=m.gl_id),
 'points_as_of',(select as_of from public.apc_gl_players where gl_id=m.gl_id),
 'board',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'alias',p.alias,'score',g.points,'as_of',g.as_of) order by g.points desc,p.alias,p.id) from public.apc_members p join public.apc_gl_players g on g.gl_id=p.gl_id where p.archived_at is null and p.verified and p.ranking_consent),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc) from (select amount,note,created_at,id from public.apc_point_history where gl_id=m.gl_id order by created_at desc,id desc limit 50) h),'[]'::jsonb),
 'player_summary',jsonb_build_object('visits',(select count(*) from public.apc_entries where player_id=p_actor and seated_at is not null),'minutes',(select coalesce(sum(extract(epoch from(coalesce(ended_at,clock_timestamp())-seated_at)))/60,0) from public.apc_entries where player_id=p_actor and seated_at is not null)),
 'staff_summary',case when r in ('floor','admin') then jsonb_build_object('waiting',(select count(*) from public.apc_entries where status='waiting'),'called',(select count(*) from public.apc_entries where status='called'),'seated',(select count(*) from public.apc_entries where status='seated'),'tables',(select count(*) from public.apc_tables where active)) end,
 'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.seated_at desc) from (
  select e.id,t.name,e.seated_at,e.ended_at,e.status,
   (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'table_name',gt.name,'started_at',g.started_at,'ended_at',g.ended_at) order by g.started_at,g.id),'[]'::jsonb) from public.apc_session_segments g join public.apc_tables gt on gt.id=g.table_id where g.entry_id=e.id) as segments
  from public.apc_entries e join public.apc_tables t on t.id=e.table_id where e.player_id=p_actor and e.seated_at is not null order by e.seated_at desc limit 30
 ) s),'[]'::jsonb),
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((case when r='admin' then (to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) else jsonb_build_object('id',p.id,'full_name',p.full_name,'alias',p.alias,'phone',p.phone,'phone_verified',p.phone_verified,'verified',p.verified,'has_document',p.doc_key is not null,'verified_at',p.verified_at,'gl_id',p.gl_id) end)||jsonb_build_object('points',g.points,'points_as_of',g.as_of) order by p.created_at desc) from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id where p.archived_at is null),'[]'::jsonb) end,
 'gl_players',case when r in ('admin','floor') then coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('points',coalesce(apc_private.apc_reconciled_points(g.gl_id),g.points)) order by g.gl_id) from public.apc_gl_players g),'[]'::jsonb) else '[]'::jsonb end,
 'requests',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(q)) from public.apc_requests q where q.status='open'),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 result:=result||jsonb_build_object('network',apc_private.apc_network_status());
 if not coalesce((result->'network'->>'allowed')::boolean,false) then
  result:=result||jsonb_build_object('tables','[]'::jsonb,'closed_tables','[]'::jsonb,'queue','[]'::jsonb,'players','[]'::jsonb,'gl_players','[]'::jsonb,'requests','[]'::jsonb,'staff_summary',null,
   'sessions',coalesce((select jsonb_agg(x) from jsonb_array_elements(result->'sessions') x where x->>'ended_at' is not null),'[]'::jsonb));
 end if;

 if r is null or r not in ('floor','admin') then
  result:=result||jsonb_build_object('queue',coalesce((
   select jsonb_agg(case when q->>'player_id'=p_actor::text then q
    else jsonb_build_object('table_id',q->'table_id','status',q->'status') end order by ord)
   from jsonb_array_elements(result->'queue') with ordinality as entries(q,ord)
  ),'[]'::jsonb));
 end if;

 if r is null or r not in ('admin','floor') then
  if not coalesce(m.verified,false) then
   result:=result||jsonb_build_object('balance',null,'points_as_of',null,'history','[]'::jsonb,'board','[]'::jsonb,'scorecard_locked',true);
  else result:=result||jsonb_build_object('scorecard_locked',false);end if;
 end if;

 if m.id is null and (r is null or r not in ('admin','floor')) then
  result:=result||jsonb_build_object('tables','[]'::jsonb,'closed_tables','[]'::jsonb,'queue','[]'::jsonb,'players','[]'::jsonb,'gl_players','[]'::jsonb,'requests','[]'::jsonb,'staff_summary',null);
 end if;

 if r='admin' then
  result:=result||jsonb_build_object('players',coalesce((select jsonb_agg(p||jsonb_build_object('has_didit_document',exists(select 1 from apc_private.apc_identity_sessions s where s.player_id=(p->>'id')::uuid and s.provider='didit' and s.mode='live' and s.session_id is not null)) order by ord) from jsonb_array_elements(result->'players') with ordinality as players(p,ord)),'[]'::jsonb));
 end if;

 if r in ('admin','floor') then
  result:=result||jsonb_build_object(
   'players',coalesce((select jsonb_agg(p||jsonb_build_object(
    'app_online',exists(select 1 from apc_private.apc_app_presence a where a.player_id=(p->>'id')::uuid and a.visible and a.last_seen_at>clock_timestamp()-interval '60 seconds'),
    'app_last_seen',(select max(a.last_seen_at) from apc_private.apc_app_presence a where a.player_id=(p->>'id')::uuid)) order by ord)
    from jsonb_array_elements(result->'players') with ordinality as players(p,ord)),'[]'::jsonb),
   'queue',coalesce((select jsonb_agg(q||jsonb_build_object(
    'app_online',exists(select 1 from apc_private.apc_app_presence a where a.player_id=(q->>'player_id')::uuid and a.visible and a.last_seen_at>clock_timestamp()-interval '60 seconds'),
    'app_last_seen',(select max(a.last_seen_at) from apc_private.apc_app_presence a where a.player_id=(q->>'player_id')::uuid)) order by ord)
    from jsonb_array_elements(result->'queue') with ordinality as entries(q,ord)),'[]'::jsonb)
  );
 elsif m.id is not null and m.archived_at is null then
  -- A private call alert may reach its owner outside hall Wi-Fi; room/other-player data stay hidden.
  result:=result||jsonb_build_object('own_call',(select jsonb_build_object('id',e.id,'player_id',e.player_id,'status',e.status,'called_at',e.called_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at)
   from public.apc_entries e where e.player_id=p_actor and e.status='called' and e.expires_at>clock_timestamp() order by e.called_at desc limit 1));
 end if;

 if r is null then
  result:=jsonb_set(result,'{board}',coalesce((
   select jsonb_agg(item order by ordinal)
   from jsonb_array_elements(coalesce(result->'board','[]'::jsonb)) with ordinality as rows(item,ordinal)
   where (item->>'score')::numeric>=0
  ),'[]'::jsonb));
 end if;

 -- staff-table-points-v1: current-table clock, independent of historical visit totals.
 result:=jsonb_set(result,'{queue}',coalesce((select jsonb_agg(q||case when q->>'status'='seated' and q->>'id' is not null then coalesce((
  select jsonb_build_object('session_started_at',e.seated_at,'seated_at',coalesce((select max(g.started_at) from public.apc_session_segments g where g.entry_id=e.id and g.table_id=e.table_id and g.ended_at is null),e.last_transfer_at,e.seated_at)) from public.apc_entries e where e.id=(q->>'id')::uuid),'{}'::jsonb) else '{}'::jsonb end order by ordinal)
  from jsonb_array_elements(result->'queue') with ordinality as entries(q,ordinal)),'[]'::jsonb));
 if r in ('admin','floor') then
  result:=jsonb_set(result,'{players}',coalesce((select jsonb_agg(p||jsonb_build_object('points',apc_private.apc_effective_points((p->>'id')::uuid),'points_as_of',greatest((p->>'points_as_of')::timestamptz,(select a.as_of from apc_private.apc_staff_point_totals a where a.player_id=(p->>'id')::uuid))) order by ordinal) from jsonb_array_elements(result->'players') with ordinality as players(p,ordinal)),'[]'::jsonb));
 end if;
 if m.verified or r in ('admin','floor') then
  result:=result||jsonb_build_object('balance',apc_private.apc_effective_points(m.id),'points_as_of',greatest((result->>'points_as_of')::timestamptz,(select a.as_of from apc_private.apc_staff_point_totals a where a.player_id=m.id)),
   'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc) from (
    select * from (select amount,note,created_at,id from public.apc_point_history where gl_id=m.gl_id
     union all select a.delta::numeric,case when a.delta>0 then 'Shtim pikësh nga stafi' else 'Heqje pikësh nga stafi' end,a.created_at,-a.id from apc_private.apc_staff_point_adjustments a where a.player_id=m.id) all_history order by created_at desc,id desc limit 50) h),'[]'::jsonb),
   'board',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'alias',p.alias,'score',apc_private.apc_effective_points(p.id),'as_of',greatest(g.as_of,a.as_of)) order by apc_private.apc_effective_points(p.id) desc,p.alias,p.id)
    from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id left join apc_private.apc_staff_point_totals a on a.player_id=p.id
    where p.archived_at is null and p.verified and p.ranking_consent and (g.gl_id is not null or a.player_id is not null) and (r is not null or apc_private.apc_effective_points(p.id)>=0)),'[]'::jsonb));
 end if;

 if r in ('admin','floor') then
  result:=result||jsonb_build_object(
   'players',coalesce((select jsonb_agg(p||jsonb_build_object('is_guest',exists(select 1 from apc_private.apc_guest_slots g where g.member_id=(p->>'id')::uuid)) order by ord) from jsonb_array_elements(result->'players') with ordinality as rows(p,ord)),'[]'::jsonb),
   'queue',coalesce((select jsonb_agg(q||jsonb_build_object('is_guest',exists(select 1 from apc_private.apc_guest_slots g where g.member_id=(q->>'player_id')::uuid)) order by ord) from jsonb_array_elements(result->'queue') with ordinality as rows(q,ord)),'[]'::jsonb)
  );
 end if;
 return result;



end;$function$;
