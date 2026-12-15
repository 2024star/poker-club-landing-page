-- Public homepage visibility probe: returns only a boolean, never hall IPs or player data.
-- Anonymous access is intentional so visitors do not need to sign in for this check.
create function public.apc_registration_network_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select coalesce((
  select cfg.enabled and cfg.allowed_ip is not null
    and apc_private.apc_request_ip() is not null
    and apc_private.apc_request_ip() = cfg.allowed_ip
  from apc_private.apc_hall_network cfg where cfg.id
 ), false);
$$;
revoke all on function public.apc_registration_network_allowed() from public, anon, authenticated;
grant execute on function public.apc_registration_network_allowed() to anon, authenticated;
comment on function public.apc_registration_network_allowed() is
 'Anonymous boolean visibility check for the homepage registration link; no staff override and no private data returned.';
