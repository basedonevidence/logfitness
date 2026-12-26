// Klanten toewijzen in het beheer (27/11/2026): de serveracties klanten en klanten-toewijzen, het rekenwerk van de
// pagina, en de routes rapport en programma-assistent die nu de databank laten beslissen wie een klant ziet.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFileSync,existsSync} from 'node:fs';
import {createBeheerHandler,tokenInhoud} from '../lib/server/beheer-handler.mjs';
import {filterKlanten,zaakVanSelectie,coachOpties,bouwToewijzing,heeftWijziging,beschrijfToewijzing,aantalKlanten,dubbeleNamen,klantRegels,wieTekst} from '../assets/features/beheer/klanten-model.js';

const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const token=(sub,aal='aal2')=>`${b64({alg:'HS256'})}.${b64({sub,aal})}.handtekening`;
const MDK='00000000-0000-4000-8000-000000000001',FIT='99999999-9999-4999-8999-999999999999';
const MAX='11111111-1111-4111-8111-111111111111',FLEUR='22222222-2222-4222-8222-222222222222',LOTTE='33333333-3333-4333-8333-333333333333',
 JAN='44444444-4444-4444-8444-444444444444',AN='44444444-4444-4444-8444-444444444445',OUD='44444444-4444-4444-8444-444444444446',
 BERT='55555555-5555-4555-8555-555555555555',EVA='66666666-6666-4666-8666-666666666666',MIA='77777777-7777-4777-8777-777777777777',BAAS='88888888-8888-4888-8888-888888888888';
const profiel=(id,voornaam,role,zaak,extra={})=>({id,email:`${voornaam.toLowerCase()}@mdk.example.test`,voornaam,role,zaak_id:zaak,coach_id:null,titel:null,zaakbeheerder:false,platformbeheerder:false,neemt_klanten_aan:true,geanonimiseerd_op:null,...extra});

// Een nagebootste databank met de vraagbouwer van supabase-js. De regel "een klant volgt de zaak van zijn coach" en
// het opruimen van koppelingen doet de echte databank met triggers (tests/extra-coaches-db.test.mjs); hier alleen de
// zaak die de coach meebrengt.
function opzet(){
 const tabellen={
  zaken:[{id:MDK,naam:'Meer Dan Krachttraining',slug:'mdk',actief:true},{id:FIT,naam:'Fitters Gym',slug:'fitters-gym',actief:true}],
  profiles:[profiel(MAX,'Max','coach',MDK,{platformbeheerder:true}),profiel(FLEUR,'Fleur','coach',MDK),profiel(LOTTE,'Lotte','coach',MDK),profiel(BAAS,'Baas','admin',MDK),
   profiel(JAN,'Jan','client',MDK,{coach_id:LOTTE}),profiel(AN,'An','client',MDK,{coach_id:MAX}),profiel(OUD,'Oud','client',MDK,{geanonimiseerd_op:'2026-01-01'}),
   profiel(BERT,'Bert','coach',FIT,{zaakbeheerder:true}),profiel(EVA,'Eva','coach',FIT),profiel(MIA,'Mia','client',FIT,{coach_id:EVA})],
  klant_coaches:[],
 };
 const logs=[];let schrijfFout=null;
 const vraag=tabel=>{
  let filters=[],enkel=null,actie='select',waarden=null,bereik=null;
  const q={
   select:()=>q,order:()=>q,limit:()=>q,
   range:(a,b)=>{bereik=[a,b];return q;},
   eq:(k,v)=>{filters.push(r=>r[k]===v);return q;},
   is:(k,v)=>{filters.push(r=>(r[k]??null)===v);return q;},
   in:(k,lijst)=>{filters.push(r=>lijst.includes(r[k]));return q;},
   update:v=>{actie='update';waarden=v;return q;},
   delete:()=>{actie='delete';return q;},
   upsert:v=>{actie='upsert';waarden=v;return q;},
   maybeSingle:()=>{enkel='misschien';return q;},single:()=>{enkel='een';return q;},
   then:(ok,nok)=>{
    if(schrijfFout&&actie!=='select')return Promise.resolve({data:null,error:{code:'PT409',message:schrijfFout}}).then(ok,nok);
    let rijen=tabellen[tabel].filter(r=>filters.every(f=>f(r)));
    if(actie==='update')for(const r of rijen){Object.assign(r,waarden);if(r.coach_id)r.zaak_id=tabellen.profiles.find(c=>c.id===r.coach_id).zaak_id;}
    if(actie==='delete')tabellen[tabel]=tabellen[tabel].filter(r=>!rijen.includes(r));
    if(actie==='upsert'){for(const n of waarden)if(!tabellen[tabel].some(r=>r.klant_id===n.klant_id&&r.coach_id===n.coach_id))tabellen[tabel].push({...n});rijen=[];}
    if(bereik)rijen=rijen.slice(bereik[0],bereik[1]+1);
    return Promise.resolve({data:enkel?(rijen[0]||null):rijen,error:null}).then(ok,nok);
   },
  };
  return q;
 };
 const serverClient={from:vraag,auth:{admin:{mfa:{listFactors:async()=>({data:{factors:[]},error:null})}}}};
 const userClientForToken=async()=>({auth:{getUser:async tk=>{const i=tokenInhoud(tk);return i?.sub?{data:{user:{id:i.sub}},error:null}:{data:{user:null},error:{status:401}};}}});
 const handler=createBeheerHandler({serverClient,userClientForToken,log:r=>logs.push(r),wait:async()=>{},stuurMail:async()=>{},env:{}});
 const roep=async(actie,{body,aal='aal2',wie=MAX}={})=>{
  const tekst=body===undefined?'':JSON.stringify(body);const req=Readable.from(tekst?[Buffer.from(tekst)]:[]);
  Object.assign(req,{url:`/api/v2/beheer/${actie}`,method:'POST',headers:{authorization:`Bearer ${token(wie,aal)}`}});
  let status,uit;const res={writeHead:s=>{status=s;},end:b=>{uit=JSON.parse(b);}};
  await handler(req,res);return {status,uit};
 };
 const klant=id=>tabellen.profiles.find(p=>p.id===id);
 const extra=id=>tabellen.klant_coaches.filter(k=>k.klant_id===id).map(k=>k.coach_id).sort();
 return {roep,logs,tabellen,klant,extra,zetSchrijfFout:f=>{schrijfFout=f;}};
}

