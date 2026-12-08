-- Phone verification is deferred by operator request. Keep the proof flag truthful.
alter table public.apc_entries disable trigger apc_entries_verified_phone;
create or replace function apc_private.apc_phone_queue_reset() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.phone is distinct from old.phone then new.phone_verified:=false;end if;
 -- A phone-proof reset must not cancel a queue entry while phone verification is deferred.
 return new;
end;$$;
-- Do not reactivate previously cancelled entries or change any real verification flags.
