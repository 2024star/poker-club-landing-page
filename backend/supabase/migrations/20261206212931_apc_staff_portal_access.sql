-- The separate staff portal rejects ordinary player accounts before returning its snapshot.
create function apc_private.apc_staff_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.apc_staff where user_id=auth.uid() and role in ('admin','floor')) then raise exception 'Kjo llogari nuk ka akses stafi.'; end if;
 return apc_private.apc_portal_snapshot();
end;$$;
revoke all on function apc_private.apc_staff_snapshot() from public,anon;
grant execute on function apc_private.apc_staff_snapshot() to authenticated;
create function public.apc_staff_snapshot() returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_staff_snapshot();$$;
revoke all on function public.apc_staff_snapshot() from public,anon;
grant execute on function public.apc_staff_snapshot() to authenticated;
