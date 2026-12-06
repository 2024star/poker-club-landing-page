-- Browser portal access: authenticated identity comes from Supabase JWT, never from browser-supplied actor IDs.
alter table public.apc_members add column phone_verified boolean not null default false;

create function apc_private.apc_portal_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); payload jsonb;
begin
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 payload:=apc_private.apc_snapshot(actor);
 return payload || jsonb_build_object('email',auth.jwt()->>'email','phone',coalesce(payload->'me'->>'phone',''),'network',jsonb_build_object('configured',false,'allowed',false),'server_time',clock_timestamp());
end;$$;
revoke all on function apc_private.apc_portal_snapshot() from public,anon;
grant execute on function apc_private.apc_portal_snapshot() to authenticated;

create function apc_private.apc_portal_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.apc_members; result jsonb; staff_role text;
begin
 if actor is null then raise exception 'Identifikohu me email dhe fjalëkalim.'; end if;
 select role into staff_role from public.apc_staff where user_id=actor;
 if p_action in ('join','reconfirm','document') then raise exception 'Ky veprim kërkon shërbimin e autorizuar të sallës.'; end if;
 if p_action='profile' then
  if coalesce(p_data->>'phone','') !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Vendos numër telefoni me prefiks shteti.'; end if;
  select * into existing from public.apc_members where id=actor for update;
  if existing.id is not null then
   if existing.verified then raise exception 'Për korrigjimin e profilit të verifikuar kontakto stafin.'; end if;
   if coalesce(length(trim(p_data->>'full_name')),0) not between 2 and 100 or coalesce(length(trim(p_data->>'alias')),0) not between 2 and 40 then raise exception 'Plotëso emrin dhe pseudonimin.'; end if;
   if (p_data->>'dob')::date is null or (p_data->>'dob')::date>current_date-interval '18 years' or (p_data->>'dob')::date<current_date-interval '110 years' then raise exception 'Datëlindje e pavlefshme.'; end if;
   update public.apc_members set full_name=trim(p_data->>'full_name'),alias=trim(p_data->>'alias'),phone=p_data->>'phone',phone_verified=false,dob=(p_data->>'dob')::date,doc_type=p_data->>'doc_type',ranking_consent=coalesce((p_data->>'ranking_consent')::boolean,false) where id=actor;
   insert into public.apc_audit(actor,action,entity_id) values(actor,'profile_updated',actor::text);
   return jsonb_build_object('ok',true);
  end if;
 elsif p_action not in ('consent','delete_request','leave','table','verify','link_gl','call','seat','finish','remove') then raise exception 'Veprim i panjohur.';
 end if;
 if p_action='verify' and coalesce((p_data->>'verified')::boolean,false) then
  if not exists(select 1 from public.apc_members m join storage.objects o on o.bucket_id='apc-identities' and o.name=m.doc_key where m.id=(p_data->>'member_id')::uuid) then raise exception 'Dokumenti nuk ekziston në ruajtjen private.'; end if;
 end if;
 result:=apc_private.apc_action(actor,p_action,p_data);
 return result;
end;$$;
revoke all on function apc_private.apc_portal_action(text,jsonb) from public,anon;
grant execute on function apc_private.apc_portal_action(text,jsonb) to authenticated;

-- Only staff administrators get document content through apc_document_key.
-- Phone is contact information and remains explicitly unverified until an OTP integration exists.
-- The private bucket has no browser write/read policy. Only the authenticated Edge Function accesses documents.

create function public.apc_portal_snapshot() returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_portal_snapshot();$$;
revoke all on function public.apc_portal_snapshot() from public,anon;
grant execute on function public.apc_portal_snapshot() to authenticated;
create function public.apc_portal_action(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select apc_private.apc_portal_action(p_action,p_data);$$;
revoke all on function public.apc_portal_action(text,jsonb) from public,anon;
grant execute on function public.apc_portal_action(text,jsonb) to authenticated;
