// De nachtelijke taak die klanten anoniem maakt na 2 jaar zonder activiteit (DPIA M14, beslissing Maxime 26/11/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {createAccountHandler,INACTIEF_DAGEN,MAX_PER_NACHT} from '../lib/server/account-handler.mjs';

const A='aaaaaaaa-2222-4333-8444-555555555555',B='bbbbbbbb-2222-4333-8444-555555555555';
function server({kandidaten=[A,B],rapporten={[A]:['coach/x.pdf']},kapot=null}={}){
 const log={rpc:[],verwijderd:[],geblokkeerd:[]};
 return {log,
  rpc:async(naam,args)=>{log.rpc.push([naam,args]);
   if(naam==='anonimiseren_kandidaten')return kapot==='lijst'?{data:null,error:{message:'x'}}:{data:kandidaten.map(id=>({id,laatste:'2023-01-01T00:00:00Z',rapporten:rapporten[id]||[]})),error:null};
   if(naam==='anonimiseer_klant')return kapot==='databank'&&args.p_id===A?{data:null,error:{message:'x'}}:{data:{gedaan:true,backup_map:args.p_id===B?'map1234567890':null},error:null};
   return {data:null,error:{message:'onbekend'}};},
  storage:{from:bucket=>({remove:async paden=>{log.verwijderd.push([bucket,...paden]);return {data:[],error:null};}})},
  auth:{admin:{updateUserById:async(id,wat)=>{log.geblokkeerd.push([id,wat]);return kapot==='account'?{data:null,error:{message:'x'}}:{data:{},error:null};}}}};
}
async function roep(handler,{token='geheim',methode='GET'}={}){
 const req=Readable.from([]);Object.assign(req,{url:'/api/v2/account/anonimiseer',method:methode,headers:token?{authorization:`Bearer ${token}`}:{}});
 const res={status:0,headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h||{});},end(t){this.body=JSON.parse(t);}};
 await handler(req,res);return res;
}
const maak=(s,opties={})=>{const regels=[];return {regels,h:createAccountHandler({userClientForToken:async()=>{throw Error('geen klant');},serverClient:s,cronSecret:'geheim',anonimiserenAan:true,log:r=>regels.push(r),...opties})};};

test('anonimiseer: alleen met het geheim van Vercel Cron en alleen GET',async()=>{
 const s=server();
 assert.equal((await roep(maak(s).h,{token:null})).status,401);
 assert.equal((await roep(maak(s).h,{token:'fout'})).status,401);
 assert.equal((await roep(maak(s,{cronSecret:null}).h)).status,401,'zonder geheim op de server nooit');
 assert.equal((await roep(maak(s).h,{methode:'POST'})).status,405);
 assert.deepEqual(s.log.rpc,[],'niets gelezen of aangepast');
});

test('anonimiseer: zolang de schakelaar uit staat, telt de taak alleen',async()=>{
 const s=server(),{h,regels}=maak(s,{anonimiserenAan:false});
 const r=await roep(h);
 assert.equal(r.status,200);assert.deepEqual(r.body.data,{aan:false,kandidaten:2});
 assert.deepEqual(s.log.rpc,[['anonimiseren_kandidaten',{p_dagen:730,p_max:25}]]);
 assert.deepEqual(s.log.geblokkeerd,[]);assert.deepEqual(s.log.verwijderd,[]);
 assert.match(regels[0],/2 klant\(en\) komen in aanmerking; de taak staat uit/);
});

test('anonimiseer: per klant eerst de rapporten, dan het account blokkeren, dan de databank; zonder namen in het logboek',async()=>{
 const s=server(),{h,regels}=maak(s);
 const r=await roep(h);
 assert.equal(r.status,200);assert.deepEqual(r.body.data,{aan:true,kandidaten:2,gedaan:2,mislukt:0,backup_mappen:['map1234567890']});
 assert.deepEqual(s.log.verwijderd,[['client-reports','coach/x.pdf']]);
 assert.deepEqual(s.log.geblokkeerd.map(([id,wat])=>[id,wat.ban_duration,JSON.stringify(wat.user_metadata)]),[[A,'876000h','{}'],[B,'876000h','{}']]);
 assert.deepEqual(s.log.rpc.slice(1),[['anonimiseer_klant',{p_id:A,p_dagen:730}],['anonimiseer_klant',{p_id:B,p_dagen:730}]]);
 assert.equal(INACTIEF_DAGEN,730);assert.equal(MAX_PER_NACHT,25);
 assert.ok(regels.every(x=>!x.includes(A)&&!x.includes(B)),'geen klant-id in de logs');
});

test('anonimiseer: lukt één klant niet, dan gaat de taak verder; lukt het account niet, dan blijft de databank ongemoeid',async()=>{
 let s=server({kapot:'databank'});let r=await roep(maak(s).h);
 assert.equal(r.body.data.gedaan,1);assert.equal(r.body.data.mislukt,1);
 s=server({kapot:'account'});r=await roep(maak(s).h);
 assert.equal(r.body.data.gedaan,0);assert.equal(s.log.rpc.filter(([n])=>n==='anonimiseer_klant').length,0);
 s=server({kapot:'lijst'});r=await roep(maak(s).h);assert.equal(r.status,503);
});

const lees=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
test('de migratie: wat weg gaat en wat blijft',()=>{
 const sql=lees('supabase/migrations/20261127090000_anonimiseren_na_2_jaar.sql');
 assert.match(sql,/add column if not exists geanonimiseerd_op timestamptz/);
 for(const weg of ['delete from public.mdktje_gesprekken','delete from public.client_reports where user_id=$1','delete from public.backup_documents where user_id=$1','delete from auth.identities','delete from auth.sessions'])assert.ok(sql.includes(weg),weg);
 for(const veld of ["'voornaam'","'naam'","'gsm'","'historiek_samenvatting'"])assert.ok(sql.includes(veld),veld);
 assert.match(sql,/\(geboortejaar\/5\)\*5/,'geboortejaar in schijven van 5');
 assert.doesNotMatch(sql,/delete from public\.(daily_logs|nutrition_logs|workout_logs|body_metrics|media_assets)/,'het logboek blijft');
 assert.match(sql,/grant execute on function public\.anonimiseren_kandidaten\(integer,integer\),public\.anonimiseer_klant\(uuid,integer\) to service_role/);
 assert.match(sql,/revoke all on function public\.anonimiseren_kandidaten\(integer,integer\),public\.anonimiseer_klant\(uuid,integer\) from public,anon,authenticated/);
 assert.match(sql,/greatest\(p_dagen,365\)/,'nooit korter dan een jaar');
 assert.match(sql,/to_regclass\('public\.client_reports'\) is null/,'een ontbrekende tabel wordt overgeslagen');
});
test('Vercel Cron, de back-up en het dashboard zijn aangesloten',()=>{
 const v=JSON.parse(lees('vercel.json'));
 assert.deepEqual(v.crons,[{path:'/api/v2/account/anonimiseer',schedule:'30 2 * * *'}]);
 assert.match(lees('lib/server/account-route.mjs'),/process\.env\.ANONIMISEREN==='aan'/);
 assert.match(lees('lib/server/backup-handler.mjs'),/\.is\('geanonimiseerd_op',null\)/);
 assert.match(lees('assets/services/core.js'),/geanonimiseerd_op/);
 assert.match(lees('assets/features/coach/roster.js'),/Anonieme klanten/);
});
