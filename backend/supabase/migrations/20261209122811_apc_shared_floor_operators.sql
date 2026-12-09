-- One authenticated floor login; named operator turns within the existing room session.
-- Existing session, memberships and audit history are retained without attribution changes.
create table apc_private.apc_floor_operators(
 code text primary key,
 display_name text not null,
 position integer not null unique,
 enabled boolean not null default true
);
insert into apc_private.apc_floor_operators(code,display_name,position) values
 ('epfloor','Epfloor',1),('bhfloor','Bhfloor',2),('gfloor','Gfloor',3),('eofloor','Eofloor',4);
alter table apc_private.apc_floor_operators enable row level security;
revoke all on apc_private.apc_floor_operators from public,anon,authenticated;
alter table public.apc_shift_members add column operator_code text references apc_private.apc_floor_operators(code);
create unique index apc_one_active_named_floor on public.apc_shift_members((true)) where left_at is null and operator_code is not null;

create function apc_private.apc_floor_shift_action(p_action text,p_session_id uuid default null,p_operator_code text default null,p_membership_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); staff public.apc_staff; room public.apc_shifts; member public.apc_shift_members; operator apc_private.apc_floor_operators; stamp timestamptz; event text;
begin
 select * into staff from public.apc_staff where user_id=actor;
 if actor is null or staff.role is distinct from 'floor' then raise exception 'Ky veprim kërkon hyrjen e floormanit.';end if;
 perform pg_catalog.pg_advisory_xact_lock(641205002);
 stamp:=clock_timestamp();
 select * into room from public.apc_shifts where closed_at is null for update;
 select * into member from public.apc_shift_members where user_id=actor and left_at is null for update;
 if room.id is distinct from p_session_id then raise exception 'Seanca ka ndryshuar. Rifresko faqen.';end if;
 if p_action='start' then
  select * into operator from apc_private.apc_floor_operators where code=p_operator_code and enabled;
  if operator.code is null then raise exception 'Zgjidh një nga katër floormanët.';end if;
  if member.id is not null then
   if member.shift_id=room.id and member.operator_code=operator.code then return jsonb_build_object('ok',true,'shift_id',room.id,'member_id',member.id);end if;
   raise exception 'Mbyll turnin aktual përpara se të nisësh tjetrin.';
  end if;
  if exists(select 1 from public.apc_shift_members where left_at is null and operator_code is not null) then raise exception 'Ka një floorman tjetër në turn. Rifresko faqen.';end if;
  if room.id is null then
   insert into public.apc_shifts(opened_at,opened_by) values(stamp,actor) returning * into room;event:='shift_opened';
  else event:='shift_joined';end if;
  insert into public.apc_shift_members(shift_id,user_id,username_at_join,name_at_join,operator_code,joined_at)
   values(room.id,actor,operator.code,operator.display_name,operator.code,stamp) returning * into member;
 elsif p_action='leave' then
  if room.id is null or member.id is null or member.shift_id<>room.id or member.id is distinct from p_membership_id then raise exception 'Turni ka ndryshuar. Rifresko faqen.';end if;
  update public.apc_shift_members set left_at=stamp,left_by=actor where id=member.id;event:='shift_left';
 elsif p_action='close' then
  if room.id is null or room.opened_by<>actor then raise exception 'Seancën e mbyll llogaria që e hapi ose administratori.';end if;
  if member.id is distinct from p_membership_id then raise exception 'Turni ka ndryshuar. Rifresko faqen.';end if;
  update public.apc_shift_members set left_at=stamp,left_by=actor where shift_id=room.id and left_at is null;
  update public.apc_shifts set closed_at=stamp,closed_by=actor where id=room.id;event:='shift_closed';
 else raise exception 'Veprim i panjohur.';end if;
 insert into public.apc_audit(actor,action,entity_id,created_at,shift_id,shift_member_id,details)
 values(actor,event,room.id::text,stamp,room.id,member.id,jsonb_build_object('schema','v2','shift_number',room.number,'actor_login',staff.username));
 return jsonb_build_object('ok',true,'shift_id',room.id,'member_id',member.id);
