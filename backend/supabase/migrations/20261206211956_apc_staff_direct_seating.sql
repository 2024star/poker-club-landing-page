-- One atomic staff action moves a present player from waiting/called to seated.
create function apc_private.apc_staff_seat(p_entry_id uuid,p_present boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_table_id uuid; t public.apc_tables; e public.apc_entries; occupied integer;
begin
 if actor is null or not exists(select 1 from public.apc_staff where user_id=actor and role in ('admin','floor')) then raise exception 'Ky veprim kërkon akses stafi.'; end if;
 if p_present is not true then raise exception 'Konfirmo që lojtari ndodhet fizikisht në sallë.'; end if;
 select table_id into v_table_id from public.apc_entries where id=p_entry_id;
 select * into t from public.apc_tables where id=v_table_id for update;
 if t.id is null or not t.active then raise exception 'Tavolina nuk është aktive.'; end if;
 select * into e from public.apc_entries where id=p_entry_id for update;
 if e.id is null or e.status not in ('waiting','called') then raise exception 'Lojtari nuk është më në radhë. Rifresko listën.'; end if;
 if e.status='called' and (e.expires_at is null or e.expires_at<=clock_timestamp()) then raise exception 'Thirrja ka skaduar. Rifresko listën.'; end if;
 if not exists(select 1 from public.apc_members where id=e.player_id and verified) then raise exception 'Profili nuk është i verifikuar.'; end if;
 if e.status='waiting' and e.id<>(select id from public.apc_entries where table_id=t.id and status='waiting' order by created_at,id limit 1) then raise exception 'Ka një lojtar përpara në radhë.'; end if;
 -- Count occupied and still reserved seats, excluding this player's own reservation.
 select count(*) into occupied from public.apc_entries where table_id=t.id and id<>e.id and (status='seated' or (status='called' and expires_at>clock_timestamp()));
 if occupied>=t.capacity then raise exception 'Tavolina është plot ose vendet janë të rezervuara.'; end if;
 update public.apc_entries set status='seated',confirmed_at=clock_timestamp(),seated_at=clock_timestamp(),seated_by=actor,expires_at=null where id=e.id;
 insert into public.apc_audit(actor,action,entity_id) values(actor,'staff_seated_player',e.id::text);
 return jsonb_build_object('ok',true,'entry_id',e.id);
end;$$;
revoke all on function apc_private.apc_staff_seat(uuid,boolean) from public,anon;
grant execute on function apc_private.apc_staff_seat(uuid,boolean) to authenticated;
create function public.apc_staff_seat(p_entry_id uuid,p_present boolean) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_seat(p_entry_id,p_present);$$;
revoke all on function public.apc_staff_seat(uuid,boolean) from public,anon;
grant execute on function public.apc_staff_seat(uuid,boolean) to authenticated;
