-- Persoonlijke voortgangsrapporten: één rij per rapportversie, met de bevroren inhoud en
-- de verzendstatus. De PDF zelf staat in een private bucket en wordt nooit rechtstreeks
-- uitgeserveerd: een serverroute controleert eerst of deze coach bij deze klant mag.
--
-- Waarom een versie per voorvertoning: de goedkeuring moet aan exact de PDF hangen die de
-- coach zag. Door elke voorvertoning als eigen rij met eigen bestand te bewaren, kan een
-- latere log de al goedgekeurde bijlage niet meer veranderen.

create table public.client_reports(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  coach_id uuid not null references public.profiles(id),
  period_from date not null,
  period_to date not null,
  template text not null check (template in ('highlights','verdieping','compleet')),
  status text not null default 'concept'
    check (status in ('concept','verzenden','geaccepteerd','mislukt','onzeker')),
  spec jsonb not null default '{}'::jsonb check (jsonb_typeof(spec)='object'),
  pdf_path text,
  pdf_bytes integer check (pdf_bytes is null or pdf_bytes > 0),
  pdf_sha256 text check (pdf_sha256 is null or pdf_sha256 ~ '^[0-9a-f]{64}$'),
  paginas smallint check (paginas is null or paginas between 1 and 12),
  recipient text,
  subject text,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  send_started_at timestamptz,
  send_settled_at timestamptz,
  provider_message_id text,
  send_error text,
  superseded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_reports_period check (period_from <= period_to),
  -- Verzenden kan alleen na goedkeuring, en een goedgekeurde versie heeft een ontvanger.
  constraint client_reports_approved check (
    status = 'concept' or (approved_at is not null and recipient is not null and pdf_path is not null)
  )
);
create index client_reports_client on public.client_reports(user_id, created_at desc);
create index client_reports_coach on public.client_reports(coach_id, created_at desc);
-- Per klant hoogstens één actief concept: oudere concepten worden vervangen verklaard.
create unique index client_reports_actief_concept on public.client_reports(user_id)
  where status = 'concept' and superseded_at is null;

alter table public.client_reports enable row level security;
-- De coach van deze klant (en een beheerder) ziet alles; de klant ziet enkel wat echt verstuurd is.
create policy client_reports_read on public.client_reports for select to authenticated
  using (private.can_manage(user_id) or (user_id = (select auth.uid()) and status = 'geaccepteerd'));
-- Schrijven gebeurt uitsluitend door de server met de servicesleutel. Geen insert- of
-- update-policy voor authenticated: de browser mag een rapport nooit rechtstreeks aanpassen.
revoke all on public.client_reports from anon, authenticated;
grant select on public.client_reports to authenticated;
-- De server uitdrukkelijk: Supabase geeft een nieuwe tabel in public sinds 30/10/2026 niet meer vanzelf rechten.
grant select, insert, update, delete on public.client_reports to service_role;

create or replace function private.touch_client_report() returns trigger
language plpgsql security definer set search_path='' as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger client_reports_touch before update on public.client_reports
  for each row execute function private.touch_client_report();

-- Eén verzending per goedgekeurde versie. Dit is de serverzijdige grendel: een uitgeschakelde
-- knop houdt dubbelklikken tegen, maar niet twee gelijktijdige verzoeken of een herhaling na
-- een time-out. Alleen de eerste oproep krijgt 'true' terug en mag echt versturen.
create or replace function private.report_claim_send(p_report uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare gewonnen boolean;
begin
  update public.client_reports
     set status = 'verzenden', send_started_at = now(), send_error = null
   where id = p_report and status in ('concept','mislukt') and approved_at is not null
  returning true into gewonnen;
  return coalesce(gewonnen, false);
end;
$$;

-- Het resultaat van een poging vastleggen. 'onzeker' hoort bij een time-out waarbij de
-- maildienst het bericht misschien al aanvaard heeft; dan mag er niet blind opnieuw.
create or replace function private.report_settle_send(
  p_report uuid, p_status text, p_message_id text default null, p_error text default null
) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_status not in ('geaccepteerd','mislukt','onzeker') then
    raise exception using errcode='22023', message='REPORT_STATUS_INVALID';
  end if;
  update public.client_reports
     set status = p_status, send_settled_at = now(),
         provider_message_id = coalesce(p_message_id, provider_message_id),
         send_error = p_error
   where id = p_report and status = 'verzenden';
end;
$$;

revoke all on function private.report_claim_send(uuid) from public, anon, authenticated;
revoke all on function private.report_settle_send(uuid,text,text,text) from public, anon, authenticated;

-- Private bucket voor de PDF's. Geen enkele policy voor authenticated: alleen de servicesleutel
-- komt erbij, en de app serveert het bestand via een route die de toegang controleert.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('client-reports','client-reports', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- PostgREST ziet alleen het public-schema. Vandaar dunne omhullingen, zoals overal in dit
-- project. Ze staan uitsluitend open voor de servicesleutel: de browser mag een verzending
-- nooit zelf vastzetten of afronden.
create or replace function public.report_claim_send(p_report uuid) returns boolean
language sql security definer set search_path='' as $$ select private.report_claim_send(p_report); $$;
create or replace function public.report_settle_send(
  p_report uuid, p_status text, p_message_id text default null, p_error text default null
) returns void
language sql security definer set search_path='' as $$ select private.report_settle_send(p_report,p_status,p_message_id,p_error); $$;
revoke all on function public.report_claim_send(uuid) from public, anon, authenticated;
revoke all on function public.report_settle_send(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.report_claim_send(uuid) to service_role;
grant execute on function public.report_settle_send(uuid,text,text,text) to service_role;
