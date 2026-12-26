-- Sinds 30/5/2026 krijgt een nieuwe tabel in een nieuw Supabase-project niet meer vanzelf rechten voor de app
-- (https://github.com/orgs/supabase/discussions/45329). Deze drie tabellen rekenden daar nog op: in een nieuw project
-- werkten eigen oefeningen, eigen voedingsmiddelen en rapporten niet ("permission denied for table"). Wie zijn project
-- eerder aanmaakte, merkt er niets van. Wie welke rij mag zien of wijzigen, blijft de zaak van de regels per tabel.
begin;
grant select,insert,update,delete on public.custom_exercises,public.custom_foods to authenticated,service_role;
grant select,insert,update,delete on public.client_reports to service_role;
commit;
