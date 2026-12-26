// De kopie zonder naam van de gesprekken met het MDK’tje (18/11/2026, beslissing Maxime) en de drie kenmerken
// die de klant zelf invult. Draai met: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {zonderHerkenbaars,profielVoorKopie,kenmerkenRegel,anoniemeRij,leesVoorKopie,ANONIEM_TABEL} from '../lib/server/vraag-anoniem.mjs';
import {geldigeKenmerken,leeftijdUit,GESLACHTEN} from '../assets/features/client/kenmerken-model.js';
import {createVraagHandler} from '../lib/server/vraag-handler.mjs';
import {MASTERPROMPT_VERSIE} from '../lib/server/vraag-masterprompt.mjs';
import {aiKeuze} from '../assets/features/client/consent-model.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const rij=(data,created_at)=>({data,created_at});

test('kenmerken: wat de klant invult wordt nagekeken, en leeg laten mag',()=>{
 assert.deepEqual(geldigeKenmerken({},2026),{ok:true,rij:{geslacht:null,geboortejaar:null,beroep:null}});
 assert.deepEqual(geldigeKenmerken({geslacht:' Man ',geboortejaar:' 1999 ',beroep:'  personal   trainer '},2026),{ok:true,rij:{geslacht:'man',geboortejaar:1999,beroep:'personal trainer'}});
 assert.deepEqual(GESLACHTEN.map(([sleutel])=>sleutel),['man','vrouw','anders']);
 for(const fout of [{geslacht:'x'},{geboortejaar:'99'},{geboortejaar:'1899'},{geboortejaar:'2020'},{geboortejaar:'19x9'},{beroep:'x'.repeat(61)}])assert.equal(geldigeKenmerken(fout,2026).ok,false,JSON.stringify(fout));
 for(const [jaar,verwacht] of [[1999,27],['1999',27],[2012,14],[2013,null],[1926,100],[1925,null],[null,null],['x',null]])assert.equal(leeftijdUit(jaar,2026),verwacht,String(jaar));
});

test('kopie: e-mail, link, gsm-nummer en de voornaam van het account gaan uit de tekst; getallen en datums blijven',()=>{
 const uit=zonderHerkenbaars('Ik ben Sofie (sofie.peeters@voorbeeld.be, 0478 12 34 56 of +32 478 12 34 56). Zie https://voorbeeld.be/ik en www.voorbeeld.be. SOFIE vraagt: sofietje at 2500 kcal op 05/11/2026, 200 g eiwit, 3 x 12 op 80,5 kg.',{voornaam:'Sofie'});
 assert.equal(uit,'Ik ben [naam] ([e-mail], [nummer] of [nummer]). Zie [link] en [link] [naam] vraagt: sofietje at 2500 kcal op 05/11/2026, 200 g eiwit, 3 x 12 op 80,5 kg.');
 assert.equal(zonderHerkenbaars('Jan-Peter en jan zeggen ja.',{voornaam:'Jan-Peter'}),'[naam]-[naam] en [naam] zeggen ja.');
 assert.equal(zonderHerkenbaars('Al is hier een woord.',{voornaam:'Al'}),'Al is hier een woord.','een naam van twee letters zou te veel gewone woorden raken');
 assert.equal(zonderHerkenbaars('a.b (c) [d] axb',{voornaam:'a.b (c'}),'[naam] (c) [d] axb','leestekens in een naam breken het zoeken niet');
 for(const leeg of [null,undefined,''])assert.equal(zonderHerkenbaars(leeg),'');
});

