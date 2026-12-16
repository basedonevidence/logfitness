-- Bewaartermijn van een klantdossier (DPIA M14, beslissing Maxime 26/11/2026): wie 2 jaar niet aanmeldde en niets
-- logde, wordt automatisch anoniem. Het logboek (voeding, training, metingen, check-ins, maaltijdfoto's) blijft en is
-- nog te zien in het coachdashboard, op een aparte lijst. Weg gaat alles wat naar de persoon wijst:
--   naam, e-mailadres, gsm en vrije tekst over de persoon in het klantprofiel; de naam in alle notities en feedback
--   (wordt "[naam]"); de chatgesprekken met Jouw MDK'tje; de rapporten (PDF met naam en e-mailadres); de koppeling
--   met de Google-back-up; de sporen van de overzetting uit Loggen 1. Het geboortejaar wordt een schijf van 5 jaar.
--   Aanmelden kan niet meer (de server blokkeert het account bij Supabase Auth).
-- Wat "activiteit" is: aanmelden, een logdag (check-in, voeding, training, meting) of een chat met het MDK'tje.
-- Een klant zonder enige activiteit telt vanaf de dag dat het account gemaakt is.
-- De nachtelijke taak staat in lib/server/account-handler.mjs (actie anonimiseer, via Vercel Cron).

alter table public.profiles add column if not exists geanonimiseerd_op timestamptz;

-- De naam (en het e-mailadres) uit een tekst halen. Alleen hele woorden, hoofdletters maken niet uit.
create or replace function private.zonder_naam(p_tekst text,p_namen text[]) returns text
language plpgsql immutable set search_path='' as $f$
declare n text; uit text:=p_tekst;
begin
 if uit is null then return null; end if;
 -- Het langste eerst: zo gaat een volledig e-mailadres of een volledige naam in één keer weg.
 for n in select x from unnest(coalesce(p_namen,'{}'::text[])) x order by length(x) desc loop
  n:=btrim(coalesce(n,''));
  if length(n)>=2 then
   uit:=regexp_replace(uit,'\m'||regexp_replace(n,'([.*+?^${}()|\[\]\\])','\\\1','g')||'\M','[naam]','gi');
  end if;
 end loop;
 return uit;
end $f$;

-- Een jsonb-veld zonder e-mailadres en zonder naam.
create or replace function private.zonder_naam_json(p_data jsonb,p_namen text[]) returns jsonb
language sql immutable set search_path='' as $f$
 select case when p_data is null then null
  else private.zonder_naam((p_data-'email'-'klant_email')::text,p_namen)::jsonb end;
$f$;

create or replace function private.laatste_activiteit(p_id uuid) returns timestamptz
language sql stable security definer set search_path='' as $f$
 select coalesce(greatest(
  (select u.last_sign_in_at from auth.users u where u.id=p_id),
  (select max(log_date)::timestamptz from public.daily_logs where user_id=p_id),
  (select max(log_date)::timestamptz from public.nutrition_logs where user_id=p_id),
  (select max(log_date)::timestamptz from public.workout_logs where user_id=p_id),
  (select max(log_date)::timestamptz from public.body_metrics where user_id=p_id),
  (select max(updated_at) from public.mdktje_gesprekken where user_id=p_id)
 ),(select created_at from public.profiles where id=p_id));
$f$;

-- De paden van de rapporten (PDF) van een klant, voor de server die ze uit de opslag haalt.
-- Een tabel die (nog) niet bestaat, wordt overgeslagen: niet elke databank heeft alle migraties.
create or replace function private.rapport_paden(p_id uuid) returns text[]
language plpgsql stable security definer set search_path='' as $f$
declare uit text[];
begin
 if to_regclass('public.client_reports') is null then return '{}'::text[]; end if;
 execute 'select coalesce(array_agg(pdf_path) filter (where pdf_path is not null),''{}''::text[]) from public.client_reports where user_id=$1' into uit using p_id;
 return uit;
end $f$;

create or replace function private.anonimiseren_kandidaten(p_dagen integer,p_max integer) returns table(id uuid,laatste timestamptz,rapporten text[])
language sql stable security definer set search_path='' as $f$
 select k.id,k.laatste,private.rapport_paden(k.id) from (
  select p.id,private.laatste_activiteit(p.id) laatste
    from public.profiles p
   where p.role='client' and p.geanonimiseerd_op is null
 ) k
 where k.laatste<now()-make_interval(days=>greatest(p_dagen,365))
 order by k.laatste
 limit least(greatest(p_max,0),100);
$f$;

create or replace function private.anonimiseer_klant(p_id uuid,p_dagen integer) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare
 v_p public.profiles; v_data jsonb; v_auth_mail text; v_mail text; v_naam text; v_namen text[]; v_jaar integer; v_map text; t text;
begin
 select * into v_p from public.profiles where id=p_id for update;
 if v_p.id is null or v_p.role<>'client' or v_p.geanonimiseerd_op is not null then
  return jsonb_build_object('gedaan',false,'reden','geen kandidaat');
 end if;
 if private.laatste_activiteit(p_id)>=now()-make_interval(days=>greatest(p_dagen,365)) then
  return jsonb_build_object('gedaan',false,'reden','actief');
 end if;

 v_mail:='anoniem-'||replace(p_id::text,'-','')||'@anoniem.invalid';
 v_naam:='Anonieme klant '||upper(left(p_id::text,4));
 select data into v_data from public.klant_profielen where user_id=p_id;
 select email into v_auth_mail from auth.users where id=p_id;
 v_namen:=array_remove(
  array[v_p.voornaam,v_data->>'voornaam',v_data->>'naam',v_p.email,v_data->>'email',v_auth_mail]
  ||coalesce(regexp_split_to_array(nullif(btrim(v_data->>'naam'),''),'\s+'),'{}'::text[])
  ||coalesce(regexp_split_to_array(nullif(btrim(v_p.voornaam),''),'\s+'),'{}'::text[]),null);
 v_jaar:=coalesce(
  (select geboortejaar from public.klant_kenmerken where user_id=p_id),
  nullif(substring(coalesce(v_data->>'geboortedatum','') from '((?:19|20)[0-9]{2})'),'')::integer);

 -- Wat alleen over de persoon gaat of niemand nog kan lezen.
 delete from public.mdktje_gesprekken where user_id=p_id;
 delete from public.ai_requests where user_id=p_id;
 if to_regclass('public.client_reports') is not null then execute 'delete from public.client_reports where user_id=$1' using p_id; end if;
 if to_regclass('public.backup_documents') is not null then
  execute 'select folder_id from public.backup_documents where user_id=$1' into v_map using p_id;
  execute 'delete from public.backup_documents where user_id=$1' using p_id;
 end if;
 if to_regclass('private.legacy_memberships') is not null then
  execute 'delete from private.legacy_memberships where email = any($1)'
   using array[lower(v_p.email),lower(coalesce(v_auth_mail,'')),lower(coalesce(v_data->>'email',''))];
 end if;
 if to_regclass('private.migration_records') is not null then
  execute 'update private.migration_records set sources=''[]''::jsonb where user_id=$1 and sources<>''[]''::jsonb' using p_id;
 end if;

 -- Het logboek blijft, zonder naam en e-mailadres.
 foreach t in array array['daily_logs','nutrition_logs','workout_logs','body_metrics','weekly_summaries','targets','programs',
                          'feedback','coach_notes','dag_summaries','personal_meals','consents'] loop
  if to_regclass('public.'||t) is not null then
   execute format('update public.%I set data=private.zonder_naam_json(data,$1) where user_id=$2 and private.zonder_naam_json(data,$1) is distinct from data',t)
    using v_namen,p_id;
  end if;
 end loop;
 if to_regclass('public.coach_mdktje_gesprekken') is not null then
  execute 'update public.coach_mdktje_gesprekken
              set titel=coalesce(nullif(left(private.zonder_naam(titel,$1),80),''''),''Gesprek''),
                  berichten=private.zonder_naam(berichten::text,$1)::jsonb
            where klant_id=$2' using v_namen,p_id;
 end if;
 if to_regclass('private.kompas_operations') is not null then
  execute 'update private.kompas_operations
              set request_payload=private.zonder_naam_json(request_payload,$1),before_state=private.zonder_naam_json(before_state,$1),
                  after_state=private.zonder_naam_json(after_state,$1),result=private.zonder_naam_json(result,$1)
            where target_id=$2' using v_namen,p_id;
 end if;

 update public.klant_profielen
    set email=v_mail,
        data=(private.zonder_naam_json(data,v_namen)-array['voornaam','naam','gsm','geboortedatum','historiek_samenvatting','gezinssituatie'])
             ||jsonb_build_object('email',v_mail)
             ||case when v_jaar is null then '{}'::jsonb else jsonb_build_object('geboortedatum',((v_jaar/5)*5)::text||'-01-01') end
  where user_id=p_id;
 update public.klant_kenmerken set geboortejaar=(geboortejaar/5)*5 where user_id=p_id and geboortejaar is not null;
 update public.profiles set email=v_mail,voornaam=v_naam,geanonimiseerd_op=now() where id=p_id;

 -- Het account bij Supabase Auth: geen e-mailadres of naam meer, geen aanmeldmethode, geen open sessies.
 -- De server blokkeert het account daarnaast (ban) via de Auth-API.
 update auth.users set email=v_mail,raw_user_meta_data='{}'::jsonb,phone=null where id=p_id;
 delete from auth.identities where user_id=p_id;
 delete from auth.sessions where user_id=p_id;

 return jsonb_build_object('gedaan',true,'backup_map',v_map);
end $f$;

revoke all on function private.zonder_naam(text,text[]),private.zonder_naam_json(jsonb,text[]),private.laatste_activiteit(uuid),
 private.anonimiseren_kandidaten(integer,integer),private.anonimiseer_klant(uuid,integer),private.rapport_paden(uuid) from public,anon,authenticated;

-- PostgREST ziet alleen het public-schema: dunne omhullingen, alleen voor de servicesleutel.
create or replace function public.anonimiseren_kandidaten(p_dagen integer default 730,p_max integer default 25) returns table(id uuid,laatste timestamptz,rapporten text[])
language sql stable security definer set search_path='' as $f$ select * from private.anonimiseren_kandidaten(p_dagen,p_max); $f$;
create or replace function public.anonimiseer_klant(p_id uuid,p_dagen integer default 730) returns jsonb
language sql security definer set search_path='' as $f$ select private.anonimiseer_klant(p_id,p_dagen); $f$;
revoke all on function public.anonimiseren_kandidaten(integer,integer),public.anonimiseer_klant(uuid,integer) from public,anon,authenticated;
grant execute on function public.anonimiseren_kandidaten(integer,integer),public.anonimiseer_klant(uuid,integer) to service_role;
