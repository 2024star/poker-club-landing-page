create schema apc_private;
revoke all on schema apc_private from public;
grant usage on schema apc_private to service_role,authenticated;
-- APC v1. Schema-only; no production players, tables, administrators or balances are seeded.
create table public.apc_staff (user_id uuid primary key, role text not null check(role in ('admin','floor')));
create table public.apc_gl_players (gl_id text primary key, nickname text not null, points numeric(18,2) not null, as_of timestamptz not null);
create table public.apc_members (
 id uuid primary key, full_name text not null, alias text not null, phone text not null,
 dob date not null, doc_type text not null check(doc_type in ('id','passport')), doc_key text,
 verified boolean not null default false, ranking_consent boolean not null default false,
 gl_id text unique references public.apc_gl_players(gl_id), created_at timestamptz not null default now()
);
create table public.apc_tables (id uuid primary key default gen_random_uuid(), name text not null, game text not null, capacity int not null check(capacity between 2 and 10), active boolean not null default true);
create table public.apc_entries (
 id uuid primary key default gen_random_uuid(), player_id uuid not null references public.apc_members(id),
 table_id uuid not null references public.apc_tables(id), status text not null default 'waiting' check(status in ('waiting','called','seated','finished','cancelled','missed')),
 created_at timestamptz not null default clock_timestamp(), called_at timestamptz, expires_at timestamptz,
 confirmed_at timestamptz, seated_at timestamptz, ended_at timestamptz, seated_by uuid, ended_by uuid
);
create unique index apc_one_active_entry on public.apc_entries(player_id) where status in ('waiting','called','seated');
create index apc_queue_order on public.apc_entries(table_id,created_at,id) where status='waiting';
create table public.apc_point_history (id bigint generated always as identity primary key, gl_id text not null references public.apc_gl_players(gl_id), amount numeric(18,2) not null, note text not null, batch_id text not null, created_at timestamptz not null);
create index apc_points_by_player on public.apc_point_history(gl_id,created_at desc);
create index apc_sessions_by_player on public.apc_entries(player_id,seated_at desc) where seated_at is not null;
create table public.apc_imports (batch_id text primary key, content_hash text not null, as_of timestamptz not null, created_at timestamptz not null default now());
create table public.apc_audit (id bigint generated always as identity primary key, actor uuid, action text not null, entity_id text, created_at timestamptz not null default now());
create table public.apc_requests (id uuid primary key default gen_random_uuid(), player_id uuid not null references public.apc_members(id), kind text not null check(kind='delete_account'), status text not null default 'open', created_at timestamptz not null default now());
create unique index apc_one_deletion_request on public.apc_requests(player_id) where status='open';
-- All app reads and writes pass through authenticated server endpoints. No client table access.
alter table public.apc_staff enable row level security;
alter table public.apc_gl_players enable row level security;
alter table public.apc_members enable row level security;
alter table public.apc_tables enable row level security;
alter table public.apc_entries enable row level security;
alter table public.apc_point_history enable row level security;
alter table public.apc_imports enable row level security;
alter table public.apc_audit enable row level security;
alter table public.apc_requests enable row level security;
revoke all on public.apc_staff,public.apc_gl_players,public.apc_members,public.apc_tables,public.apc_entries,public.apc_point_history,public.apc_imports,public.apc_audit,public.apc_requests from anon,authenticated;

create function apc_private.apc_ensure_owner(p_actor uuid) returns void language sql security definer set search_path='' as $$
 insert into public.apc_staff(user_id,role) values(p_actor,'admin') on conflict(user_id) do nothing;