test('kopie: de kenmerken zoals Max ze leest, met het gewicht op 5 kg en zonder wat niet klopt',()=>{
 const profiel=profielVoorKopie({kenmerken:{geslacht:'man',geboortejaar:1999,beroep:' personal  trainer '},gewicht:'81,4',klanttype:'Kompas-lid',vandaag:'2026-11-18'});
 assert.deepEqual(profiel,{geslacht:'man',leeftijd:27,gewicht_kg:80,beroep:'personal trainer',klanttype:'Kompas-lid'});
 assert.equal(kenmerkenRegel(profiel),'man, 27 jaar, 80 kg, personal trainer');
 assert.deepEqual(profielVoorKopie({vandaag:'2026-11-18'}),{geslacht:null,leeftijd:null,gewicht_kg:null,beroep:null,klanttype:null});
 assert.equal(kenmerkenRegel(profielVoorKopie({vandaag:'2026-11-18'})),'');
 assert.deepEqual(profielVoorKopie({kenmerken:{geslacht:'onbekend',geboortejaar:2020,beroep:'Bakker bij jan@voorbeeld.be'},gewicht:12,vandaag:'2026-11-18'}),{geslacht:null,leeftijd:null,gewicht_kg:null,beroep:'Bakker bij [e-mail]',klanttype:null});
 assert.equal(profielVoorKopie({gewicht:82.5,vandaag:'2026-11-18'}).gewicht_kg,85);
 assert.equal(kenmerkenRegel({geslacht:'vrouw',gewicht_kg:65}),'vrouw, 65 kg');
});

test('kopie: een rij per vraag, zonder iets dat naar het account wijst',()=>{
 const berichten=[{role:'user',content:'Ik ben Sofie. Hoeveel eiwit?'},{role:'assistant',content:'Dag Sofie, 160 g.'},{role:'user',content:'Wat mag er anders aan mijn schema?'}];
 const uit=anoniemeRij({berichten,antwoord:'Wissel Leg Press voor Squat, Sofie.',profiel:{geslacht:'vrouw',leeftijd:31,gewicht_kg:65,beroep:'verpleegkundige',klanttype:'Kompas-lid'},voornaam:'Sofie',vandaag:'2026-11-18',metFeiten:true,metVoorstel:true,masterprompt:'kompas-chat-v2.2-2026-11-17',test:true});
 assert.deepEqual(uit,{dag:'2026-11-18',kenmerken:'vrouw, 31 jaar, 65 kg, verpleegkundige',geslacht:'vrouw',leeftijd:31,gewicht_kg:65,beroep:'verpleegkundige',klanttype:'Kompas-lid',beurt:2,vraag:'Wat mag er anders aan mijn schema?',antwoord:'Wissel Leg Press voor Squat, [naam].',voorgaand:[{rol:'klant',tekst:'Ik ben [naam]. Hoeveel eiwit?'},{rol:'mdktje',tekst:'Dag [naam], 160 g.'}],met_feiten:true,met_voorstel:true,afgekapt:false,masterprompt:'kompas-chat-v2.2-2026-11-17',test:true});
 assert.deepEqual(Object.keys(uit).filter(sleutel=>/user|id$|mail|naam$|tijd$|created/.test(sleutel)),['leeftijd'],'geen kolom voor een id, naam, e-mail of tijdstip');
 // Grenzen: lange teksten worden ingekort, hoogstens zes eerdere berichten, en zonder vraag of antwoord geen rij.
 const lang=anoniemeRij({berichten:[...Array.from({length:10},(_,i)=>({role:i%2?'assistant':'user',content:`bericht ${i} ${'x'.repeat(2000)}`})),{role:'user',content:'v'.repeat(3000)}],antwoord:'a'.repeat(9000),vandaag:'2026-11-18'});
 assert.deepEqual([lang.vraag.length,lang.antwoord.length,lang.voorgaand.length,lang.voorgaand[0].tekst.length,lang.beurt,lang.kenmerken],[2000,8000,6,1500,6,'']);
 for(const fout of [{berichten:[],antwoord:'x',vandaag:'2026-11-18'},{berichten:[{role:'user',content:'x'}],antwoord:'  ',vandaag:'2026-11-18'},{berichten:[{role:'user',content:'x'},{role:'assistant',content:'y'}],antwoord:'z',vandaag:'2026-11-18'},{berichten:[{role:'user',content:'x'}],antwoord:'y',vandaag:'18/11/2026'},{}])assert.equal(anoniemeRij(fout),null,JSON.stringify(fout));
});

