-- Individual staff usernames and many operators on the same room shift.
alter table public.apc_staff add column username text,add column display_name text;
update public.apc_staff set username=replace(user_id::text,'-',''),display_name=case role when 'admin' then 'Administrator' else 'Floorman' end;
update public.apc_staff set username='floorman',display_name='Floorman (llogaria ekzistuese)' where role='floor' and (select count(*) from public.apc_staff where role='floor')=1;
create unique index apc_staff_username_unique on public.apc_staff(lower(username));
alter table public.apc_staff add constraint apc_staff_username_format check(username ~ '^[a-z0-9][a-z0-9._-]{2,31}$');
alter table public.apc_staff alter column username set not null,alter column display_name set not null;
create function apc_private.apc_staff_defaults() returns trigger language plpgsql set search_path='' as $$begin new.username:=lower(trim(coalesce(new.username,replace(new.user_id::text,'-',''))));new.display_name:=trim(coalesce(new.display_name,new.username));return new;end;$$;
revoke all on function apc_private.apc_staff_defaults() from public,anon,authenticated;
create trigger apc_staff_default_values before insert or update on public.apc_staff for each row execute function apc_private.apc_staff_defaults();
create table public.apc_shifts(id uuid primary key default gen_random_uuid(),number bigint generated always as identity unique,opened_at timestamptz not null default clock_timestamp(),opened_by uuid not null,closed_at timestamptz,closed_by uuid,check(closed_at is null or closed_at>=opened_at));
create unique index apc_one_open_room_shift on public.apc_shifts((true)) where closed_at is null;
create table public.apc_shift_members(id uuid primary key default gen_random_uuid(),shift_id uuid not null references public.apc_shifts(id),user_id uuid not null,username_at_join text not null,name_at_join text not null,joined_at timestamptz not null default clock_timestamp(),left_at timestamptz,left_by uuid,check(left_at is null or left_at>=joined_at));
create unique index apc_one_active_membership on public.apc_shift_members(user_id) where left_at is null;
create index apc_shift_roster on public.apc_shift_members(shift_id,joined_at);
alter table public.apc_shifts enable row level security;alter table public.apc_shift_members enable row level security;
revoke all on public.apc_shifts,public.apc_shift_members from public,anon,authenticated;
alter table public.apc_audit add column shift_id uuid references public.apc_shifts(id),add column shift_member_id uuid references public.apc_shift_members(id);
create index apc_audit_shift on public.apc_audit(shift_id,id desc);
create table apc_private.apc_staff_options(id boolean primary key default true check(id),require_shift boolean not null default false);
insert into apc_private.apc_staff_options(id,require_shift) values(true,false);
revoke all on apc_private.apc_staff_options from public,anon,authenticated;

create function apc_private.apc_audit_shift_context() returns trigger language plpgsql security definer set search_path='' as $$
declare staff public.apc_staff; member public.apc_shift_members; require_on boolean;
begin
 select * into staff from public.apc_staff where user_id=new.actor;
 if staff.user_id is not null then
  new.details:=new.details||jsonb_build_object('actor_username',staff.username,'actor_name',staff.display_name);
  if new.action like 'shift_%' then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(641205002);
  select m.* into member from public.apc_shift_members m join public.apc_shifts s on s.id=m.shift_id where m.user_id=new.actor and m.left_at is null and s.closed_at is null;
  select require_shift into require_on from apc_private.apc_staff_options where id=true;
  if coalesce(require_on,false) and member.id is null and new.action in ('queue_added','player_called','player_seated','player_transferred','session_finished','queue_cancelled','staff_table_create','staff_table_close','staff_table_open','staff_enqueued_player','staff_seated_player','staff_presence_confirmed','table','call','seat','finish','remove') then raise exception 'Rifresko faqen dhe nis ose bashkohu në turn përpara veprimeve në sallë.'; end if;
  new.shift_id:=member.shift_id;new.shift_member_id:=member.id;
 elsif new.actor is null then
  select id into new.shift_id from public.apc_shifts where closed_at is null;new.shift_member_id:=null;
 else new.shift_id:=null;new.shift_member_id:=null;
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_audit_shift_context() from public,anon,authenticated;
create trigger apc_audit_shift before insert on public.apc_audit for each row execute function apc_private.apc_audit_shift_context();

