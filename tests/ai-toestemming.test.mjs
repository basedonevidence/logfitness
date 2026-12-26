import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {AI_SCOPES,AI_VERSIE,aiToestemming,aiToestemmingUit,aiKeuze,consentState,CONSENT_SCOPES,MIN_AI_VERSIE} from '../assets/features/client/consent-model.js';
import {leesAiToestemming,eisMaaltijdAi,vergeetAiToestemming,MAALTIJD_AI_UIT} from '../assets/features/client/ai-toestemming.js';
import {createAiHandler} from '../lib/server/ai-handler.mjs';
import {createVraagHandler} from '../lib/server/vraag-handler.mjs';
import {systeemprompt} from '../lib/server/vraag-masterprompt.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),lees2=lees;
// Een regel zoals de app ze sinds 26/11/2026 schrijft (met de versie van de overstap).
const rij=(data,created_at,versie=AI_VERSIE)=>({data:{versie,...data},created_at});

test('AI-toestemmingen: zonder keuze uit (uitdrukkelijke toestemming sinds 26/11); de recentste keuze telt; een keuze van voor de overstap telt niet',()=>{
 assert.deepEqual(AI_SCOPES.map(s=>s.key),['ai_maaltijd','ai_vraag','mdktje_bewaren']);
 // Sinds 19/11/2026 heeft elke klant een MDK’tje: geen enkele schakelaar hangt nog aan Kompas.
 for(const scope of AI_SCOPES)assert.equal('kompas' in scope,false,scope.key);
 for(const leeg of [[],null,undefined,'x'])assert.deepEqual(Object.values(aiToestemming(leeg)).map(s=>[s.aan,s.gekozen]),[[false,false],[false,false],[false,false]]);
 // Een ja van voor de overstap (de tekst noemde OpenAI of DeepSeek) telt niet meer voor wat nu naar Anthropic gaat; de kopie zonder naam blijft geldig.
 const oud=aiToestemming([rij({ai_maaltijd:'ja',ai_vraag:'ja'},'2026-11-20T10:00:00Z','2026-11-25-foto'),rij({mdktje_bewaren:'ja'},'2026-11-19T10:00:00Z','2026-11-25-foto')]);
 assert.deepEqual([oud.ai_maaltijd.aan,oud.ai_vraag.aan,oud.mdktje_bewaren.aan],[false,false,true]);
 assert.equal(MIN_AI_VERSIE.ai_vraag,AI_VERSIE);assert.equal(MIN_AI_VERSIE.ai_maaltijd,AI_VERSIE);
 // De regels komen met de recentste eerst.
 const uit=aiToestemming([rij({ai_maaltijd:'nee'},'2026-11-13T10:00:00Z'),rij({ai_maaltijd:'ja'},'2026-11-12T10:00:00Z')]);
 assert.deepEqual([uit.ai_maaltijd.aan,uit.ai_maaltijd.gekozen,uit.ai_vraag.aan,uit.ai_vraag.gekozen],[false,true,false,false]);
 const weerAan=aiToestemming([rij({ai_maaltijd:'ja'},'2026-11-14T10:00:00Z'),rij({ai_maaltijd:'nee'},'2026-11-13T10:00:00Z')]);
 assert.equal(weerAan.ai_maaltijd.aan,true);
 // Regels over iets anders (de toestemmingen van de accountpagina, een onbekende waarde) tellen niet mee.
 const gemengd=aiToestemming([rij({consent_1:'nee',consent_2_export:'nee'},'c'),rij({ai_vraag:'misschien'},'b'),rij({ai_vraag:'nee'},'a')]);
 assert.deepEqual([gemengd.ai_maaltijd.aan,gemengd.ai_vraag.aan],[false,false]);
 // De server krijgt de regels in willekeurige volgorde.
 const door=[rij({ai_maaltijd:'ja'},'2026-11-12T10:00:00Z'),rij({ai_maaltijd:'nee'},'2026-11-13T10:00:00Z'),rij({ai_vraag:'nee'},'2026-11-01T10:00:00Z')];
 assert.deepEqual([aiToestemmingUit(door).ai_maaltijd.aan,aiToestemmingUit(door).ai_vraag.aan],[false,false]);
 assert.deepEqual(Object.values(aiToestemmingUit({geen:'lijst'})).map(s=>s.aan),[false,false,false]);
 // De kopie zonder naam (18/11/2026): los van de andere twee schakelaars.
 const kopieUit=aiToestemmingUit([rij({mdktje_bewaren:'nee'},'2026-11-18T10:00:00Z'),rij({ai_vraag:'nee'},'2026-11-17T10:00:00Z')]);
 assert.deepEqual([kopieUit.ai_maaltijd.aan,kopieUit.ai_vraag.aan,kopieUit.mdktje_bewaren.aan],[false,false,false]);
 assert.equal(aiKeuze('mdktje_bewaren',false,'e').mdktje_bewaren,'nee');
});

