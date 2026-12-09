-- Deny the former self-registration RPC path without a verified onboarding decision.
create function apc_private.apc_registration_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not exists(select 1 from public.apc_staff where user_id=auth.uid() and role in ('admin','floor')) then
  raise exception 'Përfundo verifikimin e identitetit gjatë regjistrimit.';
 end if;
 return new;
end;$$;
revoke all on function apc_private.apc_registration_guard() from public,anon,authenticated;
create trigger apc_registration_verified_before_insert before insert on public.apc_members for each row execute function apc_private.apc_registration_guard();
