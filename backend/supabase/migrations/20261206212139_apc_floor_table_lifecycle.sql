-- Table lifecycle is operational access for floor/admin; history is never deleted.
create function apc_private.apc_staff_table(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); t public.apc_tables; v_id uuid; v_capacity integer; v_stamp timestamptz; v_finished integer:=0; v_cancelled integer:=0;
begin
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
revoke all on function apc_private.apc_staff_table(text,jsonb) from public,anon;
grant execute on function apc_private.apc_staff_table(text,jsonb) to authenticated;
create function public.apc_staff_table(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_table(p_action,p_data);$$;
revoke all on function public.apc_staff_table(text,jsonb) from public,anon;
grant execute on function public.apc_staff_table(text,jsonb) to authenticated;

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
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'player_id',e.player_id,'table_id',e.table_id,'alias',p.alias,'status',e.status,'created_at',e.created_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at,'seated_at',e.seated_at) order by e.created_at,e.id) from public.apc_entries e join public.apc_members p on p.id=e.player_id where e.status in ('waiting','called','seated')),'[]'::jsonb),
 'balance',(select points from public.apc_gl_players where gl_id=m.gl_id),
 'points_as_of',(select as_of from public.apc_gl_players where gl_id=m.gl_id),
 'board',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'alias',p.alias,'score',g.points,'as_of',g.as_of) order by g.points desc,p.alias,p.id) from public.apc_members p join public.apc_gl_players g on g.gl_id=p.gl_id where p.verified and p.ranking_consent),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc) from (select amount,note,created_at,id from public.apc_point_history where gl_id=m.gl_id order by created_at desc,id desc limit 50) h),'[]'::jsonb),
 'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.seated_at desc) from (select e.id,t.name,e.seated_at,e.ended_at,e.status from public.apc_entries e join public.apc_tables t on t.id=e.table_id where e.player_id=p_actor and e.seated_at is not null order by e.seated_at desc limit 30) s),'[]'::jsonb),
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((case when r='admin' then (to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) else jsonb_build_object('id',p.id,'full_name',p.full_name,'alias',p.alias,'phone',p.phone,'verified',p.verified,'gl_id',p.gl_id) end)||jsonb_build_object('points',g.points,'points_as_of',g.as_of) order by p.created_at desc) from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id),'[]'::jsonb) end,
 'gl_players',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(g) order by g.gl_id) from public.apc_gl_players g),'[]'::jsonb) else '[]'::jsonb end,
 'requests',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(q)) from public.apc_requests q where q.status='open'),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end;$$;
revoke all on function apc_private.apc_snapshot(uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_snapshot(uuid) to service_role;


