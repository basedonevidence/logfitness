-- Kompas, deel 2: advies per onderdeel (dagboek, voeding, training) en eigen voedingsdoelen.
-- Section advice gets its own ledger action with a daily quota. A client with active Kompas may
-- append versions of their own nutrition targets; coach-owned fields (fase, doel, adherence and any
-- other key) must be carried over unchanged, so the coach keeps control of the coaching plan.

alter table public.ai_requests drop constraint ai_requests_action_check;
alter table public.ai_requests add constraint ai_requests_action_check check(action in ('meal','program','kompas_program','kompas_advice','kompas_section'));
create or replace function public.claim_ai_request(p_user_id uuid,p_request_id uuid,p_action text,p_fingerprint text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare existing public.ai_requests; since timestamptz=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 quota integer := case p_action when 'meal' then 20 when 'program' then 10 when 'kompas_program' then 5 when 'kompas_advice' then 10 when 'kompas_section' then 6 else 0 end;
begin
 perform pg_advisory_xact_lock(817324,2);
 if quota=0 then return jsonb_build_object('state','conflict'); end if;
 select * into existing from public.ai_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if existing.action<>p_action or existing.fingerprint<>p_fingerprint then return jsonb_build_object('state','conflict'); end if;
  if existing.status='pending' and existing.created_at < now()-interval '90 seconds' then
   update public.ai_requests set status='failed' where user_id=p_user_id and request_id=p_request_id;
   return jsonb_build_object('state','failed');
  end if;
  return jsonb_build_object('state',existing.status,'result',existing.result);
 end if;
 if (select count(*) from public.ai_requests where user_id=p_user_id and action=p_action and created_at>=since) >= quota
 or (select count(*) from public.ai_requests where created_at>=since)>=100 then return jsonb_build_object('state','limited'); end if;
 insert into public.ai_requests(user_id,request_id,action,fingerprint) values(p_user_id,p_request_id,p_action,p_fingerprint);
 delete from public.ai_requests where user_id=p_user_id and created_at<now()-interval '30 days';
 return jsonb_build_object('state','claimed');
end; $$;
revoke all on function public.claim_ai_request(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.claim_ai_request(uuid,uuid,text,text) to service_role;

-- Own nutrition targets: a Kompas client appends a version with new numbers only.
create function private.guard_kompas_targets() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor_role text; prev public.targets; key text; value jsonb; any_target boolean := false;
 numeric_keys text[] := array['target_kcal','target_eiwit_g','target_kh_g','target_vet_g','target_vezels_g','target_stappen','target_eiwit','target_kh','target_vet','target_vezels'];
 limits jsonb := '{"target_kcal":15000,"target_eiwit_g":1500,"target_kh_g":3000,"target_vet_g":1000,"target_vezels_g":300,"target_stappen":100000,"target_eiwit":1500,"target_kh":3000,"target_vet":1000,"target_vezels":300}'::jsonb;
begin
 if auth.uid() is null or new.user_id<>auth.uid() then return new; end if;
 select role into actor_role from public.profiles where id=auth.uid();
 if actor_role<>'client' then return new; end if;
 if not private.kompas_enabled(new.user_id) then raise exception using errcode='PT403',message='KOMPAS_REQUIRED'; end if;
 if jsonb_typeof(new.data)<>'object' or new.valid_from>current_date+1 then raise exception using errcode='PT400',message='VALIDATION'; end if;
 select * into prev from public.targets t where t.user_id=new.user_id order by t.valid_from desc,t.id desc limit 1;
 if found and new.valid_from<prev.valid_from then raise exception using errcode='PT400',message='VALIDATION'; end if;
 -- Everything except the numeric targets must equal the latest version (or be absent when there is none).
 if (new.data - numeric_keys - 'authored_by') is distinct from (coalesce(prev.data,'{}'::jsonb) - numeric_keys - 'authored_by') then
  raise exception using errcode='PT403',message='KOMPAS_TARGET_FIELDS';
 end if;
 for key,value in select * from jsonb_each(new.data) loop
  if key=any(numeric_keys) then
   if jsonb_typeof(value) not in ('null','number') then raise exception using errcode='PT400',message='VALIDATION'; end if;
   if jsonb_typeof(value)='number' then
    if (value#>>'{}')::numeric<0 or (value#>>'{}')::numeric>(limits->>key)::numeric then raise exception using errcode='PT400',message='VALIDATION'; end if;
    any_target := true;
   end if;
  end if;
 end loop;
 if not any_target then raise exception using errcode='PT400',message='VALIDATION'; end if;
 new.data := new.data||jsonb_build_object('authored_by','client');
 return new;
end;$$;
revoke all on function private.guard_kompas_targets() from public,anon,authenticated;
create trigger guard_kompas_targets before insert on public.targets for each row execute function private.guard_kompas_targets();
create policy targets_kompas_insert on public.targets for insert to authenticated
 with check(user_id=(select auth.uid()) and private.kompas_enabled(user_id));
