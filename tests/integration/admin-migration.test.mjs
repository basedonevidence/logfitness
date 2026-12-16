import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const container='supabase_db_mdk-loggen2';
function psql(database,input){const r=spawnSync('docker',['exec','-i',container,'psql','-U','postgres','-d',database,'-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',timeout:30000});if(r.status!==0)throw new Error(r.stderr||r.error?.message||'Migration replay failed');return r.stdout;}
test('generated admin migration replays from fresh baseline with Supabase default function grants',{timeout:60000},()=>{
 const database=`mdk_admin_replay_${randomUUID().replaceAll('-','').slice(0,12)}`;
 try{
  psql('postgres',`create database ${database};`);
  // Minimal Auth SQL interface in a disposable database. Real Auth/OTP/RLS calls
  // are covered separately by admin.test.mjs, not claimed by this replay test.
  const bootstrap=`create schema auth;
   create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
   create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
   create function auth.uid() returns uuid language sql stable as $$select nullif(auth.jwt()->>'sub','')::uuid$$;
   grant usage on schema auth to anon,authenticated,service_role;
   alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;`;
  const baseline=readFileSync(new URL('../../supabase/migrations/20260909141301_local_v2_baseline.sql',import.meta.url),'utf8');
  const migration=readFileSync(new URL('../../supabase/migrations/20260909152904_admin_profile_management.sql',import.meta.url),'utf8');
  psql(database,`begin;${bootstrap}\n${baseline}\n${migration}\ncommit;`);
  psql(database,`do $$begin
   if has_function_privilege('anon','public.admin_profiles(text,text,integer,integer)','EXECUTE') then raise exception 'anonymous gained exposed admin function through default ACL';end if;
   if has_function_privilege('anon','private.admin_change_profile(text,uuid,uuid,bigint,uuid,text)','EXECUTE') then raise exception 'anonymous gained private definer';end if;
   if has_table_privilege('authenticated','public.profiles','UPDATE') then raise exception 'profile bypass reappeared';end if;
   if has_table_privilege('authenticated','private.admin_audit_events','SELECT,UPDATE,INSERT') then raise exception 'audit directly exposed';end if;
  end;$$;`);
  const checks=readFileSync(new URL('../../supabase/tests/admin.sql',import.meta.url),'utf8');
  assert.match(psql(database,checks),/checks passed/);
 }finally{psql('postgres',`drop database if exists ${database} with (force);`);}
});
