-- Inhoudswacht voor de vier logsoorten in de databank (22/12/2026).
--
-- Waarom: de toegangsregels laten een klant (en zijn coach) rechtstreeks in daily_logs, nutrition_logs,
-- workout_logs en body_metrics schrijven, zonder langs /api/v2/log/save en de inhoudsregels van
-- assets/services/log-regels.js te gaan. De databank keek tot nu alleen na dat data een object is.
--
-- Wat deze wacht doet: een DEELVERZAMELING van de serverregels, en op elk punt even streng of ruimer.
-- Alles wat de server goedkeurt, komt hier dus altijd door; de serverroute schrijft zelf met de sessie
-- van de gebruiker en mag door deze wacht nooit geweigerd worden. Concreet:
--   - alle vier: de inhoud is hoogstens 131.072 tekens als tekst. De server laat 64.000 tekens compacte JSON toe;
--     jsonb zet daar een spatie bij na elke dubbele punt en komma. Ook de volste dag die de server kan maken, met
--     elk antwoord van het dagboek op zijn langst, blijft daaronder. Enkel honderden getallen als 1e-300 in één log
--     gaan erover, en die maakt geen enkel formulier. Een rij die al groter was, mag veranderen zolang ze niet groeit;
--   - daglog: de getallen van het formulier binnen hun grenzen (als getal, of als tekst in de strikte vorm
--     "76,5" of "76.5"; andere tekst laat de wacht door), en geen tekst langer dan 2000 tekens;
--   - meting: de meetwaarden binnen hun grenzen (getal, leeg of null);
--   - voeding: items is een lijst van hoogstens 60 objecten, voedingswaarden binnen hun grenzen, naam hoogstens 300 tekens;
--   - workout: sets is een lijst van hoogstens 300 objecten, herhalingen, gewicht, RPE, setnummer, duur en afstand
--     binnen hun grenzen.
-- Getallen worden als float8 vergeleken, zoals JavaScript dat doet; zo kan een grensgeval hier niet strenger zijn.
--
-- Wat ze bewust NIET doet, om de apps die nu live staan niet te breken:
--   - Bij een wijziging telt alleen wat verandert. Een oude rij met een waarde van voor de regels (import uit
--     Loggen 1, een oudere app) blijft bewerkbaar, ook voor de koppeling met Apple Gezondheid, die velden in een
--     bestaande check-in bijwerkt zonder de hele rij opnieuw na te kijken.
--   - Alleen schrijfacties met de rol authenticated of anon. De servicesleutel (imports, beheerscripts) en
--     functies van de databank zelf (security definer) gaan er niet langs.
--   - Geen controle op de datum van een meting (de server rekent in Brusselse tijd) en geen bestaande rijen:
--     er wordt niets opnieuw nagekeken wat al in de databank staat.
-- Een weigering geeft code 23514 (check_violation): PostgREST antwoordt 400, en de web-app en de server tonen
-- daarbij "Controleer de ingevulde waarden.".

