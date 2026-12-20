-- Current-month scorecard counts only positive point additions, never redemptions or old balances.
-- December 2026 includes a reconciled GL monthly snapshot of positive additions.
-- From January 2027 onward only app staff adjustments participate. Lifetime balances remain unchanged.
create table if not exists apc_private.apc_scorecard_gl_month_points (
 month_start date not null check(month_start=date '2026-12-01'),
 gl_id text not null,
 points numeric(18,2) not null,
 earned_points numeric(18,2) check(earned_points>=0),
 source_through date not null check(source_through>=date '2026-12-01' and source_through<date '2027-01-01'),
 source_version timestamptz not null,
 loaded_at timestamptz not null default now(),
 primary key(month_start,gl_id)
);
-- Existing installations must backfill earned_points from the same reconciled transactions.
-- Insert the private backfill here before running the completeness guard below.
alter table apc_private.apc_scorecard_gl_month_points add column if not exists earned_points numeric(18,2) check(earned_points>=0);
do $guard$ begin
 if exists(select 1 from apc_private.apc_scorecard_gl_month_points where earned_points is null) then
  raise exception 'Reconcile positive GL monthly additions before activating the scorecard';
 end if;
end $guard$;
alter table apc_private.apc_scorecard_gl_month_points alter column earned_points set not null;
alter table apc_private.apc_scorecard_gl_month_points enable row level security;
revoke all on apc_private.apc_scorecard_gl_month_points from public,anon,authenticated;

-- User-confirmed December totals are anchored once; subsequent positive app entries add to them.
-- Store source references and request keys privately. Keep every correction as an audit event.
create table if not exists apc_private.apc_scorecard_month_baselines (
 id bigint generated always as identity primary key,
 month_start date not null check(month_start=date '2026-12-01'),
 gl_id text not null,
 player_id uuid,
 points numeric(18,2) not null check(points>=0),
 personal_points numeric(18,2) check(personal_points>=0),
 personal_previous numeric(18,2),
 month_previous numeric(18,2),
 app_after_id bigint not null check(app_after_id>=0),
 effective_at timestamptz not null,
 source_ref text not null,
 request_key text not null unique,
 reason text not null,
 created_at timestamptz not null default clock_timestamp(),
 check(effective_at>=month_start::timestamp at time zone 'Europe/Tirane'
  and effective_at<(month_start+interval '1 month')::timestamp at time zone 'Europe/Tirane')
);
create index if not exists apc_scorecard_month_baselines_lookup
 on apc_private.apc_scorecard_month_baselines(month_start,gl_id,effective_at desc,id desc);
alter table apc_private.apc_scorecard_month_baselines enable row level security;
revoke all on apc_private.apc_scorecard_month_baselines from public,anon,authenticated;
revoke all on sequence apc_private.apc_scorecard_month_baselines_id_seq from public,anon,authenticated;

create or replace function apc_private.apc_month_scorecard(p_player uuid)
returns jsonb language sql security invoker set search_path='' as $function$
 with period as materialized (
  select statement_timestamp() as stamp,date_trunc('month',statement_timestamp() at time zone 'Europe/Tirane')::date as month
 ), bounds as (
  select *,month::timestamp at time zone 'Europe/Tirane' as starts_at,
   (month+interval '1 month')::timestamp at time zone 'Europe/Tirane' as ends_at from period
 ), baselines as (
  select distinct on(coalesce(o.player_id::text,'gl:'||o.gl_id)) o.*
  from apc_private.apc_scorecard_month_baselines o cross join bounds b
  where o.month_start=b.month and o.effective_at<=b.stamp
  order by coalesce(o.player_id::text,'gl:'||o.gl_id),o.effective_at desc,o.id desc
 ), app_totals as (
  select a.player_id,sum(a.delta)::numeric as points,max(a.created_at) as as_of
  from apc_private.apc_staff_point_adjustments a cross join bounds b
  join public.apc_members m on m.id=a.player_id
  left join baselines o on o.player_id=m.id or (o.player_id is null and o.gl_id=m.gl_id)
  where (o.id is null or a.id>o.app_after_id) and a.delta>0 and a.created_at>=b.starts_at and a.created_at<b.ends_at and a.created_at<=b.stamp group by a.player_id
 ), gl_points as (
  select g.* from apc_private.apc_scorecard_gl_month_points g cross join bounds b
  where b.month=date '2026-12-01' and g.month_start=b.month
 ), totals as (
  select m.id,m.alias,m.verified,m.ranking_consent,m.archived_at,
   coalesce(o.points,g.earned_points,0)+coalesce(a.points,0) as points
  from public.apc_members m left join app_totals a on a.player_id=m.id left join gl_points g on g.gl_id=m.gl_id
  left join baselines o on o.player_id=m.id or (o.player_id is null and o.gl_id=m.gl_id)
 ), ranked as (
  select t.id,t.alias,t.points as score,row_number() over(order by t.points desc,t.alias,t.id) as rank
  from totals t where t.verified and t.ranking_consent and t.archived_at is null and t.points>=0
   and not exists(select 1 from public.apc_staff s where s.user_id=t.id)
 ), own_history as (
  select 'app:'||a.id::text as id,a.delta::numeric as amount,
   'Stafi shtoi pikë'::text as note,a.created_at
  from apc_private.apc_staff_point_adjustments a cross join bounds b
  where a.player_id=p_player and a.delta>0
   and a.created_at>=b.starts_at and a.created_at<b.ends_at and a.created_at<=b.stamp
  union all
  select 'gl-month:'||g.month_start::text,g.earned_points,'Pikët e shtuara nga GL (deri më '||to_char(g.source_through,'DD/MM/YYYY')||')',g.source_version
  from gl_points g join public.apc_members m on m.gl_id=g.gl_id where m.id=p_player and g.earned_points>0

 ), recent as (
  select * from own_history order by created_at desc,id desc limit 50
 )
 select jsonb_build_object(
  'month_start',b.month,'month_end',(b.month+interval '1 month')::date,'from',b.starts_at,'as_of',b.stamp,'timezone','Europe/Tirane',
  'calculation','positive_additions','basis',case when b.month=date '2026-12-01' then 'gl_plus_app' else 'app_only' end,
  'gl_through',(select max(source_through) from gl_points),
  'balance',(select points from totals where id=p_player),
  'rank',(select rank from ranked where id=p_player),
  'board',coalesce((select jsonb_agg(to_jsonb(r) order by r.rank) from ranked r),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc) from recent h),'[]'::jsonb)
 ) from bounds b;
$function$;
revoke all on function apc_private.apc_month_scorecard(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION apc_private.apc_portal_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); payload jsonb;
begin
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 payload:=apc_private.apc_snapshot(actor);
 -- The monthly scorecard belongs to this authenticated player only.
 if (payload->>'role') is null and exists(select 1 from public.apc_members where id=actor and verified and archived_at is null) then
  payload:=payload||jsonb_build_object('scorecard',apc_private.apc_month_scorecard(actor));
 else payload:=payload||jsonb_build_object('scorecard',null);end if;
 return payload || jsonb_build_object('email',auth.jwt()->>'email','phone',coalesce(payload->'me'->>'phone',''),'server_time',clock_timestamp());
end;$function$
