// Zaken in de databank (bouwplan stap 2, 26/11/2026): alle migraties draaien echt, in Postgres via PGlite, en een zaak
// ziet nooit iets van een andere zaak. Zie tests/db/proefdb.mjs voor wat van Supabase nagebootst wordt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {maakDb,gebruiker,als,alsBlijvend} from './db/proefdb.mjs';

const MDK='00000000-0000-4000-8000-000000000001';
const db=await maakDb();
const zaak=async(naam,slug)=>(await db.query('insert into public.zaken(naam,slug) values($1,$2) returning id',[naam,slug])).rows[0].id;
const FITTERS=await zaak('Fitters Gym','fitters-gym');

// MDK: platformbeheerder Max, coach Lotte met klant Jan, coach Sam met klant An.
// Fitters: zaakbeheerder Bert met klant Piet, coach Eva met klant Mia.
const max=await gebruiker(db,{voornaam:'Max',rol:'admin'});
const lotte=await gebruiker(db,{voornaam:'Lotte',rol:'coach'});
const sam=await gebruiker(db,{voornaam:'Sam',rol:'coach'});
const jan=await gebruiker(db,{voornaam:'Jan',coach:lotte});
const an=await gebruiker(db,{voornaam:'An',coach:sam});
const bert=await gebruiker(db,{voornaam:'Bert',rol:'coach',zaak:FITTERS,zaakbeheerder:true});
const eva=await gebruiker(db,{voornaam:'Eva',rol:'coach',zaak:FITTERS});
const piet=await gebruiker(db,{voornaam:'Piet',coach:bert});
const mia=await gebruiker(db,{voornaam:'Mia',coach:eva});
for(const [id,i] of [[jan,1],[an,2],[piet,3],[mia,4]])await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,current_date,$2)`,[id,{stappen:i}]);

const zichtbaar=async(wie,sql,params)=>{const uit=await als(db,wie,sql,params);assert.equal(uit.fout,undefined,uit.fout);return uit.rijen;};
const logsVan=async wie=>(await zichtbaar(wie,'select user_id from public.daily_logs order by user_id')).map(r=>r.user_id).sort();
const profielenVan=async wie=>(await zichtbaar(wie,'select id from public.profiles')).map(r=>r.id).sort();
const zelfde=(a,b)=>assert.deepEqual([...a].sort(),[...b].sort());

test('bestaande accounts en nieuwe accounts komen in MDK',async()=>{
 const r=await db.query('select zaak_id,count(*)::int n from public.profiles group by zaak_id order by n desc');
 assert.deepEqual(r.rows.find(x=>x.zaak_id===MDK)?.n,5);
 const nieuw=await gebruiker(db,{voornaam:'Nieuw'});
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[nieuw])).rows[0].zaak_id,MDK);
 await db.query('delete from auth.users where id=$1',[nieuw]);
});

test('een klant volgt de zaak van zijn coach',async()=>{
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[piet])).rows[0].zaak_id,FITTERS);
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[jan])).rows[0].zaak_id,MDK);
});

test('een gewone coach ziet alleen zijn eigen klanten, ook binnen zijn eigen zaak',async()=>{
 zelfde(await logsVan(lotte),[jan]);
 zelfde(await logsVan(eva),[mia]);
 zelfde(await profielenVan(lotte),[lotte,jan]);
});

test('een zaakbeheerder ziet alle klanten van zijn zaak, en niets van een andere zaak',async()=>{
 zelfde(await logsVan(bert),[piet,mia]);
 zelfde(await profielenVan(bert),[bert,eva,piet,mia]);
});

test('een platformbeheerder ziet alles; een klant alleen zichzelf; wie niet aangemeld is niets',async()=>{
 zelfde(await logsVan(max),[jan,an,piet,mia]);
 zelfde(await logsVan(jan),[jan]);
 const anoniem=await als(db,null,'select count(*)::int n from public.daily_logs');
 assert.ok(anoniem.fout||anoniem.rijen[0].n===0,'niet aangemeld ziet niets');
});

test('schrijven over de grens van een zaak mislukt',async()=>{
 const uit=await als(db,bert,'insert into public.daily_logs(user_id,log_date,data) values($1,current_date - 1,$2) returning id',[jan,{stappen:9}]);
 assert.match(uit.fout||'',/row-level security/);
 const programma=await als(db,eva,'insert into public.programs(user_id,data) values($1,$2) returning id',[an,{program_id:'x'}]);
 assert.match(programma.fout||'',/row-level security/);
 const eigen=await als(db,bert,'insert into public.programs(user_id,data) values($1,$2) returning id',[mia,{program_id:'p'}]);
 assert.equal(eigen.fout,undefined,'een zaakbeheerder mag voor een klant van zijn zaak schrijven');
});

test('een zaakbeheerder ziet nooit de eigen logboeken van een andere coach',async()=>{
 await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,current_date,'{}')`,[eva]);
 assert.ok(!(await logsVan(bert)).includes(eva));
 await db.query('delete from public.daily_logs where user_id=$1',[eva]);
});

