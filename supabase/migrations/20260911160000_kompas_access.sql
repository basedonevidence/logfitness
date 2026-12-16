-- Kompas: self-service programs and AI advice for entitled clients.
-- Coaching type (mode) and actual access right (grant) stay separate. Mode changes only
-- through an idempotent, audited RPC by the assigned coach or an admin. A client may append
-- versions of programs that started as Kompas programs; coach programs stay coach-owned.

create table public.kompas_access(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 mode text not null default 'begeleiding' check(mode in ('begeleiding','kompas')),
 grant_status text not null default 'none' check(grant_status in ('none','active','cancelled')),
 grant_source text not null default 'manual' check(grant_source in ('manual','skool')),
 current_period_end timestamptz,
 changed_by uuid references public.profiles(id) on delete set null,
 changed_at timestamptz not null default now(),
 version bigint not null default 1 check(version>0)
);
alter table public.kompas_access enable row level security;
create policy kompas_access_read on public.kompas_access for select to authenticated
 using(user_id=(select auth.uid()) or private.can_manage(user_id));
revoke all on public.kompas_access from public,anon,authenticated;
grant select on public.kompas_access to authenticated;
grant select,insert,update,delete on public.kompas_access to service_role;

create table private.kompas_operations(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null,
 request_id uuid not null,
 target_id uuid not null,
 action text not null check(action in ('enable','disable')),
 request_payload jsonb not null,
 before_state jsonb not null,
 after_state jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 unique(actor_id,request_id)
);
alter table private.kompas_operations enable row level security;
revoke all on private.kompas_operations from public,anon,authenticated;

-- Access is true only for Kompas mode plus an effective grant. Missing data never grants access.
create function private.kompas_enabled(owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.kompas_access a where a.user_id=owner and a.mode='kompas'
  and (a.grant_status='active' or (a.grant_status='cancelled' and a.current_period_end is not null and a.current_period_end>now())));
$$;
revoke all on function private.kompas_enabled(uuid) from public,anon,authenticated;
grant execute on function private.kompas_enabled(uuid) to authenticated,service_role;

create function private.kompas_state_json(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'user_id',target,
  'mode',coalesce(a.mode,'begeleiding'),
  'grant_status',coalesce(a.grant_status,'none'),
  'grant_source',coalesce(a.grant_source,'manual'),
  'current_period_end',a.current_period_end,
  'changed_by',a.changed_by,
  'changed_at',a.changed_at,
  'version',coalesce(a.version,1),
  'enabled',private.kompas_enabled(target))
 from (select 1) x left join public.kompas_access a on a.user_id=target;
$$;
revoke all on function private.kompas_state_json(uuid) from public,anon,authenticated;