// --- lezen met de sessie van de klant ---------------------------------------------------------------------------
const USER={id:'11111111-2222-4333-8444-555555555555',email:'klant@mdk.example.test'};
// Een client die elke ketting aankan en per tabel een antwoord geeft; hij noteert welke tabellen gevraagd zijn.
function kladClient(tabellen,{rol='client',voornaam='Sofie'}={}){
 const gevraagd=[];
 const vraag=tabel=>{
  const antwoord=()=>{const uit=tabellen[tabel];if(uit instanceof Error)throw uit;return Promise.resolve(tabel==='profiles'?{data:{id:USER.id,role:rol,voornaam},error:null}:uit??{data:null,error:null});};
  const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>antwoord(),then:(ok,nok)=>antwoord().then(ok,nok)};
  return q;
 };
 return {gevraagd,auth:{getUser:async()=>({data:{user:USER},error:null})},
  rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:true},error:null},
  from:tabel=>{gevraagd.push(tabel);return vraag(tabel);}};
}
const VOL={
 consents:{data:ALLE_AI_JA,error:null},
 klant_kenmerken:{data:{geslacht:'man',geboortejaar:1999,beroep:'personal trainer'},error:null},
 daily_logs:{data:[{log_date:'2026-11-17',data:{slaap:'goed'}},{log_date:'2026-11-15',data:{gewicht:'80,2'}},{log_date:'2026-11-01',data:{gewicht:84}}],error:null},
 kompas_access:{data:{mode:'kompas',grant_status:'active'},error:null},
};

test('kopie: de keuze van de klant beslist; zonder keuze (sinds 26/11/2026), uitgezet of niet te lezen betekent geen kopie',async()=>{
 assert.deepEqual(await leesVoorKopie(kladClient({...VOL,consents:{data:[],error:null}}),USER.id,'2026-11-18'),{aan:false},'zonder keuze geen kopie');
 assert.deepEqual(await leesVoorKopie(kladClient(VOL),USER.id,'2026-11-18'),{aan:true,kenmerken:VOL.klant_kenmerken.data,gewicht:80.2,klanttype:'Kompas-lid'});
 const uit=[rij(aiKeuze('mdktje_bewaren',true,'a'),'2026-11-17T08:00:00Z'),rij(aiKeuze('mdktje_bewaren',false,'b'),'2026-11-18T08:00:00Z')];
 assert.deepEqual(await leesVoorKopie(kladClient({...VOL,consents:{data:uit,error:null}}),USER.id,'2026-11-18'),{aan:false});
 assert.equal((await leesVoorKopie(kladClient({...VOL,consents:{data:[...uit,rij(aiKeuze('mdktje_bewaren',true,'c'),'2026-11-19T08:00:00Z')],error:null}}),USER.id,'2026-11-18')).aan,true,'weer aangezet');
 for(const kapot of [{data:null,error:{message:'timeout'}},new Error('netwerk'),{data:{geen:'lijst'},error:null}])assert.deepEqual(await leesVoorKopie(kladClient({...VOL,consents:kapot}),USER.id,'2026-11-18'),{aan:false});
 // Ontbreekt een kenmerk of bestaat de tabel nog niet, dan komt de kopie er toch, met lege kenmerken.
 const kaal=await leesVoorKopie(kladClient({consents:{data:ALLE_AI_JA,error:null},klant_kenmerken:{data:null,error:{code:'42P01'}},daily_logs:new Error('weg'),kompas_access:{data:{mode:'begeleiding',grant_status:'active'},error:null}}),USER.id,'2026-11-18');
 assert.deepEqual(kaal,{aan:true,kenmerken:null,gewicht:null,klanttype:'begeleiding'});
 // Sinds 19/11/2026 heeft ook een klant in begeleiding een MDK’tje, en die heeft meestal geen rij in kompas_access.
 // De route weet het soort klant al uit de Kompas-status en geeft het mee; de tabel wordt dan niet meer gelezen.
 const zonderRij={...VOL,kompas_access:{data:null,error:null}};
 assert.equal((await leesVoorKopie(kladClient(zonderRij),USER.id,'2026-11-18')).klanttype,null,'zonder die kennis en zonder rij blijft het leeg');
 const begeleid=kladClient(zonderRij);
 assert.equal((await leesVoorKopie(begeleid,USER.id,'2026-11-18',{lid:false})).klanttype,'begeleiding');
 assert.equal(begeleid.gevraagd.includes('kompas_access'),false);
 assert.equal((await leesVoorKopie(kladClient(zonderRij),USER.id,'2026-11-18',{lid:true})).klanttype,'Kompas-lid');
});

