-- Local synthetic transaction. Run as postgres; all fixtures roll back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','coach@mdk.example','{"role":"admin"}'),
 ('10000000-0000-4000-8000-000000000002','alice@mdk.example','{}'),
 ('10000000-0000-4000-8000-000000000003','bob@mdk.example','{}');
do $$ begin
 if (select role from public.profiles where email='coach@mdk.example') <> 'client' then raise exception 'metadata escalated role'; end if;
end $$;
update public.profiles set role='coach' where email='coach@mdk.example';
update public.profiles set coach_id='10000000-0000-4000-8000-000000000001' where email='alice@mdk.example';
insert into public.feedback(user_id,log_date,status,author_id,data) values
 ('10000000-0000-4000-8000-000000000002',current_date,'draft','10000000-0000-4000-8000-000000000001','{"text":"Private draft"}'),
 ('10000000-0000-4000-8000-000000000002',current_date,'published','10000000-0000-4000-8000-000000000001','{"text":"Published"}');
insert into public.coach_notes(user_id,author_id,data) values ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','{"text":"Private note"}');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
do $$ begin
 if (select count(*) from public.profiles) <> 1 then raise exception 'client profile isolation failed'; end if;
 if (select count(*) from public.feedback) <> 1 then raise exception 'draft leaked to client'; end if;
 if exists(select 1 from public.coach_notes) then raise exception 'private note leaked to client'; end if;
 begin
  update public.profiles set role='admin' where id=auth.uid();
  raise exception 'direct profile update succeeded';
 exception when insufficient_privilege then null; end;
 if (select role from public.profiles where id=auth.uid()) <> 'client' then raise exception 'client escalated own role'; end if;
 insert into public.daily_logs(user_id,log_date,data) values(auth.uid(),current_date,'{"energie":7}');
 begin
  insert into public.daily_logs(user_id,log_date) values('10000000-0000-4000-8000-000000000003',current_date);
  raise exception 'cross-client write succeeded';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.feedback(user_id,log_date,data) values(auth.uid(),current_date,'{"text":"Forged coach"}');
  raise exception 'client forged coach feedback';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
do $$ declare author uuid; begin
 if (select count(*) from public.profiles) <> 2 then raise exception 'assigned client visibility failed'; end if;
 if (select count(*) from public.feedback) <> 2 then raise exception 'coach cannot read drafts'; end if;
 if (select count(*) from public.coach_notes) <> 1 then raise exception 'coach cannot read private notes'; end if;
 insert into public.feedback(user_id,log_date,author_id,data) values('10000000-0000-4000-8000-000000000002',current_date,'10000000-0000-4000-8000-000000000003','{"text":"Legitimate"}') returning author_id into author;
 if author <> auth.uid() then raise exception 'author attribution spoofed'; end if;
 begin
  insert into public.feedback(user_id,log_date,data) values('10000000-0000-4000-8000-000000000003',current_date,'{"text":"Unassigned"}');
  raise exception 'coach wrote unassigned client';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
\echo 'Local RLS scenarios passed; fixtures rolled back.'