test('een keuze wordt een eigen regel, met precies de tekst die de klant naast de schakelaar las',()=>{
 const uit=aiKeuze('ai_maaltijd',false,'event-1');
 assert.deepEqual(uit,{type:'ai-toestemming',ai_maaltijd:'nee',versie:AI_VERSIE,ronde:2,bron:'app-meer',standaard:'uit',client_event_id:'event-1',context:'MDK Personal Coaching · Meer',scope_text:{ai_maaltijd:'AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)'}});
 assert.equal(aiKeuze('ai_vraag',true,'e').ai_vraag,'ja');
 assert.throws(()=>aiKeuze('consent_1',true,'e'));assert.throws(()=>aiKeuze('ai_maaltijd','ja','e'));assert.throws(()=>aiKeuze('',false,'e'));
 // Zo'n regel verandert niets aan de toestemmingen van de accountpagina, en omgekeerd.
 const regels=[rij(aiKeuze('ai_maaltijd',false,'e'),'b'),rij({consent_1:'ja',consent_2_export:'nee'},'a')];
 assert.deepEqual(CONSENT_SCOPES.map(s=>consentState(regels)[s.key].value),['ja','nee']);
 assert.equal(aiToestemming(regels).ai_maaltijd.aan,false);
 for(const scope of AI_SCOPES)assert.ok(scope.title.length<90&&!/\.$/.test(scope.title),`${scope.key}: één korte regel`);
});

// --- de server: maaltijdherkenning ------------------------------------------------------------------------------
const owner='11111111-1111-4111-8111-111111111111',assetId='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333';
const asset={id:assetId,owner_id:owner,bucket:'nutrition-photos',path:`${owner}/${assetId}.jpg`,content_type:'image/jpeg',state:'ready',verified_at:'2026-09-10'};
const maaltijd={name:'Havermout',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10,vet:6,kh:40,vezels:7}]};
function maaltijdServer({toestemmingen=ALLE_AI_JA,toestemmingFout=false}={}){
 let calls=0,claims=0;const gevraagd=[];
 const query=(data,error=null)=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data,error}),then(resolve){resolve({data,error});}});
 const client={auth:{getUser:async()=>({data:{user:{id:owner}}})},
  from:table=>{gevraagd.push(table);return table==='profiles'?query({id:owner,role:'client'}):table==='consents'?query(toestemmingFout?null:toestemmingen,toestemmingFout?{message:'timeout'}:null):query(asset);},
  storage:{from:()=>({download:async()=>({data:new Blob(['JPEG'])})})}};
 const serverClient={rpc:async()=>{claims++;return {data:{state:'claimed'}};},from:()=>({update:()=>query(null)})};
 const handler=createAiHandler({userClientForToken:()=>client,serverClient,apiKey:'server-only-test-secret',fetchImpl:async()=>{calls++;return {ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...maaltijd,is_food:true,note:'Geschat',confidence:'medium'})}]}]})};}});
 async function send(payload){const req=Readable.from([JSON.stringify(payload)]);Object.assign(req,{method:'POST',url:'/api/v2/ai/meal',headers:{authorization:'Bearer fixture','content-type':'application/json'}});let status,output;const res={setHeader(){},writeHead(s){status=s;},end(s){output=JSON.parse(s);}};await handler(req,res);return {status,output};}
 return {send,gevraagd,get calls(){return calls;},get claims(){return claims;}};
}
const foto={request_id:requestId,asset_id:assetId,consent:true},tekst={request_id:requestId,text:'2 boterhammen met kaas en een banaan',consent:true};

