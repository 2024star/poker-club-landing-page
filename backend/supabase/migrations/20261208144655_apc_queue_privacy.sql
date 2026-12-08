-- Keep anonymous queue counts/order for players; only staff receive other players' identities.
do $patch$
declare src text; patched text;
begin
 src:=pg_get_functiondef('apc_private.apc_snapshot(uuid)'::regprocedure);
 patched:=replace(src,' return result;', $privacy$
 if r is null or r not in ('floor','admin') then
  result:=result||jsonb_build_object('queue',coalesce((
   select jsonb_agg(case when q->>'player_id'=p_actor::text then q
    else jsonb_build_object('table_id',q->'table_id','status',q->'status') end order by ord)
   from jsonb_array_elements(result->'queue') with ordinality as entries(q,ord)
  ),'[]'::jsonb));
 end if;
 return result;$privacy$);
 if patched=src then raise exception 'Missing snapshot return guard';end if;
 execute patched;
end;$patch$;
