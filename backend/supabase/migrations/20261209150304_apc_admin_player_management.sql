-- Recoverable player removal, admin-only editing, and immediate app-access revocation.
-- No players or Auth accounts are removed by this migration.
alter table public.apc_members add column archived_at timestamptz,add column archived_by uuid,add column archive_reason text;
create function apc_private.apc_assert_active_actor() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.apc_members where id=auth.uid() and archived_at is not null) then raise exception 'Llogaria është hequr nga aplikacioni. Kontakto administratorin.';end if;
end;$$;
revoke all on function apc_private.apc_assert_active_actor() from public,anon;
grant execute on function apc_private.apc_assert_active_actor() to authenticated,service_role;

create function apc_private.apc_admin_player(p_action text,p_member uuid default null,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); m public.apc_members; v_first text;v_last text;nickname text;v_phone text;email text;birth date;reason text;changed text[]:=array[]::text[];
begin
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role='admin') then raise exception 'Kërkohet administrator.';end if;
 if p_action='archived' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'alias',alias,'archived_at',archived_at,'reason',archive_reason) order by archived_at desc) from public.apc_members where archived_at is not null),'[]'::jsonb);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(hashtextextended(p_member::text,37018));
 select * into m from public.apc_members where id=p_member for update;
 if m.id is null then raise exception 'Lojtari nuk ekziston.';end if;
 if exists(select 1 from public.apc_staff where user_id=p_member) then raise exception 'Llogaritë e stafit nuk ndryshohen këtu.';end if;
 if p_action='detail' then return to_jsonb(m)-'doc_key';end if;
 reason:=trim(coalesce(p_data->>'reason',''));
 if length(reason) not between 5 and 500 then raise exception 'Shkruaj arsyen e ndryshimit (5–500 karaktere).';end if;
 perform pg_catalog.pg_advisory_xact_lock(hashtextextended(p_member::text,37018));
 if p_action='archive' then
  if m.archived_at is not null then return jsonb_build_object('ok',true);end if;
  if exists(select 1 from public.apc_entries where player_id=p_member and status in ('waiting','called','seated')) then raise exception 'Largoje fillimisht lojtarin nga radha ose tavolina.';end if;
  update public.apc_members set archived_at=clock_timestamp(),archived_by=actor,archive_reason=reason where id=p_member;
 elsif p_action='restore' then
  if m.archived_at is null then return jsonb_build_object('ok',true);end if;
  update public.apc_members set archived_at=null,archived_by=null,archive_reason=null where id=p_member;
 elsif p_action='edit' then
  if m.archived_at is not null then raise exception 'Rikthe fillimisht lojtarin.';end if;
  v_first:=trim(coalesce(p_data->>'first_name',''));v_last:=trim(coalesce(p_data->>'last_name',''));nickname:=trim(coalesce(p_data->>'alias',''));v_phone:=regexp_replace(coalesce(p_data->>'phone',''),'[[:space:]().-]','','g');email:=nullif(trim(p_data->>'contact_email'),'');birth:=nullif(p_data->>'dob','')::date;
  if length(v_first) not between 1 and 80 or length(v_last) not between 1 and 80 or length(nickname) not between 2 and 40 then raise exception 'Plotëso emrin, mbiemrin dhe pseudonimin.';end if;
  if m.phone is distinct from v_phone then raise exception 'Ndryshimi i telefonit kërkon verifikimin e numrit të ri me WhatsApp.';end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Telefoni duhet të ketë prefiks shteti, p.sh. +355.';end if;
  if email is not null and (length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Email i pavlefshëm.';end if;
  if birth is not null and (birth>current_date-interval '18 years' or birth<current_date-interval '120 years') then raise exception 'Datëlindje e pavlefshme për lojtar të rritur.';end if;
  if exists(select 1 from public.apc_members mp where mp.id<>p_member and (lower(mp.alias)=lower(nickname) or mp.phone=v_phone)) then raise exception 'Telefoni ose pseudonimi përdoret nga një tjetër lojtar.';end if;
  if m.full_name is distinct from v_first||' '||v_last then changed:=array_append(changed,'name');end if;
  if m.dob is distinct from birth then changed:=array_append(changed,'dob');end if;
  if m.phone is distinct from v_phone then changed:=array_append(changed,'phone');end if;
  if m.alias is distinct from nickname then changed:=array_append(changed,'alias');end if;
  if m.contact_email is distinct from email then changed:=array_append(changed,'contact_email');end if;
  update public.apc_members set first_name=v_first,last_name=v_last,full_name=v_first||' '||v_last,alias=nickname,phone=v_phone,contact_email=email,dob=birth,
   phone_verified=case when 'phone'=any(changed) then false else m.phone_verified end,
   verified=case when changed&&array['name','dob'] then false else m.verified end,
   verification_method=case when changed&&array['name','dob'] then null else m.verification_method end,
   verified_at=case when changed&&array['name','dob'] then null else m.verified_at end,
   verified_by=case when changed&&array['name','dob'] then null else m.verified_by end where id=p_member;
 else raise exception 'Veprim i panjohur.';end if;
 insert into public.apc_audit(actor,action,entity_id,details) values(actor,'admin_player_'||p_action,p_member::text,jsonb_build_object('reason',reason,'changed_fields',changed));
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function apc_private.apc_admin_player(text,uuid,jsonb) from public,anon;
grant execute on function apc_private.apc_admin_player(text,uuid,jsonb) to authenticated;
create function public.apc_admin_player(p_action text,p_member uuid default null,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_admin_player(p_action,p_member,p_data);$$;
revoke all on function public.apc_admin_player(text,uuid,jsonb) from public,anon;
grant execute on function public.apc_admin_player(text,uuid,jsonb) to authenticated;

create function apc_private.apc_entry_active_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(hashtextextended(new.player_id::text,37018));
 if new.status in ('waiting','called','seated') and exists(select 1 from public.apc_members where id=new.player_id and archived_at is not null) then raise exception 'Lojtari është hequr nga aplikacioni.';end if;return new;
end;$$;
revoke all on function apc_private.apc_entry_active_member() from public,anon,authenticated;
create trigger apc_entry_active_member before insert or update on public.apc_entries for each row execute function apc_private.apc_entry_active_member();

do $patch$ declare src text;patched text;f record;begin
 select pg_get_functiondef('apc_private.apc_snapshot(uuid)'::regprocedure) into src;
 patched:=replace(src,'where p.verified and p.ranking_consent','where p.archived_at is null and p.verified and p.ranking_consent');
 patched:=replace(patched,'from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id)', 'from public.apc_members p left join public.apc_gl_players g on g.gl_id=p.gl_id where p.archived_at is null)');
 if patched=src then raise exception 'Member snapshot patch missing';end if;execute patched;
 select pg_get_functiondef('apc_private.apc_staff_snapshot()'::regprocedure) into src;
 patched:=replace(src,'return apc_private.apc_portal_snapshot()||jsonb_build_object(', $p$return apc_private.apc_portal_snapshot()||jsonb_build_object('archived_count',case when staff.role='admin' then (select count(*) from public.apc_members where archived_at is not null) else 0 end)||jsonb_build_object($p$);
 if patched=src then raise exception 'Admin snapshot patch missing';end if;execute patched;
 select pg_get_functiondef('apc_private.apc_phone_login_action(text,jsonb)'::regprocedure) into src;
 patched:=replace(src,'m.phone=v_phone and m.phone_verified','m.phone=v_phone and m.archived_at is null and m.phone_verified');
 patched:=replace(patched,'m.phone=r.phone and m.phone_verified','m.phone=r.phone and m.archived_at is null and m.phone_verified');
 if patched=src then raise exception 'Phone login patch missing';end if;execute patched;
 -- Check every existing RPC call, including calls from previously issued player sessions.
 for f in select p.oid,p.prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang where n.nspname='public' and l.lanname='sql' and p.proname like 'apc_%' loop
  src:=pg_get_functiondef(f.oid);patched:=replace(src,f.prosrc,'select apc_private.apc_assert_active_actor(); '||f.prosrc);execute patched;
 end loop;
end;$patch$;
notify pgrst,'reload schema';