// --- de chat ----------------------------------------------------------------------------------------------------
function chat({tabellen=VOL,rol,voornaam,bewaarKopie,zonderLimiet=[],antwoord='Dag Sofie. Wissel Leg Press voor Squat.',klok=Date.parse('2026-11-18T10:00:00Z')}={}){
 const bewaard=[],regels=[],verstuurd=[],client=kladClient(tabellen,{rol,voornaam});
 const handler=createVraagHandler({metActies:false,userClientForToken:async()=>client,apiKey:'sk-test',now:()=>klok,zonderLimiet,log:r=>regels.push(r),
  ...(bewaarKopie===undefined?{bewaarKopie:async r=>{bewaard.push(r);}}:{bewaarKopie}),
  fetchImpl:async(url,o)=>{verstuurd.push(o.body);return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:antwoord}}]})};}});
 async function vraag(messages=[{role:'user',content:'Wat mag er anders aan mijn schema? Mail me op sofie@voorbeeld.be.'}]){
  const req=Readable.from([Buffer.from(JSON.stringify({messages}))]);Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
  const res={status:0,setHeader(){},writeHead(s){this.status=s;},end(t){this.body=JSON.parse(t);}};await handler(req,res);return res;
 }
 return {vraag,bewaard,regels,verstuurd,client};
}

test('de chat bewaart een kopie zonder naam: de vraag, het antwoord en de kenmerken, niets van het account',async()=>{
 const c=chat();const res=await c.vraag();
 assert.equal(res.status,200);assert.equal(res.body.data.antwoord,'Dag Sofie. Wissel Leg Press voor Squat.','de klant krijgt het antwoord zoals het was');
 assert.deepEqual(c.bewaard,[{dag:'2026-11-18',kenmerken:'man, 27 jaar, 80 kg, personal trainer',geslacht:'man',leeftijd:27,gewicht_kg:80,beroep:'personal trainer',klanttype:'Kompas-lid',beurt:1,vraag:'Wat mag er anders aan mijn schema? Mail me op [e-mail].',antwoord:'Dag [naam]. Wissel Leg Press voor Squat.',voorgaand:[],met_feiten:false,met_voorstel:false,afgekapt:false,masterprompt:MASTERPROMPT_VERSIE,test:false}]);
 const tekst=JSON.stringify(c.bewaard);
 for(const geheim of [USER.id,USER.email,'Sofie','sofie@voorbeeld.be'])assert.equal(tekst.includes(geheim),false,geheim);
 // De kenmerken en de voornaam gaan niet naar de AI-dienst: die krijgt wat hij voordien kreeg.
 for(const geheim of ['personal trainer','1999','Sofie','[naam]'])assert.equal(c.verstuurd.join('').replace('Mail me op sofie@voorbeeld.be','').includes(geheim),false,geheim);
 // Een vervolgvraag: wat voorafging gaat mee, en een vrijgesteld testaccount krijgt het merkje test.
 const t=chat({zonderLimiet:[USER.id]});
 await t.vraag([{role:'user',content:'Eerste vraag'},{role:'assistant',content:'Eerste antwoord'},{role:'user',content:'En nu?'}]);
 assert.deepEqual([t.bewaard[0].beurt,t.bewaard[0].vraag,t.bewaard[0].voorgaand,t.bewaard[0].test],[2,'En nu?',[{rol:'klant',tekst:'Eerste vraag'},{rol:'mdktje',tekst:'Eerste antwoord'}],true]);
});

