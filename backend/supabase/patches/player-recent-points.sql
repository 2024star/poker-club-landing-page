-- Shared player points feed. Read-only, rolling 24 hours, independent of staff shifts.
-- Only authenticated, active phone-verified/identity-verified players may read it.
-- Exposes pseudonyms and point movements, never identity documents, contact details or balances.
create index if not exists apc_points_recent_time on public.apc_point_history (created_at desc,id desc);
create index if not exists apc_staff_points_recent_time on apc_private.apc_staff_point_adjustments (created_at desc,id desc);

create or replace function apc_private.apc_player_recent_points(p_cursor jsonb default null,p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 actor_value uuid:=auth.uid();stamp timestamptz:=clock_timestamp();as_of timestamptz:=stamp;
 cursor_time timestamptz;cursor_source text;cursor_id bigint;rows jsonb;last_row jsonb;next_cursor jsonb;
begin
 if actor_value is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
  raise exception 'Identifikohu si lojtar.';
 end if;
 if not exists(select 1 from public.apc_members where id=actor_value and archived_at is null and (phone_verified or verified))
    or exists(select 1 from public.apc_staff where user_id=actor_value) then
  raise exception 'Profili i lojtarit nuk është aktiv.';
 end if;
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'Kufiri i historikut është i pavlefshëm.';end if;
 if p_cursor is not null then
  begin
   if jsonb_typeof(p_cursor)<>'object' then raise exception 'Invalid cursor';end if;
   cursor_time:=(p_cursor->>'created_at')::timestamptz;cursor_source:=p_cursor->>'source';
   cursor_id:=(p_cursor->>'id')::bigint;as_of:=(p_cursor->>'as_of')::timestamptz;
   if cursor_time is null or cursor_source is null or cursor_source not in ('gl','staff')
      or cursor_id is null or cursor_id<1 or as_of is null or as_of>stamp or cursor_time>as_of
      or not isfinite(cursor_time) or not isfinite(as_of) then raise exception 'Invalid cursor';end if;
  exception when others then raise exception 'Pozicioni i historikut është i pavlefshëm.';end;
 end if;
 with events as (
  select h.id,'gl'::text as source,h.amount,h.created_at,m.alias,
         'Përditësim pikësh nga GL'::text as note,null::text as table_name
  from public.apc_point_history h join public.apc_members m on m.gl_id=h.gl_id
  where m.archived_at is null and m.ranking_consent and h.amount<>0
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id)
   and h.created_at>=stamp-interval '24 hours' and h.created_at<=as_of
  union all
  select a.id,'staff',a.delta::numeric,a.created_at,m.alias,
         case when a.delta>0 then 'Stafi shtoi pikë' else 'Stafi hoqi pikë' end,t.name
  from apc_private.apc_staff_point_adjustments a join public.apc_members m on m.id=a.player_id
  left join public.apc_tables t on t.id=a.table_id
  where m.archived_at is null and m.ranking_consent
   and not exists(select 1 from public.apc_staff s where s.user_id=m.id)
   and a.created_at>=stamp-interval '24 hours' and a.created_at<=as_of
 ), page as (
  select * from events where cursor_time is null or (created_at,source,id)<(cursor_time,cursor_source,cursor_id)
  order by created_at desc,source desc,id desc limit p_limit+1
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',source||':'||id::text,'cursor_id',id::text,'source',source,'alias',alias,
  'amount',amount,'note',note,'table_name',table_name,'created_at',created_at
 ) order by created_at desc,source desc,id desc),'[]'::jsonb) into rows from page;
 if jsonb_array_length(rows)>p_limit then
  rows:=rows-p_limit;last_row:=rows->(p_limit-1);
  next_cursor:=jsonb_build_object('as_of',as_of,'created_at',last_row->>'created_at','source',last_row->>'source','id',last_row->>'cursor_id');
 end if;
 return jsonb_build_object('items',rows,'next_cursor',next_cursor,'server_time',stamp,'from',stamp-interval '24 hours','until',as_of);
end;
$function$;
revoke all on function apc_private.apc_player_recent_points(jsonb,integer) from public,anon;
grant execute on function apc_private.apc_player_recent_points(jsonb,integer) to authenticated;

create or replace function public.apc_player_recent_points(p_cursor jsonb default null,p_limit integer default 30)
returns jsonb language sql security invoker set search_path='' as $function$
 select apc_private.apc_player_recent_points(p_cursor,p_limit);
$function$;
revoke all on function public.apc_player_recent_points(jsonb,integer) from public,anon;
grant execute on function public.apc_player_recent_points(jsonb,integer) to authenticated,service_role;
