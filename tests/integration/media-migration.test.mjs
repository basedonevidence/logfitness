import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
function psql(database,input){const r=spawnSync('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d',database,'-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',timeout:30000});if(r.status!==0)throw Error(r.stderr||'Migration replay failed');return r.stdout;}
test('media migration replays with private bucket, explicit RPC ACLs and existing admin hardening',{timeout:60000},()=>{
 const database=`mdk_media_replay_${randomUUID().replaceAll('-','').slice(0,12)}`;
 try{
  psql('postgres',`create database ${database};`);
  // These minimal interfaces prove migration/schema behavior, not Storage HTTP.
  // media.test.mjs separately uploads and downloads through real local Storage.
  const bootstrap=`create schema auth;create schema storage;
   create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
   create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
   create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,owner_id text,metadata jsonb,unique(bucket_id,name));
   alter table storage.objects enable row level security;
   grant usage on schema auth,storage to anon,authenticated,service_role;
   grant all on storage.objects to authenticated,service_role;
   alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
   alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`;
  const migrations=['20260909141301_local_v2_baseline.sql','20260909152904_admin_profile_management.sql','20260909155054_private_meal_photos.sql','20260909160058_media_upload_finalization_guard.sql'].map(name=>readFileSync(new URL(`../../supabase/migrations/${name}`,import.meta.url),'utf8')).join('\n');
  const deletionMigration=readFileSync(new URL('../../supabase/migrations/20260909162112_attached_meal_deletion.sql',import.meta.url),'utf8');
  const previousReceipts=`insert into auth.users(id,email,raw_user_meta_data) values ('73333333-3333-4333-8333-333333333333','media-existing-replay@mdk.example.test','{}');
   select set_config('request.jwt.claims','{"role":"service_role"}',true);
   do $$declare a jsonb;begin
    a:=public.media_reserve('73333333-3333-4333-8333-333333333333','74444444-4444-4444-8444-444444444444','image/png',68);perform public.media_begin_delete((a->>'id')::uuid);perform public.media_finish_delete((a->>'id')::uuid);
    a:=public.media_reserve('73333333-3333-4333-8333-333333333333','75555555-5555-4555-8555-555555555555','image/png',68);perform public.media_begin_delete((a->>'id')::uuid);
   end;$$;`;
  psql(database,`begin;${bootstrap}\n${migrations}\n${previousReceipts}\n${deletionMigration}\ncommit;`);
  const checks=`do $$declare f record;begin
   for f in select p.oid,n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and (p.proname like 'media_%' or p.proname in ('guard_nutrition_media','guard_media_object_write')) loop
    if has_function_privilege('anon',f.oid,'EXECUTE') then raise exception 'anon media function privilege: %',f.proname;end if;
    if f.proname not in ('media_can_read','media_can_upload') and has_function_privilege('authenticated',f.oid,'EXECUTE') then raise exception 'authenticated media mutation privilege: %',f.proname;end if;
   end loop;
   if (select count(*) from public.media_assets where owner_id='73333333-3333-4333-8333-333333333333' and deletion_kind='asset' and deleted_nutrition_log_id is null)<>2 then raise exception 'existing deletion receipt backfill failed';end if;
   if not has_function_privilege('service_role','public.media_finish_meal_delete(uuid,uuid,bigint)','EXECUTE') then raise exception 'server cannot finish meal deletion';end if;
   if not has_function_privilege('service_role','public.media_claim_complete(uuid,uuid,uuid)','EXECUTE') then raise exception 'server cannot claim';end if;
   if has_table_privilege('anon','public.media_assets','SELECT') or has_table_privilege('authenticated','public.media_assets','INSERT,UPDATE,DELETE') or has_table_privilege('service_role','public.media_assets','UPDATE') then raise exception 'media forgery ACL';end if;
   if has_table_privilege('authenticated','public.profiles','UPDATE') or has_function_privilege('anon','public.admin_profiles(text,text,integer,integer)','EXECUTE') then raise exception 'admin hardening regressed';end if;
   if not exists(select 1 from storage.buckets where id='nutrition-photos' and not public and file_size_limit=10485760 and cardinality(allowed_mime_types)=3) then raise exception 'bucket missing or public';end if;
   if (select count(*) from pg_policies where schemaname='storage' and tablename='objects')<>2 then raise exception 'unexpected storage policies';end if;
   if not exists(select 1 from pg_trigger where tgname='nutrition_photos_final_write' and tgrelid='storage.objects'::regclass) then raise exception 'missing final Storage guard';end if;
   if not exists(select 1 from pg_index where indexrelid='public.nutrition_logs_one_media_per_owner'::regclass and indisunique) then raise exception 'missing unique attachment index';end if;
  end;$$;
  begin;
  insert into auth.users(id,email,raw_user_meta_data) values ('71111111-1111-4111-8111-111111111111','media-replay@mdk.example.test','{}');
  set local role service_role;
  select set_config('request.jwt.claims','{"role":"service_role"}',true);
  do $$declare asset jsonb;again jsonb;begin
   asset:=public.media_reserve('71111111-1111-4111-8111-111111111111','72222222-2222-4222-8222-222222222222','image/png',68);
   again:=public.media_reserve('71111111-1111-4111-8111-111111111111','72222222-2222-4222-8222-222222222222','image/png',68);
   if asset<>again then raise exception 'reserve is not idempotent';end if;
   if public.media_begin_delete((asset->>'id')::uuid)->>'state'<>'deleting' then raise exception 'delete not begun';end if;
   if public.media_finish_delete((asset->>'id')::uuid)->>'state'<>'deleted' then raise exception 'empty reservation deletion failed';end if;
  end;$$;
  rollback;
  select 'media replay checks passed';`;
  assert.match(psql(database,checks),/media replay checks passed/);
 }finally{psql('postgres',`drop database if exists ${database} with (force);`);}
});