test('klanten: een platformbeheerder ziet alle klanten, een zaakbeheerder die van zijn zaak; nooit geanonimiseerde',async()=>{
 const {roep,tabellen}=opzet();
 tabellen.klant_coaches.push({klant_id:JAN,coach_id:FLEUR},{klant_id:MIA,coach_id:BERT});
 const alles=(await roep('klanten')).uit.data.klanten;
 assert.deepEqual(alles.map(k=>k.id).sort(),[JAN,AN,MIA].sort());
 assert.deepEqual(alles.find(k=>k.id===JAN),{id:JAN,email:'jan@mdk.example.test',voornaam:'Jan',zaakId:MDK,coachId:LOTTE,extraCoachIds:[FLEUR]});
 const fit=(await roep('klanten',{wie:BERT})).uit.data.klanten;
 assert.deepEqual(fit.map(k=>k.id),[MIA]);assert.deepEqual(fit[0].extraCoachIds,[BERT]);
 assert.equal((await roep('klanten',{wie:LOTTE})).status,403);
 assert.equal((await roep('klanten',{aal:'aal1'})).uit.error.code,'MFA_REQUIRED');
});

test('toewijzen: meerdere klanten krijgen in één keer een extra coach, de eigen coach blijft',async()=>{
 const {roep,klant,extra,logs}=opzet();
 const uit=await roep('klanten-toewijzen',{body:{userIds:[JAN,AN],extraErbij:[FLEUR]}});
 assert.equal(uit.status,200,JSON.stringify(uit.uit));assert.equal(uit.uit.data.gewijzigd,2);
 assert.deepEqual(extra(JAN),[FLEUR]);assert.deepEqual(extra(AN),[FLEUR]);
 assert.equal(klant(JAN).coach_id,LOTTE);assert.equal(klant(AN).coach_id,MAX);
 // Nog eens hetzelfde: geen dubbele rijen.
 await roep('klanten-toewijzen',{body:{userIds:[JAN,AN],extraErbij:[FLEUR]}});
 assert.deepEqual(extra(JAN),[FLEUR]);
 const spoor=JSON.parse(logs.at(-1));
 assert.equal(spoor.beheer,'klanten-toewijzen');assert.equal(spoor.door,MAX);assert.equal(spoor.klanten,2);
 assert.ok(!logs.join('').includes('@'),'geen e-mailadressen in het spoor');
});

