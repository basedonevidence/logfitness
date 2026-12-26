// De taal van een antwoord van Jouw MDK’tje (19/11/2026): de server herkent de taal van de vraag en legt het
// model Engels of Frans op. Aanleiding: op live kreeg één Engelse vraag op drie een Engels antwoord.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {taalVanTekst,antwoordTaal,metTaal,geldigeAppTaal,TAALOPDRACHT,TAALREGEL,HERKENDE_TALEN,APP_TALEN} from '../lib/server/vraag-taal.mjs';
import {createVraagHandler} from '../lib/server/vraag-handler.mjs';
import {systeemprompt,MASTERPROMPT} from '../lib/server/vraag-masterprompt.mjs';
import {OPZOEK_NAAM} from '../lib/server/vraag-opzoeken.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');

test('de taal van een vraag: Engels, Frans en Nederlands worden herkend, een kort of gemengd bericht beslist niets',()=>{
 const gevallen=[
  // De drie vragen van de meting op live (19/11/2026) en gewone vragen van een klant.
  ['I have a dinner out tonight. How do I handle that without ruining my day?','en'],
  ['Is it a problem if I skip breakfast?','en'],
  ['How much protein should I eat per meal?','en'],
  ['Who can read my conversations?','en'],
  ['Set my calories to 2150','en'],
  ['Can you make Upper A four sets?','en'],
  ['Thanks! And what about lunch?','en'],
  ['Make my bench press four sets','en'],
  ['Another one, without a reason','en'],
  ['A question during an outage','en'],
  ['Add burpees to my upper day','en'],
  ['Hoeveel eiwit eet ik best per maaltijd?','nl'],
  ['Wat eet ik best voor een training?','nl'],
  ['wie kan mijn gesprekken lezen','nl'],
  ['Zet mijn kcal op 2150','nl'],
  ['wat weet je allemaal van mij','nl'],
  ['Combien de protéines par repas ?','fr'],
  ['Je peux manger quoi ce soir ?','fr'],
  ['Est-ce que je dois manger plus ?','fr'],
  ['Comment perdre du poids ?','fr'],
  ['J’ai faim le soir, que faire ?','fr'],
  ['Qui peut lire mes conversations ?','fr'],
  // Nederlands met een Engelse of Franse naam erin, of met een woord dat ook Engels of Frans is: blijft Nederlands.
  ['Mag ik vanavond de chicken wrap eten?','nl'],
  ['Hoe plan ik mijn cheat day in?','nl'],
  ['Ik at gisteren te veel','nl'],
  ['Wat at ik?','nl'],
  ['ne wrap met kip en ne cola, is dat ok?','nl'],
  ['2 à 3 keer per week trainen, is dat genoeg?','nl'],
  ['Het mes ligt hier, wat nu?','nl'],
  ['Merci, en wat met de lunch morgen?','nl'],
  ['Even checken: is mijn leg day goed zo?','nl'],
  ['Help, ik heb heel veel honger','nl'],
  ['Leest de AI mijn gegevens, en wat doet die AI ermee?','nl'],
  ['Ik ben 45j en weeg 80 kg, hoeveel eiwit per dag?','nl'],
  // Te weinig Nederlandse kenwoorden naast Engelse namen: geen uitspraak, dus geen opgelegde taal.
  ['Via de meal prep 32 personal meals aangemaakt',null],['AI of geen AI?',null],
  // Te kort of zonder gewone woorden: geen uitspraak.
  ['ok',null],['200g chicken?',null],['Is whey good?',null],['Put me on 900 kcal',null],['Merci',null],['',null],['12345 !!!',null],
 ];
 for(const [tekst,verwacht] of gevallen)assert.equal(taalVanTekst(tekst),verwacht,tekst);
 for(const kapot of [null,undefined,5,{},[]])assert.equal(taalVanTekst(kapot),null);
 assert.deepEqual([...HERKENDE_TALEN],['en','nl','fr']);
});