test('maaltijdherkenning: heeft de klant ze uitgezet, dan gaat er niets naar OpenAI, voor een foto en voor een beschrijving',async()=>{
 const uit=maaltijdServer({toestemmingen:[rij({ai_maaltijd:'ja'},'2026-11-12T08:00:00Z'),rij({ai_maaltijd:'nee'},'2026-11-13T08:00:00Z')]});
 for(const verzoek of [foto,tekst]){
  const r=await uit.send(verzoek);
  assert.equal(r.status,403);
  assert.equal(r.output.error.message,'AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.');
  assert.equal(r.output.error.retryable,false);
 }
 assert.equal(uit.calls,0,'geen aanvraag bij OpenAI');assert.equal(uit.claims,0,'en geen aanvraag geteld voor het dagquotum');
 assert.equal(uit.gevraagd.includes('media_assets'),false,'de foto wordt niet eens geopend');
});

test('maaltijdherkenning: zonder keuze weigert de server; aangezet (ook na eerst uit) werkt ze',async()=>{
 for(const toestemmingen of [[],[rij({consent_1:'nee'},'2026-11-01T08:00:00Z')],[rij({ai_maaltijd:'ja'},'2026-11-20T08:00:00Z','2026-11-25-foto')]]){
  const geen=maaltijdServer({toestemmingen});assert.equal((await geen.send(foto)).status,403,JSON.stringify(toestemmingen));assert.equal(geen.calls,0);
 }
 for(const toestemmingen of [ALLE_AI_JA,[rij({ai_maaltijd:'nee'},'2026-11-12T08:00:00Z'),rij({ai_maaltijd:'ja'},'2026-11-13T08:00:00Z')],[rij({ai_vraag:'nee'},'2026-11-13T08:00:00Z'),rij({ai_maaltijd:'ja'},'2026-11-12T08:00:00Z')]]){
  const aan=maaltijdServer({toestemmingen});
  const r=await aan.send(foto);assert.equal(r.status,200,JSON.stringify(toestemmingen));assert.equal(aan.calls,1);
  assert.equal((await aan.send(tekst)).status,200);
 }
 // De vlag van de app zelf blijft nodig, zoals voorheen.
 const zonderVlag=maaltijdServer();
 assert.equal((await zonderVlag.send({...foto,consent:false})).status,400);assert.equal(zonderVlag.calls,0);
 assert.equal(zonderVlag.gevraagd.includes('consents'),false,'zonder vlag wordt de keuze niet eens gelezen');
});

test('maaltijdherkenning: kan de keuze van de klant niet gelezen worden, dan gaat er niets naar OpenAI',async()=>{
 const kapot=maaltijdServer({toestemmingFout:true});
 const r=await kapot.send(foto);
 assert.equal(r.status,503);assert.equal(kapot.calls,0);assert.equal(kapot.claims,0);
});

// --- de server: de chat -----------------------------------------------------------------------------------------
const USER={id:'11111111-2222-4333-8444-555555555555',email:'klant@mdk.example.test'};
function chatClient({toestemmingen=ALLE_AI_JA,fout=false,gooit=false}={}){
 return async()=>({
  auth:{getUser:async()=>({data:{user:USER},error:null})},
  rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:true},error:null},
  from:tabel=>({select:()=>({eq:()=>{
   if(tabel==='consents'){if(gooit)throw new Error('netwerk');return Promise.resolve(fout?{data:null,error:{message:'timeout'}}:{data:toestemmingen,error:null});}
   return {maybeSingle:async()=>({data:{id:USER.id,role:'client'},error:null})};}})}),
 });
}
function chat(opties={}){
 const calls=[],gelezen=[],regels=[];
 const feiten={vandaag:'2026-11-13',voedingsdoelen_van_coach:{kcal:2100,eiwit_g:160}};
 const handler=createVraagHandler({metActies:false,userClientForToken:chatClient(opties),apiKey:'sk-test',metFeiten:opties.metFeiten!==false,log:r=>regels.push(r),
  leesFeiten:async(client,userId)=>{gelezen.push(userId);return feiten;},
  fetchImpl:async(url,o)=>{calls.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content:'Antwoord.'}}]})};}});
 async function vraag(){const req=Readable.from([Buffer.from(JSON.stringify({messages:[{role:'user',content:'Wat eet ik best voor een training?'}]}))]);Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
  const res={status:0,setHeader(){},writeHead(s){this.status=s;},end(t){this.body=JSON.parse(t);}};await handler(req,res);return res;}
 return {vraag,calls,gelezen,regels,feiten};
}