test('de kopie van een klant in begeleiding zegt dat hij in begeleiding is, ook zonder rij in kompas_access',async()=>{
 const client=kladClient({...VOL,kompas_access:{data:null,error:null}});
 client.rpc=async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:false,mode:'begeleiding'},error:null};
 const bewaard=[];
 const handler=createVraagHandler({metActies:false,userClientForToken:async()=>client,apiKey:'sk-test',now:()=>Date.parse('2026-11-19T10:00:00Z'),bewaarKopie:async r=>{bewaard.push(r);},
  fetchImpl:async()=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Je eiwit zit goed.'}}]})})});
 const req=Readable.from([Buffer.from(JSON.stringify({messages:[{role:'user',content:'Zit ik goed met mijn eiwit?'}]}))]);Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
 const res={status:0,setHeader(){},writeHead(s){this.status=s;},end(t){this.body=JSON.parse(t);}};await handler(req,res);
 assert.equal(res.status,200);assert.equal(bewaard.length,1);
 assert.deepEqual([bewaard[0].klanttype,bewaard[0].met_voorstel,bewaard[0].masterprompt],['begeleiding',false,MASTERPROMPT_VERSIE]);
});

test('de chat bewaart niets als de klant het uitzette, voor een coach of beheerder, of als de server het niet doet',async()=>{
 const uit=chat({tabellen:{...VOL,consents:{data:[...ALLE_AI_JA,rij(aiKeuze('mdktje_bewaren',false,'a'),'2026-11-27T08:00:00Z')],error:null}}});
 assert.equal((await uit.vraag()).status,200);assert.deepEqual(uit.bewaard,[]);
 const kapot=chat({tabellen:{...VOL,consents:{data:null,error:{message:'timeout'}}}});
 assert.equal((await kapot.vraag()).status,403,'keuze niet te lezen: geen chat');assert.deepEqual(kapot.bewaard,[],'en geen kopie');
 for(const rol of ['coach','admin']){
  const staf=chat({rol});assert.equal((await staf.vraag()).status,200);assert.deepEqual(staf.bewaard,[]);
  assert.equal(staf.client.gevraagd.includes('klant_kenmerken'),false,`${rol}: de kenmerken worden niet eens gelezen`);
 }
 const zonder=chat({bewaarKopie:null});
 assert.equal((await zonder.vraag()).status,200);assert.equal(zonder.client.gevraagd.includes('klant_kenmerken'),false,'zonder schrijffunctie leest de server niets voor de kopie');
});

test('lukt de kopie niet of duurt ze te lang, dan krijgt de klant gewoon zijn antwoord',async()=>{
 const fout=chat({bewaarKopie:async()=>{throw Error('tabel bestaat niet');}});
 const res=await fout.vraag();
 assert.equal(res.status,200);assert.equal(res.body.data.antwoord,'Dag Sofie. Wissel Leg Press voor Squat.');
 assert.deepEqual(fout.regels,['vraag: kopie zonder naam niet bewaard']);
 const traag=chat({bewaarKopie:()=>new Promise(()=>{})});
 const start=Date.now(),laat=await traag.vraag();
 assert.equal(laat.status,200);assert.ok(Date.now()-start<3500,'hoogstens twee seconden wachten');
 assert.deepEqual(traag.regels,['vraag: kopie zonder naam niet bewaard']);
});

