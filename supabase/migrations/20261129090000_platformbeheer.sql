-- Platformbeheer en coachgegevens (26/11/2026, bouwplan stap 3).
-- - platformbeheerder: een coach die ook het hele platform beheert (Max, later Fleur). Een coach met klanten kan geen
--   rol admin krijgen (zijn klanten verliezen dan hun coach); met deze vlag blijft hij coach én beheert hij alles.
--   De rol admin blijft werken zoals voorheen.
-- - titel: wat een klant op de keuzekaart ziet, bv. "Personal coach · kracht en vetverlies".
-- - neemt_klanten_aan: of de coach op de aanmeldpagina verschijnt (stap 5).
-- Een coach wijzigt deze velden nooit zelf: rechtstreekse wijzigingen aan profiles blijven dicht; beheer gaat via de
-- server (/api/v2/beheer), die de bevoegdheid nakijkt.
begin;

alter table public.profiles add column if not exists platformbeheerder boolean not null default false;
alter table public.profiles add column if not exists titel text check(titel is null or char_length(btrim(titel)) between 2 and 80);
alter table public.profiles add column if not exists neemt_klanten_aan boolean not null default true;

-- Wie het platform beheert: de rol admin, of een coach met de vlag platformbeheerder.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and (role='admin' or (role='coach' and platformbeheerder)));
$$;
create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
 if actor is null then raise exception using errcode='PT401',message='AUTH_REQUIRED';end if;
 if not exists(select 1 from public.profiles where id=actor and (role='admin' or (role='coach' and platformbeheerder))) then raise exception using errcode='PT403',message='ADMIN_REQUIRED';end if;
 return actor;
end;$$;

create or replace function private.can_manage(owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles actor where actor.id=auth.uid()
 and (actor.role='admin' or (actor.role='coach' and actor.platformbeheerder) or (actor.role='coach' and exists(
  select 1 from public.profiles client where client.id=owner and client.role='client'
  and (client.coach_id=actor.id or (actor.zaakbeheerder and client.zaak_id=actor.zaak_id))))));
$$;

-- Samenhang: platformbeheerder alleen voor coaches en beheerders, en er blijft altijd minstens één platformbeheerder.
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
 if new.role not in ('coach','admin') then new.platformbeheerder := false;end if;
 if tg_op='UPDATE' then
  if old.role='coach' and new.role<>'coach' and exists(select 1 from public.profiles where coach_id=old.id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  if old.role='coach' and new.zaak_id<>old.zaak_id and exists(select 1 from public.profiles where coach_id=old.id) then raise exception using errcode='PT409',message='COACH_HAS_CLIENTS';end if;
  -- Wie nu het platform beheert en dat straks niet meer doet: nooit zichzelf, en nooit de laatste.
  if (old.role='admin' or (old.role='coach' and old.platformbeheerder)) and not (new.role='admin' or (new.role='coach' and new.platformbeheerder)) then
   if auth.uid()=old.id then raise exception using errcode='PT409',message='SELF_ROLE_CHANGE';end if;
   if (select count(*) from public.profiles where role='admin' or (role='coach' and platformbeheerder))<=1 then raise exception using errcode='PT409',message='LAST_ADMIN';end if;
  end if;
  new.version := old.version+1;new.updated_at := clock_timestamp();
 end if;
 return new;
end;$$;

-- De lijst op de beheerpagina krijgt de zaak en de nieuwe velden erbij.
create or replace function private.admin_profiles(p_query text default '',p_role text default null,p_offset integer default 0,p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 perform private.require_admin();
 if p_query is null or length(btrim(p_query))>120 or p_offset is null or p_offset<0 or p_limit is null or p_limit<1 or p_limit>100 or (p_role is not null and p_role not in ('client','coach','admin')) then raise exception using errcode='PT400',message='VALIDATION';end if;
 with filtered as (
  select p.id,p.email,p.voornaam,p.role,p.coach_id,p.version,p.updated_at,c.email coach_email,c.voornaam coach_voornaam,
   p.zaak_id,z.naam zaak_naam,p.zaakbeheerder,p.platformbeheerder,p.titel,p.neemt_klanten_aan
  from public.profiles p left join public.profiles c on c.id=p.coach_id left join public.zaken z on z.id=p.zaak_id
  where (p_role is null or p.role=p_role)
   and (btrim(p_query)='' or strpos(lower(coalesce(p.voornaam,'')),lower(btrim(p_query)))>0 or strpos(lower(p.email),lower(btrim(p_query)))>0)
 ),page as (
  select * from filtered order by lower(coalesce(voornaam,'')),lower(email),id offset p_offset limit p_limit
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by lower(coalesce(voornaam,'')),lower(email),id) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
 return result;
end;$$;

commit;