test('eigen voedingsmiddelen en oefeningen blijven binnen de zaak',async()=>{
 const lotteVoeding=await alsBlijvend(db,lotte,`insert into public.custom_foods(data) values('{"name":"Proteïnepudding"}') returning zaak_id`);
 assert.equal(lotteVoeding.rijen[0].zaak_id,MDK);
 const bertVoeding=await alsBlijvend(db,bert,`insert into public.custom_foods(data) values('{"name":"Proteïnepudding"}') returning zaak_id`);
 assert.equal(bertVoeding.fout,undefined,'dezelfde naam mag in een andere zaak');
 assert.equal(bertVoeding.rijen[0].zaak_id,FITTERS);
 const smokkel=await als(db,bert,`insert into public.custom_foods(data,zaak_id) values('{"name":"Smokkel"}',$1) returning zaak_id`,[MDK]);
 assert.equal(smokkel.rijen?.[0]?.zaak_id??FITTERS,FITTERS,'een opgegeven andere zaak wordt genegeerd');
 for(const [wie,verwacht] of [[jan,MDK],[sam,MDK],[piet,FITTERS],[eva,FITTERS]]){
  const r=await zichtbaar(wie,'select zaak_id from public.custom_foods');
  assert.ok(r.length>0&&r.every(x=>x.zaak_id===verwacht),`${wie} ziet alleen de catalogus van zijn zaak`);
 }
 const wijzig=await als(db,eva,`update public.custom_foods set data='{"name":"Overgenomen"}' where zaak_id=$1 returning id`,[MDK]);
 assert.deepEqual(wijzig.rijen,[],'een coach van een andere zaak wijzigt niets');
 const oef=await alsBlijvend(db,eva,`insert into public.custom_exercises(data) values('{"name_nl":"Sled push"}') returning zaak_id`);
 assert.equal(oef.rijen[0].zaak_id,FITTERS);
 assert.equal((await zichtbaar(lotte,'select count(*)::int n from public.custom_exercises'))[0].n,0);
});

test('zaken: elk lid ziet alleen zijn eigen zaak, de platformbeheerder alle',async()=>{
 assert.deepEqual((await zichtbaar(piet,'select slug from public.zaken')).map(r=>r.slug),['fitters-gym']);
 assert.deepEqual((await zichtbaar(lotte,'select slug from public.zaken')).map(r=>r.slug),['mdk']);
 assert.deepEqual((await zichtbaar(max,'select slug from public.zaken order by slug')).map(r=>r.slug),['fitters-gym','mdk']);
 const schrijf=await als(db,bert,`update public.zaken set naam='Overgenomen' returning id`);
 assert.ok(schrijf.fout||schrijf.rijen.length===0,'een lid wijzigt zijn zaak niet zelf');
});

test('samenhang: zaakbeheerder alleen voor coaches, een coach met klanten verhuist niet',async()=>{
 await db.query('update public.profiles set zaakbeheerder=true where id=$1',[jan]);
 assert.equal((await db.query('select zaakbeheerder from public.profiles where id=$1',[jan])).rows[0].zaakbeheerder,false);
 await assert.rejects(db.query('update public.profiles set zaak_id=$2 where id=$1',[eva,MDK]),/COACH_HAS_CLIENTS/);
 // Een klant die naar een coach van een andere zaak gaat, verhuist mee.
 await db.query('update public.profiles set coach_id=$2 where id=$1',[an,eva]);
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[an])).rows[0].zaak_id,FITTERS);
 await db.query('update public.profiles set coach_id=$2 where id=$1',[an,sam]);
 assert.equal((await db.query('select zaak_id from public.profiles where id=$1',[an])).rows[0].zaak_id,MDK);
});

test('elke toegangsregel steunt op de vaste bouwstenen (geen regel die zaken omzeilt)',async()=>{
 const toegestaan=/^(true|\(?\(?user_id = \( SELECT auth\.uid\(\) AS uid\)\)?|private\.(can_manage|is_staff|mijn_zaak|is_admin|beheert_zaak_van|kompas_enabled|media_can_upload|media_can_read)\(|owner_id|coach_id = \( SELECT auth\.uid|id = \( SELECT auth\.uid|bucket_id|status|state|zaak_id|data ->>|created_by)/;
 const r=await db.query(`select tablename,policyname,roles::text r,coalesce(qual,'')||' '||coalesce(with_check,'') e from pg_policies where schemaname in ('public','storage')`);
 const verdacht=[];
 for(const p of r.rows){
  if(p.r==='{service_role}')continue;
  // Elke regel moet de aangemelde gebruiker of een van de bouwstenen noemen; een regel die alleen 'true' zegt mag
  // niet meer bestaan voor aangemelde gebruikers.
  if(p.e.trim()==='true'||!/auth\.uid\(\)|private\.(can_manage|is_staff|mijn_zaak|is_admin|beheert_zaak_van|media_can_read)/.test(p.e))verdacht.push(`${p.tablename}.${p.policyname}: ${p.e.trim().slice(0,120)}`);
 }
 assert.deepEqual(verdacht,[],'regels zonder aangemelde gebruiker of bouwsteen');
 assert.ok(toegestaan.test('true'));
});

test('de bestaande SQL-proeven (rls.sql en admin.sql) slagen nog met de zaken erbij',async()=>{
 for(const naam of ['rls.sql','admin.sql']){
  const eigen=await maakDb();
  // psql-opdrachten (\\set, \\echo) kent PGlite niet; de SQL zelf loopt ongewijzigd.
  await eigen.exec(readFileSync(new URL(`../supabase/tests/${naam}`,import.meta.url),'utf8').replace(/^\\.*$/gm,''));
 }
});