test('toewijzen: een extra coach die al de eigen coach is, krijgt geen dubbele koppeling; eraf haalt de koppeling weg',async()=>{
 const {roep,extra}=opzet();
 await roep('klanten-toewijzen',{body:{userIds:[JAN,AN],extraErbij:[LOTTE,FLEUR]}});
 assert.deepEqual(extra(JAN),[FLEUR]);assert.deepEqual(extra(AN),[FLEUR,LOTTE].sort());
 await roep('klanten-toewijzen',{body:{userIds:[JAN,AN],extraEraf:[FLEUR]}});
 assert.deepEqual(extra(JAN),[]);assert.deepEqual(extra(AN),[LOTTE]);
});

test('toewijzen: een nieuwe eigen coach, of uitdrukkelijk geen',async()=>{
 const {roep,klant}=opzet();
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN,AN],hoofdcoach:FLEUR}})).status,200);
 assert.equal(klant(JAN).coach_id,FLEUR);assert.equal(klant(AN).coach_id,FLEUR);
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],hoofdcoach:null}})).status,200);
 assert.equal(klant(JAN).coach_id,null);assert.equal(klant(JAN).zaak_id,MDK);
});

test('toewijzen: verhuizen naar een andere zaak vraagt een eigen coach van die zaak, of uitdrukkelijk geen',async()=>{
 const {roep,klant}=opzet();
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],zaakId:FIT}})).uit.error.code,'COACH_KIEZEN');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],zaakId:FIT,hoofdcoach:FLEUR}})).uit.error.code,'ANDERE_ZAAK');
 assert.equal(klant(JAN).zaak_id,MDK,'niets gewijzigd bij een fout');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],zaakId:FIT,hoofdcoach:EVA,extraErbij:[BERT]}})).status,200);
 assert.equal(klant(JAN).zaak_id,FIT);assert.equal(klant(JAN).coach_id,EVA);
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[AN],zaakId:FIT,hoofdcoach:null}})).status,200);
 assert.equal(klant(AN).zaak_id,FIT);assert.equal(klant(AN).coach_id,null);
 // Al in de gekozen zaak: de zaak alleen kiezen verandert niets en vraagt geen coach.
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[MIA],zaakId:FIT,extraErbij:[BERT]}})).status,200);
});

test('toewijzen: een extra coach hoort bij de zaak van de klant; alleen accounts met de rol coach',async()=>{
 const {roep,extra}=opzet();
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],extraErbij:[EVA]}})).uit.error.code,'ANDERE_ZAAK');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN,MIA],extraErbij:[FLEUR]}})).uit.error.code,'ANDERE_ZAAK');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],extraErbij:[BAAS]}})).uit.error.code,'COACH_REQUIRED');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[JAN],hoofdcoach:AN}})).uit.error.code,'COACH_REQUIRED');
 assert.deepEqual(extra(JAN),[]);
});

test('toewijzen: een zaakbeheerder blijft binnen zijn eigen zaak',async()=>{
 const {roep,extra}=opzet();
 assert.equal((await roep('klanten-toewijzen',{wie:BERT,body:{userIds:[MIA],extraErbij:[BERT]}})).status,200);
 assert.deepEqual(extra(MIA),[BERT]);
 assert.equal((await roep('klanten-toewijzen',{wie:BERT,body:{userIds:[JAN],extraErbij:[BERT]}})).uit.error.code,'NOT_FOUND');
 assert.equal((await roep('klanten-toewijzen',{wie:BERT,body:{userIds:[MIA],zaakId:MDK,hoofdcoach:null}})).uit.error.code,'FORBIDDEN');
 assert.equal((await roep('klanten-toewijzen',{wie:BERT,body:{userIds:[MIA],hoofdcoach:FLEUR}})).uit.error.code,'FORBIDDEN');
 assert.equal((await roep('klanten-toewijzen',{wie:LOTTE,body:{userIds:[JAN],extraErbij:[LOTTE]}})).status,403);
});