create function apc_private.apc_shift_action(p_action text,p_shift_id uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); staff public.apc_staff; current_shift public.apc_shifts; member public.apc_shift_members; stamp timestamptz:=clock_timestamp(); event text;
begin
 select * into staff from public.apc_staff where user_id=actor;
 if actor is null or staff.user_id is null then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(641205002);
 stamp:=clock_timestamp();
 select * into current_shift from public.apc_shifts where closed_at is null for update;
 select * into member from public.apc_shift_members where user_id=actor and left_at is null for update;
 if p_action in ('start','join') then
  if current_shift.id is null then
   if p_action='join' then raise exception 'Nuk ka turn të hapur. Nis një turn të ri.'; end if;
   insert into public.apc_shifts(opened_at,opened_by) values(stamp,actor) returning * into current_shift;event:='shift_opened';
  else
   if p_shift_id is not null and current_shift.id<>p_shift_id then raise exception 'Turni ka ndryshuar. Rifresko faqen.'; end if;event:='shift_joined';
  end if;
  if member.id is not null then
   if member.shift_id<>current_shift.id then raise exception 'Ke një pjesëmarrje tjetër aktive.'; end if;
   return jsonb_build_object('ok',true,'shift_id',member.shift_id,'member_id',member.id);
  end if;
  insert into public.apc_shift_members(shift_id,user_id,username_at_join,name_at_join,joined_at) values(current_shift.id,actor,staff.username,staff.display_name,stamp) returning * into member;
 elsif p_action='leave' then
  if member.id is null or current_shift.id is null or member.shift_id<>current_shift.id then raise exception 'Nuk je pjesë e një turni aktiv.'; end if;
  update public.apc_shift_members set left_at=stamp,left_by=actor where id=member.id;event:='shift_left';
 elsif p_action='close' then
  if current_shift.id is null or (p_shift_id is not null and current_shift.id<>p_shift_id) then raise exception 'Turni nuk është më aktiv.'; end if;
  if staff.role<>'admin' and (current_shift.opened_by<>actor or member.id is null) then raise exception 'Turnin e mbyll administratori ose hapësi i tij që është ende në turn.'; end if;
  update public.apc_shift_members set left_at=stamp,left_by=actor where shift_id=current_shift.id and left_at is null;
  update public.apc_shifts set closed_at=stamp,closed_by=actor where id=current_shift.id;event:='shift_closed';
 else raise exception 'Veprim i panjohur.'; end if;
 insert into public.apc_audit(actor,action,entity_id,created_at,shift_id,shift_member_id,details) values(actor,event,current_shift.id::text,stamp,current_shift.id,member.id,jsonb_build_object('schema','v2','shift_number',current_shift.number));
 return jsonb_build_object('ok',true,'shift_id',current_shift.id,'member_id',member.id);
end;$$;
revoke all on function apc_private.apc_shift_action(text,uuid) from public,anon;
grant execute on function apc_private.apc_shift_action(text,uuid) to authenticated;
create function public.apc_shift_action(p_action text,p_shift_id uuid default null) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_shift_action(p_action,p_shift_id);$$;
revoke all on function public.apc_shift_action(text,uuid) from public,anon;
grant execute on function public.apc_shift_action(text,uuid) to authenticated;

create or replace function apc_private.apc_staff_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); staff public.apc_staff; room public.apc_shifts; member public.apc_shift_members;
begin
 select * into staff from public.apc_staff where user_id=actor;
 if actor is null or staff.user_id is null then raise exception 'Kjo llogari nuk ka akses stafi.'; end if;
 select * into room from public.apc_shifts where closed_at is null;
 select * into member from public.apc_shift_members where user_id=actor and left_at is null;
 return apc_private.apc_portal_snapshot()||jsonb_build_object('staff_accounts',case when staff.role='admin' then (select coalesce(jsonb_agg(jsonb_build_object('username',s.username,'name',s.display_name,'role',s.role) order by s.display_name),'[]'::jsonb) from public.apc_staff s) else '[]'::jsonb end,'staff_profile',jsonb_build_object('username',staff.username,'display_name',staff.display_name,'role',staff.role),'shift',case when room.id is not null then to_jsonb(room)||jsonb_build_object('participants',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'user_id',m.user_id,'username',m.username_at_join,'name',m.name_at_join,'joined_at',m.joined_at) order by m.joined_at) from public.apc_shift_members m where m.shift_id=room.id and m.left_at is null),'[]'::jsonb)) end,'my_membership',case when member.id is not null then to_jsonb(member) end,'can_close_shift',staff.role='admin' or (room.opened_by=actor and member.id is not null));
end;$$;

create function apc_private.apc_shift_history(p_from date,p_to date) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.apc_staff where user_id=auth.uid()) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'Periudhë e pavlefshme.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.opened_at desc) from (select s.*,(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'username',m.username_at_join,'name',m.name_at_join,'joined_at',m.joined_at,'left_at',m.left_at,'minutes',extract(epoch from(coalesce(m.left_at,clock_timestamp())-m.joined_at))/60) order by m.joined_at),'[]'::jsonb) from public.apc_shift_members m where m.shift_id=s.id) as members from public.apc_shifts s where s.opened_at<((p_to+1)::timestamp at time zone 'Europe/Tirane') and coalesce(s.closed_at,clock_timestamp())>=(p_from::timestamp at time zone 'Europe/Tirane') order by s.opened_at desc limit 200) t),'[]'::jsonb);
end;$$;
revoke all on function apc_private.apc_shift_history(date,date) from public,anon;
grant execute on function apc_private.apc_shift_history(date,date) to authenticated;
create function public.apc_shift_history(p_from date,p_to date) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_shift_history(p_from,p_to);$$;
revoke all on function public.apc_shift_history(date,date) from public,anon;
grant execute on function public.apc_shift_history(date,date) to authenticated;