test('de chat: zonder toestemming (uitgezet, nooit gekozen of van voor de overstap) gaat er niets naar de AI-dienst; aangezet gaan de feiten mee',async()=>{
 for(const toestemmingen of [[rij({ai_vraag:'ja'},'2026-11-12T08:00:00Z'),rij({ai_vraag:'nee'},'2026-11-13T08:00:00Z')],[],[rij({ai_vraag:'ja'},'2026-11-20T08:00:00Z','2026-11-25-foto')]]){
  const uit=chat({toestemmingen});const res=await uit.vraag();
  assert.equal(res.status,403,JSON.stringify(toestemmingen));assert.equal(res.body.error.code,'VRAAG_TOESTEMMING');
  assert.equal(uit.calls.length,0,'niets naar de AI-dienst');assert.deepEqual(uit.gelezen,[],'de feiten worden niet eens gelezen');
 }
 // Aangezet, na opnieuw aanzetten, en met alleen de andere schakelaar uit: de feiten gaan mee.
 for(const toestemmingen of [ALLE_AI_JA,[rij({ai_vraag:'nee'},'2026-11-12T08:00:00Z'),rij({ai_vraag:'ja'},'2026-11-13T08:00:00Z')],[...ALLE_AI_JA,rij({ai_maaltijd:'nee'},'2026-11-27T08:00:00Z')]]){
  const aan=chat({toestemmingen});await aan.vraag();
  assert.equal(aan.calls[0].messages[0].content,systeemprompt(undefined,aan.feiten,{voorstellen:true,opzoeken:true}),JSON.stringify(toestemmingen));
  assert.deepEqual(aan.gelezen,[USER.id]);
 }
});

test('de chat: kan de keuze niet gelezen worden, dan gaat er niets naar de AI-dienst',async()=>{
 for(const opties of [{fout:true},{gooit:true},{metFeiten:false,gooit:true}]){
  const kapot=chat(opties);const res=await kapot.vraag();
  assert.equal(res.status,403);assert.equal(kapot.calls.length,0);assert.deepEqual(kapot.gelezen,[]);
 }
});