test('de route schrijft de kopie met de servicesleutel, de tabel is dicht voor klant en coach, en Meer toont schakelaar en kenmerken',()=>{
 const route=lees('lib/server/vraag-route.mjs');
 assert.match(route,/deps\.serverClient\.from\(ANONIEM_TABEL\)\.insert\(rij\)/);
 assert.match(route,/process\.env\.MDK_VRAAG_KOPIE==='uit'\?null:/);
 assert.equal(ANONIEM_TABEL,'mdktje_anonieme_gesprekken');
 const sql=lees('supabase/migrations/20261118090000_mdktje_anonieme_gesprekken.sql');
 const tabel=sql.slice(sql.indexOf('create table public.mdktje_anonieme_gesprekken'),sql.indexOf('create index mdktje_anonieme_gesprekken_dag'));
 assert.doesNotMatch(tabel,/user_id|uuid|email|voornaam|timestamptz/,'geen kolom die naar een account of een tijdstip wijst');
 assert.match(sql,/revoke all on public\.mdktje_anonieme_gesprekken from anon,authenticated;/);
 assert.doesNotMatch(sql,/mdktje_anonieme_gesprekken[^;]*to authenticated/);
 assert.doesNotMatch(sql,/can_manage/,'geen toegang voor coach of beheerder langs de app');
 assert.match(sql,/create policy klant_kenmerken_read on public\.klant_kenmerken for select to authenticated using\(user_id=\(select auth\.uid\(\)\)\);/);
 // Over jou staat er sinds 22/12/2026 altijd (het geslacht telt ook voor het figuur en het dagboek). Staat de kopie
 // aan, dan zegt de pagina dat wat je invult bij die gesprekken komt, zonder naam.
 const meer=lees('assets/features/client/more.js');
 assert.match(meer,/aiToestemmingUit\(rijen\)\.mdktje_bewaren\.aan\)\.catch\(\(\)=>null\)/);
 assert.match(meer,/\$\{bewaard\?` \$\{t\('Wat je hier invult, staat ook bij je bewaarde gesprekken/);
 assert.match(meer,/saveKenmerken\(\{geslacht:/);
 assert.match(lees('assets/services/index.js'),/export \{ getKenmerken, saveKenmerken \} from '\.\/kenmerken\.js';/);
 const copy=meer.match(/t\('(Wat je hier invult, staat ook bij je bewaarde gesprekken[^']*)'\)/)?.[1]||'';
 assert.match(copy,/zonder je naam/);assert.doesNotMatch(copy,/[\u{1F300}-\u{1FAFF}]|—/u);
});

test('kopie na twee jaar: niet meer gewist maar grover (leeftijd per vijf jaar, maand), het beroep blijft',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261126100000_mdktje_kopie_verouderen.sql',import.meta.url),'utf8');
 const code=sql.replace(/^--.*$/gm,'');
 assert.match(code,/create or replace function private\.mdktje_anoniem_opruimen\(\)/,'dezelfde functie als de trigger van 18/11 gebruikt');
 assert.doesNotMatch(code,/\bdelete\b/i,'er wordt niets meer gewist');
 assert.match(code,/leeftijd=case when leeftijd is null then null else greatest\(14,\(leeftijd\/5\)\*5\) end/);
 assert.match(code,/dag=date_trunc\('month',dag\)::date/);
 assert.match(code,/where not verouderd and dag<\(\(now\(\) at time zone 'Europe\/Brussels'\)::date-730\)/);
 assert.doesNotMatch(code,/beroep\s*=/,'het beroep blijft staan (beslissing Maxime)');
 assert.match(code,/security invoker set search_path=''/);
 assert.match(code,/revoke all on function private\.mdktje_anoniem_opruimen\(\) from public,anon,authenticated;/);
});
