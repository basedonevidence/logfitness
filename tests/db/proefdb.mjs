// Proefdatabank voor Loggen 2 zonder Docker (26/11/2026): Postgres in Node via PGlite, met een minimale nabootsing
// van wat Supabase levert (rollen, auth.uid/jwt, auth.users, storage). Daarop draaien alle migraties uit de repo, in
// volgorde. Zo kunnen we nieuwe migraties en toegangsregels echt uitvoeren voor ze naar Supabase gaan.
// Niet nagebootst: de echte aanmelding (tokens), opslag van bestanden, cron. Alleen wat de SQL nodig heeft.
import {PGlite} from '@electric-sql/pglite';
import {readdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export const REPO=new URL('../..',import.meta.url).pathname;
const MAP=path.join(REPO,'supabase','migrations');

const SUPABASE=`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon,authenticated,service_role;
-- Zoals Supabase: nieuwe tabellen, reeksen en functies in public krijgen standaard rechten voor de API-rollen.
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
create schema auth; create schema storage; create schema extensions;
grant usage on schema auth to anon,authenticated,service_role; grant usage on schema storage to anon,authenticated,service_role;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
grant execute on all functions in schema auth to anon,authenticated,service_role;
create table auth.users(id uuid primary key,email text,phone text,raw_user_meta_data jsonb not null default '{}',raw_app_meta_data jsonb not null default '{}',created_at timestamptz not null default now(),last_sign_in_at timestamptz,banned_until timestamptz);
create table auth.identities(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade);
create table auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade);
create type auth.factor_status as enum('unverified','verified'); create type auth.factor_type as enum('totp','webauthn','phone');
create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,friendly_name text,factor_type auth.factor_type not null default 'totp',status auth.factor_status not null default 'unverified',created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[],created_at timestamptz default now());
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text,owner uuid,owner_id text,metadata jsonb,created_at timestamptz default now(),updated_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant all on storage.objects to authenticated,service_role;
`;

export function migraties(){return readdirSync(MAP).filter(f=>f.endsWith('.sql')).sort();}

// Een nieuwe databank met alle migraties. `extra` zijn bijkomende SQL-bestanden (pad) die erna lopen.
export async function maakDb({extra=[],tot=null}={}){
 const db=new PGlite();
 await db.exec(SUPABASE);
 for(const naam of migraties()){
  if(tot&&naam>tot)break;
  try{await db.exec(readFileSync(path.join(MAP,naam),'utf8'));}
  catch(fout){fout.message=`migratie ${naam}: ${fout.message}`;throw fout;}
 }
 for(const bestand of extra){
  try{await db.exec(readFileSync(bestand,'utf8'));}
  catch(fout){fout.message=`${path.basename(bestand)}: ${fout.message}`;throw fout;}
 }
 return db;
}

// Een gebruiker aanmaken zoals Supabase dat doet: een rij in auth.users, het profiel volgt via de trigger.
export async function gebruiker(db,{email,voornaam='Test',rol='client',coach=null,zaak=null,zaakbeheerder=false}={}){
 const id=randomUUID();email??=`${id.slice(0,8)}@proef.test`;
 await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[id,email,{voornaam}]);
 const velden={role:rol,coach_id:coach};
 if(zaak)velden.zaak_id=zaak;
 if(zaakbeheerder)velden.zaakbeheerder=true;
 const sets=Object.keys(velden).map((k,i)=>`${k}=$${i+2}`).join(',');
 await db.query(`update public.profiles set ${sets} where id=$1`,[id,...Object.values(velden)]);
 return id;
}

// Een code uit de app op een account zetten, zoals Supabase dat bijhoudt (auth.mfa_factors).
export async function tweedeFactor(db,userId,{status='verified'}={}){
 return (await db.query('insert into auth.mfa_factors(user_id,status) values($1,$2) returning id',[userId,status])).rows[0].id;
}

// Een vraag stellen als een aangemelde gebruiker (rol authenticated, met de claims van zijn token), in een transactie
// die daarna teruggedraaid wordt. Geeft {rijen} of {fout}.
export async function als(db,userId,sql,params=[],{aal='aal1'}={}){
 const claims=JSON.stringify(userId?{sub:userId,role:'authenticated',aal}:{role:'anon'});
 try{
  return await db.transaction(async tx=>{
   await tx.query(`select set_config('request.jwt.claims',$1,true)`,[claims]);
   await tx.exec(`set local role ${userId?'authenticated':'anon'}`);
   const uit=await tx.query(sql,params);
   await tx.rollback();
   return {rijen:uit.rows};
  });
 }catch(fout){
  if(fout?.message?.includes('Transaction rolled back'))return {rijen:[]};
  return {fout:fout.message};
 }
}
// Zelfde, maar de wijziging blijft bewaard.
export async function alsBlijvend(db,userId,sql,params=[],{aal='aal1'}={}){
 const claims=JSON.stringify(userId?{sub:userId,role:'authenticated',aal}:{role:'anon'});
 try{
  return await db.transaction(async tx=>{
   await tx.query(`select set_config('request.jwt.claims',$1,true)`,[claims]);
   await tx.exec(`set local role ${userId?'authenticated':'anon'}`);
   const uit=await tx.query(sql,params);
   return {rijen:uit.rows};
  });
 }catch(fout){return {fout:fout.message};}
}
