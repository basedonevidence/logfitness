-- Jouw MDK'tje: bewaarde gesprekken en een harde telling van de vragen (beslissing Maxime, 17/11/2026).
--
-- Gesprekken: de klant ziet zijn eerdere gesprekken terug, op elk toestel. Alleen de klant zelf leest en schrijft
-- ze. De coach en de beheerder lezen ze niet: er is bewust geen policy met private.can_manage.
-- Per klant blijven hoogstens de 50 recentste gesprekken van de voorbije 90 dagen staan.
--
-- Telling: hoeveel vragen een klant stelde, over alle serverexemplaren heen. De tabel is alleen via de functie
-- bereikbaar, zodat een klant zijn eigen telling niet kan wissen.

create table public.mdktje_gesprekken(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 titel text not null check(length(titel) between 1 and 80),
 berichten jsonb not null check(jsonb_typeof(berichten)='array' and jsonb_array_length(berichten) between 1 and 40 and length(berichten::text)<=200000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index mdktje_gesprekken_owner on public.mdktje_gesprekken(user_id,updated_at desc,id);
alter table public.mdktje_gesprekken enable row level security;
create policy mdktje_gesprekken_read on public.mdktje_gesprekken for select to authenticated using(user_id=(select auth.uid()));
create policy mdktje_gesprekken_insert on public.mdktje_gesprekken for insert to authenticated with check(user_id=(select auth.uid()));
create policy mdktje_gesprekken_update on public.mdktje_gesprekken for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy mdktje_gesprekken_delete on public.mdktje_gesprekken for delete to authenticated using(user_id=(select auth.uid()));
revoke all on public.mdktje_gesprekken from anon,authenticated;
grant select,insert,update,delete on public.mdktje_gesprekken to authenticated,service_role;

-- Bij elke wijziging: het tijdstip bijwerken. Eigenaar en aanmaakdatum liggen vast.
create function private.touch_mdktje_gesprek() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 new.updated_at=now(); new.user_id=old.user_id; new.created_at=old.created_at;
 return new;
end; $$;
revoke all on function private.touch_mdktje_gesprek() from public,anon,authenticated;
create trigger mdktje_gesprekken_touch before update on public.mdktje_gesprekken
 for each row execute function private.touch_mdktje_gesprek();

-- Na een nieuw gesprek: wat ouder is dan 90 dagen of buiten de 50 recentste valt, gaat weg. De functie loopt
-- met de rechten van de klant zelf, dus de policies hierboven gelden: ze raakt alleen zijn eigen gesprekken.
create function private.mdktje_gesprekken_opruimen() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 delete from public.mdktje_gesprekken where user_id=new.user_id and updated_at<now()-interval '90 days';
 delete from public.mdktje_gesprekken where user_id=new.user_id and id in (
  select id from public.mdktje_gesprekken where user_id=new.user_id order by updated_at desc,id offset 50);
 return null;
end; $$;
revoke all on function private.mdktje_gesprekken_opruimen() from public,anon,authenticated;
create trigger mdktje_gesprekken_opruimen after insert on public.mdktje_gesprekken
 for each row execute function private.mdktje_gesprekken_opruimen();

-- De telling van de vragen. Geen rechten voor de klant op de tabel zelf.
create table public.mdktje_vragen(
 id bigint generated always as identity primary key,
 user_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now()
);
create index mdktje_vragen_owner on public.mdktje_vragen(user_id,created_at desc);
alter table public.mdktje_vragen enable row level security;
revoke all on public.mdktje_vragen from anon,authenticated;
grant select,insert,update,delete on public.mdktje_vragen to service_role;
create policy mdktje_vragen_service on public.mdktje_vragen for all to service_role using(true) with check(true);

-- Telt de vragen van de aangemelde klant: vandaag (kalenderdag in België) en het voorbije uur. Met p_boek=true
-- wordt er een vraag bijgeteld, tenzij een grens bereikt is. De server geeft de grenzen mee en roept de functie
-- aan met de sessie van de klant. Roept een klant ze zelf aan, dan telt hij alleen vragen bij voor zichzelf.
create function public.mdktje_vraag_teller(p_per_uur integer,p_per_dag integer,p_boek boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 ik uuid=auth.uid();
 dag timestamptz=date_trunc('day',now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels';
 uur timestamptz=now()-interval '1 hour';
 n_dag integer; n_uur integer;
begin
 if ik is null then raise exception 'Authentication required'; end if;
 if p_per_uur is null or p_per_dag is null or p_boek is null or p_per_uur not between 1 and 1000 or p_per_dag not between 1 and 1000 then
  raise exception 'Invalid limits';
 end if;
 -- Twee vragen van dezelfde klant tegelijk tellen na elkaar, zodat de grens niet overschreden wordt.
 perform pg_advisory_xact_lock(817325,hashtext(ik::text));
 select count(*) filter(where created_at>=dag),count(*) filter(where created_at>=uur) into n_dag,n_uur
  from public.mdktje_vragen where user_id=ik and created_at>=least(dag,uur);
 if not p_boek then return jsonb_build_object('state','ok','vandaag',n_dag,'uur',n_uur); end if;
 if n_dag>=p_per_dag then return jsonb_build_object('state','dag','vandaag',n_dag,'uur',n_uur); end if;
 if n_uur>=p_per_uur then return jsonb_build_object('state','uur','vandaag',n_dag,'uur',n_uur); end if;
 insert into public.mdktje_vragen(user_id) values(ik);
 delete from public.mdktje_vragen where user_id=ik and created_at<now()-interval '3 days';
 return jsonb_build_object('state','ok','vandaag',n_dag+1,'uur',n_uur+1);
end; $$;
revoke all on function public.mdktje_vraag_teller(integer,integer,boolean) from public,anon;
grant execute on function public.mdktje_vraag_teller(integer,integer,boolean) to authenticated;
