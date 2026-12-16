-- Zaken (26/11/2026, bouwplan stap 2, beslissing Maxime): andere zaken (gyms, trainers) gebruiken dezelfde app
-- Meer Dan Krachttraining, met strikt gescheiden gegevens.
-- - Elke coach en elke klant hoort bij één zaak. MDK is zaak 1; alle bestaande accounts komen daar.
-- - Een klant hoort altijd bij de zaak van zijn coach: krijgt hij een coach, dan volgt zijn zaak vanzelf.
-- - Een zaakbeheerder (een coach met zaakbeheerder=true) ziet en beheert alle klanten van zijn zaak; een gewone coach
--   alleen zijn eigen klanten; een platformbeheerder (rol admin: Max en Fleur) alles.
-- - Eigen voedingsmiddelen en oefeningen gelden per zaak. De vaste lijsten in /data blijven voor iedereen.
-- Deze migratie verandert niets voor wie vandaag in MDK zit: één zaak, dezelfde coaches, dezelfde klanten.
-- Idempotent waar het kan, en alles in één transactie.
begin;

create table if not exists public.zaken(
 id uuid primary key default gen_random_uuid(),
 naam text not null check(char_length(btrim(naam)) between 2 and 80),
 slug text not null unique check(slug ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'),
 actief boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
insert into public.zaken(id,naam,slug) values('00000000-0000-4000-8000-000000000001','Meer Dan Krachttraining','mdk')
 on conflict (id) do nothing;
alter table public.zaken enable row level security;
revoke all on public.zaken from anon,authenticated;
grant select on public.zaken to authenticated;
grant all on public.zaken to service_role;
drop trigger if exists touch_updated on public.zaken;
create trigger touch_updated before update on public.zaken for each row execute function private.touch_updated();

alter table public.profiles add column if not exists zaak_id uuid not null default '00000000-0000-4000-8000-000000000001' references public.zaken(id);
alter table public.profiles add column if not exists zaakbeheerder boolean not null default false;
create index if not exists profiles_zaak_idx on public.profiles(zaak_id);

-- De zaak van wie nu aangemeld is. Null voor wie niet aangemeld is.
create or replace function private.mijn_zaak() returns uuid
language sql stable security definer set search_path='' as $$
 select zaak_id from public.profiles where id=auth.uid();
$$;
revoke all on function private.mijn_zaak() from public,anon,authenticated;
grant execute on function private.mijn_zaak() to authenticated,service_role;

drop policy if exists zaken_read on public.zaken;
create policy zaken_read on public.zaken for select to authenticated using(id=private.mijn_zaak() or private.is_admin());

-- Wie mag de gegevens van een klant zien en bewerken: zijn eigen coach, de zaakbeheerder van zijn zaak, of een
-- platformbeheerder. Alleen klanten: een zaakbeheerder ziet nooit de eigen logboeken van een andere coach.
-- (Een code uit de app eisen gebeurt pas in stap 6.)
create or replace function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and (actor.role='admin' or (actor.role='coach' and exists(
  select 1 from public.profiles client where client.id=owner and client.role='client'
  and (client.coach_id=actor.id or (actor.zaakbeheerder and client.zaak_id=actor.zaak_id))))));
$$;

-- Een zaakbeheerder ziet de profielen (naam, e-mail, rol) van iedereen in zijn zaak, ook van de andere coaches.
create or replace function private.beheert_zaak_van(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor join public.profiles t on t.id=target
  where actor.id=auth.uid() and actor.role='coach' and actor.zaakbeheerder and t.zaak_id=actor.zaak_id);
$$;
revoke all on function private.beheert_zaak_van(uuid) from public,anon,authenticated;
grant execute on function private.beheert_zaak_van(uuid) to authenticated,service_role;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
 using(id=(select auth.uid()) or private.can_manage(id) or private.beheert_zaak_van(id));

-- Samenhang van een profiel, uitgebreid met de zaak:
-- - een klant met een coach hoort bij de zaak van die coach (de zaak volgt de coach);
-- - een coach met klanten verandert niet van zaak;
-- - zaakbeheerder kan alleen een coach zijn.
create or replace function private.profile_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare coach_zaak uuid;
begin
 if new.coach_id is not null then
  if new.id=new.coach_id then raise exception using errcode='PT409',message='SELF_ASSIGNMENT';end if;
  if new.role<>'client' then raise exception using errcode='PT409',message='CLIENT_REQUIRED';end if;
  select zaak_id into coach_zaak from public.profiles where id=new.coach_id and role='coach';
  if coach_zaak is null then raise exception using errcode='PT409',message='COACH_REQUIRED';end if;
  new.zaak_id := coach_zaak;
 end if;
 if new.role<>'coach' then new.zaakbeheerder := false;end if;
 if tg_op='UPDATE' then
  if old.role='coach' and new.role<>'coach' and exists(select 1 from public.profiles where coach_id=old.id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  if old.role='coach' and new.zaak_id<>old.zaak_id and exists(select 1 from public.profiles where coach_id=old.id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  if old.role='admin' and new.role<>'admin' then
   if auth.uid()=old.id then raise exception using errcode='PT409',message='SELF_ROLE_CHANGE';end if;
   if (select count(*) from public.profiles where role='admin')<=1 then raise exception using errcode='PT409',message='LAST_ADMIN';end if;
  end if;
  new.version := old.version+1;new.updated_at := clock_timestamp();
 end if;
 return new;
end;$$;

-- Eigen voedingsmiddelen en oefeningen: per zaak. Bestaande rijen horen bij MDK.
alter table public.custom_foods add column if not exists zaak_id uuid not null default '00000000-0000-4000-8000-000000000001' references public.zaken(id);
alter table public.custom_exercises add column if not exists zaak_id uuid not null default '00000000-0000-4000-8000-000000000001' references public.zaken(id);
drop index if exists public.custom_foods_naam;
drop index if exists public.custom_exercises_naam;
create unique index if not exists custom_foods_zaak_naam on public.custom_foods(zaak_id,lower(data->>'name'));
create unique index if not exists custom_exercises_zaak_naam on public.custom_exercises(zaak_id,lower(data->>'name_nl'));

-- Een nieuw item hoort bij de zaak van wie het aanmaakt; een bestaand item verhuist nooit naar een andere zaak.
-- Zonder aangemelde gebruiker (servicesleutel, scripts) blijft de opgegeven zaak staan.
create or replace function private.catalogus_zaak() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then new.zaak_id := coalesce(private.mijn_zaak(),new.zaak_id);
 else new.zaak_id := old.zaak_id;end if;
 return new;
end;$$;
revoke all on function private.catalogus_zaak() from public,anon,authenticated;
drop trigger if exists catalogus_zaak on public.custom_foods;
create trigger catalogus_zaak before insert or update on public.custom_foods for each row execute function private.catalogus_zaak();
drop trigger if exists catalogus_zaak on public.custom_exercises;
create trigger catalogus_zaak before insert or update on public.custom_exercises for each row execute function private.catalogus_zaak();

drop policy if exists custom_foods_read on public.custom_foods;
drop policy if exists custom_foods_insert on public.custom_foods;
drop policy if exists custom_foods_update on public.custom_foods;
drop policy if exists custom_foods_delete on public.custom_foods;
create policy custom_foods_read on public.custom_foods for select to authenticated using(zaak_id=private.mijn_zaak());
create policy custom_foods_insert on public.custom_foods for insert to authenticated with check(private.is_staff() and created_by=(select auth.uid()) and zaak_id=private.mijn_zaak());
create policy custom_foods_update on public.custom_foods for update to authenticated using(private.is_staff() and zaak_id=private.mijn_zaak()) with check(private.is_staff() and zaak_id=private.mijn_zaak());
create policy custom_foods_delete on public.custom_foods for delete to authenticated using(private.is_staff() and zaak_id=private.mijn_zaak());

drop policy if exists custom_exercises_read on public.custom_exercises;
drop policy if exists custom_exercises_insert on public.custom_exercises;
drop policy if exists custom_exercises_update on public.custom_exercises;
drop policy if exists custom_exercises_delete on public.custom_exercises;
create policy custom_exercises_read on public.custom_exercises for select to authenticated using(zaak_id=private.mijn_zaak());
create policy custom_exercises_insert on public.custom_exercises for insert to authenticated with check(private.is_staff() and created_by=(select auth.uid()) and zaak_id=private.mijn_zaak());
create policy custom_exercises_update on public.custom_exercises for update to authenticated using(private.is_staff() and zaak_id=private.mijn_zaak()) with check(private.is_staff() and zaak_id=private.mijn_zaak());
create policy custom_exercises_delete on public.custom_exercises for delete to authenticated using(private.is_staff() and zaak_id=private.mijn_zaak());

commit;
