import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import woordenboek from '../assets/i18n/en-fouten.js';
import {gebruikTaal,t} from '../assets/ui/taal.js';
import {vertaalFout,metVertaling,metVertalingAlle} from '../assets/services/taal-brug.js';
import {AppError,createServices} from '../assets/services/core.js';
import {createMediaServices} from '../assets/services/media-core.js';
import {createOutbox} from '../assets/services/outbox.js';
import {normalizeMeal,decodeMeal} from '../assets/services/meal-model.js';
import {mealInstructions,mealTextInstructions,programInstructions,kompasProgramInstructions,adviceInstructions,sectionInstructions,validateMealText,validateMealResult,validateSectionAdvice} from '../lib/server/ai-model.mjs';
import {AI_ENGELS,validateAiTaal} from '../lib/server/ai-taal.mjs';
import {controleerVertalingen,lees} from './helpers/taal-sleutels.mjs';

// Taalkeuze fase 3 (19/11/2026): de foutmeldingen en statusmeldingen van de datalaag en de server in het Engels.
// De datalaag en de server blijven Nederlands gooien en sturen; assets/services/taal-brug.js vertaalt een melding
// op de plek waar ze de datalaag verlaat, op haar exacte Nederlandse tekst. Met Nederlands en op de coachkant
// verandert er niets.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};

