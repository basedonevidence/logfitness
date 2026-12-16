-- Kompas: een lid zet ook zijn eigen doelen (11/12/2026, vraag van Maxime): een doelgewicht, een vetpercentage,
-- een spiermassa, een gewicht op één oefening, een aantal workouts dit jaar en de onderhoudscalorieën. Ze staan
-- in dezelfde doelenrij als de voedingsdoelen. Tot nu mocht een Kompas-lid alleen de voedingsgetallen en de
-- stappen wijzigen; deze versie van de bewaker laat ook de nieuwe getallen toe, en één tekstveld: de naam van de
-- oefening. Alles wat van de coach is (fase, doel, afspraken en elke andere sleutel) moet gelijk blijven.

create or replace function private.guard_kompas_targets() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor_role text; prev public.targets; key text; value jsonb; any_target boolean := false;
 numeric_keys text[] := array['target_kcal','target_eiwit_g','target_kh_g','target_vet_g','target_vezels_g','target_stappen','target_eiwit','target_kh','target_vet','target_vezels',
  'doel_gewicht_kg','doel_vet_pct','doel_spiermassa_kg','doel_oefening_kg','doel_workouts_jaar','onderhoud_kcal'];
 text_keys text[] := array['doel_oefening'];
 limits jsonb := '{"target_kcal":15000,"target_eiwit_g":1500,"target_kh_g":3000,"target_vet_g":1000,"target_vezels_g":300,"target_stappen":100000,"target_eiwit":1500,"target_kh":3000,"target_vet":1000,"target_vezels":300,
  "doel_gewicht_kg":400,"doel_vet_pct":70,"doel_spiermassa_kg":200,"doel_oefening_kg":1500,"doel_workouts_jaar":1000,"onderhoud_kcal":15000}'::jsonb;
begin
 if auth.uid() is null or new.user_id<>auth.uid() then return new; end if;
 select role into actor_role from public.profiles where id=auth.uid();
 if actor_role<>'client' then return new; end if;
 if not private.kompas_enabled(new.user_id) then raise exception using errcode='PT403',message='KOMPAS_REQUIRED'; end if;
 if jsonb_typeof(new.data)<>'object' or new.valid_from>current_date+1 then raise exception using errcode='PT400',message='VALIDATION'; end if;
 select * into prev from public.targets t where t.user_id=new.user_id order by t.valid_from desc,t.id desc limit 1;
 if found and new.valid_from<prev.valid_from then raise exception using errcode='PT400',message='VALIDATION'; end if;
 -- Everything except the client's own targets must equal the latest version (or be absent when there is none).
 if (new.data - numeric_keys - text_keys - 'authored_by') is distinct from (coalesce(prev.data,'{}'::jsonb) - numeric_keys - text_keys - 'authored_by') then
  raise exception using errcode='PT403',message='KOMPAS_TARGET_FIELDS';
 end if;
 for key,value in select * from jsonb_each(new.data) loop
  if key=any(numeric_keys) then
   if jsonb_typeof(value) not in ('null','number') then raise exception using errcode='PT400',message='VALIDATION'; end if;
   if jsonb_typeof(value)='number' then
    if (value#>>'{}')::numeric<0 or (value#>>'{}')::numeric>(limits->>key)::numeric then raise exception using errcode='PT400',message='VALIDATION'; end if;
    any_target := true;
   end if;
  elsif key=any(text_keys) then
   if jsonb_typeof(value) not in ('null','string') or char_length(value#>>'{}')>80 then raise exception using errcode='PT400',message='VALIDATION'; end if;
  end if;
 end loop;
 if not any_target then raise exception using errcode='PT400',message='VALIDATION'; end if;
 new.data := new.data||jsonb_build_object('authored_by','client');
 return new;
end;$$;
revoke all on function private.guard_kompas_targets() from public,anon,authenticated;
