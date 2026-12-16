// Extra coaches per klant in de databank (27/11/2026): alle migraties draaien echt, in Postgres via PGlite.
// Een extra coach ziet de klant zoals de eigen coach; de koppeling blijft binnen één zaak en vervalt vanzelf als ze
// niet meer klopt. Zie tests/db/proefdb.mjs voor wat van Supabase nagebootst wordt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {maakDb,gebruiker,als,tweedeFactor} from './db/proefdb.mjs';

const MDK='00000000-0000-4000-8000-000000000001';
const db=await maakDb();
const FITTERS=(await db.query("insert into public.zaken(naam,slug) values('Fitters Gym','fitters-gym') returning id")).rows[0].id;

// MDK: coach Lotte met klant Jan, coach Fleur zonder klanten, coach Sam met klant An. Fitters: coach Eva met klant Mia.
const lotte=await gebruiker(db,{voornaam:'Lotte',rol:'coach'});
const fleur=await gebruiker(db,{voornaam:'Fleur',rol:'coach'});
const sam=await gebruiker(db,{voornaam:'Sam',rol:'coach'});
const eva=await gebruiker(db,{voornaam:'Eva',rol:'coach',zaak:FITTERS});
const jan=await gebruiker(db,{voornaam:'Jan',coach:lotte});
const an=await gebruiker(db,{voornaam:'An',coach:sam});
const mia=await gebruiker(db,{voornaam:'Mia',coach:eva});
for(const [id,i] of [[jan,1],[an,2],[mia,3]])await db.query('insert into public.daily_logs(user_id,log_date,data) values($1,current_date,$2)',[id,{stappen:i}]);

const logsVan=async(wie,opties)=>{const uit=await als(db,wie,'select user_id from public.daily_logs',[],opties);assert.equal(uit.fout,undefined,uit.fout);return uit.rijen.map(r=>r.user_id).sort();};
const koppel=(klant,coach)=>db.query('insert into public.klant_coaches(klant_id,coach_id) values($1,$2)',[klant,coach]);
const koppelingen=async()=>(await db.query('select klant_id,coach_id from public.klant_coaches order by 1,2')).rows.map(r=>`${r.klant_id}>${r.coach_id}`);
const zelfde=(a,b)=>assert.deepEqual([...a].sort(),[...b].sort());

test('zonder koppeling ziet een coach alleen zijn eigen klanten',async()=>{
 zelfde(await logsVan(fleur),[]);
 zelfde(await logsVan(lotte),[jan]);
});

test('een extra coach ziet en bewerkt de klant zoals de eigen coach; de eigen coach blijft erbij',async()=>{
 await koppel(jan,fleur);
 zelfde(await logsVan(fleur),[jan]);
 zelfde(await logsVan(lotte),[jan]);
 const profiel=await als(db,fleur,'select id from public.profiles where role=$1',['client']);
 zelfde(profiel.rijen.map(r=>r.id),[jan]);
 const schrijf=await als(db,fleur,"update public.daily_logs set data='{\"stappen\":9}' where user_id=$1 returning user_id",[jan]);
 assert.equal(schrijf.fout,undefined,schrijf.fout);assert.equal(schrijf.rijen.length,1);
 zelfde(await logsVan(sam),[an]);
});

test('een extra coach met een ingestelde code komt alleen binnen met een bevestigde sessie',async()=>{
 await tweedeFactor(db,fleur);
 zelfde(await logsVan(fleur),[]);
 zelfde(await logsVan(fleur,{aal:'aal2'}),[jan]);
 await db.query('delete from auth.mfa_factors where user_id=$1',[fleur]);
});

test('een koppeling blijft binnen één zaak, tussen een klant en een coach',async()=>{
 await assert.rejects(koppel(jan,eva),/ANDERE_ZAAK/);
 await assert.rejects(koppel(lotte,fleur),/CLIENT_REQUIRED/);
 await assert.rejects(koppel(jan,an),/COACH_REQUIRED/);
 await assert.rejects(koppel(jan,jan));
});

test('niemand schrijft rechtstreeks in de koppelingen; lezen mag de coach zelf en wie de klant beheert',async()=>{
 const schrijf=await als(db,lotte,'insert into public.klant_coaches(klant_id,coach_id) values($1,$2)',[an,lotte]);
 assert.ok(schrijf.fout,'een coach kan zichzelf geen klant geven');
 const weg=await als(db,fleur,'delete from public.klant_coaches where klant_id=$1 returning klant_id',[jan]);
 assert.ok(weg.fout||weg.rijen.length===0,'een coach kan geen koppeling wissen');
 assert.equal((await als(db,fleur,'select coach_id from public.klant_coaches')).rijen.length,1);
 assert.equal((await als(db,lotte,'select coach_id from public.klant_coaches')).rijen.length,1);
 assert.equal((await als(db,sam,'select coach_id from public.klant_coaches')).rijen.length,0);
 assert.equal((await als(db,jan,'select coach_id from public.klant_coaches')).rijen.length,0);
});

test('wordt de extra coach de eigen coach, dan vervalt de dubbele koppeling',async()=>{
 await db.query('update public.profiles set coach_id=$2 where id=$1',[jan,fleur]);
 assert.deepEqual(await koppelingen(),[]);
 zelfde(await logsVan(fleur),[jan]);
 zelfde(await logsVan(lotte),[]);
 await db.query('update public.profiles set coach_id=$2 where id=$1',[jan,lotte]);
});

test('verhuist de klant naar een andere zaak, dan vervallen zijn extra coaches',async()=>{
 await koppel(jan,fleur);await koppel(jan,sam);
 assert.equal((await koppelingen()).length,2);
 await db.query('update public.profiles set coach_id=$2 where id=$1',[jan,eva]);
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[jan])).rows[0].zaak_id,FITTERS);
 assert.deepEqual(await koppelingen(),[]);
 zelfde(await logsVan(fleur),[]);
 await db.query('update public.profiles set coach_id=$2 where id=$1',[jan,lotte]);
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[jan])).rows[0].zaak_id,MDK);
});

test('is de coach geen coach meer, of verdwijnt een account, dan vervalt de koppeling',async()=>{
 await koppel(jan,fleur);await koppel(an,fleur);
 await db.query("update public.profiles set role='client' where id=$1",[fleur]);
 assert.deepEqual(await koppelingen(),[]);
 await db.query("update public.profiles set role='coach' where id=$1",[fleur]);
 await koppel(an,fleur);
 await db.query('delete from auth.users where id=$1',[an]);
 assert.deepEqual(await koppelingen(),[]);
});