-- Self, assigned coach, admin or the server may read the current state.
create function public.kompas_access_state(p_user_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare target uuid := coalesce(p_user_id,auth.uid());
begin
 if target is null then raise exception using errcode='PT401',message='AUTH_REQUIRED'; end if;
 if (auth.jwt()->>'role') is distinct from 'service_role' and target<>auth.uid() and not private.can_manage(target) then
  raise exception using errcode='PT403',message='FORBIDDEN';
 end if;
 return private.kompas_state_json(target);
end;$$;
revoke all on function public.kompas_access_state(uuid) from public,anon;
grant execute on function public.kompas_access_state(uuid) to authenticated,service_role;

create function private.kompas_set_mode(p_request_id uuid,p_user_id uuid,p_action text,p_expected_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); target public.profiles; current public.kompas_access; prior private.kompas_operations;
 payload jsonb; before_state jsonb; after_state jsonb; response jsonb; operation uuid := gen_random_uuid(); enabled boolean;
begin
 perform pg_catalog.pg_advisory_xact_lock(817324,3);
 if actor is null then raise exception using errcode='PT401',message='AUTH_REQUIRED'; end if;
 if p_request_id is null or p_user_id is null or p_expected_version is null or p_expected_version<1 or p_action not in ('enable','disable') then
  raise exception using errcode='PT400',message='VALIDATION';
 end if;
 if not private.can_manage(p_user_id) then raise exception using errcode='PT403',message='FORBIDDEN'; end if;
 select * into target from public.profiles where id=p_user_id for update;
 if not found then raise exception using errcode='PT404',message='PROFILE_NOT_FOUND'; end if;
 if target.role<>'client' then raise exception using errcode='PT409',message='CLIENT_REQUIRED'; end if;
 payload := jsonb_build_object('action',p_action,'target',p_user_id,'expected_version',p_expected_version);
 select * into prior from private.kompas_operations where actor_id=actor and request_id=p_request_id;
 if found then
  if prior.request_payload<>payload then raise exception using errcode='PT409',message='REQUEST_CONFLICT'; end if;
  return prior.result;
 end if;
 insert into public.kompas_access(user_id) values(p_user_id) on conflict(user_id) do nothing;
 select * into current from public.kompas_access where user_id=p_user_id for update;
 if current.version<>p_expected_version then raise exception using errcode='PT409',message='VERSION_CONFLICT'; end if;
 before_state := private.kompas_state_json(p_user_id);
 if p_action='enable' then
  update public.kompas_access set mode='kompas',grant_status='active',grant_source='manual',current_period_end=null,
   changed_by=actor,changed_at=now(),version=version+1 where user_id=p_user_id;
 else
  -- Back to coaching: immediate, no grace for a manual grant; a provider grant keeps its own record.
  update public.kompas_access set mode='begeleiding',
   grant_status=case when grant_source='manual' then 'cancelled' else grant_status end,
   current_period_end=case when grant_source='manual' then null else current_period_end end,
   changed_by=actor,changed_at=now(),version=version+1 where user_id=p_user_id;
 end if;
 after_state := private.kompas_state_json(p_user_id);
 enabled := (after_state->>'enabled')::boolean;
 -- Mirror the coaching type into the intake profile so the private backup and migration mapping carry it.
 insert into public.klant_profielen(user_id,email,data,workflow_flags)
  values(p_user_id,target.email,'{}'::jsonb,jsonb_build_object('begeleidingstype',after_state->>'mode','kompas_toegang',enabled))
  on conflict(user_id) do update set workflow_flags=public.klant_profielen.workflow_flags||jsonb_build_object('begeleidingstype',after_state->>'mode','kompas_toegang',enabled),updated_at=now();
 response := jsonb_build_object('operation_id',operation,'status','completed','state',after_state);
 insert into private.kompas_operations(id,actor_id,request_id,target_id,action,request_payload,before_state,after_state,result)
  values(operation,actor,p_request_id,p_user_id,p_action,payload,before_state,after_state,response);
 return response;
end;$$;
revoke all on function private.kompas_set_mode(uuid,uuid,text,bigint) from public,anon,authenticated;
grant execute on function private.kompas_set_mode(uuid,uuid,text,bigint) to authenticated;

create function public.kompas_set_mode(p_request_id uuid,p_user_id uuid,p_action text,p_expected_version bigint) returns jsonb
language sql set search_path='' as $$ select private.kompas_set_mode(p_request_id,p_user_id,p_action,p_expected_version); $$;
revoke all on function public.kompas_set_mode(uuid,uuid,text,bigint) from public,anon;
grant execute on function public.kompas_set_mode(uuid,uuid,text,bigint) to authenticated;

-- Clients append versions of their own Kompas programs; a coach program can never be hijacked.
create function private.guard_kompas_program() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor_role text; first_source text; status text;
begin
 if auth.uid() is null or new.user_id<>auth.uid() then return new; end if;
 select role into actor_role from public.profiles where id=auth.uid();
 if actor_role<>'client' then return new; end if;
 if new.data->>'source' is distinct from 'kompas' then raise exception using errcode='PT403',message='KOMPAS_SOURCE_REQUIRED'; end if;
 if not private.kompas_enabled(new.user_id) then raise exception using errcode='PT403',message='KOMPAS_REQUIRED'; end if;
 if coalesce(new.data->>'program_id','')='' then raise exception using errcode='PT400',message='VALIDATION'; end if;
 status := new.data->>'status';
 if status is null or status not in ('concept','actief','pauze','afgerond','vorig') then raise exception using errcode='PT400',message='VALIDATION'; end if;
 select p.data->>'source' into first_source from public.programs p
  where p.user_id=new.user_id and p.data->>'program_id'=new.data->>'program_id' order by p.id asc limit 1;
 if found and first_source is distinct from 'kompas' then raise exception using errcode='PT409',message='PROGRAM_NOT_OWNED'; end if;
 new.data := new.data||jsonb_build_object('authored_by','client');
 return new;
end;$$;
revoke all on function private.guard_kompas_program() from public,anon,authenticated;
create trigger guard_kompas_program before insert on public.programs for each row execute function private.guard_kompas_program();
create policy programs_kompas_insert on public.programs for insert to authenticated
 with check(user_id=(select auth.uid()) and (data->>'source')='kompas' and private.kompas_enabled(user_id));
-- A retried save with the same request identity cannot create a second version.
create unique index programs_request_identity on public.programs(user_id,((data->>'request_id'))) where data ? 'request_id';

-- AI ledger: Kompas actions with their own daily limits.
alter table public.ai_requests drop constraint ai_requests_action_check;
alter table public.ai_requests add constraint ai_requests_action_check check(action in ('meal','program','kompas_program','kompas_advice'));
create or replace function public.claim_ai_request(p_user_id uuid,p_request_id uuid,p_action text,p_fingerprint text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare existing public.ai_requests; since timestamptz=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 quota integer := case p_action when 'meal' then 20 when 'program' then 10 when 'kompas_program' then 5 when 'kompas_advice' then 10 else 0 end;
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
