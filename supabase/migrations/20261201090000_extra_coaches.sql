-- Extra coaches per klant (27/11/2026, vraag van Maxime).
-- Tot nu had een klant precies één coach (profiles.coach_id). Binnen een zaak moet een klant ook bij meerdere coaches
-- kunnen horen, of bij maar één.
-- - profiles.coach_id blijft de eigen coach van de klant (de hoofdcoach): die bepaalt de zaak, staat op de back-up en
--   in de mails. Daar verandert niets aan.
-- - public.klant_coaches: de extra coaches. Een extra coach ziet en beheert de klant precies zoals de eigen coach.
-- - Een extra coach hoort altijd bij dezelfde zaak als de klant. Verhuist de klant naar een andere zaak, of is de
--   coach geen coach meer, dan vervalt de koppeling vanzelf.
-- - Niemand schrijft rechtstreeks in deze tabel: toewijzen gaat via de server (/api/v2/beheer), die de bevoegdheid
--   nakijkt. Lezen mag de coach zelf (zijn eigen koppelingen) en wie de klant beheert.
begin;

create table if not exists public.klant_coaches(
 klant_id uuid not null references public.profiles(id) on delete cascade,
 coach_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 created_by uuid references public.profiles(id) on delete set null,
 primary key(klant_id,coach_id),
 check(klant_id<>coach_id)
);
create index if not exists klant_coaches_coach_idx on public.klant_coaches(coach_id);
alter table public.klant_coaches enable row level security;
revoke all on public.klant_coaches from anon,authenticated;
grant select on public.klant_coaches to authenticated;
grant all on public.klant_coaches to service_role;

-- Samenhang van een koppeling: een klant, een coach, dezelfde zaak.
create or replace function private.klant_coaches_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare klant_zaak uuid;coach_zaak uuid;
begin
 select zaak_id into klant_zaak from public.profiles where id=new.klant_id and role='client';
 if klant_zaak is null then raise exception using errcode='PT409',message='CLIENT_REQUIRED';end if;
 select zaak_id into coach_zaak from public.profiles where id=new.coach_id and role='coach';
 if coach_zaak is null then raise exception using errcode='PT409',message='COACH_REQUIRED';end if;
 if coach_zaak<>klant_zaak then raise exception using errcode='PT409',message='ANDERE_ZAAK';end if;
 return new;
end;$$;
revoke all on function private.klant_coaches_integrity() from public,anon,authenticated;
drop trigger if exists klant_coaches_integrity on public.klant_coaches;
create trigger klant_coaches_integrity before insert or update on public.klant_coaches
 for each row execute function private.klant_coaches_integrity();

-- Verandert een profiel van rol, zaak of eigen coach, dan vervallen de koppelingen die niet meer kloppen:
-- - de klant is geen klant meer, of de coach geen coach;
-- - klant en extra coach zitten niet meer in dezelfde zaak;
-- - de extra coach is nu de eigen coach (dubbel).
create or replace function private.klant_coaches_opruimen() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.role is distinct from old.role or new.zaak_id is distinct from old.zaak_id or new.coach_id is distinct from old.coach_id then
  delete from public.klant_coaches kc where kc.klant_id=new.id
   and (new.role<>'client' or kc.coach_id=new.coach_id
    or not exists(select 1 from public.profiles c where c.id=kc.coach_id and c.role='coach' and c.zaak_id=new.zaak_id));
  delete from public.klant_coaches kc where kc.coach_id=new.id
   and (new.role<>'coach'
    or not exists(select 1 from public.profiles k where k.id=kc.klant_id and k.role='client' and k.zaak_id=new.zaak_id));
 end if;
 return null;
end;$$;
revoke all on function private.klant_coaches_opruimen() from public,anon,authenticated;
drop trigger if exists klant_coaches_opruimen on public.profiles;
create trigger klant_coaches_opruimen after update on public.profiles
 for each row execute function private.klant_coaches_opruimen();

-- Wie mag de gegevens van een klant zien en bewerken. Zelfde regel als in 20261130090000_tweede_factor_staf.sql,
-- met de extra coaches erbij.
create or replace function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and actor.role in ('admin','coach') and private.tweede_factor_ok()
 and (actor.role='admin' or (actor.role='coach' and actor.platformbeheerder) or (actor.role='coach' and exists(
  select 1 from public.profiles client where client.id=owner and client.role='client'
  and (client.coach_id=actor.id or (actor.zaakbeheerder and client.zaak_id=actor.zaak_id)
   or exists(select 1 from public.klant_coaches kc where kc.klant_id=client.id and kc.coach_id=actor.id))))));
$$;

drop policy if exists klant_coaches_read on public.klant_coaches;
create policy klant_coaches_read on public.klant_coaches for select to authenticated
 using(coach_id=(select auth.uid()) or private.can_manage(klant_id));

commit;
