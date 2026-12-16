-- Personal recipes never expose photos, dates, account identifiers or private notes.
create function private.normalize_meal(p_data jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare item jsonb; cleaned jsonb; items jsonb='[]'; key text; value jsonb; name text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data->'items') is distinct from 'array'
    or jsonb_array_length(p_data->'items') not between 1 and 30 then raise exception 'Invalid meal items'; end if;
 for item in select * from jsonb_array_elements(p_data->'items') loop
  name=btrim(item->>'name');
  if name is null or length(name) not between 1 and 200 then raise exception 'Invalid meal name'; end if;
  cleaned=jsonb_build_object('name',name);
  foreach key in array array['grams','kcal','eiwit','vet','kh','vezels'] loop
   value=item->key;
   if value is not null and value <> 'null'::jsonb then
    if jsonb_typeof(value)<>'number' then raise exception 'Invalid nutrition value'; end if;
    if (value::text)::numeric < 0 or (value::text)::numeric > 50000 then raise exception 'Invalid nutrition range'; end if;
   end if;
   cleaned=cleaned||jsonb_build_object(key,value);
  end loop;
  items=items||jsonb_build_array(cleaned);
 end loop;
 name=coalesce(nullif(btrim(p_data->>'name'),''),items->0->>'name');
 if length(name)>200 then raise exception 'Invalid meal title'; end if;
 return jsonb_build_object('name',name,'items',items);
end; $$;
revoke all on function private.normalize_meal(jsonb) from public;
grant execute on function private.normalize_meal(jsonb) to authenticated,service_role;

create table public.personal_meals(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 data jsonb not null check(data=private.normalize_meal(data)),
 fingerprint text generated always as (md5(data::text)) stored,
 created_at timestamptz not null default now(),
 unique(user_id,fingerprint)
);
create index personal_meals_owner_created on public.personal_meals(user_id,created_at desc,id);
alter table public.personal_meals enable row level security;
create policy personal_meals_read on public.personal_meals for select to authenticated using(user_id=(select auth.uid()));
create policy personal_meals_insert on public.personal_meals for insert to authenticated with check(user_id=(select auth.uid()));
create policy personal_meals_update on public.personal_meals for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy personal_meals_delete on public.personal_meals for delete to authenticated using(user_id=(select auth.uid()));
revoke all on public.personal_meals from anon,authenticated;
grant select,insert,update,delete on public.personal_meals to authenticated,service_role;

create function public.save_personal_meal(p_data jsonb) returns public.personal_meals
language plpgsql security invoker set search_path='' as $$
declare result public.personal_meals;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 insert into public.personal_meals(user_id,data) values(auth.uid(),private.normalize_meal(p_data))
 on conflict(user_id,fingerprint) do update set data=excluded.data returning * into result;
 return result;
end; $$;
revoke all on function public.save_personal_meal(jsonb) from public,anon;
grant execute on function public.save_personal_meal(jsonb) to authenticated;

create function private.remember_logged_meal() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is not null and auth.uid() <> new.user_id then return new; end if;
 if new.data->'remember' = 'false'::jsonb or jsonb_typeof(new.data->'items') is distinct from 'array' then return new; end if;
 if jsonb_array_length(new.data->'items')=0 then return new; end if;
 -- Atomic with the log, so a network retry cannot save only one half.
 insert into public.personal_meals(user_id,data) values(new.user_id,private.normalize_meal(new.data))
 on conflict(user_id,fingerprint) do nothing;
 return new;
end; $$;
revoke all on function private.remember_logged_meal() from public,anon,authenticated;
create trigger remember_logged_meal after insert on public.nutrition_logs for each row execute function private.remember_logged_meal();

-- Service-only ledger: durable idempotency and spend limits across serverless instances.
create table public.ai_requests(
 user_id uuid not null references public.profiles(id) on delete cascade,
 request_id uuid not null,
 action text not null check(action in ('meal','program')),
 fingerprint text not null check(length(fingerprint)=64),
 status text not null default 'pending' check(status in ('pending','completed','failed')),
 result jsonb,
 created_at timestamptz not null default now(),
 primary key(user_id,request_id)
);
create index ai_requests_created on public.ai_requests(created_at);
alter table public.ai_requests enable row level security;
revoke all on public.ai_requests from anon,authenticated;
grant select,insert,update,delete on public.ai_requests to service_role;
create policy ai_requests_service on public.ai_requests for all to service_role using(true) with check(true);
create function public.claim_ai_request(p_user_id uuid,p_request_id uuid,p_action text,p_fingerprint text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare existing public.ai_requests; since timestamptz=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
 perform pg_advisory_xact_lock(817324,2);
 select * into existing from public.ai_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if existing.action<>p_action or existing.fingerprint<>p_fingerprint then return jsonb_build_object('state','conflict'); end if;
  if existing.status='pending' and existing.created_at < now()-interval '90 seconds' then
   update public.ai_requests set status='failed' where user_id=p_user_id and request_id=p_request_id;
   return jsonb_build_object('state','failed');
  end if;
  return jsonb_build_object('state',existing.status,'result',existing.result);
 end if;
 if (select count(*) from public.ai_requests where user_id=p_user_id and action=p_action and created_at>=since) >= (case when p_action='meal' then 20 else 10 end)
 or (select count(*) from public.ai_requests where created_at>=since)>=100 then return jsonb_build_object('state','limited'); end if;
 insert into public.ai_requests(user_id,request_id,action,fingerprint) values(p_user_id,p_request_id,p_action,p_fingerprint);
 delete from public.ai_requests where user_id=p_user_id and created_at<now()-interval '30 days';
 return jsonb_build_object('state','claimed');
end; $$;
revoke all on function public.claim_ai_request(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.claim_ai_request(uuid,uuid,text,text) to service_role;
