-- Jouw MDK'tje: een kopie van de gesprekken zonder naam, om de regels van het MDK'tje te verbeteren
-- (beslissing Maxime, 18/11/2026).
--
-- klant_kenmerken: geslacht, geboortejaar en beroep, door de klant zelf ingevuld op de pagina Meer. Invullen hoeft
-- niet. Alleen de klant zelf leest en schrijft zijn rij; de coach en de beheerder niet.
--
-- mdktje_anonieme_gesprekken: per vraag een rij met de vraag, het antwoord en enkele kenmerken. Er staat geen
-- gebruikers-id, naam, e-mailadres of tijdstip in, alleen de dag. Alleen de server schrijft (servicesleutel), en
-- alleen als de klant de schakelaar bij Meer niet uitzette. Geen rechten voor klant, coach of beheerder in de app.
-- Rijen ouder dan een jaar gaan weg.

create table public.klant_kenmerken(
 user_id uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
 geslacht text check(geslacht in ('man','vrouw','anders')),
 geboortejaar integer check(geboortejaar between 1900 and 2100),
 beroep text check(length(beroep) between 1 and 60),
 updated_at timestamptz not null default now()
);
alter table public.klant_kenmerken enable row level security;
create policy klant_kenmerken_read on public.klant_kenmerken for select to authenticated using(user_id=(select auth.uid()));
create policy klant_kenmerken_insert on public.klant_kenmerken for insert to authenticated with check(user_id=(select auth.uid()));
create policy klant_kenmerken_update on public.klant_kenmerken for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy klant_kenmerken_delete on public.klant_kenmerken for delete to authenticated using(user_id=(select auth.uid()));
revoke all on public.klant_kenmerken from anon,authenticated;
grant select,insert,update,delete on public.klant_kenmerken to authenticated,service_role;
create trigger touch_updated before update on public.klant_kenmerken for each row execute function private.touch_updated();

create table public.mdktje_anonieme_gesprekken(
 id bigint generated always as identity primary key,
 dag date not null default ((now() at time zone 'Europe/Brussels')::date),
 kenmerken text not null default '' check(length(kenmerken)<=200),
 geslacht text check(geslacht in ('man','vrouw','anders')),
 leeftijd integer check(leeftijd between 14 and 100),
 gewicht_kg integer check(gewicht_kg between 30 and 250),
 beroep text check(length(beroep) between 1 and 60),
 klanttype text check(length(klanttype)<=60),
 beurt integer not null check(beurt between 1 and 40),
 vraag text not null check(length(vraag) between 1 and 2000),
 antwoord text not null check(length(antwoord) between 1 and 8000),
 voorgaand jsonb not null default '[]'::jsonb check(jsonb_typeof(voorgaand)='array' and jsonb_array_length(voorgaand)<=12 and length(voorgaand::text)<=40000),
 met_feiten boolean not null default false,
 met_voorstel boolean not null default false,
 afgekapt boolean not null default false,
 masterprompt text check(length(masterprompt)<=80),
 test boolean not null default false
);
create index mdktje_anonieme_gesprekken_dag on public.mdktje_anonieme_gesprekken(dag desc,id desc);
alter table public.mdktje_anonieme_gesprekken enable row level security;
revoke all on public.mdktje_anonieme_gesprekken from anon,authenticated;
grant select,insert,delete on public.mdktje_anonieme_gesprekken to service_role;
create policy mdktje_anonieme_gesprekken_service on public.mdktje_anonieme_gesprekken for all to service_role using(true) with check(true);

-- Na elke nieuwe rij: wat ouder is dan een jaar, gaat weg.
create function private.mdktje_anoniem_opruimen() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.mdktje_anonieme_gesprekken where dag<((now() at time zone 'Europe/Brussels')::date-365);
 return null;
end; $$;
revoke all on function private.mdktje_anoniem_opruimen() from public,anon,authenticated;
create trigger mdktje_anonieme_gesprekken_opruimen after insert on public.mdktje_anonieme_gesprekken
 for each statement execute function private.mdktje_anoniem_opruimen();
