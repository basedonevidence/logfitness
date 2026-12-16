// Tweede factor voor staf in de databank (26/11/2026, doorlichting van de beveiliging, bevinding H1).
// Een coach of beheerder met een ingestelde code krijgt klantgegevens en beheer alleen met een sessie op aal2.
// Draait alle migraties echt (tests/db/proefdb.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {maakDb,gebruiker,als,tweedeFactor} from './db/proefdb.mjs';

const db=await maakDb();
const FITTERS=(await db.query(`insert into public.zaken(naam,slug) values('Fitters Gym','fitters-gym') returning id`)).rows[0].id;
const max=await gebruiker(db,{voornaam:'Max',rol:'coach'});
const jan=await gebruiker(db,{voornaam:'Jan',coach:max});
const lotte=await gebruiker(db,{voornaam:'Lotte',rol:'coach'});
const mia=await gebruiker(db,{voornaam:'Mia',coach:lotte});
const bert=await gebruiker(db,{voornaam:'Bert',rol:'coach',zaak:FITTERS,zaakbeheerder:true});
const cas=await gebruiker(db,{voornaam:'Cas',rol:'coach',zaak:FITTERS});
const piet=await gebruiker(db,{voornaam:'Piet',coach:cas});
const baas=await gebruiker(db,{voornaam:'Baas',rol:'admin'});
await db.query('update public.profiles set platformbeheerder=true where id=$1',[max]);
await db.query(`insert into public.daily_logs(user_id,log_date,request_id,data) values($1,'2026-11-20',gen_random_uuid(),'{"gewicht":80}'),($2,'2026-11-20',gen_random_uuid(),'{"gewicht":70}')`,[jan,mia]);
// Max, Bert en de beheerder hebben een code ingesteld; Lotte nog niet; Cas begon eraan maar bevestigde ze niet.
for(const wie of [max,bert,baas])await tweedeFactor(db,wie);
await tweedeFactor(db,cas,{status:'unverified'});
await tweedeFactor(db,jan);

const AAL2={aal:'aal2'};
const klanten=async(wie,opties)=>(await als(db,wie,`select id from public.profiles where role='client'`,[],opties)).rijen.map(r=>r.id).sort();
const logs=async(wie,opties)=>(await als(db,wie,'select user_id from public.daily_logs',[],opties)).rijen.map(r=>r.user_id).sort();

test('met een ingestelde code en een sessie zonder code: geen klanten, geen logboeken, geen beheer',async()=>{
 assert.deepEqual(await klanten(max),[]);
 assert.deepEqual(await logs(max),[]);
 assert.match((await als(db,max,`select public.admin_profiles('',null,0,50) l`)).fout||'',/MFA_REQUIRED/);
 assert.deepEqual((await als(db,max,'select slug from public.zaken order by slug')).rijen.map(r=>r.slug),['mdk'],'alleen de eigen zaak, niet alle zaken');
 const schrijf=await als(db,max,`update public.daily_logs set data='{"gewicht":1}' where user_id=$1 returning id`,[jan]);
 assert.ok(schrijf.fout||schrijf.rijen.length===0,'niets gewijzigd');
 // Het eigen profiel blijft leesbaar: daarmee stuurt de app hem naar het scherm voor de code.
 assert.deepEqual((await als(db,max,'select role from public.profiles where id=$1',[max])).rijen,[{role:'coach'}]);
});

test('dezelfde coach met de code bevestigd: alles zoals voorheen',async()=>{
 assert.deepEqual(await klanten(max,AAL2),[jan,mia,piet].sort());
 assert.deepEqual(await logs(max,AAL2),[jan,mia].sort());
 const lijst=await als(db,max,`select public.admin_profiles('',null,0,50) l`,[],AAL2);
 assert.equal(lijst.fout,undefined,lijst.fout);
 assert.deepEqual((await als(db,max,'select slug from public.zaken order by slug',[],AAL2)).rijen.map(r=>r.slug),['fitters-gym','mdk']);
 const schrijf=await als(db,max,`update public.daily_logs set data='{"gewicht":81}' where user_id=$1 returning id`,[jan],AAL2);
 assert.equal(schrijf.fout,undefined,schrijf.fout);assert.equal(schrijf.rijen.length,1);
});

test('een beheerder (rol admin) met een code: zonder bevestiging geen beheer, met bevestiging wel',async()=>{
 assert.deepEqual(await klanten(baas),[]);
 assert.match((await als(db,baas,`select public.admin_profiles('',null,0,50) l`)).fout||'',/MFA_REQUIRED/);
 assert.deepEqual(await klanten(baas,AAL2),[jan,mia,piet].sort());
});

test('een zaakbeheerder met een code: zonder bevestiging geen profielen van zijn zaak',async()=>{
 const zonder=(await als(db,bert,'select id from public.profiles order by id')).rijen.map(r=>r.id);
 assert.deepEqual(zonder,[bert]);
 const met=(await als(db,bert,'select id from public.profiles order by id',[],AAL2)).rijen.map(r=>r.id).sort();
 assert.deepEqual(met,[bert,cas,piet].sort());
});

test('een coach zonder code werkt zoals voorheen; een niet bevestigde code telt niet',async()=>{
 assert.deepEqual(await klanten(lotte),[mia]);
 assert.deepEqual(await logs(lotte),[mia]);
 assert.deepEqual(await klanten(cas),[piet]);
});

test('eigen lijsten van de coaches: schrijven vraagt de bevestigde code zodra er een is',async()=>{
 const voeg=(wie,naam,opties)=>als(db,wie,`insert into public.custom_foods(data,created_by) values(jsonb_build_object('name',$2::text),$1) returning id`,[wie,naam],opties);
 assert.match((await voeg(max,'Proefkwark')).fout||'',/row-level security/);
 const met=await voeg(max,'Proefkwark',AAL2);
 assert.equal(met.fout,undefined,met.fout);assert.equal(met.rijen.length,1);
 const lotteMag=await voeg(lotte,'Proefyoghurt');
 assert.equal(lotteMag.fout,undefined,lotteMag.fout);
});

test('een klant merkt niets, ook niet met een eigen code',async()=>{
 assert.deepEqual(await logs(jan),[jan]);
 assert.deepEqual(await logs(mia),[mia]);
 assert.deepEqual(await klanten(jan),[jan]);
});

test('niemand roept de controle zelf aan of leest de codes van een ander',async()=>{
 assert.match((await als(db,jan,'select private.tweede_factor_ok()')).fout||'',/permission denied/);
 assert.match((await als(db,null,'select private.tweede_factor_ok()')).fout||'',/permission denied/);
 assert.match((await als(db,max,'select * from auth.mfa_factors',[],AAL2)).fout||'',/permission denied/);
});
