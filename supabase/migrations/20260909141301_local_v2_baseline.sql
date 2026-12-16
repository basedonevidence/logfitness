-- Fresh isolated v2 baseline. NOT a production upgrade migration.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text unique not null, voornaam text,
 role text not null default 'client' check(role in ('client','coach','admin')),
 coach_id uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
create index profiles_coach_idx on public.profiles(coach_id);
create function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and (auth.jwt()->>'aal')='aal2' and
 (actor.role='admin' or (actor.role='coach' and exists(select 1 from public.profiles client where client.id=owner and client.coach_id=actor.id))));
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and (auth.jwt()->>'aal')='aal2');
$$;
create function private.new_profile() returns trigger language plpgsql security definer set search_path='' as $$
 begin insert into public.profiles(id,email,voornaam) values(new.id,lower(new.email),new.raw_user_meta_data->>'voornaam'); return new; end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_profile();
create function private.touch_updated() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now();return new;end;$$;
revoke all on all functions in schema private from public,anon,authenticated;
grant execute on function private.can_manage(uuid),private.is_admin() to authenticated;
alter table public.profiles enable row level security;
create policy profiles_read on public.profiles for select to authenticated using(id=(select auth.uid()) or private.can_manage(id));
create policy profiles_admin_update on public.profiles for update to authenticated using(private.is_admin()) with check(private.is_admin());

do $$ declare t text; begin
 foreach t in array array['daily_logs','nutrition_logs','workout_logs','body_metrics'] loop
 execute format('create table public.%I (id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,log_date date not null,data jsonb not null default ''{}''::jsonb check(jsonb_typeof(data)=''object''),request_id uuid,updated_at timestamptz not null default now(),unique(user_id,request_id))',t);
 execute format('create index %I on public.%I(user_id,log_date desc,id desc)',t||'_user_date',t);
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy %I on public.%I for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id))',t||'_read',t);
 execute format('create policy %I on public.%I for insert to authenticated with check(user_id=(select auth.uid()) or private.can_manage(user_id))',t||'_insert',t);
 execute format('create policy %I on public.%I for update to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id)) with check(user_id=(select auth.uid()) or private.can_manage(user_id))',t||'_update',t);
 execute format('create trigger touch_updated before update on public.%I for each row execute function private.touch_updated()',t);
 end loop;