// --- Welke bestanden meldingen maken die een klant kan zien --------------------------------------------------------
// De datalaag van de klant-app. Niet hier: auth-core.js en login-state.js (het inlogscherm, fase 1, en.js),
// vraag.js (de chat, een eigen deel) en de bestanden van het coachportaal.
const DATALAAG=['core','session-core','outbox','media-core','meals','meal-model','food','kookboek','ai','kenmerken','voorkeuren','account','kopie'].map(naam=>`assets/services/${naam}.js`).concat('assets/supabase.js');
// De serverroutes die de klant-app aanspreekt. Niet hier: de chat (vraag-*.mjs) en het coachportaal (coach-*, report-*).
const SERVER=['ai-handler','ai-model','ai-route','ai-taal','media-handler','media-normalize','media-route','food-handler','food-route','kookboek-handler','kookboek-route','account-handler','account-route'].map(naam=>`lib/server/${naam}.mjs`);
// Een melding is een letterlijke tekst tussen aanhalingstekens die met een hoofdletter begint, een spatie bevat en
// op een punt, vraagteken of uitroepteken eindigt. Zo is elke melding in deze bestanden geschreven; commentaar
// telt niet mee.
function meldingenUit(pad){
 const bron=lees(pad).replace(/^\s*\/\/.*$/gm,''),uit=new Set();
 for(const m of bron.matchAll(/(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)){
  const tekst=m[2].replace(/\\(['"\\])/g,'$1').replace(/\\u2019/g,'\u2019');
  if(tekst.length>=8&&/\s/.test(tekst)&&/^[A-ZÀ-Ý]/.test(tekst)&&/[.?!]$/.test(tekst))uit.add(tekst);
 }
 return [...uit];
}
// Wat het model te lezen krijgt, is geen melding. Elke tekst die in een opdracht aan het model staat, valt weg.
const OPDRACHTEN=[mealInstructions,mealTextInstructions,programInstructions,kompasProgramInstructions,adviceInstructions,...['dagboek','voeding','training'].flatMap(s=>[sectionInstructions(s),AI_ENGELS.sectionInstructions(s)]),
 AI_ENGELS.mealInstructions,AI_ENGELS.mealTextInstructions,AI_ENGELS.kompasProgramInstructions,AI_ENGELS.adviceInstructions,AI_ENGELS.mealPhotoPrompt,
 'Herken de maaltijd en geef een controleerbare schatting.'];
// Meldingen die een klant nooit te zien krijgt, met de reden. Ze staan bewust niet in het woordenboek.
const NIET_VOOR_DE_KLANT={
 // De programma-assistent van de coach (actie program): het coachportaal blijft Nederlands.
 'Alleen coaches kunnen programma’s laten voorbereiden.':'lib/server/ai-handler.mjs',
 'Kies een klant en beschrijf je programma in 10 tot 4000 tekens.':'lib/server/ai-handler.mjs',
 'Deze klant is niet aan jou toegewezen.':'lib/server/ai-handler.mjs',
 // Interne meldingen bij het opstarten van de server, al in het Engels.
 'Media handler dependencies are required.':'lib/server/media-handler.mjs',
 'Invalid media processing concurrency limit.':'lib/server/media-handler.mjs',
 // De instellingen van de doorlogin naar het kookboek: alleen de coach vraagt die op.
 'MDK_KOOKBOEK_SUPABASE_URL wijst naar de database van Loggen 2 zelf.':'lib/server/kookboek-handler.mjs',
 'Alleen een coach kan dit opvragen.':'lib/server/kookboek-handler.mjs',
 'Niet ingesteld.':'lib/server/kookboek-handler.mjs',
};
// Meldingen die met een getal uit de code worden opgebouwd: hier door de code zelf gemaakt.
function opgebouwd(){
 let tekst;try{validateMealText('');}catch(fout){tekst=fout.message;}
 assert.equal(tekst,'Beschrijf je voeding in 3 tot 1000 tekens.');
 return [tekst];
}

test('fouten: elke melding van de datalaag en de server staat in het woordenboek, en het woordenboek bevat niets ongebruikts',()=>{
 const gebruikt=new Map();
 for(const pad of [...DATALAAG,...SERVER]){
  const gevonden=meldingenUit(pad).filter(tekst=>!OPDRACHTEN.some(opdracht=>opdracht.includes(tekst)));
  // De vier routes en ai-taal.mjs hebben er elk precies één; elk ander bestand heeft er meerdere.
  // kopie.js (de kopie op het toestel, 08/12/2026) heeft er ook precies één: "dit staat nog niet op dit toestel".
  if(/-route\.mjs$|ai-taal\.mjs$|services\/kopie\.js$/.test(pad))assert.equal(gevonden.length,1,`${pad}: één melding verwacht`);
  else assert.ok(gevonden.length>=2,`${pad}: slechts ${gevonden.length} meldingen gevonden`);
  for(const tekst of gevonden){
   if(Object.hasOwn(NIET_VOOR_DE_KLANT,tekst)){assert.equal(NIET_VOOR_DE_KLANT[tekst],pad,`${tekst} staat nu ook in ${pad}: kan een klant ze daar zien?`);continue;}
   gebruikt.set(tekst,pad);
  }
 }
 for(const [tekst,pad] of Object.entries(NIET_VOOR_DE_KLANT))assert.ok(meldingenUit(pad).includes(tekst),`${tekst} staat niet meer in ${pad}`);
 for(const tekst of opgebouwd())gebruikt.set(tekst,'opgebouwd');
 assert.ok(gebruikt.size>=220,`slechts ${gebruikt.size} meldingen gevonden`);
 const ontbreekt=[...gebruikt.keys()].filter(tekst=>!Object.hasOwn(woordenboek,tekst));
 assert.deepEqual(ontbreekt,[],'deze meldingen staan niet in assets/i18n/en-fouten.js');
 const ongebruikt=Object.keys(woordenboek).filter(tekst=>!gebruikt.has(tekst));
 assert.deepEqual(ongebruikt,[],'deze sleutels van en-fouten.js worden nergens gegooid of gestuurd');
 controleerVertalingen('en-fouten.js',woordenboek);
 // Geen melding die met een sjabloon wordt opgebouwd blijft onopgemerkt: de enige staat hierboven bij opgebouwd().
 const sjablonen=[...DATALAAG,...SERVER].flatMap(pad=>[...lees(pad).matchAll(/\b(?:new\s+)?(?:\w*Error|fail)\(\s*(?:\d+\s*,\s*)?(?:'[A-Z_]+'\s*,\s*)?`([^`]*)`/g)].map(m=>`${pad}: ${m[1]}`));
 assert.deepEqual(sjablonen,['lib/server/ai-model.mjs: Beschrijf je voeding in ${MEAL_TEXT_MIN} tot ${MEAL_TEXT_MAX} tekens.','lib/server/food-handler.mjs: OFF HTTP ${response.status}']);
 // Een Engelse melding is nooit zelf een sleutel: een melding die al vertaald is, wordt geen tweede keer vertaald.
 for(const en of Object.values(woordenboek))assert.equal(Object.hasOwn(woordenboek,en),false,en);
});

test('fouten: elk bestand van de datalaag is ingedeeld, en elke deur naar de klant-app vertaalt wat ze gooit',()=>{
 // Deur: de klant-app roept deze bestanden op; wat ze uitvoeren gaat door metVertaling of metVertalingAlle.
 const DEUR=['index.js','ai.js','media.js','meals.js','food.js','kookboek.js','kenmerken.js','voorkeuren.js','account.js'];
 // Achter een deur (pure logica die index.js of media.js omhult), het inlogscherm (vertaalt zelf, fase 1) en de brug zelf.
 const ACHTER_EEN_DEUR=['core.js','session-core.js','media-core.js','outbox.js','meal-model.js','auth-core.js','login-state.js','taal-brug.js','tweede-factor-core.js','opslag-wissen.js','kopie.js','log-api.js','log-regels.js','gezondheid-regels.js','voeding-rekenen.js','training-rekenen.js','doelen-rekenen.js','beginscherm-doelen.js','dagboek-vragen.js','dagboek-kaart.js','kaart-tekst.js','progressie-kaart.js','mdktje-opening.js','eten-vaak.js','kaarten.js'];
 // Alleen het coachportaal (blijft Nederlands), en de chat (een eigen deel van de taalkeuze).
 const COACH=['admin-core.js','admin.js','beheer.js','coach-client.js','coach-mdktje.js'],CHAT=['vraag.js'];
 const bestanden=readdirSync(new URL('../assets/services/',import.meta.url)).filter(naam=>naam.endsWith('.js')).sort();
 assert.deepEqual(bestanden,[...DEUR,...ACHTER_EEN_DEUR,...COACH,...CHAT].sort(),'een nieuw bestand in assets/services: zet het in de juiste groep in deze test, en omhul het met metVertaling als de klant-app het oproept');
 for(const naam of DEUR){
  const bron=lees(`assets/services/${naam}`);
  assert.match(bron,/import \{[^}]*\bmetVertaling(?:Alle)?\b[^}]*\} from '\.\/taal-brug\.js';/,`${naam} haalt de brug op`);
  // Geen functie verlaat een deur zonder omhulsel. leesVoorkeuren gooit niets: ze leest de sessie die er al is.
  const kaal=[...bron.matchAll(/^export (?:async )?function (\w+)/gm)].map(m=>m[1]);
  assert.deepEqual(kaal,naam==='voorkeuren.js'?['leesVoorkeuren']:[],`${naam}: deze functies gaan niet door metVertaling`);
 }
 const index=lees('assets/services/index.js');
 assert.match(index,/const services = metVertalingAlle\(createServices\(\{/);
 assert.match(index,/export const getSession = metVertaling\(huidigeSessie\), requireSession = metVertaling\(vereisSessie\);/);
 assert.match(index,/metVertalingAlle\(createOutbox\(\{/);
 assert.match(lees('assets/services/media.js'),/=metVertalingAlle\(createMediaServices\(\{client:supabase\}\)\);/);
 const ai=lees('assets/services/ai.js');
 assert.match(ai,/export const askAi=metVertaling\(async function askAi\(action,payload\)\{/);
 assert.match(ai,/body:JSON\.stringify\(aiVerzoek\(action,payload\)\)/,'elk AI-verzoek van de klant-app gaat door aiVerzoek');
 for(const [naam,functies] of Object.entries({'meals.js':['listPersonalMeals','savePersonalMeal','deletePersonalMeal'],'food.js':['searchBrandFoods','lookupBarcode'],'kookboek.js':['loadCookbookRecipes'],'kenmerken.js':['getKenmerken','saveKenmerken'],'voorkeuren.js':['bewaarVoorkeur']})){
  for(const functie of functies)assert.match(lees(`assets/services/${naam}`),new RegExp(`export const ${functie}=metVertaling\\(`),`${naam}: ${functie}`);
 }
 // De brug hangt alleen van taal.js af, zodat ze in Node te testen blijft en de server ze nooit laadt.
 assert.deepEqual([...lees('assets/services/taal-brug.js').matchAll(/^import .* from '([^']+)';/gm)].map(m=>m[1]),['../ui/taal.js']);
 for(const pad of ['assets/services/core.js','assets/services/media-core.js','assets/services/meal-model.js','assets/services/session-core.js'])assert.doesNotMatch(lees(pad),/taal-brug|ui\/taal/,`${pad} blijft los van de taalkeuze (de server laadt dit bestand)`);
});

test('fouten: in het Nederlands verandert er niets, ook de functies zelf niet',async()=>{
 const fn=async()=>{throw new AppError('Log opnieuw in.','AUTH_REQUIRED');},diensten={fn,getal:3};
 assert.equal(metVertaling(fn),fn);assert.equal(metVertalingAlle(diensten),diensten);
 const fout=new AppError('Opslaan is mislukt. Probeer opnieuw.','SERVICE_ERROR');
 assert.equal(vertaalFout(fout),fout);assert.equal(fout.message,'Opslaan is mislukt. Probeer opnieuw.');
 await assert.rejects(metVertaling(fn)(),{message:'Log opnieuw in.',code:'AUTH_REQUIRED'});
 for(const [nl] of Object.entries(woordenboek))assert.equal(t(nl),nl);
 for(const niets of [null,undefined,'tekst',{message:5}])assert.equal(vertaalFout(niets),niets);
});

test('fouten: bij Engels krijgt een melding haar vertaling, en blijft de fout verder dezelfde',async()=>{
 await inEngels(async()=>{
  const fout=new AppError('Opslaan is mislukt. Probeer opnieuw.','SERVICE_ERROR');
  assert.equal(vertaalFout(fout),fout);
  assert.equal(fout.message,'Saving did not work. Please try again.');assert.equal(fout.code,'SERVICE_ERROR');assert.equal(fout.name,'AppError');assert.ok(fout instanceof AppError);
  // Twee keer vertalen verandert niets meer.
  assert.equal(vertaalFout(fout).message,'Saving did not work. Please try again.');
  // Een melding van de server komt binnen als gewone fout met status en code (assets/services/ai.js).
  const server=vertaalFout(Object.assign(Error('Je AI-daglimiet is bereikt. Probeer morgen opnieuw of vul zelf in.'),{status:429,code:'AI_ERROR'}));
  assert.equal(server.message,'You have reached your daily AI limit. Try again tomorrow or enter it yourself.');assert.equal(server.status,429);assert.equal(server.code,'AI_ERROR');
  assert.equal(vertaalFout(Object.assign(Error('Deze aanvraag is mislukt. Klik opnieuw voor een nieuwe AI-aanvraag.'),{code:'AI_RESTART'})).code,'AI_RESTART');
  // Wat niet in het woordenboek staat (een naam van een oefening erin, een melding van een ander onderdeel) blijft staan.
  assert.equal(vertaalFout(Error('Squat, set 2: vul een gewicht in.')).message,'Squat, set 2: vul een gewicht in.');
  assert.equal(vertaalFout(Error('')).message,'');
  // Een fout waarvan de melding niet te wijzigen is, blijft heel.
  const vast=Object.freeze(Object.assign(Error('Log opnieuw in.'),{}));assert.equal(vertaalFout(vast),vast);assert.equal(vast.message,'Log opnieuw in.');
  // Een functie die een belofte geeft, een gewone functie, en eigenschappen van de functie.
  const wijst=metVertaling(async()=>{throw new AppError('Log opnieuw in.','AUTH_REQUIRED');});
  await assert.rejects(wijst(),{message:'Please log in again.',code:'AUTH_REQUIRED',name:'AppError'});
  assert.throws(metVertaling(()=>{throw Error('Ongeldige registratie.');}),{message:'Invalid entry.'});
  assert.equal(await metVertaling(async(a,b)=>a+b)(2,3),5);assert.equal(metVertaling((a,b)=>a*b)(2,3),6);
  const lezer=Object.assign(async()=>'sessie',{vergeet(){return 'vergeten';}}),omhuld=metVertaling(lezer);
  assert.equal(await omhuld(),'sessie');assert.equal(omhuld.vergeet(),'vergeten');
  const object={naam:'x',som(a){return a+this.extra;},extra:1},alle=metVertalingAlle(object);
  assert.equal(alle.naam,'x');assert.equal(alle.extra,1);assert.equal(alle.som.call({extra:10},1),11);
  assert.equal(metVertaling(5),5);
 });
});

test('fouten: de echte datalaag achter de deur, bij Engels',async()=>{
 await inEngels(async()=>{
  // De kern: zonder sessie, en een fout van de databank.
  const zonder=metVertalingAlle(createServices({client:{},getSession:async()=>null}));
  await assert.rejects(zonder.listRecords('daily_logs'),fout=>fout instanceof AppError&&fout.code==='AUTH_REQUIRED'&&fout.message==='Please log in again.');
  const sessie=async()=>({user:{id:'u1'},role:'client'});
  const databank={from:()=>{const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,range:async()=>({data:null,error:{code:'XX000'}})};return q;}};
  const stuk=metVertalingAlle(createServices({client:databank,getSession:sessie}));
  await assert.rejects(stuk.listRecords('daily_logs'),{message:'Your data could not be loaded. Please try again.',code:'XX000'});
  await assert.rejects(stuk.listRecords('daily_logs',{from:'2026-13-40'}),{message:'Enter a valid date.',code:'VALIDATION'});
  await assert.rejects(stuk.listRecords('daily_logs',{from:'gisteren'}),{message:'Invalid date range.',code:'VALIDATION'});
  await assert.rejects(stuk.saveRecord('daily_logs',{log_date:'2026-11-19'}),{message:'Invalid entry.',code:'VALIDATION'});
  await assert.rejects(stuk.listClients(),{message:'This action is only for your coach.',code:'FORBIDDEN'});
  // Een melding van de Kompas-regels in de databank.
  const kompas=metVertalingAlle(createServices({client:{rpc:async()=>({data:null,error:{message:'KOMPAS_REQUIRED'}})},getSession:sessie}));
  await assert.rejects(kompas.getKompasAccess(),{message:'Kompas is not active for your account yet. Ask your coach to turn Kompas on.',code:'KOMPAS_REQUIRED'});
  // De foto's: een melding van de server, een weggevallen verbinding en een controle in de browser zelf.
  const auth={getSession:async()=>({data:{session:{access_token:'t',user:{id:'u1'}}}})};
  const fotos=antwoord=>metVertalingAlle(createMediaServices({client:{auth},fetchImpl:antwoord}));
  const id='22222222-2222-4222-8222-222222222222';
  await assert.rejects(fotos(async()=>({ok:false,status:409,json:async()=>({ok:false,error:{code:'MEDIA_PROCESSING',message:'De foto wordt al verwerkt. Probeer zo opnieuw.'}})})).previewMealPhoto(id),{message:'The photo is already being processed. Please try again in a moment.',code:'MEDIA_PROCESSING'});
  await assert.rejects(fotos(async()=>{throw new TypeError('offline');}).previewMealPhoto(id),{message:'The photo action was not confirmed. Check your connection and try again.',code:'MEDIA_NETWORK'});
  await assert.rejects(fotos(async()=>({ok:false,status:500,json:async()=>({ok:false})})).previewMealPhoto(id),{message:'The photo action could not be completed.',code:'MEDIA_ERROR'});
  await assert.rejects(fotos(async()=>({})).uploadMealPhoto({type:'image/heic',size:10},{requestId:id}),{message:'Choose a JPEG, PNG or WebP photo of up to 10 MB. HEIC is not supported yet.',code:'VALIDATION'});
  // De wachtrij: gewone functies die meteen gooien, en een belofte die afwijst.
  const opslag={getItem:()=>null,setItem(){throw Error('vol');},removeItem(){}};
  const wachtrij=metVertalingAlle(createOutbox({storage:opslag,saveRecord:async()=>({id:1}),randomUUID:()=>id}));
  assert.throws(()=>wachtrij.acknowledge('u1','verkeerde-sleutel'),{message:'No access to this entry.',code:'FORBIDDEN'});
  assert.throws(()=>wachtrij.pending(''),{message:'Invalid user.'});
  await assert.rejects(wachtrij.submit('nutrition_logs',{user_id:'u1',log_date:'2026-11-19',data:{}},'sleutel'),{message:'Your browser cannot keep the entry safely. Free up browser storage and try again.',code:'STORAGE_ERROR'});
  assert.equal(wachtrij.key('u1','a'),'mdk2-pending-u1-a');
  // Meldingen die een pagina rechtstreeks toont (een gedeelde maaltijdcode, de controle van een AI-antwoord).
  const melding=werk=>{try{werk();}catch(fout){return t(fout.message);}return null;};
  assert.equal(melding(()=>decodeMeal('https://fout.test')),'This meal code is not valid.');
  assert.equal(melding(()=>normalizeMeal({items:[]})),'This meal does not contain any valid ingredients.');
  assert.equal(melding(()=>validateMealResult({is_food:false})),'No recognisable meal was found. Take a clear photo of your plate.');
  assert.equal(melding(()=>validateSectionAdvice(null)),'The AI did not give usable advice. Please try again.');
  assert.equal(melding(()=>validateAiTaal('fr')),'This language is not supported. Choose Dutch or English.');
 });
 // Dezelfde datalaag in het Nederlands: de melding zoals ze altijd was.
 const zonder=metVertalingAlle(createServices({client:{},getSession:async()=>null}));
 await assert.rejects(zonder.listRecords('daily_logs'),{message:'Log opnieuw in.',code:'AUTH_REQUIRED'});
});
