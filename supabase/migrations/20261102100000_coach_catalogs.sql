-- Eigen catalogusitems: voedingsmiddelen en oefeningen die een coach zelf toevoegt,
-- bovenop de vaste lijsten in /data. Elke coach of admin beheert ze (geen aal2-eis,
-- conform de productkeuze van 20260910); elke ingelogde gebruiker leest ze, want de
-- klant-app voegt ze samen met de vaste catalogus. data volgt exact de vorm van het
-- bijhorende JSON-bestand, zodat samenvoegen een simpele concat blijft.

create function private.is_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role in ('coach','admin'));
$$;
revoke all on function private.is_staff() from public,anon,authenticated;
grant execute on function private.is_staff() to authenticated,service_role;

create table public.custom_foods(
 id uuid primary key default gen_random_uuid(),
 data jsonb not null check(jsonb_typeof(data)='object' and coalesce(btrim(data->>'name'),'')<>''),
 created_by uuid not null default auth.uid() references public.profiles(id),
 updated_at timestamptz not null default now()
);
create unique index custom_foods_naam on public.custom_foods(lower(data->>'name'));
alter table public.custom_foods enable row level security;
create policy custom_foods_read on public.custom_foods for select to authenticated using(true);
create policy custom_foods_insert on public.custom_foods for insert to authenticated with check(private.is_staff() and created_by=(select auth.uid()));
create policy custom_foods_update on public.custom_foods for update to authenticated using(private.is_staff()) with check(private.is_staff());
create policy custom_foods_delete on public.custom_foods for delete to authenticated using(private.is_staff());
create trigger touch_updated before update on public.custom_foods for each row execute function private.touch_updated();

create table public.custom_exercises(
 id uuid primary key default gen_random_uuid(),
 data jsonb not null check(jsonb_typeof(data)='object' and coalesce(btrim(data->>'name_nl'),'')<>''),
 created_by uuid not null default auth.uid() references public.profiles(id),
 updated_at timestamptz not null default now()
);
create unique index custom_exercises_naam on public.custom_exercises(lower(data->>'name_nl'));
alter table public.custom_exercises enable row level security;
create policy custom_exercises_read on public.custom_exercises for select to authenticated using(true);
create policy custom_exercises_insert on public.custom_exercises for insert to authenticated with check(private.is_staff() and created_by=(select auth.uid()));
create policy custom_exercises_update on public.custom_exercises for update to authenticated using(private.is_staff()) with check(private.is_staff());
create policy custom_exercises_delete on public.custom_exercises for delete to authenticated using(private.is_staff());
create trigger touch_updated before update on public.custom_exercises for each row execute function private.touch_updated();

-- Programmaslots verwijzen naar oefeningen op id (ex_### in de vaste lijst). Eigen
-- oefeningen krijgen een stabiel cx_<uuid>-id dat de rij zelf bijhoudt, ook na een update.
create function private.sync_custom_exercise_id() returns trigger
language plpgsql set search_path='' as $$
 begin new.data=jsonb_set(new.data,'{id}',to_jsonb('cx_'||new.id::text));return new;end;
$$;
revoke all on function private.sync_custom_exercise_id() from public,anon,authenticated;
create trigger sync_exercise_id before insert or update on public.custom_exercises
 for each row execute function private.sync_custom_exercise_id();
