-- Het MDK'tje van de coach: de gesprekken die een coach per klant voert, bewaard bij die klant
-- (beslissing Maxime, 25/11/2026).
--
-- Alleen de coach die het gesprek voerde leest en schrijft het, en alleen zolang de klant bij hem hoort
-- (private.can_manage). De klant zelf leest ze niet: er is geen policy voor hem. Een beheerder leest alleen zijn
-- eigen gesprekken. Wordt de klant of de coach verwijderd, dan gaan de gesprekken mee weg.
-- Per coach en klant blijven de 30 recentste gesprekken staan.

create table public.coach_mdktje_gesprekken(
 id uuid primary key default gen_random_uuid(),
 coach_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 klant_id uuid not null references public.profiles(id) on delete cascade,
 titel text not null check(length(titel) between 1 and 80),
 berichten jsonb not null check(jsonb_typeof(berichten)='array' and jsonb_array_length(berichten) between 1 and 40 and length(berichten::text)<=200000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(coach_id<>klant_id)
);
create index coach_mdktje_gesprekken_klant on public.coach_mdktje_gesprekken(coach_id,klant_id,updated_at desc,id);
alter table public.coach_mdktje_gesprekken enable row level security;
create policy coach_mdktje_gesprekken_read on public.coach_mdktje_gesprekken for select to authenticated
 using(coach_id=(select auth.uid()) and private.can_manage(klant_id));
create policy coach_mdktje_gesprekken_insert on public.coach_mdktje_gesprekken for insert to authenticated
 with check(coach_id=(select auth.uid()) and private.can_manage(klant_id));
create policy coach_mdktje_gesprekken_update on public.coach_mdktje_gesprekken for update to authenticated
 using(coach_id=(select auth.uid()) and private.can_manage(klant_id))
 with check(coach_id=(select auth.uid()) and private.can_manage(klant_id));
create policy coach_mdktje_gesprekken_delete on public.coach_mdktje_gesprekken for delete to authenticated
 using(coach_id=(select auth.uid()) and private.can_manage(klant_id));
revoke all on public.coach_mdktje_gesprekken from anon,authenticated;
grant select,insert,update,delete on public.coach_mdktje_gesprekken to authenticated,service_role;

-- Bij elke wijziging: het tijdstip bijwerken. Coach, klant en aanmaakdatum liggen vast.
create function private.touch_coach_mdktje_gesprek() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 new.updated_at=now(); new.coach_id=old.coach_id; new.klant_id=old.klant_id; new.created_at=old.created_at;
 return new;
end; $$;
revoke all on function private.touch_coach_mdktje_gesprek() from public,anon,authenticated;
create trigger coach_mdktje_gesprekken_touch before update on public.coach_mdktje_gesprekken
 for each row execute function private.touch_coach_mdktje_gesprek();

-- Na een nieuw gesprek: wat buiten de 30 recentste van deze coach bij deze klant valt, gaat weg. De functie loopt
-- met de rechten van de coach zelf, dus de policies hierboven gelden.
create function private.coach_mdktje_gesprekken_opruimen() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.coach_mdktje_gesprekken where coach_id=new.coach_id and klant_id=new.klant_id and id in (
  select id from public.coach_mdktje_gesprekken where coach_id=new.coach_id and klant_id=new.klant_id order by updated_at desc,id offset 30);
 return null;
end; $$;
revoke all on function private.coach_mdktje_gesprekken_opruimen() from public,anon,authenticated;
create trigger coach_mdktje_gesprekken_opruimen after insert on public.coach_mdktje_gesprekken
 for each row execute function private.coach_mdktje_gesprekken_opruimen();
