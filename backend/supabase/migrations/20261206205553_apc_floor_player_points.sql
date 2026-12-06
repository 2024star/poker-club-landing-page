create or replace function apc_private.apc_snapshot(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.apc_members; r text; result jsonb;
begin
 select * into m from public.apc_members where id=p_actor;
 select role into r from public.apc_staff where user_id=p_actor;
 -- Expiration changes are durable, independent of a phone remaining awake.
 update public.apc_entries set status='missed',ended_at=clock_timestamp() where status='called' and expires_at<=clock_timestamp();
 select jsonb_build_object(
 'role',r,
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


-- Staff may attest physical presence. No player-supplied actor, position, or timestamps.
create function apc_private.apc_staff_queue(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member public.apc_members; entry public.apc_entries; table_id uuid; entry_id uuid;
begin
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
revoke all on function apc_private.apc_staff_queue(text,jsonb) from public,anon;
grant execute on function apc_private.apc_staff_queue(text,jsonb) to authenticated;
create function public.apc_staff_queue(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_queue(p_action,p_data);$$;
revoke all on function public.apc_staff_queue(text,jsonb) from public,anon;
grant execute on function public.apc_staff_queue(text,jsonb) to authenticated;