test('de taal van het antwoord: de laatste vraag, anders een eerdere vraag, anders de taal van de app',()=>{
 const v=content=>({role:'user',content}),a=content=>({role:'assistant',content});
 // De laatste vraag beslist, ook tegen de taal van de app in.
 assert.equal(antwoordTaal([v('How much protein should I eat per meal?')],undefined),'en');
 assert.equal(antwoordTaal([v('How much protein should I eat per meal?')],'nl'),'en');
 assert.equal(antwoordTaal([v('Hoeveel eiwit eet ik best per maaltijd?')],'en'),'nl','een Nederlandse vraag in een Engelse app krijgt Nederlands');
 assert.equal(antwoordTaal([v('Combien de protéines par repas ?')],'en'),'fr');
 // Wisselt de klant van taal, dan volgt het antwoord de laatste vraag.
 assert.equal(antwoordTaal([v('How much protein should I eat per meal?'),a('About 50 g.'),v('En hoeveel is dat per dag voor mij?')],'en'),'nl');
 // Een kort bericht: de recentste vraag waar het wel duidelijk is; wat het model schreef telt niet mee.
 assert.equal(antwoordTaal([v('How much protein should I eat per meal?'),a('About 50 g.'),v('ok')],undefined),'en');
 assert.equal(antwoordTaal([v('Hoeveel eiwit eet ik best per maaltijd?'),a('Your target is 200 g of protein and that is what you should eat.'),v('ok')],'en'),'nl');
 // Nergens duidelijk: de taal van de app, en zonder die taal Nederlands.
 assert.equal(antwoordTaal([v('ok')],'en'),'en');
 assert.equal(antwoordTaal([v('ok')],'nl'),'nl');
 assert.equal(antwoordTaal([v('ok')],undefined),'nl');
 for(const kapot of [null,undefined,[],[null],[{role:'user',content:5}]])assert.equal(antwoordTaal(kapot,undefined),'nl');
 // De taal van de app: geen veld, 'nl' of 'en'; al de rest is fout.
 assert.deepEqual([...APP_TALEN],['nl','en']);
 for(const goed of [undefined,'nl','en'])assert.equal(geldigeAppTaal(goed),true);
 for(const fout of [null,'','EN','fr','english',5,true,{},['en']])assert.equal(geldigeAppTaal(fout),false,JSON.stringify(fout));
});

