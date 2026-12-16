-- Tweede factor voor staf, ook in de databank (26/11/2026, doorlichting van de beveiliging, bevinding H1).
-- Tot nu vroeg alleen het inlogscherm de code uit de app. Wie het wachtwoord of de mailbox van een coach had, kon bij
-- Supabase rechtstreeks een sessie aanvragen en zo dat scherm overslaan.
-- Regel: een coach of beheerder die een code heeft ingesteld, krijgt de gegevens van klanten en het beheer alleen met
-- een sessie die met die code bevestigd is (aal2). Wie nog geen code heeft, werkt zoals voorheen; het inlogscherm
-- laat hem er eerst een instellen. Strenger zou niets toevoegen: een sessie zonder code kan bij Supabase zelf een
-- code instellen zolang het account er geen heeft.
-- Klanten merken hier niets van: de controle zit alleen in de takken voor coach en beheerder.

create or replace function private.tweede_factor_ok() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((auth.jwt()->>'aal')='aal2',false)
  or not exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified');
$$;
revoke all on function private.tweede_factor_ok() from public,anon,authenticated;
grant execute on function private.tweede_factor_ok() to service_role;

-- Dezelfde regels als in 20261129090000_platformbeheer.sql, met de tweede factor erbij.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and (role='admin' or (role='coach' and platformbeheerder))
  and private.tweede_factor_ok());
$$;
create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null then raise exception using errcode='PT401',message='AUTH_REQUIRED';end if;
 if not exists(select 1 from public.profiles where id=actor and (role='admin' or (role='coach' and platformbeheerder))) then raise exception using errcode='PT403',message='ADMIN_REQUIRED';end if;
 if not private.tweede_factor_ok() then raise exception using errcode='PT403',message='MFA_REQUIRED';end if;
 return actor;
end;$$;

create or replace function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and actor.role in ('admin','coach') and private.tweede_factor_ok()
 and (actor.role='admin' or (actor.role='coach' and actor.platformbeheerder) or (actor.role='coach' and exists(
  select 1 from public.profiles client where client.id=owner and client.role='client'
  and (client.coach_id=actor.id or (actor.zaakbeheerder and client.zaak_id=actor.zaak_id))))));
$$;

-- Zelfde regel als in 20261128090000_zaken.sql.
create or replace function private.beheert_zaak_van(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor join public.profiles t on t.id=target
  where actor.id=auth.uid() and actor.role='coach' and actor.zaakbeheerder and t.zaak_id=actor.zaak_id
  and private.tweede_factor_ok());
$$;

-- Zelfde regel als in 20261102100000_coach_catalogs.sql (eigen voedingsmiddelen en oefeningen van de coaches).
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role in ('coach','admin') and private.tweede_factor_ok());
$$;
-- CREATE OR REPLACE behoudt de bestaande rechten op deze functies.