test('toewijzen: ongeldige verzoeken worden geweigerd voor er iets geschreven wordt',async()=>{
 const {roep,zetSchrijfFout}=opzet();
 for(const body of [{},{userIds:[]},{userIds:['x'],extraErbij:[FLEUR]},{userIds:[JAN]},{userIds:[JAN],extraErbij:[FLEUR],extraEraf:[FLEUR]},{userIds:[JAN],zaakId:'x',hoofdcoach:null},{userIds:[JAN],hoofdcoach:'x'},{userIds:Array.from({length:201},()=>JAN),extraErbij:[FLEUR]}])
  assert.equal((await roep('klanten-toewijzen',{body})).status,400,JSON.stringify(body).slice(0,60));
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[OUD],extraErbij:[FLEUR]}})).uit.error.code,'NOT_FOUND','een geanonimiseerd account wijs je niet toe');
 assert.equal((await roep('klanten-toewijzen',{body:{userIds:[FLEUR],extraErbij:[LOTTE]}})).uit.error.code,'NOT_FOUND','een coach is geen klant');
 zetSchrijfFout('ANDERE_ZAAK');
 const uit=await roep('klanten-toewijzen',{body:{userIds:[JAN],extraErbij:[FLEUR]}});
 assert.equal(uit.status,409);assert.equal(uit.uit.error.code,'ANDERE_ZAAK','een weigering van de databank komt leesbaar terug');
});

test('het rekenwerk van de pagina: filteren, doelzaak, coachkeuzes en het verzoek',()=>{
 const klanten=[{id:'a',voornaam:'Jan',email:'jan@x.test',zaakId:MDK,coachId:LOTTE,extraCoachIds:[FLEUR]},{id:'b',voornaam:null,email:'an@x.test',zaakId:MDK,coachId:null,extraCoachIds:[]},{id:'c',voornaam:'Mia',email:'mia@x.test',zaakId:FIT,coachId:EVA,extraCoachIds:[]}];
 assert.deepEqual(filterKlanten(klanten,{zoek:' AN '}).map(k=>k.id),['a','b']);
 assert.deepEqual(filterKlanten(klanten,{zaakId:FIT}).map(k=>k.id),['c']);
 assert.deepEqual(filterKlanten(klanten,{coach:'geen'}).map(k=>k.id),['b']);
 assert.deepEqual(filterKlanten(klanten,{coach:FLEUR}).map(k=>k.id),['a'],'ook als extra coach');
 assert.equal(zaakVanSelectie(klanten.slice(0,2)),MDK);assert.equal(zaakVanSelectie(klanten),null);
 const coaches=[{id:FLEUR,role:'coach',zaakId:MDK,voornaam:'Fleur'},{id:BAAS,role:'admin',zaakId:MDK},{id:EVA,role:'coach',zaakId:FIT}];
 assert.deepEqual(coachOpties(coaches,MDK).map(c=>c.id),[FLEUR]);assert.deepEqual(coachOpties(coaches,null),[]);
 const leeg=bouwToewijzing(klanten.slice(0,2),{});
 assert.deepEqual(leeg,{userIds:['a','b']});assert.equal(heeftWijziging(leeg),false);
 const vol=bouwToewijzing(klanten.slice(0,2),{zaak:FIT,hoofdcoach:'geen',extra:{[FLEUR]:'erbij',[EVA]:'eraf',[LOTTE]:'laten'}});
 assert.deepEqual(vol,{userIds:['a','b'],zaakId:FIT,hoofdcoach:null,extraErbij:[FLEUR],extraEraf:[EVA]});assert.equal(heeftWijziging(vol),true);
 assert.equal(heeftWijziging(bouwToewijzing(klanten.slice(0,1),{hoofdcoach:'geen'})),true,'geen eigen coach is ook een wijziging');
 const zin=beschrijfToewijzing(klanten.slice(0,2),bouwToewijzing(klanten.slice(0,2),{extra:{[FLEUR]:'erbij'}}),{coachNaam:id=>id===FLEUR?'Fleur':''});
 assert.equal(zin,'Fleur ziet deze klanten voortaan ook.');
 assert.doesNotMatch(beschrijfToewijzing(klanten.slice(0,1),vol,{zaakNaam:()=>'Fitters Gym',coachNaam:()=>'Eva'}),/[—\u{1F300}-\u{1FAFF}]/u);
});