test('wat naar het model gaat: bij Nederlands exact wat binnenkwam, bij Engels of Frans de opdracht achteraan en een regel onder de laatste vraag',()=>{
 const berichten=[{role:'user',content:'Eerste vraag'},{role:'assistant',content:'Antwoord'},{role:'user',content:'Tweede vraag'}],kopie=structuredClone(berichten);
 const nl=metTaal('nl','REGELS',berichten);
 assert.equal(nl.systeem,'REGELS');assert.equal(nl.berichten,berichten,'dezelfde lijst, niets gekopieerd');
 for(const vreemd of [undefined,null,'de',''])assert.deepEqual(metTaal(vreemd,'REGELS',berichten),{systeem:'REGELS',berichten});
 for(const taal of ['en','fr']){
  const uit=metTaal(taal,'REGELS',berichten);
  assert.equal(uit.systeem,`REGELS\n\n${TAALOPDRACHT[taal]}`,'de opdracht is het laatste wat in de regels staat');
  assert.deepEqual(uit.berichten,[berichten[0],berichten[1],{role:'user',content:`Tweede vraag\n\n${TAALREGEL[taal]}`}],'alleen de laatste vraag krijgt de regel');
  assert.deepEqual(berichten,kopie,'het gesprek zelf is niet gewijzigd');
 }
 // De opdrachten: in de taal zelf, over de taal alleen, en namen en hulpmiddelen blijven zoals ze zijn.
 assert.match(TAALOPDRACHT.en,/^LANGUAGE /);assert.match(TAALOPDRACHT.en,/entire answer in English/);assert.match(TAALOPDRACHT.en,/exactly as they are, also inside a tool call/);
 assert.match(TAALOPDRACHT.fr,/^LANGUE /);assert.match(TAALOPDRACHT.fr,/toute ta réponse en français/);assert.match(TAALOPDRACHT.fr,/aussi dans un appel d'outil/);
 assert.deepEqual(Object.keys(TAALOPDRACHT),['en','fr']);assert.deepEqual(Object.keys(TAALREGEL),['en','fr']);
 for(const tekst of [...Object.values(TAALOPDRACHT),...Object.values(TAALREGEL)]){assert.doesNotMatch(tekst,/[–—]/,'geen gedachtestreepjes');assert.doesNotMatch(tekst,/\n/);}
 // De opdracht herhaalt wat de masterprompt al vraagt; die regel blijft staan voor wie de server niet herkent.
 assert.match(MASTERPROMPT,/schrijft de klant in het Engels of in het Frans, dan is je hele antwoord in die taal/);
});

// --- de route ---------------------------------------------------------------------------------------------------
const USER={id:'6f1c1f0e-0f0a-4a55-9d5e-0d7a1c2b3e4f',email:'klant@mdk.example.test'};
function kladClient({kompas=true}={}){
 const vraag=tabel=>{
  const antwoord=()=>Promise.resolve(tabel==='profiles'?{data:{id:USER.id,role:'client',voornaam:'Sofie'},error:null}:tabel==='consents'?{data:ALLE_AI_JA,error:null}:{data:null,error:null});
  const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>antwoord(),then:(ok,nok)=>antwoord().then(ok,nok)};
  return q;
 };
 return {auth:{getUser:async()=>({data:{user:USER},error:null})},
  rpc:async naam=>naam==='mdktje_vraag_teller'?{data:{state:'ok',vandaag:1,uur:1},error:null}:{data:{enabled:kompas},error:null},
  from:vraag};
}
const tekstAntwoord=content=>({ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]})});
function chat({antwoorden=['Antwoord van het model.'],kompas=true,...opties}={}){
 const verstuurd=[],bewaard=[];let beurt=0;
 const handler=createVraagHandler({metActies:false,userClientForToken:async()=>kladClient({kompas}),apiKey:'sk-test',now:()=>Date.parse('2026-11-19T10:00:00Z'),bewaarKopie:async r=>{bewaard.push(r);},
  fetchImpl:async(url,o)=>{verstuurd.push(JSON.parse(o.body));const uit=antwoorden[Math.min(beurt++,antwoorden.length-1)];return typeof uit==='string'?tekstAntwoord(uit):uit;},...opties});
 async function vraag(body){
  const req=Readable.from([Buffer.from(JSON.stringify(body))]);Object.assign(req,{method:'POST',url:'/api/v2/vraag/chat',headers:{authorization:'Bearer goed','content-type':'application/json'}});
  const res={status:0,setHeader(){},writeHead(s){this.status=s;},end(t){this.body=JSON.parse(t);}};await handler(req,res);return res;
 }
 return {vraag,verstuurd,bewaard};
}
const v=content=>({role:'user',content});

test('de route: een Nederlandse vraag gaat naar het model zoals voorheen, met of zonder de taal van de app',async()=>{
 const messages=[v('Wat eet ik best voor een training?')];
 for(const body of [{messages},{messages,taal:'nl'},{messages,taal:'en'}]){
  const c=chat();const res=await c.vraag(body);
  assert.equal(res.status,200,JSON.stringify(body));
  assert.deepEqual(c.verstuurd[0].messages,[{role:'system',content:systeemprompt()},...messages],'geen opdracht en geen regel erbij');
 }
 // Een kort bericht zonder de taal van de app: ook zoals voorheen.
 const kort=chat();await kort.vraag({messages:[v('ok')]});
 assert.deepEqual(kort.verstuurd[0].messages,[{role:'system',content:systeemprompt()},v('ok')]);
});

