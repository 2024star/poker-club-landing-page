-- Regression test: all fixture inserts/configuration roll back, including on failure.
begin;
do $test$
declare
 viewer uuid;first_gl text;second_gl text;first_alias text;second_alias text;
 fixture_id bigint;clock_value timestamptz:=clock_timestamp();result jsonb;page jsonb;all_items jsonb:='[]'::jsonb;
 next_page jsonb;loops integer:=0;expected integer;seen integer;denied boolean;phone_viewer uuid;
begin
 select id,gl_id,alias into viewer,first_gl,first_alias from public.apc_members m
 where verified and archived_at is null and ranking_consent and gl_id is not null
  and not exists(select 1 from public.apc_staff s where s.user_id=m.id) order by created_at,id limit 1;
 select gl_id,alias into second_gl,second_alias from public.apc_members m
 where archived_at is null and ranking_consent and gl_id is not null and id<>viewer
  and not exists(select 1 from public.apc_staff s where s.user_id=m.id) order by created_at,id limit 1;
 if viewer is null or second_gl is null then raise exception 'Need two existing eligible players for rollback-only regression.';end if;
 select coalesce(max(id),0)+10000 into fixture_id from public.apc_point_history;
 insert into public.apc_point_history(id,gl_id,amount,note,batch_id,created_at) overriding system value values
  (fixture_id,first_gl,7,'PRIVATE-FIXTURE-NOTE','rollback-recent-points',clock_value-interval '1 minute'),
  (fixture_id+1,second_gl,-10,'PRIVATE-FIXTURE-NOTE','rollback-recent-points',clock_value-interval '1 minute'),
  (fixture_id+2,second_gl,25,'PRIVATE-FIXTURE-NOTE','rollback-recent-points',clock_value-interval '24 hours 1 minute'),
  (fixture_id+3,second_gl,3,'PRIVATE-FIXTURE-NOTE','rollback-recent-points',clock_value+interval '1 hour');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated','is_anonymous',false)::text,true);
 set local role authenticated;
 result:=public.apc_player_recent_points(null,100);
 reset role;
 if not exists(select 1 from jsonb_array_elements(result->'items') e where e->>'id'='gl:'||fixture_id and e->>'alias'=first_alias)
 or not exists(select 1 from jsonb_array_elements(result->'items') e where e->>'id'='gl:'||(fixture_id+1) and e->>'alias'=second_alias and (e->>'amount')::numeric=-10)
 then raise exception 'Cross-player history or signed delta missing.';end if;
 if exists(select 1 from jsonb_array_elements(result->'items') e where e->>'id' in ('gl:'||(fixture_id+2),'gl:'||(fixture_id+3)))
 then raise exception 'Out-of-window event leaked.';end if;
 if result::text like '%PRIVATE-FIXTURE-NOTE%' or exists(
  select 1 from jsonb_array_elements(result->'items') e cross join lateral jsonb_object_keys(e) k
  where k not in ('id','cursor_id','source','alias','amount','note','table_name','created_at')
 ) then raise exception 'Unexpected personal/internal fields leaked.';end if;
 select count(*) into expected from(
  select h.id from public.apc_point_history h join public.apc_members m on m.gl_id=h.gl_id
  where m.archived_at is null and m.ranking_consent and h.amount<>0
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id)
   and h.created_at>=(result->>'from')::timestamptz and h.created_at<=(result->>'until')::timestamptz
  union all
  select a.id from apc_private.apc_staff_point_adjustments a join public.apc_members m on m.id=a.player_id
  where m.archived_at is null and m.ranking_consent
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id)
   and a.created_at>=(result->>'from')::timestamptz and a.created_at<=(result->>'until')::timestamptz
 ) events;
 if jsonb_array_length(result->'items')<>least(expected,100) then raise exception 'Missing GL/staff events.';end if;
 loop
  set local role authenticated;
  page:=public.apc_player_recent_points(next_page,2);
  reset role;
  all_items:=all_items||(page->'items');next_page:=page->'next_cursor';loops:=loops+1;
  exit when next_page is null or next_page='null'::jsonb;
  if loops>100 then raise exception 'Pagination did not terminate.';end if;
 end loop;
 select count(distinct e->>'id') into seen from jsonb_array_elements(all_items)e;
 if seen<>jsonb_array_length(all_items) or seen<>expected then raise exception 'Pagination skipped or duplicated events.';end if;
 if has_function_privilege('anon','public.apc_player_recent_points(jsonb,integer)','execute')
 or has_function_privilege('anon','apc_private.apc_player_recent_points(jsonb,integer)','execute')
 then raise exception 'Anonymous RPC permission leaked.';end if;
 denied:=false;
 begin perform public.apc_player_recent_points(null,0);exception when others then denied:=sqlerrm='Kufiri i historikut është i pavlefshëm.';end;
 if not denied then raise exception 'Invalid limit accepted.';end if;
 denied:=false;
 begin perform public.apc_player_recent_points('{"created_at":"bad","source":"staff","id":"1","as_of":"bad"}'::jsonb,30);
 exception when others then denied:=sqlerrm='Pozicioni i historikut është i pavlefshëm.';end;
 if not denied then raise exception 'Invalid cursor accepted.';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated','is_anonymous',true)::text,true);
 denied:=false;
 begin perform public.apc_player_recent_points();exception when others then denied:=sqlerrm='Identifikohu si lojtar.';end;
 if not denied then raise exception 'Anonymous identity accepted.';end if;
 perform set_config('request.jwt.claims','{}',true);
 denied:=false;
 begin perform public.apc_player_recent_points();exception when others then denied:=sqlerrm='Identifikohu si lojtar.';end;
 if not denied then raise exception 'Missing identity accepted.';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
 denied:=false;
 begin perform public.apc_player_recent_points();exception when others then denied:=sqlerrm='Profili i lojtarit nuk është aktiv.';end;
 if not denied then raise exception 'Unknown player accepted.';end if;
 select id into phone_viewer from public.apc_members m where phone_verified and not verified and archived_at is null
  and not exists(select 1 from public.apc_staff s where s.user_id=m.id) limit 1;
 if phone_viewer is not null then
  perform set_config('request.jwt.claims',jsonb_build_object('sub',phone_viewer,'role','authenticated')::text,true);
  set local role authenticated;
  page:=public.apc_player_recent_points(null,1);
  reset role;
  if jsonb_typeof(page->'items')<>'array' then raise exception 'Registered player cannot see common feed.';end if;
 end if;
 if pg_get_functiondef('apc_private.apc_player_recent_points(jsonb,integer)'::regprocedure) like '%public.apc_shifts%'
 then raise exception 'Feed still depends on the active shift.';end if;
end;
$test$;
rollback;
