-- Operational attendance and table opening hours are available to floor staff and admins.
do $patch$
declare src text; patched text;
begin
 src:=pg_get_functiondef('apc_private.apc_operations_report(date,date)'::regprocedure);
 patched:=replace(src,'and role=''admin'') then raise exception ''Raporti kërkon akses administratori.''','and role in (''floor'',''admin'')) then raise exception ''Raporti kërkon akses stafi.''');
 if patched=src then raise exception 'Missing report role guard';end if;
 src:=patched;
 patched:=replace(src,'select t.id,t.name,t.game,t.capacity,t.active,',$fields$select t.id,t.name,t.game,t.capacity,t.active,
   (select count(distinct c.player_id) from clipped c where c.table_id=t.id) as unique_players,
   coalesce((select sum(extract(epoch from(least(coalesce(w.closed_at,now_at),end_at)-greatest(w.opened_at,start_at))))/60 from public.apc_table_windows w where w.table_id=t.id and w.opened_at<end_at and coalesce(w.closed_at,now_at)>start_at),0) as open_minutes,$fields$);
 if patched=src then raise exception 'Missing table report fields';end if;
 src:=patched;
 patched:=replace(src,'''available_seat_minutes'',(select coalesce(sum(available_seat_minutes),0) from table_data)', '''table_open_minutes'',(select coalesce(sum(open_minutes),0) from table_data),''available_seat_minutes'',(select coalesce(sum(available_seat_minutes),0) from table_data)');
 if patched=src then raise exception 'Missing summary fields';end if;
 execute patched;
end;$patch$;