$$;
revoke all on function apc_private.apc_ensure_owner(uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_ensure_owner(uuid) to service_role;

create function apc_private.apc_action(p_actor uuid,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 staff_role text; m public.apc_members; t public.apc_tables; e public.apc_entries;
 v_id uuid; v_table uuid; n int; v_dob date; v_alias text;
begin
 if p_actor is null then raise exception 'Identifikohu për të vazhduar.'; end if;
 select role into staff_role from public.apc_staff where user_id=p_actor;
 select * into m from public.apc_members where id=p_actor;
 if p_action='profile' then
  v_dob:=(p_data->>'dob')::date;
  if v_dob is null or v_dob>current_date-interval '18 years' or v_dob<current_date-interval '110 years' then raise exception 'Regjistrimi kërkon moshë madhore dhe datëlindje të vlefshme.'; end if;
  if length(trim(p_data->>'full_name')) not between 2 and 100 or length(trim(p_data->>'alias')) not between 2 and 40 or p_data->>'phone' is null then raise exception 'Plotëso emrin dhe pseudonimin.'; end if;
  insert into public.apc_members(id,full_name,alias,phone,dob,doc_type,ranking_consent)
   values(p_actor,trim(p_data->>'full_name'),trim(p_data->>'alias'),p_data->>'phone',v_dob,p_data->>'doc_type',coalesce((p_data->>'ranking_consent')::boolean,false))
   on conflict(id) do nothing;
  if not found then raise exception 'Profili ekziston tashmë. Kontakto stafin për korrigjime.'; end if;
 elsif p_action='consent' then
  update public.apc_members set ranking_consent=(p_data->>'enabled')::boolean where id=p_actor;
 elsif p_action='document' then
  if m.id is null then raise exception 'Krijo profilin më parë.'; end if;
  if m.verified then raise exception 'Për zëvendësim dokumenti kontakto stafin.'; end if;
  if not starts_with(p_data->>'key',p_actor::text||'/') then raise exception 'Dokument i pavlefshëm.'; end if;
  update public.apc_members set doc_key=p_data->>'key',verified=false where id=p_actor;
 elsif p_action='join' then
  if not coalesce(m.verified,false) then raise exception 'Stafi duhet të verifikojë profilin më parë.'; end if;
  v_table:=(p_data->>'table_id')::uuid;
  select * into t from public.apc_tables where id=v_table and active for update;
  if t.id is null then raise exception 'Tavolina nuk është aktive.'; end if;
  insert into public.apc_entries(player_id,table_id,confirmed_at) values(p_actor,t.id,clock_timestamp()) returning id into v_id;
 elsif p_action='reconfirm' then
  select * into e from public.apc_entries where player_id=p_actor and status='called' for update;
  if e.id is null or e.expires_at<=clock_timestamp() then raise exception 'Thirrja ka skaduar. Kontakto stafin.'; end if;
  update public.apc_entries set confirmed_at=clock_timestamp() where id=e.id;
 elsif p_action='leave' then
  update public.apc_entries set status='cancelled',ended_at=clock_timestamp(),ended_by=p_actor where player_id=p_actor and status in ('waiting','called');
 elsif p_action='delete_request' then
  if m.id is null then raise exception 'Profili mungon.'; end if;
  insert into public.apc_requests(player_id,kind) values(p_actor,'delete_account') on conflict do nothing;
 else
  if staff_role is null then raise exception 'Ky veprim kërkon akses stafi.'; end if;
  if p_action in ('table','verify','link_gl') and staff_role<>'admin' then raise exception 'Ky veprim kërkon administrator.'; end if;
  if p_action='table' then
   if length(trim(p_data->>'name')) not between 1 and 80 or length(trim(p_data->>'game')) not between 1 and 80 then raise exception 'Plotëso emrin dhe lojën.'; end if;
   insert into public.apc_tables(name,game,capacity) values(trim(p_data->>'name'),trim(p_data->>'game'),(p_data->>'capacity')::int) returning id into v_id;
  elsif p_action='verify' then
   v_id:=(p_data->>'member_id')::uuid;
   update public.apc_members set verified=(p_data->>'verified')::boolean where id=v_id and (doc_key is not null or not (p_data->>'verified')::boolean);
   if not found then raise exception 'Dokumenti mungon. Shiko dokumentin përpara verifikimit.'; end if;
  elsif p_action='link_gl' then
   v_id:=(p_data->>'member_id')::uuid;
   if not exists(select 1 from public.apc_gl_players where gl_id=p_data->>'gl_id') then raise exception 'ID e GL nuk ekziston në import.'; end if;
   update public.apc_members set gl_id=p_data->>'gl_id' where id=v_id;
   if not found then raise exception 'Lojtari mungon.'; end if;
  elsif p_action in ('call','seat','finish','remove') then
   v_id:=(p_data->>'entry_id')::uuid;
   -- Lock the table first for all seat operations; capacity and FIFO are one transaction.
   select table_id into v_table from public.apc_entries where id=v_id;
   select * into t from public.apc_tables where id=v_table for update;
   select * into e from public.apc_entries where id=v_id for update;
   if e.id is null then raise exception 'Radha ka ndryshuar. Rifresko.'; end if;
   update public.apc_entries set status='missed',ended_at=clock_timestamp() where table_id=t.id and status='called' and expires_at<=clock_timestamp();
   select * into e from public.apc_entries where id=v_id;
   if p_action='call' then
    if e.status<>'waiting' then raise exception 'Lojtari nuk është në pritje.'; end if;
    if e.id<>(select id from public.apc_entries where table_id=t.id and status='waiting' order by created_at,id limit 1) then raise exception 'Ka një lojtar përpara në radhë.'; end if;
    select count(*) into n from public.apc_entries where table_id=t.id and status in ('seated','called');
    if n>=t.capacity then raise exception 'Tavolina është plot.'; end if;
    if not exists(select 1 from public.apc_members where id=e.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
    update public.apc_entries set status='called',called_at=clock_timestamp(),expires_at=clock_timestamp()+interval '3 minutes',confirmed_at=null where id=e.id;
   elsif p_action='seat' then
    if e.status<>'called' or e.expires_at<=clock_timestamp() or e.confirmed_at is null or e.confirmed_at<e.called_at then raise exception 'Lojtari duhet të rikonfirmojë praninë përmes Wi-Fi.'; end if;
    if not exists(select 1 from public.apc_members where id=e.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
    select count(*) into n from public.apc_entries where table_id=t.id and status='seated';
    if n>=t.capacity then raise exception 'Tavolina është plot.'; end if;
    update public.apc_entries set status='seated',seated_at=clock_timestamp(),seated_by=p_actor,expires_at=null where id=e.id;
   elsif p_action='finish' then
    if e.status<>'seated' then raise exception 'Seanca nuk është aktive.'; end if;
    update public.apc_entries set status='finished',ended_at=clock_timestamp(),ended_by=p_actor where id=e.id;
   else
    if e.status not in ('waiting','called') then raise exception 'Mund të hiqen vetëm lojtarët në pritje.'; end if;
    update public.apc_entries set status='cancelled',ended_at=clock_timestamp(),ended_by=p_actor where id=e.id;
   end if;
  else raise exception 'Veprim i panjohur.';
  end if;
 end if;
 insert into public.apc_audit(actor,action,entity_id) values(p_actor,p_action,coalesce(v_id::text,p_actor::text));
 return jsonb_build_object('ok',true,'id',v_id);
end;$$;
revoke all on function apc_private.apc_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function apc_private.apc_action(uuid,text,jsonb) to service_role;

create function apc_private.apc_snapshot(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
 'players',case when r is null then '[]'::jsonb else coalesce((select jsonb_agg((to_jsonb(p)-'doc_key')||jsonb_build_object('has_document',p.doc_key is not null) order by p.created_at desc) from public.apc_members p),'[]'::jsonb) end,
 'gl_players',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(g) order by g.gl_id) from public.apc_gl_players g),'[]'::jsonb) else '[]'::jsonb end,
 'requests',case when r='admin' then coalesce((select jsonb_agg(to_jsonb(q)) from public.apc_requests q where q.status='open'),'[]'::jsonb) else '[]'::jsonb end
 ) into result;
 return result;
end;$$;
revoke all on function apc_private.apc_snapshot(uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_snapshot(uuid) to service_role;

create function apc_private.apc_document_key(p_actor uuid,p_member uuid) returns text language plpgsql security definer set search_path='' as $$
declare k text;
begin
 if p_actor is null then raise exception 'Identifikohu.'; end if;
 if p_actor<>p_member and not exists(select 1 from public.apc_staff where user_id=p_actor and role='admin') then raise exception 'Akses i kufizuar.'; end if;
 select doc_key into k from public.apc_members where id=p_member;
 return k;
end;$$;
revoke all on function apc_private.apc_document_key(uuid,uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_document_key(uuid,uuid) to service_role;

create function apc_private.apc_import_gl(p_batch text,p_as_of timestamptz,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare row_data jsonb; prev numeric; new_points numeric; hash text; old_hash text;
begin
 -- One importer at a time, plus an idempotent batch key. All rows commit or roll back together.
 perform pg_advisory_xact_lock(826731);
 if p_batch is null or length(p_batch)>100 or p_as_of is null or p_as_of>now()+interval '5 minutes' or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 10000 then raise exception 'Import i pavlefshëm.'; end if;
 hash:=md5(p_rows::text||p_as_of::text);
 select content_hash into old_hash from public.apc_imports where batch_id=p_batch;
 if old_hash is not null then
  if old_hash<>hash then raise exception 'ID e importit është përdorur me përmbajtje tjetër.'; end if;
  return jsonb_build_object('ok',true,'duplicate',true);
 end if;
 if exists(select 1 from jsonb_array_elements(p_rows) x group by x->>'gl_id' having count(*)>1) then raise exception 'ID të dyfishta në import.'; end if;
 for row_data in select * from jsonb_array_elements(p_rows) loop
  if coalesce(length(row_data->>'gl_id'),0) not between 1 and 60 or coalesce(length(row_data->>'nickname'),0) not between 1 and 100 or jsonb_typeof(row_data->'points')<>'number' then raise exception 'Rresht i paplotë në import.'; end if;
  if exists(select 1 from public.apc_gl_players where gl_id=row_data->>'gl_id' and as_of>p_as_of) then raise exception 'Importi është më i vjetër se saldoja aktuale.'; end if;
  new_points:=(row_data->>'points')::numeric(18,2);
  select points into prev from public.apc_gl_players where gl_id=row_data->>'gl_id';
  insert into public.apc_gl_players(gl_id,nickname,points,as_of) values(row_data->>'gl_id',row_data->>'nickname',new_points,p_as_of)
   on conflict(gl_id) do update set nickname=excluded.nickname,points=excluded.points,as_of=excluded.as_of;
  if prev is null or prev<>new_points then insert into public.apc_point_history(gl_id,amount,note,batch_id,created_at) values(row_data->>'gl_id',new_points-coalesce(prev,0),case when prev is null then 'Saldo fillestare nga GL' else 'Ndryshim i saldos sipas GL' end,p_batch,p_as_of); end if;
 end loop;
 insert into public.apc_imports(batch_id,content_hash,as_of) values(p_batch,hash,p_as_of);
 return jsonb_build_object('ok',true,'rows',jsonb_array_length(p_rows));
end;$$;
revoke all on function apc_private.apc_import_gl(text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function apc_private.apc_import_gl(text,timestamptz,jsonb) to service_role;
-- Private ID documents: no public URLs or direct browser bucket permissions.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('apc-identities','apc-identities',false,5242880,array['image/jpeg','image/png','application/pdf']) on conflict(id) do nothing;

create function public.apc_ensure_owner(p_actor uuid) returns void language sql security invoker set search_path='' as $$select apc_private.apc_ensure_owner(p_actor);$$;
revoke all on function public.apc_ensure_owner(p_actor uuid) from public,anon,authenticated;
grant execute on function public.apc_ensure_owner(p_actor uuid) to service_role;

create function public.apc_action(p_actor uuid,p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_action(p_actor,p_action,p_data);$$;
revoke all on function public.apc_action(p_actor uuid,p_action text,p_data jsonb) from public,anon,authenticated;
grant execute on function public.apc_action(p_actor uuid,p_action text,p_data jsonb) to service_role;

create function public.apc_snapshot(p_actor uuid) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_snapshot(p_actor);$$;
revoke all on function public.apc_snapshot(p_actor uuid) from public,anon,authenticated;
grant execute on function public.apc_snapshot(p_actor uuid) to service_role;

create function public.apc_document_key(p_actor uuid,p_member uuid) returns text language sql security invoker set search_path='' as $$select apc_private.apc_document_key(p_actor,p_member);$$;
revoke all on function public.apc_document_key(p_actor uuid,p_member uuid) from public,anon,authenticated;
grant execute on function public.apc_document_key(p_actor uuid,p_member uuid) to service_role;

create function public.apc_import_gl(p_batch text,p_as_of timestamptz,p_rows jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_import_gl(p_batch,p_as_of,p_rows);$$;
revoke all on function public.apc_import_gl(p_batch text,p_as_of timestamptz,p_rows jsonb) from public,anon,authenticated;
grant execute on function public.apc_import_gl(p_batch text,p_as_of timestamptz,p_rows jsonb) to service_role;
