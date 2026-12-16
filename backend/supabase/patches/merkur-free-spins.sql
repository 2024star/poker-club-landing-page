-- One daily spin plus persistent earned credits. Existing results stay unchanged.
alter table apc_private.apc_merkur_spins
 add column spin_number integer not null default 1 check (spin_number > 0),
 add column is_bonus boolean not null default false,
 add column free_spins_awarded smallint not null default 0 check (free_spins_awarded in (0,2)),
 add column request_id uuid;
alter table apc_private.apc_merkur_spins drop constraint apc_merkur_spins_player_id_local_day_key;
alter table apc_private.apc_merkur_spins add constraint apc_merkur_spin_sequence unique(player_id,local_day,spin_number);
alter table apc_private.apc_merkur_spins add constraint apc_merkur_bonus_outcome check (free_spins_awarded=0 or (not won and badge_id is null));
create unique index apc_merkur_daily_spin on apc_private.apc_merkur_spins(player_id,local_day) where not is_bonus;
create unique index apc_merkur_spin_request on apc_private.apc_merkur_spins(player_id,request_id) where request_id is not null;

-- Rejection sampling avoids modulo bias; UUID entropy is generated on the server.
create function apc_private.apc_merkur_random_index(p_count integer) returns integer
language plpgsql volatile set search_path='' as $$
declare sample_value bigint; bound_value bigint;
begin
 if p_count is null or p_count<1 or p_count>1000 then raise exception 'Invalid draw size'; end if;
 bound_value:=4294967296-(4294967296 % p_count);
 loop
  sample_value:=(('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint);
  exit when sample_value<bound_value;
 end loop;
 return (sample_value % p_count)::integer;
end;$$;
revoke all on function apc_private.apc_merkur_random_index(integer) from public,anon,authenticated;

create function apc_private.apc_merkur_spin_json(s apc_private.apc_merkur_spins,stamp timestamptz) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'day',s.local_day,'badge_id',s.badge_id,'title',s.badge_title,'symbol',s.badge_symbol,
 'spun_at',s.spun_at,'won',s.won,'selection',s.selection,'free_spins_awarded',s.free_spins_awarded,'is_bonus',s.is_bonus,'spin_number',s.spin_number,'request_id',s.request_id,
 'outcome',case when s.free_spins_awarded=2 then 'free_spins' when s.won then 'badge' else 'none' end,
 'expires_at',case when s.won then s.spun_at+interval '36 hours' end,'redeemed_at',s.redeemed_at,
 'status',case when s.free_spins_awarded=2 then 'credited' when not s.won then 'none' when s.redeemed_at is not null then 'used' when s.spun_at+interval '36 hours'<=stamp then 'expired' else 'available' end);
$$;
revoke all on function apc_private.apc_merkur_spin_json(apc_private.apc_merkur_spins,timestamptz) from public,anon,authenticated;

create function apc_private.apc_merkur_player_v2(p_action text default 'state',p_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); stamp timestamptz; day_value date; verified_value boolean;
 period_value apc_private.apc_merkur_periods; slot_value apc_private.apc_merkur_slots; result_spin apc_private.apc_merkur_spins;
 badges jsonb; history_value jsonb; today jsonb; next_value timestamptz;
 daily_used boolean; balance_value integer; day_count integer; remaining_value integer:=0;
 existing boolean:=false; duplicate_value boolean:=false; reason_value text;
 chosen_id text; chosen_index integer; draw_size integer; awarded_value smallint:=0; bonus_value boolean:=false;
begin
 if actor is null or not exists(select 1 from public.apc_members where id=actor and (phone_verified or verified) and archived_at is null)
 or exists(select 1 from public.apc_staff where user_id=actor) then raise exception 'Identifikohu si lojtar për të rrotulluar Merkurin.'; end if;
 if p_action not in ('state','spin') then raise exception 'Veprim i panjohur.'; end if;
 if p_action='spin' then perform pg_advisory_xact_lock(hashtextextended(actor::text,77513)); end if;
 select verified into verified_value from public.apc_members where id=actor;
 stamp:=clock_timestamp(); day_value:=(stamp at time zone 'Europe/Tirane')::date;
 if p_action='spin' then
  select * into period_value from apc_private.apc_merkur_periods where status='active' and starts_at<=stamp and ends_at>stamp order by starts_at desc limit 1 for update;
 else
  select * into period_value from apc_private.apc_merkur_periods where status='active' and starts_at<=stamp and ends_at>stamp order by starts_at desc limit 1;
 end if;
 stamp:=clock_timestamp(); day_value:=(stamp at time zone 'Europe/Tirane')::date;
 if period_value.ends_at<=stamp then period_value:=null; end if;
 select exists(select 1 from apc_private.apc_merkur_spins where player_id=actor and local_day=day_value and not is_bonus),
 coalesce((select sum(free_spins_awarded)-count(*) filter(where is_bonus) from apc_private.apc_merkur_spins where player_id=actor),0),
 (select count(*) from apc_private.apc_merkur_spins where player_id=actor and local_day=day_value)
 into daily_used,balance_value,day_count;
 select * into result_spin from apc_private.apc_merkur_spins where player_id=actor and local_day=day_value order by spin_number desc limit 1;
 if p_action='spin' and p_request_id is not null then
  select * into result_spin from apc_private.apc_merkur_spins where player_id=actor and request_id=p_request_id;
  duplicate_value:=found;
  if not duplicate_value then select * into result_spin from apc_private.apc_merkur_spins where player_id=actor and local_day=day_value order by spin_number desc limit 1; end if;
 end if;
 -- Legacy clients can use their daily spin but cannot accidentally consume credits.
 existing:=p_action='spin' and (duplicate_value or (daily_used and (balance_value<=0 or p_request_id is null)));
 select coalesce(jsonb_agg(jsonb_build_object('id',b.badge_id,'title',b.badge_title,'symbol',b.badge_symbol) order by b.badge_title,b.badge_id),'[]'::jsonb) into badges
 from (select distinct on (choices.badge_id) choices.badge_id,choices.badge_title,choices.badge_symbol from (
  select s.badge_id,s.badge_title,s.badge_symbol,0 as priority from apc_private.apc_merkur_slots s where s.period_id=period_value.id
  union all select b.id,b.title,b.symbol,1 from apc_private.apc_merkur_badges b where b.enabled
  union all select s.badge_id,s.badge_title,s.badge_symbol,2 from apc_private.apc_merkur_spins s where s.player_id=actor and s.local_day=day_value and s.won
 ) choices order by choices.badge_id,choices.priority,choices.badge_title) b;
 badges:=badges||jsonb_build_array(jsonb_build_object('id','none','title','Herën tjetër','symbol','sparkles','is_empty',true),jsonb_build_object('id','free_spins','title','2 rrotullime falas','symbol','sparkles','free_spins',2));
 -- At most a 25% bonus chance, including when all prize badges are disabled.
 draw_size:=greatest(jsonb_array_length(badges),4);
 if p_action='spin' and not existing then
  chosen_index:=apc_private.apc_merkur_random_index(draw_size);
  chosen_id:=badges->chosen_index->>'id';
  if coalesce(verified_value,false) and not exists(select 1 from apc_private.apc_merkur_slots where period_id=period_value.id and claimed_player_id=actor) then
   select * into slot_value from apc_private.apc_merkur_slots
   where period_id=period_value.id and claimed_player_id is null and available_at<=stamp
   and ((period_value.mode='manual' and target_player_id=actor)
    or (period_value.mode='random' and target_player_id is null and badge_id::text=chosen_id))
   order by available_at,id limit 1 for update;
  end if;
  if slot_value.id is null and chosen_id='free_spins' then awarded_value:=2; end if;
  bonus_value:=daily_used;
  insert into apc_private.apc_merkur_spins(player_id,local_day,badge_id,badge_title,badge_symbol,spun_at,period_id,slot_id,won,selection,spin_number,is_bonus,free_spins_awarded,request_id)
  values(actor,day_value,slot_value.badge_id,
   case when slot_value.id is not null then slot_value.badge_title when awarded_value=2 then '2 rrotullime falas' else 'Herën tjetër' end,
   coalesce(slot_value.badge_symbol,'sparkles'),stamp,period_value.id,slot_value.id,slot_value.id is not null,coalesce(period_value.mode,'random'),day_count+1,bonus_value,awarded_value,p_request_id)
  returning * into result_spin;
  if slot_value.id is not null then
   update apc_private.apc_merkur_slots set claimed_player_id=actor,claimed_spin_id=result_spin.id,claimed_at=stamp,updated_at=stamp where id=slot_value.id;
  end if;
  balance_value:=balance_value+awarded_value-case when bonus_value then 1 else 0 end;
  daily_used:=true;
 end if;
 if result_spin.id is not null then today:=apc_private.apc_merkur_spin_json(result_spin,stamp); end if;
 if daily_used and balance_value<=0 then reason_value:='Rrotullimet e disponueshme i ke kryer.'; end if;
 next_value:=((day_value+1)::timestamp at time zone 'Europe/Tirane');
 if period_value.id is not null then
  select count(*) into remaining_value from apc_private.apc_merkur_slots where period_id=period_value.id and claimed_player_id is null;
  next_value:=least(next_value,period_value.ends_at);
 else select least(next_value,min(starts_at)) into next_value from apc_private.apc_merkur_periods where status='active' and starts_at>stamp; end if;
 select least(next_value,min(s.spun_at+interval '36 hours')) into next_value from apc_private.apc_merkur_spins s where s.player_id=actor and s.won and s.redeemed_at is null and s.spun_at+interval '36 hours'>stamp;
 select coalesce(jsonb_agg(h.value order by h.spun_at desc,h.spin_number desc),'[]'::jsonb) into history_value from (
  select apc_private.apc_merkur_spin_json(s,stamp) as value,s.spun_at,s.spin_number from apc_private.apc_merkur_spins s
  where s.player_id=actor and (not s.won or s.redeemed_at is not null or s.spun_at+interval '36 hours'>stamp) order by s.spun_at desc,s.spin_number desc limit 20) h;
 return jsonb_build_object('day',day_value,'timezone','Europe/Tirane','server_time',stamp,'next_spin_at',((day_value+1)::timestamp at time zone 'Europe/Tirane'),'next_refresh_at',next_value,
 'badges',badges,'today',today,'history',history_value,'already_spun',existing,'duplicate_request',duplicate_value,'verified',verified_value,
 'can_spin',not daily_used or balance_value>0,'daily_spin_available',not daily_used,'bonus_spins_remaining',balance_value,'spins_remaining',balance_value+case when daily_used then 0 else 1 end,'free_spin_chance',1.0/draw_size,'reason',reason_value,
 'period',case when period_value.id is not null then jsonb_build_object('id',period_value.id,'title',period_value.title,'mode',period_value.mode,'starts_at',period_value.starts_at,'ends_at',period_value.ends_at,'winner_count',period_value.winner_count,'remaining',remaining_value) end);
end;$$;
revoke all on function apc_private.apc_merkur_player_v2(text,uuid) from public,anon,authenticated;
grant execute on function apc_private.apc_merkur_player_v2(text,uuid) to authenticated,service_role;

create function public.apc_merkur_player_v2(p_action text default 'state',p_request_id uuid default null) returns jsonb
language sql set search_path='' as $$select apc_private.apc_merkur_player_v2(p_action,p_request_id);$$;
revoke all on function public.apc_merkur_player_v2(text,uuid) from public,anon,authenticated;
grant execute on function public.apc_merkur_player_v2(text,uuid) to authenticated,service_role;

create or replace function apc_private.apc_merkur_spin_audit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.apc_audit(actor,action,entity_id,details) values(new.player_id,'merkur_spin',new.player_id::text,
  jsonb_build_object('spin_id',new.id,'won',new.won,'badge_title',new.badge_title,'free_spins_awarded',new.free_spins_awarded,'is_bonus',new.is_bonus,'spin_number',new.spin_number));
 return new;
end;$$;