-- Service-only identity lookup. The login endpoint never exposes staff email addresses.
create function apc_private.apc_staff_login_identity(p_username text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 select jsonb_build_object('id',s.user_id,'email',u.email,'username',s.username,'display_name',s.display_name,'role',s.role) into result from public.apc_staff s join auth.users u on u.id=s.user_id where s.username=lower(trim(p_username));return result;
end;$$;
revoke all on function apc_private.apc_staff_login_identity(text) from public,anon,authenticated;
grant execute on function apc_private.apc_staff_login_identity(text) to service_role;
create function public.apc_staff_login_identity(p_username text) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_login_identity(p_username);$$;
revoke all on function public.apc_staff_login_identity(text) from public,anon,authenticated;
grant execute on function public.apc_staff_login_identity(text) to service_role;
create table apc_private.apc_staff_login_limits(key text primary key,period_at timestamptz not null,attempts integer not null);
revoke all on apc_private.apc_staff_login_limits from public,anon,authenticated;
create function apc_private.apc_staff_login_gate(p_username text,p_success boolean default false) returns boolean language plpgsql security definer set search_path='' as $$
declare n integer; stamp timestamptz:=clock_timestamp(); username text:=lower(trim(p_username));
begin
 if p_success then delete from apc_private.apc_staff_login_limits where key='u:'||username;return true;end if;
 delete from apc_private.apc_staff_login_limits where period_at<stamp-interval '1 day';
 insert into apc_private.apc_staff_login_limits values('global',stamp,1) on conflict(key) do update set attempts=case when apc_staff_login_limits.period_at<stamp-interval '1 minute' then 1 else apc_staff_login_limits.attempts+1 end,period_at=case when apc_staff_login_limits.period_at<stamp-interval '1 minute' then stamp else apc_staff_login_limits.period_at end returning attempts into n;
 if n>120 then return false;end if;
 insert into apc_private.apc_staff_login_limits values('u:'||username,stamp,1) on conflict(key) do update set attempts=case when apc_staff_login_limits.period_at<stamp-interval '15 minutes' then 1 else apc_staff_login_limits.attempts+1 end,period_at=case when apc_staff_login_limits.period_at<stamp-interval '15 minutes' then stamp else apc_staff_login_limits.period_at end returning attempts into n;
 return n<=8;
end;$$;
revoke all on function apc_private.apc_staff_login_gate(text,boolean) from public,anon,authenticated;
grant execute on function apc_private.apc_staff_login_gate(text,boolean) to service_role;
create function public.apc_staff_login_gate(p_username text,p_success boolean default false) returns boolean language sql security invoker set search_path='' as $$select apc_private.apc_staff_login_gate(p_username,p_success);$$;
revoke all on function public.apc_staff_login_gate(text,boolean) from public,anon,authenticated;
grant execute on function public.apc_staff_login_gate(text,boolean) to service_role;

create function apc_private.apc_provision_floor(p_admin uuid,p_user_id uuid,p_username text,p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_admin is null or not exists(select 1 from public.apc_staff where user_id=p_admin and role='admin') then raise exception 'Kërkohet administrator.';end if;
 if coalesce(lower(trim(p_username)),'') !~ '^[a-z0-9][a-z0-9._-]{2,31}$' or lower(trim(p_username)) in ('admin','administrator','system','sistemi','support','apc') or coalesce(length(trim(p_name)),0) not between 2 and 100 then raise exception 'Përdorues ose emër i pavlefshëm.';end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Llogaria nuk ekziston.';end if;
 insert into public.apc_staff(user_id,role,username,display_name) values(p_user_id,'floor',lower(trim(p_username)),trim(p_name));
 insert into public.apc_audit(actor,action,entity_id,details) values(p_admin,'staff_account_created',p_user_id::text,jsonb_build_object('username',lower(trim(p_username)),'display_name',trim(p_name)));
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function apc_private.apc_provision_floor(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function apc_private.apc_provision_floor(uuid,uuid,text,text) to service_role;
create function public.apc_provision_floor(p_admin uuid,p_user_id uuid,p_username text,p_name text) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_provision_floor(p_admin,p_user_id,p_username,p_name);$$;
revoke all on function public.apc_provision_floor(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.apc_provision_floor(uuid,uuid,text,text) to service_role;

create or replace function apc_private.apc_activity(p_from date,p_to date,p_before bigint default null,p_search text default '',p_limit integer default 50) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); answer jsonb; start_at timestamptz; end_at timestamptz;
begin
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
revoke all on function apc_private.apc_activity(date,date,bigint,text,integer) from public,anon;
grant execute on function apc_private.apc_activity(date,date,bigint,text,integer) to authenticated;
create or replace function public.apc_activity(p_from date,p_to date,p_before bigint default null,p_search text default '',p_limit integer default 50) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_activity(p_from,p_to,p_before,p_search,p_limit);$$;
revoke all on function public.apc_activity(date,date,bigint,text,integer) from public,anon;
grant execute on function public.apc_activity(date,date,bigint,text,integer) to authenticated;

