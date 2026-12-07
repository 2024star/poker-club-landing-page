-- Queue membership requires phone ownership verification, independent of manual ID verification.
create function apc_private.apc_queue_phone_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('waiting','called','seated') and (tg_op='INSERT' or new.status is distinct from old.status or new.player_id is distinct from old.player_id) then
  perform 1 from public.apc_members where id=new.player_id and phone_verified for share;
  if not found then raise exception 'Verifiko numrin e telefonit përpara hyrjes në radhë.';end if;
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_queue_phone_guard() from public,anon,authenticated;
create trigger apc_entries_verified_phone before insert or update of status,player_id on public.apc_entries for each row execute function apc_private.apc_queue_phone_guard();
create function apc_private.apc_phone_queue_reset() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.phone is distinct from old.phone then new.phone_verified:=false;end if;
 if old.phone_verified and not new.phone_verified then
  with removed as(update public.apc_entries set status='cancelled',ended_at=clock_timestamp(),ended_by=auth.uid() where player_id=new.id and status in ('waiting','called') returning id)
  insert into public.apc_audit(actor,action,entity_id,details) select auth.uid(),'queue_phone_required',id::text,jsonb_build_object('player_id',new.id,'reason','phone_verification_reset') from removed;
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_phone_queue_reset() from public,anon,authenticated;
create trigger apc_member_phone_queue_reset before update of phone,phone_verified on public.apc_members for each row execute function apc_private.apc_phone_queue_reset();
-- Preserve all historical rows and any seated session; cancel only ineligible waiting/called entries.
with removed as(update public.apc_entries e set status='cancelled',ended_at=clock_timestamp(),ended_by=null from public.apc_members m where m.id=e.player_id and not m.phone_verified and e.status in ('waiting','called') returning e.id,e.player_id)
insert into public.apc_audit(actor,action,entity_id,details) select null,'queue_phone_required',id::text,jsonb_build_object('player_id',player_id,'reason','phone_verification_required') from removed;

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
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'player_id',e.player_id,'table_id',e.table_id,'alias',p.alias,'verified',p.verified,'phone_verified',p.phone_verified,'status',e.status,'called_at',e.called_at,'created_at',e.created_at,'expires_at',e.expires_at,'confirmed_at',e.confirmed_at,'seated_at',e.seated_at) order by e.created_at,e.id) from public.apc_entries e join public.apc_members p on p.id=e.player_id where e.status in ('waiting','called','seated')),'[]'::jsonb),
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
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((case when r='admin' then (to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) else jsonb_build_object('id',p.id,'full_name',p.full_name,'alias',p.alias,'phone',p.phone,'phone_verified',p.phone_verified,'verified',p.verified,'has_document',p.doc_key is not null,'verified_at',p.verified_at,'gl_id',p.gl_id) end)||jsonb_build_object('points',g.points,'points_as_of',g.as_of) order by p.created_at desc) from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id),'[]'::jsonb) end,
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