test('de route: een Engelse of Franse vraag legt het model die taal op, ook in een Nederlandstalige app; de klant en de kopie zonder naam merken er niets van',async()=>{
 for(const [taal,tekst] of [['en','How much protein should I eat per meal?'],['fr','Combien de protéines par repas ?']]){
  for(const appTaal of [undefined,'nl','en']){
   const c=chat({antwoorden:['Answer.']});
   const res=await c.vraag({messages:[v(tekst)],...(appTaal?{taal:appTaal}:{})});
   assert.equal(res.status,200);assert.equal(res.body.data.antwoord,'Answer.');
   assert.deepEqual(c.verstuurd[0].messages,[{role:'system',content:`${systeemprompt()}\n\n${TAALOPDRACHT[taal]}`},v(`${tekst}\n\n${TAALREGEL[taal]}`)],`${taal} in app ${appTaal}`);
   // De kopie zonder naam bewaart de vraag zoals de klant ze schreef.
   assert.equal(c.bewaard.length,1);assert.equal(c.bewaard[0].vraag,tekst);
   assert.equal(JSON.stringify(c.bewaard).includes(TAALREGEL[taal]),false);
  }
 }
 // In een gesprek krijgt alleen de laatste vraag de regel; de eerdere berichten gaan mee zoals ze waren.
 const gesprek=[v('How much protein should I eat per meal?'),{role:'assistant',content:'About 50 g.'},v('And what about breakfast?')];
 const c=chat();await c.vraag({messages:gesprek});
 assert.deepEqual(c.verstuurd[0].messages.slice(1),[gesprek[0],gesprek[1],v(`And what about breakfast?\n\n${TAALREGEL.en}`)]);
});

test('de route: de taal van de app beslist alleen als de vraag zelf het niet zegt, en een klant in begeleiding krijgt dezelfde opdracht',async()=>{
 // Engelse app, kort bericht: Engels.
 const kort=chat();await kort.vraag({messages:[v('200g chicken?')],taal:'en'});
 assert.equal(kort.verstuurd[0].messages[0].content,`${systeemprompt()}\n\n${TAALOPDRACHT.en}`);
 assert.deepEqual(kort.verstuurd[0].messages[1],v(`200g chicken?\n\n${TAALREGEL.en}`));
 // Engelse app, eerder een Nederlandse vraag, nu een kort bericht: het gesprek loopt in het Nederlands verder.
 const verder=chat();await verder.vraag({messages:[v('Hoeveel eiwit eet ik best per maaltijd?'),{role:'assistant',content:'Ongeveer 50 g.'},v('ok')],taal:'en'});
 assert.equal(verder.verstuurd[0].messages[0].content,systeemprompt());
 // Een klant in begeleiding: zijn eigen lezing van de regels, met dezelfde opdracht erachter.
 const begeleid=chat({kompas:false});await begeleid.vraag({messages:[v('Is it a problem if I skip breakfast?')]});
 assert.equal(begeleid.verstuurd[0].messages[0].content,`${systeemprompt(undefined,null,{begeleiding:true})}\n\n${TAALOPDRACHT.en}`);
 assert.equal(begeleid.verstuurd[0].tools,undefined,'en nog altijd geen hulpmiddelen');
});

