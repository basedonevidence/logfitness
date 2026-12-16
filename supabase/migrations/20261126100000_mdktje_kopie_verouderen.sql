-- De kopie zonder naam van de gesprekken met Jouw MDK'tje (20261118090000): sinds 26/11/2026 (beslissing Maxime)
-- niet meer wissen na een jaar, maar na twee jaar grover maken, zodat ze bruikbaar blijft om het MDK'tje te
-- verbeteren en minder naar één persoon wijst:
--   leeftijd -> het begin van een schijf van vijf jaar (40 betekent 40 tot 44),
--   dag      -> de eerste van de maand,
--   beroep   -> blijft (bewuste keuze: het beroep is voor de verbetering het belangrijkste kenmerk),
--   gewicht  -> stond al op 5 kg afgerond.
-- Vastgelegd in het register van verwerkingen en het privacybeleid (/privacy.html).
alter table public.mdktje_anonieme_gesprekken add column if not exists verouderd boolean not null default false;

create or replace function private.mdktje_anoniem_opruimen() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 update public.mdktje_anonieme_gesprekken
    set leeftijd=case when leeftijd is null then null else greatest(14,(leeftijd/5)*5) end,
        dag=date_trunc('month',dag)::date,
        verouderd=true
  where not verouderd and dag<((now() at time zone 'Europe/Brussels')::date-730);
 return null;
end; $$;
revoke all on function private.mdktje_anoniem_opruimen() from public,anon,authenticated;
grant update on public.mdktje_anonieme_gesprekken to service_role;