test('de servercode leest de keuze met de sessie van de klant zelf en zet ze nergens vast op ja',()=>{
 const ai=lees('lib/server/ai-handler.mjs');
 assert.equal(ai.match(/if\(!\(await maaltijdAiAan\(client,user\.id\)\)\)fail\(403,/g).length,2,'voor de foto en voor de beschrijving');
 assert.match(ai,/aiToestemmingUit\(result\(await client\.from\('consents'\)\.select\('data,created_at'\)\.eq\('user_id',userId\)\)\)\.ai_maaltijd\.aan/);
 assert.doesNotMatch(ai,/serverClient\.from\('consents'\)/,'niet met de servicesleutel');
 const vraag=lees('lib/server/vraag-handler.mjs');
 assert.match(vraag,/const keuze=await client\.from\('consents'\)\.select\('data,created_at'\)\.eq\('user_id',userId\);/);
});

// --- de app -----------------------------------------------------------------------------------------------------
test('de app leest de keuze één keer per pagina en stopt voor er iets verstuurd wordt',async()=>{
 vergeetAiToestemming();
 let lezingen=0;const lees=rijen=>async(tabel,opties)=>{lezingen++;assert.equal(tabel,'consents');assert.equal(opties.userId,'u1');return rijen;};
 // Aangezet: door, en maar één lezing voor twee aanroepen. Zonder keuze: uit.
 await eisMaaltijdAi('u1',lees(ALLE_AI_JA));await eisMaaltijdAi('u1',lees(ALLE_AI_JA));
 assert.equal(lezingen,1);
 vergeetAiToestemming();
 await assert.rejects(()=>eisMaaltijdAi('u1',lees([rij({ai_maaltijd:'nee'},'2026-11-13T08:00:00Z')])),{message:MAALTIJD_AI_UIT});
 assert.equal(MAALTIJD_AI_UIT,'AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.','dezelfde zin als de server');
 // Lukt het lezen niet, dan beslist de server; de volgende keer leest de app opnieuw.
 vergeetAiToestemming();lezingen=0;
 const kapot=async()=>{lezingen++;throw new Error('geen verbinding');};
 await eisMaaltijdAi('u1',kapot);
 assert.equal((await leesAiToestemming('u1',kapot)).ai_maaltijd.aan,true);
 assert.equal(lezingen,2,'een mislukte lezing wordt niet onthouden');
 vergeetAiToestemming();
 // De twee stromen roepen de controle aan voor het uploaden en voor het versturen.
 const foto=lees2('assets/features/client/photo-flow.js'),tekst=lees2('assets/features/client/meal-text-flow.js');
 assert.ok(foto.indexOf("if(!state.ai)await eisMaaltijdAi(session.user.id,listAllRecords);")<foto.indexOf("await uploadMealPhoto(file"),'voor de upload');
 assert.ok(foto.indexOf("await eisMaaltijdAi(")>0&&foto.indexOf("await eisMaaltijdAi(")<foto.indexOf("await askAi('meal'"));
 assert.ok(tekst.indexOf("await eisMaaltijdAi(session.user.id, listAllRecords);")>0&&tekst.indexOf("await eisMaaltijdAi(")<tekst.indexOf("await askAi('meal'"));
});

test('Meer, Wat het MDK’tje mag zien: drie schakelaars bij elke klant, de volledige uitleg achter "Lees meer"',()=>{
 const meer=lees2('assets/features/client/more.js');
 assert.match(meer,/<button type="button" class="schakelaar" role="switch" aria-checked="\$\{stand\[scope\.key\]\.aan\}" aria-labelledby="toestemming-\$\{scope\.key\}" data-toestemming="\$\{scope\.key\}">/);
 // Sinds 22/12/2026 (nr. 22 van de werklijst) staan ze op hun eigen deel. Elke klant heeft de chat (19/11/2026): alle
 // schakelaars staan er voor iedereen, en de pagina vraagt de Kompas-status niet op.
 const deel=meer.slice(meer.indexOf('async function toonToestemmingen(s){'),meer.indexOf('\ntry {\n'));
 assert.match(deel,/\$\{AI_SCOPES\.map\(scope=>/);
 assert.doesNotMatch(meer,/getKompasAccess|scope\.kompas|\bkompas=|\bkompas&&/);
 assert.match(deel,/saveRecord\('consents',\{user_id:s\.user\.id,data:aiKeuze\(knop\.dataset\.toestemming,aan,crypto\.randomUUID\(\)\)\}\)/);
 assert.match(deel,/catch\(error\)\{knop\.setAttribute\('aria-checked',String\(!aan\)\);toast\(error\.message,\{error:true\}\);\}/,'mislukt het bewaren, dan springt de schakelaar terug');
 // De regel naast de schakelaar is precies wat bewaard wordt (scope_text), zonder uitleg ernaast. Wie meer wil weten,
 // leest achter "Lees meer" dezelfde volledige tekst als in het keuzevenster.
 assert.match(deel,/<span class="meer-rij-naam" id="toestemming-\$\{scope\.key\}">\$\{e\(t\(scope\.title\)\)\}<\/span><button/);
 assert.match(deel,/<details class="meer-leesmeer"><summary>\$\{t\('Lees meer'\)\}<\/summary><p>\$\{t\(VENSTER_TEKST\)\}<\/p>/);
 assert.ok(lees2('app/meer.html').includes('<link rel="stylesheet" href="/assets/features/client/meer.css">'));
 const css=lees2('assets/features/client/meer.css').replace(/\/\*[\s\S]*?\*\//g,'');
 for(const [,kiezer] of css.matchAll(/([^{}]+)\{[^{}]*\}/g))assert.match(kiezer.trim(),/^\.mdk-shell--client /,kiezer);
 assert.match(css,/\.schakelaar\[aria-checked="true"\]\{background:var\(--accent\)/);
 // De accountpagina toont een keuze van Meer met haar eigen regel, en met de uitleg die de klant toen las.
 const account=lees2('assets/features/client/account.js');
 assert.match(account,/row\.data\?\.type==='ai-toestemming'\?aiKeuzeHtml\(row\)/);
 assert.match(account,/row\.data\?\.venster_tekst\?`<p class="scope-text">\$\{e\(t\(row\.data\.venster_tekst\)\)\}<\/p>`/);
});
