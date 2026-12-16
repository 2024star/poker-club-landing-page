-- Run against the applied v2 schema. All fixtures and draws are rolled back.
begin;

do $test$
declare actor uuid; before_count integer; before_balance integer; after_balance integer; r jsonb; replay jsonb; req uuid; i integer; bonus_hits integer:=0; first_id text; state_result jsonb; denied boolean:=false;
begin
 select m.id into actor from public.apc_members m where m.verified and m.archived_at is null
 and not exists(select 1 from public.apc_staff f where f.user_id=m.id)
 and not exists(select 1 from apc_private.apc_merkur_spins s where s.player_id=m.id and s.local_day=(clock_timestamp() at time zone 'Europe/Tirane')::date)
 limit 1;
 if actor is null then raise exception 'No unused eligible test actor';end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 req:=gen_random_uuid();
 r:=public.apc_merkur_player_v2('spin',req);
 if r->>'already_spun'<>'false' or r->'today'->>'is_bonus'<>'false' or r->'today'->>'spin_number'<>'1' then raise exception 'Daily spin failed: %',r;end if;
 first_id:=r->'today'->>'id';
 before_balance:=(r->>'bonus_spins_remaining')::int;
 replay:=public.apc_merkur_player_v2('spin',req);
 if replay->>'duplicate_request'<>'true' or replay->'today'->>'id'<>first_id or (replay->>'bonus_spins_remaining')::int<>before_balance then raise exception 'Idempotency failed';end if;
 replay:=public.apc_merkur_player('spin');
 if replay->>'already_spun'<>'true' or (public.apc_merkur_player_v2('state',null)->>'bonus_spins_remaining')::int<>before_balance then raise exception 'Legacy call consumed credit';end if;
 -- Temporary grants of credits exist only in this rolled-back test transaction.
 insert into apc_private.apc_merkur_spins(player_id,local_day,spun_at,won,badge_title,badge_symbol,free_spins_awarded)
 select actor,date '1900-01-01'+d,timestamptz '1900-01-01 00:00:00+00'+d*interval '1 day',false,'2 rrotullime falas','sparkles',2 from generate_series(1,100) d;
 r:=public.apc_merkur_player_v2('state',null);
 if (r->>'bonus_spins_remaining')::int<>before_balance+200 then raise exception 'Persistent credits lost';end if;
 for i in 1..100 loop
  before_balance:=(r->>'bonus_spins_remaining')::int;
  req:=gen_random_uuid();r:=public.apc_merkur_player_v2('spin',req);
  if r->'today'->>'is_bonus'<>'true' then raise exception 'Extra spin was not bonus';end if;
  if (r->>'bonus_spins_remaining')::int<>before_balance-1+(r->'today'->>'free_spins_awarded')::int then raise exception 'Incorrect credit accounting';end if;
  if (r->'today'->>'free_spins_awarded')::int=2 then
   bonus_hits:=bonus_hits+1;
   if r->'today'->>'outcome'<>'free_spins' or r->'today'->>'won'<>'false' then raise exception 'Bonus treated as redeemable badge';end if;
  end if;
  replay:=public.apc_merkur_player_v2('spin',req);
  if replay->'today'->>'id'<>r->'today'->>'id' or replay->>'bonus_spins_remaining'<>r->>'bonus_spins_remaining' then raise exception 'Bonus replay double spent';end if;
 end loop;
 if bonus_hits=0 then raise exception 'No random bonus in 100 draws';end if;
 state_result:=public.apc_merkur_player_v2('state',null);
 if state_result->>'bonus_spins_remaining'<>r->>'bonus_spins_remaining' then raise exception 'Refresh lost balance';end if;
 -- Exhaust credits in this isolated transaction and ensure a new request is blocked.
 update apc_private.apc_merkur_spins set free_spins_awarded=0 where player_id=actor;
 -- Restore zero balance using temporary credit rows matching consumed bonus spins.
 select count(*) into before_count from apc_private.apc_merkur_spins where player_id=actor and is_bonus;
 update apc_private.apc_merkur_spins set free_spins_awarded=2 where id in (select id from apc_private.apc_merkur_spins where player_id=actor and not won order by local_day limit before_count/2);
 r:=public.apc_merkur_player_v2('state',null);
 if (r->>'bonus_spins_remaining')::int<>0 then raise exception 'Test zero balance invalid';end if;
 select count(*) into before_count from apc_private.apc_merkur_spins where player_id=actor;
 r:=public.apc_merkur_player_v2('spin',gen_random_uuid());
 if r->>'can_spin'<>'false' or r->>'already_spun'<>'true' or (select count(*) from apc_private.apc_merkur_spins where player_id=actor)<>before_count then raise exception 'Overspending allowed';end if;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
 begin perform public.apc_merkur_player_v2('state',null);exception when others then denied:=true;end;
 if not denied then raise exception 'Anonymous access allowed';end if;
end;$test$;
select 'passed: daily, bonus, persistence, replay, zero balance and anonymous denial' as result;


do $quota$
declare actor uuid; admin_actor uuid; badge uuid; period_id uuid; slot_id uuid; r jsonb; i integer; hits integer:=0; credit_count integer;
begin
 select player_id into actor from apc_private.apc_merkur_spins where local_day=date '1900-01-02' limit 1;
 select user_id into admin_actor from public.apc_staff where role='admin' limit 1;
 select id into badge from apc_private.apc_merkur_badges where enabled limit 1;
 if actor is null or admin_actor is null or badge is null then raise exception 'Test fixture unavailable';end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 insert into apc_private.apc_merkur_spins(player_id,local_day,spun_at,won,free_spins_awarded)
 select actor,date '1901-01-01'+d,timestamptz '1901-01-01 00:00:00+00'+d*interval '1 day',false,2 from generate_series(1,100) d;
 insert into apc_private.apc_merkur_periods(title,mode,starts_at,ends_at,winner_count,created_by)
 values('Rollback random quota test','random',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '10 minutes',1,admin_actor) returning id into period_id;
 insert into apc_private.apc_merkur_slots(period_id,badge_id,badge_title,badge_symbol,available_at)
 values(period_id,badge,'Test badge','star',clock_timestamp()-interval '1 minute') returning id into slot_id;
 for i in 1..100 loop
  r:=public.apc_merkur_player_v2('spin',gen_random_uuid());
  if (r->'today'->>'won')::boolean then hits:=hits+1;end if;
 end loop;
 if hits<>1 or (select count(*) from apc_private.apc_merkur_slots where id=slot_id and claimed_player_id=actor)<>1 then raise exception 'Prize quota not respected: %',hits;end if;
 update apc_private.apc_merkur_periods set status='cancelled' where id=period_id;
 insert into apc_private.apc_merkur_periods(title,mode,starts_at,ends_at,winner_count,created_by)
 values('Rollback manual quota test','manual',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '10 minutes',1,admin_actor) returning id into period_id;
 insert into apc_private.apc_merkur_slots(period_id,badge_id,badge_title,badge_symbol,available_at,target_player_id)
 values(period_id,badge,'Manual test badge','star',clock_timestamp()-interval '1 minute',actor);
 r:=public.apc_merkur_player_v2('spin',gen_random_uuid());
 if r->'today'->>'won'<>'true' or r->'today'->>'title'<>'Manual test badge' then raise exception 'Existing manual assignment broken';end if;
 r:=public.apc_merkur_player_v2('spin',gen_random_uuid());
 if r->'today'->>'won'<>'false' then raise exception 'Manual prize awarded twice';end if;
end;$quota$;
select 'passed: random draw, prize quota, manual assignment and one prize per period' as result;

rollback;

