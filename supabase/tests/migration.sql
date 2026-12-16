-- Local synthetic transaction for the migration register. Run as postgres against the local
-- stack (docker exec -i supabase_db_mdk-loggen2 psql -U postgres -d postgres < supabase/tests/migration.sql);
-- every fixture rolls back. Real PostgREST/Auth behaviour lives in tests/integration/migration-register.test.mjs.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('40000000-0000-4000-8000-000000000001','migration-coach@mdk.example','{}'),
 ('40000000-0000-4000-8000-000000000002','migration-client@mdk.example','{}');
update public.profiles set role='coach' where id='40000000-0000-4000-8000-000000000001';
update public.profiles set coach_id='40000000-0000-4000-8000-000000000001' where id='40000000-0000-4000-8000-000000000002';
-- Without the service claim every register RPC is refused, whatever the database role.
do $$begin
 begin perform public.migration_open_batch('migration-sql-check','src','dst','psql');raise exception 'register opened without service claim';
 exception when sqlstate 'PT403' then if sqlerrm<>'MIGRATION_SERVER_REQUIRED' then raise;end if;end;
end;$$;
set local role service_role;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
do $$declare r jsonb;guard jsonb:='{"email":"migration-client@mdk.example","role":"client","coach_id":"40000000-0000-4000-8000-000000000001"}';
 rows jsonb:='[{"table":"daily_logs","key":"src/daily_logs/1","source_hash":"0000000000000000000000000000000000000000000000000000000000000000","sources":[],"row":{"user_id":"40000000-0000-4000-8000-000000000002","log_date":"2026-01-01","data":{"energie":7}}},
  {"table":"nutrition_logs","key":"src/nutrition_logs/1","source_hash":"0000000000000000000000000000000000000000000000000000000000000000","sources":[],"row":{"user_id":"40000000-0000-4000-8000-000000000002","log_date":"2026-01-01","request_id":"11111111-1111-5111-8111-111111111111","data":{"maaltijd":"lunch","items":[{"name":"Check","kcal":100}]}}}]';
begin
 perform public.migration_open_batch('migration-sql-check','src','dst','psql',null,'{"daily_logs":1,"nutrition_logs":1}');
 r:=public.migration_apply('migration-sql-check','40000000-0000-4000-8000-000000000002',rows,guard);
 if (r->>'inserted')<>'2' then raise exception 'apply inserted %',r->>'inserted';end if;
 if (public.migration_apply('migration-sql-check','40000000-0000-4000-8000-000000000002',rows,guard)->>'inserted')<>'0' then raise exception 'second apply inserted rows';end if;
 if exists(select 1 from public.personal_meals where user_id='40000000-0000-4000-8000-000000000002') then raise exception 'imported meal became a personal meal';end if;
 begin perform public.migration_apply('migration-sql-check','40000000-0000-4000-8000-000000000002',rows,guard||'{"role":"coach"}');raise exception 'guard mismatch accepted';
 exception when sqlstate 'PT409' then if sqlerrm<>'MIGRATION_GUARD_FAILED' then raise;end if;end;
 if (public.migration_commit_batch('migration-sql-check',null)->>'status')<>'committed' then raise exception 'commit not committed';end if;
 update public.daily_logs set data=data||'{"energie":8}' where user_id='40000000-0000-4000-8000-000000000002';
 r:=public.migration_rollback('migration-sql-check',true);
 if (r->>'deleted')<>'1' or (r->>'modified')<>'1' then raise exception 'rollback counts %',r;end if;
 if (select count(*) from public.daily_logs where user_id='40000000-0000-4000-8000-000000000002')<>1 or exists(select 1 from public.nutrition_logs where user_id='40000000-0000-4000-8000-000000000002') then raise exception 'rollback touched the wrong rows';end if;
end;$$;
rollback;
\echo 'Migration register checks passed; all fixtures rolled back.'