end $$;
alter table public.daily_logs add unique(user_id,log_date);
alter table public.body_metrics add unique(user_id,log_date);
create policy nutrition_delete on public.nutrition_logs for delete to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create table public.weekly_summaries(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,week text not null check(week ~ '^\d{4}-W\d{2}$'),data jsonb not null default '{}'::jsonb,updated_at timestamptz not null default now(),unique(user_id,week));
alter table public.weekly_summaries enable row level security;
create policy weekly_read on public.weekly_summaries for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy weekly_insert on public.weekly_summaries for insert to authenticated with check(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy weekly_update on public.weekly_summaries for update to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id)) with check(user_id=(select auth.uid()) or private.can_manage(user_id));
create trigger touch_updated before update on public.weekly_summaries for each row execute function private.touch_updated();
create table public.targets(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,valid_from date not null default current_date,data jsonb not null default '{}'::jsonb,set_by uuid references public.profiles(id),updated_at timestamptz not null default now());
create index targets_user_date on public.targets(user_id,valid_from desc,id desc);
create index targets_set_by on public.targets(set_by);
create table public.programs(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,data jsonb not null default '{}'::jsonb,created_by uuid references public.profiles(id),created_at timestamptz not null default now());
create index programs_user_date on public.programs(user_id,created_at desc,id desc);
create index programs_identity on public.programs(user_id,(data->>'program_id'),id desc);
create index programs_author on public.programs(created_by);
create table public.feedback(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,log_date date not null,source text not null default 'coach' check(source in ('coach','ai')),status text not null default 'draft' check(status in ('draft','published')),data jsonb not null default '{}'::jsonb,author_id uuid not null default auth.uid() references public.profiles(id),updated_at timestamptz not null default now());
create index feedback_user_date on public.feedback(user_id,log_date desc,id desc);
create index feedback_author on public.feedback(author_id);
create table public.coach_notes(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,log_date date not null default current_date,data jsonb not null default '{}'::jsonb,author_id uuid not null default auth.uid() references public.profiles(id),updated_at timestamptz not null default now());
create index coach_notes_user_date on public.coach_notes(user_id,log_date desc,id desc);
create index coach_notes_author on public.coach_notes(author_id);
do $$ declare t text; begin
 foreach t in array array['targets','programs','feedback','coach_notes'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy %I on public.%I for insert to authenticated with check(private.can_manage(user_id))',t||'_insert',t);
 execute format('create policy %I on public.%I for update to authenticated using(private.can_manage(user_id)) with check(private.can_manage(user_id))',t||'_update',t);
 end loop;
end $$;
create policy targets_read on public.targets for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy programs_read on public.programs for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy feedback_read on public.feedback for select to authenticated using((user_id=(select auth.uid()) and status='published') or private.can_manage(user_id));
create policy notes_read on public.coach_notes for select to authenticated using(private.can_manage(user_id));
create table public.dag_summaries(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,summary_date date not null,data jsonb not null default '{}'::jsonb,updated_at timestamptz not null default now(),unique(user_id,summary_date));
alter table public.dag_summaries enable row level security;
create policy summaries_read on public.dag_summaries for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create table public.klant_profielen(user_id uuid primary key references public.profiles(id) on delete cascade,email text unique not null,data jsonb not null default '{}'::jsonb,workflow_flags jsonb not null default '{}'::jsonb,updated_at timestamptz not null default now());
alter table public.klant_profielen enable row level security;
create policy details_read on public.klant_profielen for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy details_insert on public.klant_profielen for insert to authenticated with check(private.can_manage(user_id));
create policy details_update on public.klant_profielen for update to authenticated using(private.can_manage(user_id)) with check(private.can_manage(user_id));
create table public.consents(id bigint generated always as identity primary key,user_id uuid not null references public.profiles(id) on delete cascade,data jsonb not null,created_at timestamptz not null default now());
create index consents_user on public.consents(user_id,created_at desc);
alter table public.consents enable row level security;
create policy consents_read on public.consents for select to authenticated using(user_id=(select auth.uid()) or private.can_manage(user_id));
create policy consents_insert on public.consents for insert to authenticated with check(user_id=(select auth.uid()));
revoke all on all tables in schema public from anon,authenticated;
revoke all on all sequences in schema public from anon,authenticated;
grant select on public.profiles,public.dag_summaries to authenticated;
grant update on public.profiles to authenticated;
grant select,insert,update on public.daily_logs,public.nutrition_logs,public.workout_logs,public.body_metrics,public.weekly_summaries,public.targets,public.programs,public.feedback,public.coach_notes,public.klant_profielen to authenticated;
grant delete on public.nutrition_logs to authenticated;
grant select,insert on public.consents to authenticated;
grant usage,select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Browser retries must have a stable identity; old production rows are not imported here.
alter table public.nutrition_logs alter column request_id set not null;
alter table public.workout_logs alter column request_id set not null;
-- Program versions are append-only. Editing creates a new row.
revoke update on public.programs from authenticated;
create function private.attribute_author() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is not null then
  if tg_table_name='programs' then new.created_by=auth.uid();
  elsif tg_table_name='targets' then new.set_by=auth.uid();
  else new.author_id=auth.uid(); end if;
 end if;
 return new;
end; $$;
revoke all on function private.attribute_author() from public,anon,authenticated;
create trigger attribute_author before insert on public.programs for each row execute function private.attribute_author();
create trigger attribute_author before insert or update on public.targets for each row execute function private.attribute_author();
create trigger attribute_author before insert or update on public.feedback for each row execute function private.attribute_author();
create trigger attribute_author before insert or update on public.coach_notes for each row execute function private.attribute_author();
do $$ declare t text; begin
 foreach t in array array['weekly_summaries','targets','programs','feedback','coach_notes','dag_summaries','klant_profielen','consents'] loop
 execute format('alter table public.%I add constraint data_object check(jsonb_typeof(data)=''object'')',t);
 end loop;
 foreach t in array array['targets','feedback','coach_notes','klant_profielen','dag_summaries'] loop
 execute format('create trigger touch_updated before update on public.%I for each row execute function private.touch_updated()',t);
 end loop;
end $$;