test('de route: met feiten staat de opdracht na de feiten, ook in de ronde na het opzoeken',async()=>{
 const feiten={doelen:{kcal:2500,eiwit_g:200},vandaag:{kcal:1080}};
 const zoekt={ok:true,status:200,json:async()=>({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:'',tool_calls:[{type:'function',function:{name:OPZOEK_NAAM,arguments:JSON.stringify({soort:'voeding'})}}]}}]})};
 const c=chat({antwoorden:[zoekt,'You ate 1,080 kcal.'],metFeiten:true,leesFeiten:async()=>feiten,leesBereik:async()=>null,zoek:async()=>({soort:'voeding',rijen:[{dag:'2026-11-18',kcal:1080}]})});
 const res=await c.vraag({messages:[v('What did I eat yesterday and how much was it?')]});
 assert.equal(res.status,200);assert.equal(res.body.data.antwoord,'You ate 1,080 kcal.');
 assert.equal(c.verstuurd.length,2,'eerst de zoekvraag, dan het antwoord');
 for(const [i,ronde] of c.verstuurd.entries()){
  const systeem=ronde.messages[0].content;
  assert.ok(systeem.endsWith(`\n\n${TAALOPDRACHT.en}`),`ronde ${i+1}: de opdracht staat achteraan`);
  assert.ok(systeem.indexOf('FEITEN (door de app aangeleverd')<systeem.indexOf(TAALOPDRACHT.en),'na de feiten');
  assert.equal(systeem.split(TAALOPDRACHT.en).length,2,'één keer');
  assert.deepEqual(ronde.messages[1],v(`What did I eat yesterday and how much was it?\n\n${TAALREGEL.en}`));
 }
 assert.ok(c.verstuurd[1].messages[0].content.includes('"kcal":1080'),'de tweede ronde draagt wat er opgezocht is');
 // Dezelfde vraag in het Nederlands: beide rondes zonder opdracht.
 const nl=chat({antwoorden:[zoekt,'Je at 1080 kcal.'],metFeiten:true,leesFeiten:async()=>feiten,leesBereik:async()=>null,zoek:async()=>({soort:'voeding',rijen:[]})});
 await nl.vraag({messages:[v('Wat at ik gisteren en hoeveel was dat?')]});
 for(const ronde of nl.verstuurd){assert.equal(ronde.messages[0].content.includes('LANGUAGE'),false);assert.deepEqual(ronde.messages[1],v('Wat at ik gisteren en hoeveel was dat?'));}
});

test('de route: een onbekende taal of een onbekend veld wordt geweigerd voor er iets naar het model gaat',async()=>{
 const messages=[v('Wat eet ik best voor een training?')];
 for(const taal of ['fr','EN','',null,5,['en']]){
  const c=chat();const res=await c.vraag({messages,taal});
  assert.equal(res.status,400,JSON.stringify(taal));assert.equal(res.body.error.message,'Deze taal wordt niet ondersteund. Kies Nederlands of Engels.');
  assert.equal(c.verstuurd.length,0);
 }
 const c=chat();const res=await c.vraag({messages,taal:'en',model:'ander'});
 assert.equal(res.status,400);assert.equal(res.body.error.message,'Het verzoek bevat onbekende velden.');assert.equal(c.verstuurd.length,0);
});

test('de app stuurt haar taal alleen bij Engels mee, en de server kent geen andere bron voor de taal',()=>{
 const dienst=lees('assets/services/vraag.js');
 assert.match(dienst,/export const askQuestion=\(messages,\{foto=null,opening=null\}=\{\}\)=>roep\('\/api\/v2\/vraag\/chat',\{body:\{messages,\.\.\.\(taal\(\)==='en'\?\{taal:'en'\}:\{\}\),\.\.\.\(foto\?\{foto\}:\{\}\),\.\.\.\(opening\?\{opening\}:\{\}\)\},wachttijd:foto\?55000:35000\}\);/);
 assert.match(dienst,/import \{taal\} from '\.\.\/ui\/taal\.js';/);
 const route=lees('lib/server/vraag-handler.mjs');
 assert.match(route,/const taal=antwoordTaal\(berichten,input\.taal\);/);
 assert.match(route,/await bewaar\(kopie,\{berichten,/,'de kopie zonder naam krijgt het gesprek zonder de regel');
 // Het bestand met de taal is pure logica: geen netwerk, geen databank, geen omgeving.
 assert.doesNotMatch(lees('lib/server/vraag-taal.mjs').replace(/^\s*\/\/.*$/gm,''),/\bimport\b|fetch\(|process\.env/);
});