end;$$;
revoke all on function apc_private.apc_floor_shift_action(text,uuid,text,uuid) from public,anon;
grant execute on function apc_private.apc_floor_shift_action(text,uuid,text,uuid) to authenticated;
create function public.apc_floor_shift_action(p_action text,p_session_id uuid default null,p_operator_code text default null,p_membership_id uuid default null)
returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_floor_shift_action(p_action,p_session_id,p_operator_code,p_membership_id);$$;
revoke all on function public.apc_floor_shift_action(text,uuid,text,uuid) from public,anon;
grant execute on function public.apc_floor_shift_action(text,uuid,text,uuid) to authenticated;

-- Old clients cannot create an unnamed floor turn; administrator workflow stays available.
do $$declare src text;patched text;begin
 select pg_get_functiondef('apc_private.apc_shift_action(text,uuid)'::regprocedure) into src;
 patched:=replace(src,'perform pg_catalog.pg_advisory_xact_lock(641205002);',
  $patch$if staff.role='floor' then raise exception 'Rifresko faqen dhe zgjidh floormanin te Nis turnin.';end if;
 perform pg_catalog.pg_advisory_xact_lock(641205002);$patch$);
 if patched=src then raise exception 'Shift action patch not found';end if;execute patched;
 select pg_get_functiondef('apc_private.apc_staff_snapshot()'::regprocedure) into src;
 patched:=replace(src,'return apc_private.apc_portal_snapshot()||jsonb_build_object(',
  $patch$return apc_private.apc_portal_snapshot()||jsonb_build_object('shared_floor_login',staff.role='floor','floor_operators',(select jsonb_agg(jsonb_build_object('code',o.code,'name',o.display_name) order by o.position) from apc_private.apc_floor_operators o where o.enabled))||jsonb_build_object($patch$);
 patched:=replace(patched,$patch$'can_close_shift',staff.role='admin' or (room.opened_by=actor and member.id is not null)$patch$,
  $patch$'can_close_shift',staff.role='admin' or room.opened_by=actor$patch$);
 if patched=src then raise exception 'Staff snapshot patch not found';end if;execute patched;
end;$$;

create or replace function apc_private.apc_audit_shift_context() returns trigger language plpgsql security definer set search_path='' as $$
declare staff public.apc_staff; member public.apc_shift_members; require_on boolean;
begin
 select * into staff from public.apc_staff where user_id=new.actor;
 if staff.user_id is not null then
  perform pg_catalog.pg_advisory_xact_lock(641205002);
  if new.action like 'shift_%' then
   select * into member from public.apc_shift_members where id=new.shift_member_id and user_id=new.actor;
  else
   select m.* into member from public.apc_shift_members m join public.apc_shifts s on s.id=m.shift_id where m.user_id=new.actor and m.left_at is null and s.closed_at is null;
   select require_shift into require_on from apc_private.apc_staff_options where id=true;
   if coalesce(require_on,false) and member.id is null and new.action in ('queue_added','player_called','player_seated','player_transferred','session_finished','queue_cancelled','staff_table_create','staff_table_close','staff_table_open','staff_enqueued_player','staff_seated_player','staff_presence_confirmed','table','call','seat','finish','remove') then raise exception 'Nis turnin dhe zgjidh floormanin përpara veprimeve në sallë.';end if;
   new.shift_id:=member.shift_id;new.shift_member_id:=member.id;
  end if;
  new.details:=new.details||jsonb_build_object('actor_login',staff.username,'actor_username',coalesce(member.username_at_join,staff.username),'actor_name',coalesce(member.name_at_join,staff.display_name),'operator_code',member.operator_code);
 elsif new.actor is null then
  select id into new.shift_id from public.apc_shifts where closed_at is null;new.shift_member_id:=null;
 else new.shift_id:=null;new.shift_member_id:=null;
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_audit_shift_context() from public,anon,authenticated;
notify pgrst,'reload schema';