test('een klant in de lijst: naam en coach, het e-mailadres enkel als je twee klanten anders niet uit elkaar houdt',()=>{
 const coachNaam=id=>({[LOTTE]:'Lotte',[FLEUR]:'Fleur',[MAX]:'Max'})[id]||'';
 const klant=(voornaam,extra={})=>({id:voornaam,email:`${String(voornaam).toLowerCase()}@mdk.example.test`,voornaam,zaakId:MDK,coachId:null,extraCoachIds:[],...extra});
 const sofie=klant('Sofie',{coachId:LOTTE}),bram=klant('Bram',{coachId:MAX,extraCoachIds:[LOTTE,FLEUR]}),tom=klant('Tom'),nog=klant('Tom',{email:'tom.twee@mdk.example.test',coachId:FLEUR}),leeg=klant(null,{email:'geen.naam@mdk.example.test'});
 const dubbel=dubbeleNamen([sofie,bram,tom,nog,leeg]),regels=k=>klantRegels(k,{coachNaam,dubbel});
 assert.deepEqual([...dubbel],['tom']);
 assert.deepEqual(regels(sofie),{naam:'Sofie',email:'',coach:'Coach Lotte'});
 assert.deepEqual(regels(bram),{naam:'Bram',email:'',coach:'Coach Max, ook Lotte en Fleur'});
 assert.deepEqual(regels(tom),{naam:'Tom',email:'tom@mdk.example.test',coach:'Geen coach'});
 assert.equal(regels(nog).email,'tom.twee@mdk.example.test');
 assert.deepEqual(regels(leeg),{naam:'geen.naam@mdk.example.test',email:'',coach:'Geen coach'},'zonder naam staat het e-mailadres er één keer');
 assert.equal(regels(klant('An',{extraCoachIds:[FLEUR]})).coach,'Geen eigen coach, wel Fleur');
 assert.equal(dubbeleNamen([klant('An'),klant(' an ',{email:'b@mdk.example.test'})]).size,1,'hoofdletters en spaties tellen niet');
 assert.deepEqual([0,1,3].map(aantalKlanten),['0 klanten','1 klant','3 klanten']);
 assert.equal(wieTekst([sofie]),'Sofie');
 assert.equal(wieTekst([sofie,bram,tom],dubbel),'Sofie, Bram en Tom (tom@mdk.example.test)');
 assert.equal(wieTekst([sofie,bram,tom,nog,leeg]),'Sofie, Bram en nog 3 klanten');
});

test('de beheeromgeving staat op zichzelf: eigen map, eigen navigatie, mee in de build en de routing',()=>{
 for(const pad of ['beheer/index.html','beheer/zaken.html','assets/features/beheer/klanten.js','assets/features/beheer/klanten.css'])assert.ok(existsSync(new URL(`../${pad}`,import.meta.url)),pad);
 assert.ok(!existsSync(new URL('../coach/admin.html',import.meta.url)),'het beheer staat niet meer in de coachomgeving');
 const schil=readFileSync(new URL('../assets/ui/shell.js',import.meta.url),'utf8');
 assert.match(schil,/BEHEER_NAV=\[\['klanten','Klanten','\/beheer\/'/);
 assert.doesNotMatch(schil.match(/const COACH_NAV=.*/)[0],/admin|\/beheer\//,'de coachnavigatie verwijst niet naar het beheer');
 assert.match(readFileSync(new URL('../scripts/build.mjs',import.meta.url),'utf8'),/'beheer'/);
 for(const pad of ['assets/features/beheer/klanten.js','assets/features/coach/admin.js'])assert.match(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),/omgeving:'beheer'/);
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(vercel.redirects.find(r=>r.source==='/coach/admin.html')?.destination,'/beheer/zaken.html');
 assert.ok(vercel.headers.some(h=>h.source==='/beheer/(.*)'&&h.headers.some(k=>k.key==='Cache-Control'&&k.value==='no-store')));
 for(const pad of ['beheer/index.html','beheer/zaken.html'])assert.match(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),/features\/(beheer\/klanten|coach\/admin)\.js/);
});

test('rapport en programma-assistent: de databank beslist wie de klant ziet, niet alleen de eigen coach',()=>{
 const ai=readFileSync(new URL('../lib/server/ai-handler.mjs',import.meta.url),'utf8'),rapport=readFileSync(new URL('../lib/server/report-handler.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(ai,/target\.coach_id!==user\.id/);
 assert.doesNotMatch(rapport,/klant\.coach_id !== coach\.id/);
 assert.match(rapport,/coach\.sessie\.from\('profiles'\)/);
});