create or replace function private.log_getal_ok(waarde jsonb, laagst float8, hoogst float8, geheel boolean, tekst_mag boolean)
returns boolean language plpgsql immutable set search_path='' as $$
declare soort text := jsonb_typeof(waarde); tekst text; n float8;
begin
 if waarde is null or soort='null' then return true; end if;
 if soort='string' then
  tekst := waarde#>>'{}';
  if tekst='' then return true; end if;
  if not tekst_mag then return false; end if;
  -- Alleen de strikte vorm wordt nagekeken; elke andere tekst laat de wacht door (de server is daar strenger).
  if tekst !~ '^-?[0-9]{1,15}([.,][0-9]{1,15})?$' then return true; end if;
  n := replace(tekst,',','.')::float8;
 elsif soort='number' then
  n := (waarde#>>'{}')::float8;
 else
  return false;
 end if;
 return n>=laagst and n<=hoogst and (not geheel or n=trunc(n));
end $$;

create or replace function private.log_inhoud_wacht() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 oud jsonb := case when tg_op='UPDATE' then old.data end;
 regels jsonb; sleutel text; regel jsonb; waarde jsonb; lijst text; element jsonb; aantal int;
begin
 if current_user not in ('authenticated','anon') then return new; end if;
 if oud is not null and new.data is not distinct from oud then return new; end if;
 if jsonb_typeof(new.data) is distinct from 'object' then
  raise exception using errcode='23514',message='LOG_INHOUD',detail='data';
 end if;
 if length(new.data::text)>131072 and (oud is null or length(new.data::text)>length(oud::text)) then
  raise exception using errcode='23514',message='LOG_INHOUD',detail='grootte';
 end if;

 if tg_table_name in ('daily_logs','body_metrics') then
  regels := case tg_table_name
   when 'daily_logs' then '{"gewicht":[20,400],"stappen":[0,200000],"slaapScore":[0,100],"water":[0,20],"hrv":[0,400],"rhr":[20,250],"toiletFreq":[0,50],"energie":[0,10],"stemming":[0,10],"stress":[0,10],"helderheid":[0,10],"spierherstel":[0,10]}'::jsonb
   else '{"weight":[20,400],"fat_pct":[1,75],"muscle":[5,150],"water_pct":[10,90],"visceral":[0,60],"bmr":[300,10000],"metabolic_age":[5,120],"bone_mass":[0.5,10],"waist_cm":[30,250],"fat_free_mass_kg":[10,250],"biceps_mm":[0,100],"triceps_mm":[0,100],"rug_mm":[0,100],"buik_mm":[0,100],"som_mm":[0,500]}'::jsonb
  end;
  for sleutel,regel in select * from jsonb_each(regels) loop
   waarde := new.data->sleutel;
   if oud is not null and waarde is not distinct from oud->sleutel then continue; end if;
   if not private.log_getal_ok(waarde,(regel->>0)::float8,(regel->>1)::float8,false,tg_table_name='daily_logs') then
    raise exception using errcode='23514',message='LOG_INHOUD',detail=sleutel;
   end if;
  end loop;
  if tg_table_name='daily_logs' then
   for sleutel,waarde in select * from jsonb_each(new.data) loop
    if jsonb_typeof(waarde)='string' and char_length(waarde#>>'{}')>2000 and (oud is null or waarde is distinct from oud->sleutel) then
     raise exception using errcode='23514',message='LOG_INHOUD',detail=sleutel;
    end if;
   end loop;
  end if;
  return new;
 end if;

 lijst := case tg_table_name when 'nutrition_logs' then 'items' when 'workout_logs' then 'sets' end;
 if lijst is null then return new; end if;
 if oud is not null and new.data->lijst is not distinct from oud->lijst then return new; end if;
 if jsonb_typeof(new.data->lijst) is distinct from 'array' then
  raise exception using errcode='23514',message='LOG_INHOUD',detail=lijst;
 end if;
 aantal := jsonb_array_length(new.data->lijst);
 if aantal>(case lijst when 'items' then 60 else 300 end) then
  raise exception using errcode='23514',message='LOG_INHOUD',detail=lijst;
 end if;
 regels := case lijst
  when 'items' then '{"grams":[0,20000,false],"kcal":[0,20000,false],"eiwit":[0,5000,false],"kh":[0,5000,false],"vet":[0,5000,false],"vezels":[0,5000,false]}'::jsonb
  else '{"reps":[0,1000,true],"weight_kg":[0,1500,false],"rpe":[0,10,false],"set_num":[1,100,true],"duration_min":[0,1440,false],"distance_km":[0,1000,false]}'::jsonb
 end;
 for element in select value from jsonb_array_elements(new.data->lijst) loop
  if jsonb_typeof(element)<>'object' then
   raise exception using errcode='23514',message='LOG_INHOUD',detail=lijst;
  end if;
  for sleutel,regel in select * from jsonb_each(regels) loop
   if not private.log_getal_ok(element->sleutel,(regel->>0)::float8,(regel->>1)::float8,(regel->>2)::boolean,false) then
    raise exception using errcode='23514',message='LOG_INHOUD',detail=sleutel;
   end if;
  end loop;
  if lijst='items' and element ? 'name' and (jsonb_typeof(element->'name') not in ('null','string') or char_length(element->>'name')>300) then
   raise exception using errcode='23514',message='LOG_INHOUD',detail='name';
  end if;
 end loop;
 return new;
end $$;

revoke all on function private.log_getal_ok(jsonb,float8,float8,boolean,boolean) from public,anon,authenticated;
revoke all on function private.log_inhoud_wacht() from public,anon,authenticated;
-- De wacht loopt met de rechten van wie schrijft (security invoker), dus die rol moet de hulpfunctie kunnen oproepen.
grant execute on function private.log_getal_ok(jsonb,float8,float8,boolean,boolean) to authenticated,anon;

do $$ declare t text; begin
 foreach t in array array['daily_logs','nutrition_logs','workout_logs','body_metrics'] loop
  execute format('drop trigger if exists log_inhoud_wacht on public.%I',t);
  execute format('create trigger log_inhoud_wacht before insert or update on public.%I for each row execute function private.log_inhoud_wacht()',t);
 end loop;
end $$;
