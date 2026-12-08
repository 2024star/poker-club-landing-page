-- Staff access follows the server-owned role, independently of the player's hall policy.
create or replace function apc_private.apc_network_status() returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg apc_private.apc_hall_network; ip inet:=apc_private.apc_request_ip(); is_staff boolean;
begin
 if auth.uid() is null then raise exception 'Identifikohu me email dhe fjalëkalim.';end if;
 select exists(select 1 from public.apc_staff where user_id=auth.uid() and role in ('floor','admin')) into is_staff;
 select * into cfg from apc_private.apc_hall_network where id;
 return jsonb_build_object('configured',cfg.enabled and cfg.allowed_ip is not null,'restricted',cfg.enabled and not is_staff,'allowed',is_staff or not cfg.enabled or (ip is not null and ip=cfg.allowed_ip),'observedIP',host(ip),'staff_remote',is_staff,'notice',case when is_staff then 'Akses stafi nga çdo rrjet me internet.' when not cfg.enabled then 'Kontrolli i rrjetit po konfigurohet.' when ip=cfg.allowed_ip then 'Je në rrjetin e sallës APC.' else 'Lidhu me Wi-Fi të APC për të parë tavolinat, radhën dhe lojtarët.' end);
end;$$;
-- Documents still require an active staff role/shift and a single-use, short-lived ticket.
-- Network presence is no longer an authorization condition for staff.
create or replace function apc_private.apc_redeem_document_ticket(p_actor uuid,p_member uuid,p_ticket uuid) returns text language plpgsql security definer set search_path='' as $$
declare t apc_private.apc_document_tickets;k text;
begin
 if p_actor is null or not exists(select 1 from public.apc_staff where user_id=p_actor and role in ('floor','admin')) or not exists(select 1 from public.apc_shift_members sm join public.apc_shifts s on s.id=sm.shift_id where sm.user_id=p_actor and sm.left_at is null and s.closed_at is null) then raise exception 'Aksesi i stafit nuk është aktiv.';end if;
 delete from apc_private.apc_document_tickets where id=p_ticket and actor=p_actor and member=p_member and expires_at>clock_timestamp() returning * into t;
 if t.id is null then raise exception 'Aksesi i dokumentit ka skaduar. Hape përsëri nga aplikacioni.';end if;
 select doc_key into k from public.apc_members where id=p_member;
 return k;
end;$$;
