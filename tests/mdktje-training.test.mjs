import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {volgTraining} from '../assets/features/client/training-volgen.js';
import {volgDag} from '../assets/features/client/dagwissel.js';
import {setsVingerafdruk} from '../assets/features/client/training-helpers.js';
import {nietBewaard} from '../assets/features/client/open-training-model.js';
import {createOutbox} from '../assets/services/outbox.js';
import {metVragen} from './helpers/vraag-venster.mjs';
import {Blok} from './helpers/blok.mjs';

// De kaart waarmee de klant in de chat een training volgt, met de echte code van mdktje-training.js en van de vraag bij een set die
// niet af is, en met de echte wachtrij. Nagebootst zijn enkel de pagina en de databank.
const MAP=new URL('../assets/features/client/',import.meta.url),BRON=readFileSync(new URL('mdktje-training.js',MAP),'utf8');
const DAG='2026-12-27',SLEUTEL=`mdk2-wo-klant-p-w-${DAG}`,BENCH='0_ex_001',LAT='1_ex_002';
const SCHEMA=[{id:1,data:{program_id:'p',program_name:'Full Body',status:'actief',workouts:[{workout_id:'w',workout_name:'Training A',exercises:[
 {exercise_id:'ex_001',exercise_name:'Bench Press',sets:2},{exercise_id:'ex_002',exercise_name:'Lat Pulldown',sets:2}]}]}}];
const rust=()=>new Promise(klaar=>setTimeout(klaar,5));
// `bewaar`: wat er gebeurt voor de databank een training bewaart, `onderweg`: terwijl haar antwoord nog onderweg is. `lijst`: de
// oefenlijst; zonder laadt ze niet. `figuur`: de figuur met de spieren voor het blad na de training. `begin`: wat het gesprek van de kaart
// onthield toen het laatst open was.
async function chat({bewaar=async()=>{},onderweg=async()=>{},historie=[],coach=null,lichaamsgewicht=[],lijst=null,figuur=null,eigen=[],schema=SCHEMA,schemas=async()=>schema,gekozen=true,begin={stand:'kies'}}={}){
 const kast=new Map(),server=[],stand={vol:false,dag:DAG},venster=new EventTarget(),body=new Blok('body');
 // Zoals localStorage: ook haar sleutels zijn op te vragen (Object.keys).
 const kan={getItem:k=>kast.get(k)??null,setItem(k,v){if(stand.vol)throw new Error('QuotaExceededError');kast.set(k,v);}};
 const opslag=new Proxy({},{get:(_,naam)=>kan[naam],ownKeys:()=>[...kast.keys()],getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});
 const pagina=Object.assign(new EventTarget(),{visibilityState:'visible',createElement:soort=>new Blok(soort),body});
 // Zoals lib/server/log-handler.mjs: met een nummer wijzigt hij die training, en een herhaalde aanvraag geeft terug wat er al stond.
 const naarServer=async rij=>{
  await bewaar(rij);
  let bewaard=server.find(r=>rij.id?r.id===rij.id:r.request_id===rij.request_id);
  if(rij.id&&!bewaard)throw new Error('Opslaan is mislukt. Probeer opnieuw.');
  if(!bewaard)server.push(bewaard={id:`rij-${server.length+1}`,created_at:`${DAG}T18:00:00+00:00`,...structuredClone(rij)});else if(rij.id)Object.assign(bewaard,structuredClone(rij));
  const antwoord=structuredClone(bewaard);await onderweg(rij);return antwoord;
 };
 const nep={today:()=>stand.dag,listPrograms:schemas,listAllRecords:async()=>historie,listCustomExercises:async()=>eigen,laadOefeningExtra:async()=>({lichaamsgewicht}),
  outbox:createOutbox({storage:opslag,saveRecord:(tabel,rij)=>naarServer(rij)}),saveRecord:(tabel,rij)=>naarServer(rij),
  lokaalLichaam:()=>'man',leesLichaam:async()=>'man',bewaarLichaam(){},
  volgTraining:(sleutel,bijNieuwer,opties)=>volgTraining(sleutel,bijNieuwer,{...opties,opslag:()=>opslag,doc:pagina,venster}),
  volgDag:(laatst,bijNieuweDag)=>volgDag(laatst,bijNieuweDag,{dag:()=>stand.dag,doc:pagina,venster})};
 const nodig={window:{localStorage:opslag},document:pagina,fetch:async pad=>{const inhoud=pad.includes('spierkaart')?figuur:lijst&&{exercises:lijst};return {ok:Boolean(inhoud),json:async()=>inhoud};}};
 for(const [,namen,pad] of BRON.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm))for(const naam of namen.split(',').map(naam=>naam.trim()))nodig[naam]=nep[naam]??(await import(new URL(pad,MAP)))[naam];
 const {trainingKaart,kaartVan}=new Function(...Object.keys(nodig),`${BRON.replace(/^import .*$/gm,'').replace(/^export /gm,'')}\nreturn {trainingKaart,kaartVan};`)(...Object.values(nodig));
 // Het gesprek bewaart wat de kaart onthoudt telkens als ze erom vraagt.
 let inGesprek=null;const actie={...begin},opties={gebruiker:'klant',coach,bewaar(){inGesprek=structuredClone(actie);}};body.append(kaartVan(actie,opties));await rust();
 const kaart=()=>body.childNodes[0],tik=kies=>{const knop=kaart().querySelector(kies)??kaart().querySelectorAll('button').find(blok=>blok.textContent===kies);if(!knop)throw new Error(`geen knop ${kies}`);knop.click();};
 if(gekozen)tik('.vraag-actie-keuze');
 return {actie,server,stand,tik,kast,body,venster,kaart,inGesprek:()=>inGesprek,
  // Er komt iets bij in het gesprek, en dan tekent het zich opnieuw. Op het toestel gebeurt dat rond de kaart (vraag-tekenen.test.mjs).
  hertekend(){const nu=kaartVan(actie,opties);if(nu!==kaart())body.replaceChildren(nu);},
  // De klant laat de app openstaan en komt op een andere dag terug.
  terugOp(dag){stand.dag=dag;pagina.dispatchEvent(new Event('visibilitychange'));},nogEenKaart(){body.append(trainingKaart({...actie},{gebruiker:'klant',coach}));return ()=>body.childNodes[1];},tekst:()=>kaart().textContent,
  sets:(blok=kaart())=>blok.querySelectorAll('.vraag-set').map(rij=>rij.querySelectorAll('input').map(vak=>vak.value||'-').join(' x ')),
  vak:(nummer,naam)=>kaart().querySelectorAll('.vraag-set')[nummer].querySelectorAll('input').find(vak=>vak.dataset.veld===naam),
  vul(nummer,waarden){const vakken=kaart().querySelectorAll('.vraag-set')[nummer].querySelectorAll('input');for(const vak of vakken)if(vak.dataset.veld in waarden){vak.value=waarden[vak.dataset.veld];vak.oninput();}},
  opToestel:()=>Object.fromEntries(Object.entries(JSON.parse(kast.get(SLEUTEL)).sets).map(([sleutel,sets])=>[sleutel,sets.filter(set=>set.reps).map(set=>`${set.kg} x ${set.reps}`)]).filter(([,sets])=>sets.length)),
  staat:()=>JSON.parse(kast.get(SLEUTEL)),
  // Op de trainingspagina, in een ander venster, verandert er iets aan dezelfde training.
  elders(doe,{teken=true}={}){const [sleutel]=[...kast.keys()].filter(k=>k.startsWith('mdk2-wo-')),staat=JSON.parse(kast.get(sleutel));doe(staat);kast.set(sleutel,JSON.stringify(staat));if(teken)venster.dispatchEvent(new Event('storage'));},
  // Daar rondt hij ze af, met deze sets: [oefening, nummer, kg, herhalingen].
  rondEldersAf(sets,opties){
   const data={sets:sets.map(([exercise_id,set_num,weight_kg,reps])=>({exercise_id,set_num,weight_kg,reps}))},id=`rij-${server.length+1}`;server.push({id,data});
   this.elders(staat=>{Object.assign(staat,{completedId:id,opgeslagen:setsVingerafdruk(data.sets)});},opties);
  }};
}
const uitgesteld=()=>{let los;const belofte=new Promise(klaar=>{los=klaar;});return {belofte,los};};
const erbij=(sleutel,kg,reps)=>staat=>{(staat.sets[sleutel]??=[]).push({kg,reps});};
const opServer=c=>c.server.map(r=>r.data.sets.map(s=>`${s.weight_kg} x ${s.reps}`));

test('komt er op de trainingspagina een set bij, dan toont de kaart ze en rondt ze ook die af',async()=>{
 const c=await chat();c.vul(0,{kg:'80',reps:'8'});
 c.elders(staat=>{staat.sets[BENCH][1]={kg:'80',reps:'7'};});
 assert.deepEqual(c.sets(),['80 x 8','80 x 7']);
 c.elders(erbij(LAT,'50','10'),{teken:false});c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(opServer(c),[['80 x 8','80 x 7','50 x 10']]);
 assert.equal(c.actie.stand,'klaar');assert.equal(c.staat().completedId,'rij-1');
});
test('vult de klant verder in terwijl de training bewaard wordt, dan blijft die set, als nog niet bewaard',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte});
 c.tik('[data-verder="volgende"]');c.vul(0,{kg:'50',reps:'10'});c.tik('[data-verder="afronden"]');await rust();
 c.tik('.vraag-voorstel-nee');c.vul(0,{kg:'80',reps:'8'});
 c.elders(erbij(LAT,'50','9'));c.vul(1,{kg:'80',reps:'7'});
 wacht.los();await rust();
 assert.deepEqual(c.opToestel(),{[BENCH]:['80 x 8','80 x 7'],[LAT]:['50 x 10','50 x 9']});
 assert.deepEqual(c.server.map(r=>r.data.sets.length),[1]);assert.equal(c.staat().completedId,'rij-1');
 assert.equal(c.staat().opgeslagen,setsVingerafdruk(c.server[0].data.sets),'de trainingspagina ziet zo dat er nog iets te bewaren is');
 assert.doesNotMatch(c.tekst(),/Training gelogd/);assert.deepEqual([c.actie.stand,c.sets()],['bezig',['80 x 8','80 x 7']]);
 c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),/Training gelogd/);assert.deepEqual([opServer(c).map(sets=>sets.toSorted()),c.actie.stand],[[['50 x 10','50 x 9','80 x 7','80 x 8']],'klaar']);
});
test('typt de klant nog als de training bewaard is, dan blijft het vak staan waarin hij bezig is en gaat die set daarna mee',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte});c.vul(0,{kg:'80',reps:'8'});
 const vak=c.vak(1,'kg');c.tik('[data-verder="afronden"]');await rust();vak.value='82,';vak.oninput();wacht.los();await rust();
 assert.deepEqual([vak.isConnected,vak.value,c.actie.stand,c.staat().completedId],[true,'82,','bezig','rij-1']);assert.doesNotMatch(c.tekst(),/Bezig…/);
 c.vul(1,{kg:'82,5',reps:'7'});c.tik('[data-verder="afronden"]');await rust();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8','82.5 x 7']],'klaar']);
});
test('past er niets meer op het toestel, dan staan de sets nog op de kaart, en gaan ze mee zodra er weer plaats is',async()=>{
 const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.stand.vol=true;c.vul(1,{kg:'80',reps:'7'});
 c.tik('[data-verder="volgende"]');c.vul(0,{kg:'50',reps:'10'});c.tik('.vraag-voorstel-nee');
 assert.deepEqual(c.sets(),['80 x 8','80 x 7']);
 c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual([c.server.length,c.sets()],[0,['80 x 8','80 x 7']]);assert.match(c.tekst(),/Opslaan mislukt: .*Maak browseropslag vrij/);
 c.stand.vol=false;c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(c.server.map(r=>r.data.sets.length),[3]);
});
for(const teken of [true,false])test(`komt er iets bij terwijl de kaart naar een ontbrekend getal vraagt, dan gaat alles mee (${teken?'met':'zonder'} teken)`,()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.tik('[data-verder="afronden"]');
 c.elders(erbij(LAT,'50','10'),{teken});open().antwoord('80');
 assert.ok(!open());await rust();assert.deepEqual(opServer(c),[['80 x 8','50 x 10']]);
}));
test('staat dezelfde training op twee kaarten in het gesprek, dan blijft de vraag van de ene staan als de andere haar antwoord toont',()=>metVragen(async({open})=>{
 const c=await chat(),[eerste]=c.body.childNodes,tweede=c.nogEenKaart();await rust();
 c.vul(0,{reps:'8'});c.vul(1,{reps:'7'});eerste.querySelector('[data-verder="afronden"]').click();
 open().antwoord('80');assert.deepEqual(c.sets(tweede()),['80 x 8','- x 7']);open().antwoord('82,5');
 await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
}));
test('sluit de klant die vraag, dan is er niets afgerond, staat alles er nog en is de knop waarop hij tikte weer actief',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});Blok.actief=null;c.tik('[data-verder="afronden"]');assert.equal(open().knop,'Bewaren en afronden');open().sluit();await rust();
 assert.deepEqual([c.server.length,c.actie.stand,c.sets()[0]],[0,'bezig','- x 8']);
 assert.ok(Blok.actief===c.kaart().querySelector('[data-verder="afronden"]'),'de knop die nu op de kaart staat');
}));
test('ontbreekt het gewicht bij een oefening met het eigen gewicht, dan zegt de vraag dat 0 mag',()=>metVragen(async({open})=>{
 for(const [lichaamsgewicht,hulp] of [[['ex_001'],true],[[],false]]){
  const c=await chat({lichaamsgewicht});c.vul(0,{reps:'8'});c.tik('[data-verder="afronden"]');assert.equal(/Enkel je eigen gewicht\? Vul 0 in\./.test(open().regel),hulp);open().sluit();await rust();
 }
}));
const NIEUWER={'elders vulde hij die set in':[staat=>{staat.sets[BENCH][0].kg='70';},{[BENCH]:['70 x 8','85 x 8']}],
 'elders haalde hij die set weg':[staat=>{staat.sets[BENCH].shift();},{[BENCH]:['85 x 8']}],
 'elders rondde hij ze af':[staat=>{staat.sets[BENCH][0].kg='70';staat.completedId='rij-9';},{[BENCH]:['70 x 8','85 x 8']}],
 'elders rondde hij ze af en begon hij een nieuwe sessie':[staat=>{Object.assign(staat,{sessionId:'s2',sets:{[LAT]:[{kg:'50',reps:'10'}]}});},{[LAT]:['50 x 10']}],
 'elders begon hij een nieuwe sessie, met net zo een set':[staat=>{staat.sessionId='s2';staat.sets[BENCH].pop();},{[BENCH]:[' x 8']}]};
for(const [naam,[doe,blijft]] of Object.entries(NIEUWER))for(const teken of [true,false])test(`de vraag van een set die niet meer klopt, gaat dicht en rondt niets af: ${naam} (${teken?'met':'zonder'} teken)`,()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.vul(1,{kg:'85',reps:'8'});c.tik('[data-verder="afronden"]');
 c.elders(doe,{teken});if(!teken)open().antwoord('82');
 assert.ok(!open());await rust();assert.deepEqual([c.opToestel(),c.server.length],[blijft,0]);
}));
test('komt er een antwoord in het gesprek terwijl de vraag openstaat, dan rondt de klant gewoon af',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.tik('[data-verder="afronden"]');c.hertekend();await rust();
 open().antwoord('80');assert.ok(!open());await rust();
 assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);assert.match(c.tekst(),/Training gelogd/);
}));
test('lukt het bewaren niet, dan staat dat er, werkt de knop weer en gaat een volgende keer alles mee',async()=>{
 let faalt=true;const wacht=uitgesteld(),c=await chat({bewaar:async()=>{if(faalt){await wacht.belofte;throw new Error('de server antwoordt niet');}}});
 c.tik('[data-verder="volgende"]');c.vul(0,{kg:'50',reps:'10'});c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),/Bezig…/);
 c.elders(erbij(BENCH,'80','8'));assert.match(c.tekst(),/Bezig…/,'ook als er intussen iets bijkomt');
 assert.equal(c.kaart().querySelector('[data-verder="afronden"]').disabled,true);
 wacht.los();await rust();
 assert.match(c.tekst(),/Opslaan mislukt: de server antwoordt niet/);assert.doesNotMatch(c.tekst(),/Bezig…/);
 faalt=false;c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(c.server.map(r=>r.data.sets.length),[2]);
});
test('tijdens het bewaren staat enkel de knop om af te ronden stil: bladeren tussen de oefeningen gaat gewoon door',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:async()=>{await wacht.belofte;throw new Error('de server antwoordt niet');}});
 const knoppen=()=>['volgende','afronden'].map(wat=>c.kaart().querySelector(`[data-verder="${wat}"]`)).map(knop=>knop&&[knop.textContent,knop.disabled]);
 c.vul(0,{kg:'80',reps:'8'});c.tik('Nu al afronden');await rust();
 assert.deepEqual(knoppen(),[['Volgende oefening',false],['Bezig…',true]]);
 c.tik('Volgende oefening');assert.deepEqual(knoppen(),[null,['Bezig…',true]]);
 c.tik('Vorige');assert.deepEqual(knoppen(),[['Volgende oefening',false],['Bezig…',true]]);
 wacht.los();await rust();assert.deepEqual(knoppen(),[['Volgende oefening',false],['Nu al afronden',false]]);
});
test('komt er een antwoord in het gesprek terwijl de training bewaard wordt en dat mislukt, dan staat dat op de kaart die de klant ziet',async()=>{
 let faalt=true;const wacht=uitgesteld(),c=await chat({bewaar:async()=>{if(faalt){await wacht.belofte;throw new Error('de server antwoordt niet');}}});
 c.vul(0,{kg:'80',reps:'8'});const vak=c.vak(1,'kg');c.tik('[data-verder="afronden"]');await rust();
 c.hertekend();await rust();assert.match(c.tekst(),/Bezig…/);vak.value='82,';vak.oninput();
 wacht.los();await rust();assert.match(c.tekst(),/Opslaan mislukt: de server antwoordt niet/);assert.deepEqual([vak.weg,c.vak(1,'kg').value],[false,'82,'],'het vak waarin de klant typt');
 faalt=false;c.vul(1,{kg:'82,5',reps:'7'});c.tik('[data-verder="afronden"]');await rust();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8','82.5 x 7']],'klaar']);
});
// Een eerdere poging bleef hangen: die gaat eerst naar de server, en pas na zijn antwoord volgen de sets die dan op het toestel staan en
// af zijn. Zijn er geen, dan gaat mee wat er daarnet stond, behalve als de klant intussen elders iets anders bewaarde dan die eerdere
// poging: dat is nieuwer, en dan gaat er niets. Ook na het begin van een nieuwe sessie gaat er niets.
const EERSTE_POGING=setsVingerafdruk([{exercise_id:'ex_001',set_num:1,weight_kg:80,reps:8}]),lichter=staat=>{staat.sets[BENCH][1].kg='60';},leeg=staat=>{staat.sets={};},nieuweSessie=staat=>{Object.assign(staat,{sessionId:'s2',sets:{},completedId:undefined,opgeslagen:undefined});};
const INTUSSEN=[['wijzigde hij elders een set',lichter,null,'80 x 8, 60 x 7','klaar'],
 ['begon hij elders aan een volgende set',erbij(BENCH,'60',''),null,'80 x 8, 70 x 7','bezig'],
 ['wiste hij elders alle sets',leeg,null,'80 x 8, 70 x 7','bezig'],
 // De trainingspagina leest bij het openen in de wachtrij dat de eerdere poging aankwam. Dat nummer zegt niet dat hij daar iets bewaarde.
 ['opende hij de trainingspagina en begon hij aan een volgende set',staat=>{staat.completedId='rij-1';erbij(BENCH,'60','')(staat);},null,'80 x 8, 70 x 7','bezig'],
 // Op het andere scherm kwam enkel die eerdere poging zelf aan: de set die hij hier afwerkte, zit daar niet in.
 ['kwam die ook elders aan en begon hij daar aan een volgende set',staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:EERSTE_POGING});erbij(BENCH,'60','')(staat);},null,'80 x 8, 70 x 7','bezig'],
 ['kwam die ook elders aan en was hij de kilo’s net aan het overtypen',staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:EERSTE_POGING});for(const set of staat.sets[BENCH])set.kg='';},null,'80 x 8, 70 x 7','bezig'],
 ['typte hij elders iets dat niet klopt',erbij(BENCH,'60','abc'),null,'80 x 8, 70 x 7','bezig'],
 ['haalde hij elders een set weg en typte hij bij een andere iets dat niet klopt',staat=>{staat.sets[BENCH][1]={kg:'60',reps:'abc'};},null,'80 x 8','bezig'],
 ['bewaarde hij elders een andere versie',lichter,()=>{},'80 x 8, 60 x 7','klaar'],
 ['bewaarde hij elders een andere versie en begon hij aan een volgende set',lichter,erbij(BENCH,'60',''),'80 x 8, 60 x 7','bezig'],
 // Daar staan dan net de sets van die eerdere poging. Wat hij wegdeed, komt niet terug.
 ['haalde hij elders een set weg, rondde hij daar af en begon hij aan een volgende set',staat=>{staat.sets[BENCH].pop();},erbij(BENCH,'60',''),'80 x 8','bezig'],
 ['bewaarde hij elders een andere versie en wiste hij dan alles',lichter,leeg,'80 x 8, 60 x 7','bezig'],
 ['bewaarde hij elders een andere versie en begon hij een nieuwe sessie',lichter,nieuweSessie,'80 x 8, 60 x 7','bezig'],
 ['bewaarde hij elders een andere versie en deed hij al een set van een nieuwe sessie',lichter,staat=>{nieuweSessie(staat);erbij(BENCH,'40','5')(staat);},'80 x 8, 60 x 7','bezig']];
// Ze kan ook aangekomen zijn terwijl enkel het antwoord wegviel. Dan geeft de server terug wat er intussen van gemaakt is.
for(const [wat,doe,daarna,bewaard,stand] of INTUSSEN)for(const kwamAan of [false,true])for(const teken of [true,false])test(`bleef een eerdere poging ${kwamAan?'zonder antwoord':'hangen'} en ${wat} terwijl die ${kwamAan?'opnieuw':'alsnog'} vertrok, dan houdt het logboek de juiste versie (${teken?'met':'zonder'} teken)`,async()=>{
 let weg=true;const wacht=uitgesteld(),valtWeg=async()=>{if(weg)throw new Error('geen verbinding');},duurt=async()=>{if(!weg)await wacht.belofte;};
 const c=await chat(kwamAan?{bewaar:duurt,onderweg:valtWeg}:{bewaar:valtWeg,onderweg:duurt});
 c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();assert.match(c.tekst(),/Opslaan mislukt/);
 weg=false;c.vul(1,{kg:'70',reps:'7'});c.tik('[data-verder="afronden"]');await rust();
 c.elders(staat=>{
  doe(staat);if(!daarna)return;
  // Afronden op de trainingspagina: haar versie staat op de server, en dat staat op het toestel.
  c.server[0].data.sets=staat.sets[BENCH].map(({kg,reps},i)=>({exercise_id:'ex_001',set_num:i+1,weight_kg:Number(kg),reps:Number(reps)}));
  Object.assign(staat,{completedId:'rij-1',opgeslagen:setsVingerafdruk(c.server[0].data.sets)});daarna(staat);
 },{teken});
 wacht.los();await rust();assert.deepEqual([opServer(c).map(sets=>sets.join(', ')),c.actie.stand],[[bewaard],stand]);
 if(stand==='bezig')assert.equal(c.kaart().querySelector('[data-verder="afronden"]').disabled,false,'de knop werkt weer');
});
test('beantwoordt de klant een vraag en sluit hij de volgende, dan staat zijn antwoord op het toestel en op de kaart',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');open().antwoord('82,5');open().sluit();await rust();
 assert.deepEqual([c.opToestel()[BENCH],c.sets(),c.server.length],[['82.5 x 8',' x 7'],['82,5 x 8','- x 7'],0]);
}));
for(const teken of [true,false]){
 const hoe=teken?'met teken':'zonder teken',EERST=[['ex_001',1,80,8]];
 for(const coach of [null,{naam:'Testklant Sam'}])test(`raakt de training elders afgerond terwijl de kaart naar een ontbrekend getal vraagt, dan gaat het antwoord mee in die training (${coach?'coach':'klant'}, ${hoe})`,()=>metVragen(async({open})=>{
  const c=await chat({coach});c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');
  c.rondEldersAf(EERST,{teken});assert.equal(open().knop,teken?'Wijzigingen bewaren':'Bewaren en afronden');open().antwoord('82,5');assert.ok(!open());await rust();
  assert.deepEqual([opServer(c),c.actie.stand,c.server[0].data.logged_by],[[['80 x 8','82.5 x 7']],'klaar',coach?'coach':undefined]);
 }));
 test(`raakt de training elders afgerond zonder een set die de klant hier net invulde, dan kan hij die op de kaart nog bewaren (${hoe})`,async()=>{
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.vul(1,{kg:'80',reps:'7'});c.rondEldersAf(EERST,{teken});
  assert.doesNotMatch(c.tekst(),/al afgerond/);assert.deepEqual(c.sets(),['80 x 8','80 x 7']);
  c.tik('[data-verder="afronden"]');await rust();
  assert.deepEqual([opServer(c),c.actie.stand,c.staat().opgeslagen],[[['80 x 8','80 x 7']],'klaar',setsVingerafdruk(c.server[0].data.sets)]);
 });
 test(`is die set nog niet af, dan vraagt de kaart er eerst naar, met dezelfde knop als op de trainingspagina (${hoe})`,()=>metVragen(async({open})=>{
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.rondEldersAf(EERST,{teken});
  c.tik('[data-verder="afronden"]');assert.equal(open().knop,'Wijzigingen bewaren');open().antwoord('82,5');await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
 }));
}
test('lukt het niet om zo een set nog mee te geven, dan staat dat er en kan de klant het opnieuw proberen',()=>metVragen(async({open})=>{
 let faalt=true;const c=await chat({bewaar:async()=>{if(faalt)throw new Error('de server antwoordt niet');}});
 c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');c.rondEldersAf([['ex_001',1,80,8]]);
 open().antwoord('82,5');await rust();
 assert.match(c.tekst(),/Opslaan mislukt: de server antwoordt niet/);assert.deepEqual(opServer(c),[['80 x 8']]);
 faalt=false;c.tik('[data-verder="afronden"]');await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
}));
// Valt het antwoord op een bijwerking weg, dan weet de app niet of ze aankwam. De training is pas weer gelogd als een volgende keer lukt.
for(const coach of [null,{naam:'Testklant Sam'}])test(`valt het antwoord op een bijwerking weg en haalt de klant die set weer weg, dan is de training pas gelogd als het logboek weer gelijk is (${coach?'coach':'klant'})`,async()=>{
 let valtWeg=true;const c=await chat({coach,onderweg:async()=>{if(valtWeg)throw new Error('geen verbinding');}}),af=async()=>{c.tik('[data-verder="afronden"]');await rust();};
 c.vul(0,{kg:'80',reps:'8'});c.vul(1,{kg:'80',reps:'7'});c.rondEldersAf([['ex_001',1,80,8]]);
 await af();assert.match(c.tekst(),/Opslaan mislukt: geen verbinding/);assert.deepEqual(opServer(c),[['80 x 8','80 x 7']]);
 valtWeg=false;c.vul(1,{kg:'',reps:''});await af();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);
});
test('komt een eerdere poging toch nog aan en valt het antwoord op de bijwerking weg, dan gaat ook mee wat de klant daarna weghaalt',async()=>{
 let weg=true,valtWeg=true;const c=await chat({bewaar:async()=>{if(weg)throw new Error('geen verbinding');},onderweg:async rij=>{if(rij.id&&valtWeg)throw new Error('geen verbinding');}}),af=async()=>{c.tik('[data-verder="afronden"]');await rust();};
 c.vul(0,{kg:'80',reps:'8'});await af();assert.deepEqual(opServer(c),[]);
 weg=false;c.vul(1,{kg:'80',reps:'7'});await af();assert.match(c.tekst(),/Opslaan mislukt/);assert.deepEqual(opServer(c),[['80 x 8','80 x 7']]);
 valtWeg=false;c.vul(1,{kg:'',reps:''});await af();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);
});
for(const [wanneer,zonder] of [['ze was al bewaard op de trainingspagina',false],['de eerste poging bleef hangen',true]])test(`komt een bijwerking niet aan, dan staat de training weer op het beginscherm, tot ze bewaard is (${wanneer})`,async()=>{
 let weg=zonder,kapot=false;const c=await chat({bewaar:async rij=>{if(weg||rij.id&&kapot)throw new Error('geen verbinding');}}),af=async()=>{c.tik('[data-verder="afronden"]');await rust();};
 c.vul(0,{kg:'80',reps:'8'});if(zonder)await af();else c.rondEldersAf([['ex_001',1,80,8]]);assert.equal(nietBewaard(c.staat()),zonder);weg=false;kapot=true;c.elders(staat=>{staat.sets[BENCH][1]={kg:'80',reps:'7'};});
 await af();assert.deepEqual([opServer(c),nietBewaard(c.staat())],[[['80 x 8']],true]);
 kapot=false;await af();assert.deepEqual([opServer(c),nietBewaard(c.staat()),c.actie.stand],[[['80 x 8','80 x 7']],false,'klaar']);
});
test('kwam er tijdens het bewaren iets bij zonder dat de kaart een teken kreeg, dan blijft dat staan en is de training toch bewaard',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte});c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();
 c.elders(erbij(LAT,'50','10'),{teken:false});wacht.los();await rust();
 assert.deepEqual([c.opToestel(),c.staat().completedId],[{[BENCH]:['80 x 8'],[LAT]:['50 x 10']},'rij-1']);
 c.tik('[data-verder="afronden"]');await rust();assert.deepEqual(opServer(c),[['80 x 8','50 x 10']]);
});
test('begint de klant op de trainingspagina een nieuwe sessie terwijl deze bewaard wordt, dan krijgt die niet het nummer van deze training',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte});c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();
 c.elders(staat=>{Object.assign(staat,{sessionId:'s2',sets:{[LAT]:[{kg:'50',reps:'10'}]}});});wacht.los();await rust();
 assert.deepEqual([c.staat().sessionId,c.staat().completedId,c.opToestel(),opServer(c)],['s2',undefined,{[LAT]:['50 x 10']},[['80 x 8']]]);
 assert.equal(c.actie.stand,'klaar','deze kaart hoort bij de training die net bewaard is');
});
for(const [wanneer,nog,vorige] of [['',0,'80 kg × 8'],[', ook als hij intussen een set wijzigde',1,'80 kg × 8'],[', en na nog eens afronden enkel haar laatste versie',2,'82,5 kg × 8'],[', ook als hij die wijziging weer terugzette',3,'80 kg × 8']])
test(`na het bewaren kent de volgende sessie in hetzelfde bezoek deze training als "vorige keer"${wanneer}`,async()=>{
 const ochtend={id:'h1',created_at:`${DAG}T08:00:00+00:00`,log_date:DAG,data:{program_id:'p',workout_id:'w2',workout_name:'Training B',sets:[{exercise_id:'ex_001',set_num:1,reps:5,weight_kg:50}]}};
 const wacht=uitgesteld(),c=await chat({historie:[ochtend],bewaar:()=>nog?wacht.belofte:null}),af=async()=>{c.tik('[data-verder="afronden"]');await rust();};
 c.vul(0,{kg:'80',reps:'8'});await af();if(nog)c.elders(staat=>{staat.sets[BENCH][0].kg='82.5';});
 wacht.los();await rust();if(nog===3)c.vul(0,{kg:'80',reps:'8'});if(nog>1)await af();assert.equal(c.actie.stand,nog===1?'bezig':'klaar');
 c.elders(nieuweSessie);c.actie.stand='bezig';const later=c.nogEenKaart();await rust();assert.ok(later().textContent.includes(`Vorige keer: ${vorige}`),later().textContent);
});
test('"Zelfde als vorige keer" staat meteen op het toestel, en wat de klant invult, telt als bezig, met een eigen nummer',async()=>{
 const sets=['8','7'].map((reps,i)=>({exercise_id:'ex_001',exercise_name:'Bench Press',set_num:i+1,reps:Number(reps),weight_kg:80}));
 const c=await chat({historie:[{id:'h1',log_date:'2026-12-20',data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets}}]});
 c.tik('Zelfde als vorige keer');
 assert.deepEqual(c.opToestel(),{[BENCH]:['80 x 8','80 x 7']});assert.equal(typeof c.staat().gewijzigd,'number');
 const zelf=await chat();zelf.vul(0,{kg:'80',reps:'8'});assert.deepEqual([typeof zelf.staat().gewijzigd,typeof zelf.staat().sessionId],['number','string']);
});
test('wat een coach voor een klant invult, staat apart van wat de klant op hetzelfde toestel invult',async()=>{
 const c=await chat({coach:{naam:'Testklant Sam'}});c.vul(0,{kg:'80',reps:'8'});
 assert.deepEqual([...c.kast.keys()],[`mdk2-wo-coach-klant-p-w-${DAG}`]);
 c.tik('[data-verder="afronden"]');await rust();assert.equal(c.server[0].data.logged_by,'coach');
});
test('typt de klant verder terwijl het bewaren loopt en mislukt, dan blijft het vak staan waarin hij bezig is',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:async()=>{await wacht.belofte;throw new Error('de server antwoordt niet');}});
 c.vul(0,{kg:'80',reps:'8'});const vak=c.vak(1,'kg');
 c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),/Bezig…/);assert.equal(vak.isConnected,true,'tijdens het bewaren');
 vak.value='82,';vak.oninput();
 wacht.los();await rust();
 assert.match(c.tekst(),/Opslaan mislukt: de server antwoordt niet/);assert.match(c.tekst(),/Volgende oefening/);
 assert.deepEqual([vak.isConnected,vak.value],[true,'82,'],'na de melding');
});
for(const teken of [true,false])test(`rondde de klant ze op de trainingspagina af met alles erin, dan zegt de kaart dat en bewaart ze niets meer (${teken?'met':'zonder'} teken)`,async()=>{
 let keren=0;const c=await chat({bewaar:async()=>{keren++;}});c.vul(0,{kg:'80',reps:'8'});c.elders(erbij(LAT,'50','10'));
 c.rondEldersAf([['ex_002',1,50,10],['ex_001',1,80,8]],{teken});   // de coach zette de oefeningen intussen anders
 if(!teken)c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),teken?/Deze training is vandaag al afgerond\./:/Training gelogd .* 2 sets/);assert.deepEqual([keren,c.actie.stand],[0,teken?'bezig':'klaar']);
});
test('staat er bij een bewaarde training niets nieuws meer, dan is de kaart klaar bij het afronden, zonder nog iets te bewaren',async()=>{
 let keren=0;const c=await chat({bewaar:async()=>{keren++;}});c.vul(0,{kg:'80',reps:'8'});c.elders(erbij(LAT,'50','10'));
 c.rondEldersAf([['ex_001',1,80,8]]);assert.deepEqual(c.sets(),['80 x 8','- x -']);   // de set van de tweede oefening is nog niet mee
 c.tik('[data-verder="volgende"]');c.vul(0,{kg:'',reps:''});c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),/Training gelogd .*Training A · 1 set · 640 kg volume/);assert.deepEqual([keren,c.actie.stand,opServer(c)],[0,'klaar',[['80 x 8']]]);
});
for(const coach of [null,{naam:'Testklant Sam'}])test(`haalt de klant een set weg terwijl die nog bewaard wordt, dan blijven de sets en de knop staan, en gaat ook dat mee (${coach?'coach':'klant'})`,async()=>{
 let wacht=null;const c=await chat({coach,onderweg:()=>wacht?.belofte}),af=()=>c.tik('[data-verder="afronden"]');
 c.vul(0,{kg:'80',reps:'8'});const staat=()=>JSON.parse([...c.kast].find(([sleutel])=>sleutel.startsWith('mdk2-wo-'))[1]);
 // De training is al bewaard, met een set. Een tweede gaat mee als bijwerking, en op een ander scherm gaat die weer weg.
 const sets=[{exercise_id:'ex_001',set_num:1,reps:8,weight_kg:80}];c.server.push({id:'rij-1',data:{sets}});
 c.elders(erbij(LAT,'50','10'));c.elders(staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:setsVingerafdruk(sets)});});
 wacht=uitgesteld();af();await rust();assert.deepEqual(opServer(c),[['80 x 8','50 x 10']]);
 c.elders(staat=>{staat.sets[LAT]=[];});assert.doesNotMatch(c.tekst(),/vandaag al af/,'tot het antwoord er is, weet de kaart niet wat er in het logboek zit');
 wacht.los();await rust();assert.deepEqual([c.sets()[0],c.actie.stand],['80 x 8','bezig']);assert.equal(staat().completedId,'rij-1');
 wacht=null;af();await rust();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);
});
for(const coach of [null,{naam:'Testklant Sam'}])test(`rondt de klant ze elders af met een set minder terwijl deze kaart nog bewaart, dan komen de sets en de knop terug, en gaat ook dat mee (${coach?'coach':'klant'})`,async()=>{
 let wacht=uitgesteld();const c=await chat({coach,onderweg:()=>wacht?.belofte}),af=()=>c.tik('[data-verder="afronden"]');
 c.vul(0,{kg:'80',reps:'8'});c.vul(1,{kg:'80',reps:'7'});af();await rust();assert.deepEqual(opServer(c),[['80 x 8','80 x 7']]);
 c.server[0].data.sets.pop();c.elders(staat=>{staat.sets[BENCH].pop();Object.assign(staat,{completedId:'rij-1',opgeslagen:setsVingerafdruk(c.server[0].data.sets)});});
 assert.match(c.tekst(),/vandaag al af/);
 wacht.los();await rust();assert.deepEqual([c.sets()[0],c.actie.stand],['80 x 8','bezig']);
 wacht=null;af();await rust();assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);
});
test('zaten er na een wissel nog minuten in de sets, dan blijft het een krachtoefening, op de kaart en in het logboek',async()=>{
 const c=await chat({lijst:[{id:'ex_001',name_nl:'Bench Press',spiergroep:'borst'},{id:'ex_002',name_nl:'Lat Pulldown',spiergroep:'rug'}]});
 c.vul(0,{kg:'80',reps:'8'});c.elders(staat=>{staat.sets[BENCH]=[{kg:'80',reps:'8',min:'30'},{kg:'80',reps:'7'}];});
 assert.deepEqual(c.sets(),['80 x 8','80 x 7']);c.tik('[data-verder="afronden"]');await rust();assert.deepEqual(opServer(c),[['80 x 8','80 x 7']]);
});
for(const coach of [null,{naam:'Testklant Sam'}])test(`laadde de oefenlijst niet, dan ziet de kaart aan de ingevulde minuten dat het cardio is, en raakt die nooit uit het logboek (${coach?'coach':'klant'})`,async()=>{
 const LOPEN={exercise_id:'ex_002',set_num:1,duration_min:30,distance_km:5},loop=staat=>{staat.sets[LAT]=[{min:'30',km:'5'}];};
 // Ook als enkel de eigen oefeningen van de coach laadden: daar staat ze niet in.
 let keren=0;const eigen=[{id:'cx_1',data:{id:'cx_1',name_nl:'Eigen oefening'}}],al=await chat({coach,eigen,bewaar:async()=>{keren++;}});al.vul(0,{kg:'80',reps:'8'});al.elders(loop);
 const sets=[{exercise_id:'ex_001',set_num:1,reps:8,weight_kg:80},LOPEN];
 al.server.push({id:'rij-9',data:{sets}});al.elders(staat=>Object.assign(staat,{completedId:'rij-9',opgeslagen:setsVingerafdruk(sets)}));
 assert.match(al.tekst(),coach?/Je rondde deze training vandaag al af/:/Deze training is vandaag al afgerond\./);assert.equal(keren,0);
 const nog=await chat({coach,eigen});nog.vul(0,{kg:'80',reps:'8'});nog.elders(loop);nog.tik('[data-verder="volgende"]');
 assert.deepEqual([nog.vak(0,'min').value,nog.vak(0,'km').value],['30','5']);
 nog.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(nog.server[0].data.sets.map(s=>[s.exercise_id,s.weight_kg,s.duration_min,s.distance_km]),[['ex_001',80,undefined,undefined],['ex_002',undefined,30,5]]);
});
for(const coach of [null,{naam:'Testklant Sam'}])test(`laadde de oefenlijst niet, dan vraagt de kaart minuten als de coach minuten voorschreef (${coach?'coach':'klant'})`,async()=>{
 const schema=structuredClone(SCHEMA);schema[0].data.workouts[0].exercises[0]={exercise_id:'custom:1',exercise_name:'Fietsen',sets:1,reps_target:'20 min'};
 const c=await chat({coach,schema,historie:[{id:'h1',log_date:'2026-12-20',data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets:[{exercise_id:'custom:1',exercise_name:'Fietsen',set_num:1,duration_min:25,distance_km:8}]}}]});
 assert.deepEqual(c.kaart().querySelectorAll('input').map(vak=>vak.dataset.veld),['min','km']);assert.doesNotMatch(c.tekst(),/Zelfde als vorige keer/);
 c.vul(0,{min:'20'});c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(c.server.map(r=>r.data.sets.map(s=>[s.exercise_name,s.duration_min,s.reps])),[[['Fietsen',20,undefined]]]);
});
test('"Zelfde als vorige keer" staat uit als er niets over te nemen is, zoals op de trainingspagina',async()=>{
 const toen=[{exercise_id:'ex_001',exercise_name:'Bench Press',set_num:1,reps:8,weight_kg:70}],historie=sets=>[{id:'h1',log_date:'2026-12-20',data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets}}];
 const c=await chat({historie:historie(toen)}),knop=()=>c.kaart().querySelectorAll('button').find(blok=>blok.textContent==='Zelfde als vorige keer');
 assert.equal(knop().disabled,false);
 c.vul(0,{kg:'80',reps:'8'});c.vul(1,{kg:'80'});assert.equal(knop().disabled,false);c.vul(1,{reps:'7'});assert.equal(knop().disabled,true,'alles staat er al');
 c.tik('Set erbij');assert.equal(knop().disabled,false);c.tik('Zelfde als vorige keer');assert.deepEqual([c.sets(),knop().disabled],[['80 x 8','80 x 7','70 x 8'],true]);
 c.vul(2,{reps:''});assert.equal(knop().disabled,false);
 // Vorige keer waren het minuten, en zonder de lijst en zonder doel weet de kaart dat niet: dan valt er niets over te nemen.
 const loop=await chat({historie:historie([{exercise_id:'ex_001',exercise_name:'Bench Press',set_num:1,duration_min:25}])});
 assert.equal(loop.kaart().querySelectorAll('button').find(blok=>blok.textContent==='Zelfde als vorige keer').disabled,true);
});
test('laadde de vaste lijst niet, dan komt er na de training geen blad dat enkel de spieren van de eigen oefeningen toont',async()=>{
 const figuur=JSON.parse(readFileSync(new URL('../data/spierkaart/man.json',import.meta.url),'utf8')),eigen=[{id:'cx_1',data:{id:'cx_1',name_nl:'Mijn press',spiergroep:'borst',spieren:['borst']}}];
 const schema=structuredClone(SCHEMA);schema[0].data.workouts[0].exercises[0]={exercise_id:'cx_1',exercise_name:'Mijn press',sets:1};
 for(const [lijst,blad] of [[[{id:'ex_002',name_nl:'Lat Pulldown',spiergroep:'rug',spieren:['lats']}],true],[null,false]]){
  const c=await chat({schema,eigen,lijst,figuur});c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="volgende"]');c.vul(0,{kg:'50',reps:'10'});c.tik('[data-verder="afronden"]');await rust();
  assert.match(c.tekst(),/Training gelogd/);assert.equal(c.body.querySelectorAll('dialog').some(venster=>venster.open),blad,lijst?'met de lijst':'zonder de lijst');
 }
});
test('laadde de vaste lijst niet, dan komt een eigen oefening van de coach toch onder haar eigen nummer in het logboek, ook met de getypte naam in het schema',async()=>{
 const schema=structuredClone(SCHEMA);schema[0].data.workouts[0].exercises[0]={exercise_id:'Mijn press',exercise_name:'Mijn press',sets:1};
 const c=await chat({schema,eigen:[{id:'cx_1',data:{id:'cx_1',name_nl:'Mijn press',spiergroep:'borst'}}]});
 c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual(c.server.map(r=>r.data.sets.map(s=>[s.exercise_id,s.exercise_name,s.reps])),[[['cx_1','Mijn press',8]]]);
});
test('"vorige keer" toont wat er toen gelogd is, ook als de kaart zonder de oefenlijst niet weet of het cardio is',async()=>{
 const LOPEN='Lopen (Loopband)',BRUG='Heupbrug op bal',gelopen={exercise_id:'ex_003',exercise_name:LOPEN,set_num:1,duration_min:25,distance_km:4},gedaan={exercise_id:'custom:1',exercise_name:BRUG,set_num:1,reps:8,weight_kg:100};
 for(const [exercise_id,exercise_name,toen,min,regel] of [['custom:1',LOPEN,gelopen,'','25 min · 4 km'],['ex_003',LOPEN,gelopen,'','25 min · 4 km'],['custom:1',BRUG,gedaan,'20','100 kg × 8']]){
  const schema=structuredClone(SCHEMA);schema[0].data.workouts[0].exercises[0]={exercise_id,exercise_name,sets:1};
  const c=await chat({schema,historie:[{id:'h1',log_date:'2026-12-20',data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets:[toen]}}]});
  // Minuten die na een wissel achterbleven: de kaart denkt dan aan cardio, maar vorige keer was het kracht.
  if(min){c.tik('Set erbij');c.elders(staat=>{staat.sets[`0_${exercise_id}`]=[{min}];});assert.equal(c.vak(0,'min').value,min);}
  assert.ok(c.tekst().includes(`Vorige keer: ${regel} `),c.tekst());
 }
});
test('weet het toestel niet wat er bewaard is, dan geldt de training uit het logboek',async()=>{
 const rij={id:'rij-9',log_date:DAG,data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets:[{exercise_id:'ex_001',set_num:1,reps:8,weight_kg:80}]}};
 for(const [historie,klaar] of [[[rij],true],[[],false]]){
  const c=await chat({historie});c.vul(0,{kg:'80',reps:'8'});c.elders(staat=>{staat.completedId='rij-9';});
  assert.equal(/al afgerond/.test(c.tekst()),klaar);
 }
 // Staat ze ook daar niet in, dan is een lege training niet "gelogd · 0 sets": wat er bewaard is, weet de kaart dan niet.
 const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.elders(staat=>{Object.assign(staat,{completedId:'rij-9',sets:{}});});
 assert.doesNotMatch(c.tekst(),/al afgerond/);c.tik('[data-verder="afronden"]');await rust();
 assert.match(c.tekst(),/Vul eerst minstens één set in\./);assert.deepEqual([c.actie.stand,c.server.length],['bezig',0]);
});
test('"vorige keer" is nooit de training van nu, ook niet als ze al bewaard is en er nog een set bijkwam',async()=>{
 const rij=(id,log_date,kg)=>({id,log_date,data:{program_id:'p',workout_id:'w',workout_name:'Training A',sets:[{exercise_id:'ex_001',set_num:1,reps:8,weight_kg:kg}]}});
 const c=await chat({historie:[rij('rij-9',DAG,80),rij('h1','2026-12-20',70)]});
 c.vul(0,{kg:'80',reps:'8'});c.elders(staat=>{staat.completedId='rij-9';erbij(LAT,'50','10')(staat);});
 c.tik('[data-verder="volgende"]');c.tik('Vorige');assert.equal(c.vak(1,'kg').placeholder,'70');
 c.vul(0,{kg:'',reps:''});c.tik('Zelfde als vorige keer');assert.deepEqual(c.sets()[0],'70 x 8');
});
// De app bleef openstaan en het werd een andere dag. Dezelfde regel als op de trainingspagina.
const MORGEN='2026-12-28',opDag=(c,dag)=>JSON.parse(c.kast.get(SLEUTEL.replace(DAG,dag))??'{}').sets?.[BENCH]?.filter(set=>set.reps).length??0;
for(const [naam,doe] of [['staan er sets die nog niet bewaard zijn',async()=>{}],['bewaart ze net',async(c,af)=>{await af();}],
 ['is ze al bewaard en kwam er een set bij',async c=>{c.rondEldersAf([['ex_001',1,80,8]]);c.elders(erbij(LAT,'50','10'));}]])
test(`komt de klant een dag later terug en ${naam}, dan blijft de kaart de training van haar eigen dag, en zegt ze dat`,async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte}),af=async()=>{c.tik('[data-verder="afronden"]');await rust();},link=()=>c.kaart().querySelector('.vraag-actie-link').href;
 c.vul(0,{kg:'80',reps:'8'});assert.doesNotMatch(c.tekst(),/Begonnen op/);assert.equal(link(),'/app/workout.html?program=p&workout=w');await doe(c,af);
 c.terugOp(MORGEN);assert.match(c.tekst(),/Begonnen op 27 december/);assert.equal(c.sets()[0],'80 x 8');
 assert.equal(link(),`/app/workout.html?program=p&workout=w&datum=${DAG}`,'de link opent diezelfde training');
 wacht.los();await rust();if(c.actie.stand==='bezig')await af();
 assert.deepEqual([c.actie.stand,c.server.length,c.server[0].log_date??DAG,opDag(c,MORGEN)],['klaar',1,DAG,0]);
});
for(const coach of [null,{naam:'Testklant Sam'}])for(const [naam,doe] of [['is er nog niets ingevuld',()=>{}],['zit alles al in het logboek',c=>{c.vul(0,{kg:'80',reps:'8'});c.rondEldersAf([['ex_001',1,80,8]]);assert.match(c.tekst(),/vandaag al af/);}]])
test(`komt de klant een dag later terug en ${naam}, dan is de kaart de training van die dag (${coach?'coach':'klant'})`,async()=>{
 const c=await chat({coach}),al=c.server.length;doe(c);const eerder=c.server.length;c.terugOp(MORGEN);
 assert.doesNotMatch(c.tekst(),/Begonnen op|vandaag al af/);assert.deepEqual([c.sets(),c.actie.datum],[['- x -','- x -'],MORGEN]);
 c.vul(0,{kg:'82,5',reps:'8'});c.tik('[data-verder="afronden"]');await rust();
 assert.deepEqual([c.server.length-eerder,c.server.at(-1).log_date,opServer(c).at(-1),c.actie.stand,al],[1,MORGEN,['82.5 x 8'],'klaar',0]);
});
for(const coach of [null,{naam:'Testklant Sam'}])test(`rondt de klant de training van gisteren op de trainingspagina af, dan zegt de kaart niet dat het vandaag was (${coach?'coach':'klant'})`,async()=>{
 const c=await chat({coach});c.vul(0,{kg:'80',reps:'8'});c.terugOp(MORGEN);assert.match(c.tekst(),/Begonnen op 27 december/);
 c.rondEldersAf([['ex_001',1,80,8]]);assert.doesNotMatch(c.tekst(),/vandaag|Begonnen op/);assert.match(c.tekst(),coach?/^Training A Training gelogd voor Testklant Sam/:/^Training A Training gelogd/);
});
test('wat de klant klaarzette zonder een set te doen, gaat mee naar de nieuwe dag, en de training begint bij de eerste oefening',async()=>{
 const c=await chat();c.vul(0,{kg:''});c.elders(staat=>{staat.notes={[BENCH]:'rustig opbouwen'};});c.tik('[data-verder="volgende"]');c.terugOp(MORGEN);
 assert.deepEqual([c.actie.idx,JSON.parse(c.kast.get(SLEUTEL.replace(DAG,MORGEN))).notes],[0,{[BENCH]:'rustig opbouwen'}]);
 assert.deepEqual([c.inGesprek().datum,c.inGesprek().idx],[MORGEN,0],'ook als hij het gesprek later opnieuw opent');
});
test('koos de klant ze pas na middernacht, dan blijft hij bij het terugkomen op de oefening waar hij was',async()=>{
 const c=await chat({gekozen:false});c.stand.dag=MORGEN;c.tik('.vraag-actie-keuze');c.tik('[data-verder="volgende"]');c.terugOp(MORGEN);
 assert.deepEqual([c.actie.datum,c.actie.idx],[MORGEN,1]);
});
test('kwam er ’s avonds op een ander scherm een set bij zonder dat de kaart een teken kreeg, dan telt die ook: ze blijft de training van gisteren',async()=>{
 const c=await chat();c.vul(0,{kg:''});c.elders(staat=>{staat.sets[BENCH][0]={kg:'80',reps:'8'};},{teken:false});c.terugOp(MORGEN);
 assert.deepEqual([c.actie.datum,c.sets()[0],/Begonnen op 27 december/.test(c.tekst())],[DAG,'80 x 8',true]);
});
test('bewaart ze net, dan verandert ze niet van dag, ook niet als er elders intussen alles weggehaald is',async()=>{
 const wacht=uitgesteld(),c=await chat({bewaar:()=>wacht.belofte});c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();
 c.elders(staat=>{staat.sets={};});c.terugOp(MORGEN);assert.equal(c.actie.datum,DAG);wacht.los();await rust();
});
test('een kaart die niet meer op de pagina staat, doet niets op een nieuwe dag',async()=>{
 const c=await chat();c.vul(0,{kg:''});c.elders(staat=>{staat.notes={[BENCH]:'rustig opbouwen'};});const toen=[...c.kast];
 c.body.replaceChildren();c.terugOp(MORGEN);assert.deepEqual([c.actie.datum,[...c.kast]],[DAG,toen]);
});
test('is de training klaar, dan staat dat er nog als het gesprek zich opnieuw tekent',async()=>{
 const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.tik('[data-verder="afronden"]');await rust();c.hertekend();await rust();assert.match(c.tekst(),/Training gelogd/);
 const niet=await chat({gekozen:false});niet.tik('Niet nu');niet.hertekend();await rust();assert.match(niet.tekst(),/Niet gestart\./);
});
test('na een nieuwe dag volgt de kaart enkel nog de training die ze toont',async()=>{
 const c=await chat();c.terugOp(MORGEN);c.vul(0,{kg:'82,5',reps:'8'});const vak=c.vak(1,'kg');
 // In een ander venster staat nog de training van gisteren open.
 c.kast.set(SLEUTEL,JSON.stringify({sets:{[BENCH]:[{kg:'60',reps:'5'}]}}));c.venster.dispatchEvent(new Event('storage'));
 assert.deepEqual([vak.weg,c.sets()[0]],[false,'82,5 x 8']);
 c.terugOp('2026-12-29');assert.match(c.tekst(),/Begonnen op 28 december/);assert.equal(c.sets()[0],'82,5 x 8');
});
test('wat klaar is of nog niet gekozen, verandert niet op een andere dag',async()=>{
 const klaar=await chat();klaar.vul(0,{kg:'80',reps:'8'});klaar.tik('[data-verder="afronden"]');await rust();klaar.terugOp(MORGEN);assert.match(klaar.tekst(),/Training gelogd/);
 const kies=await chat({gekozen:false});kies.terugOp(MORGEN);assert.match(kies.tekst(),/Welke training doe je\?/);
 kies.tik('.vraag-actie-keuze');assert.deepEqual([kies.actie.datum,/Begonnen op/.test(kies.tekst())],[MORGEN,false]);
});
test('laadden de schema’s niet en probeert de klant het opnieuw, dan blijft het dezelfde kaart',async()=>{
 let faalt=true;const c=await chat({gekozen:false,schemas:async()=>{if(faalt)throw new Error('geen verbinding');return SCHEMA;}}),kaart=c.kaart();
 assert.match(c.tekst(),/Je schema’s laden niet\./);faalt=false;c.tik('Opnieuw proberen');assert.match(c.tekst(),/Laden…/);await rust();c.hertekend();await rust();
 assert.ok(c.kaart()===kaart);assert.match(c.tekst(),/Welke training doe je\?/);
});
const LOOPT={stand:'bezig',programId:'p',workoutId:'w',datum:DAG,idx:0};
test('laadden de schema’s niet en probeert de klant het pas een dag later opnieuw, dan begint er geen training van gisteren',async()=>{
 let faalt=true;const c=await chat({gekozen:false,begin:LOOPT,schemas:async()=>{if(faalt)throw new Error('geen verbinding');return SCHEMA;}});
 assert.match(c.tekst(),/Je schema’s laden niet\./);faalt=false;c.stand.dag=MORGEN;c.tik('Opnieuw proberen');await rust();
 assert.match(c.tekst(),/Deze training is in dit gesprek niet afgerond\./);assert.equal(c.sets().length,0);
});
test('laadt de kaart nog terwijl het middernacht wordt, dan is ze bij het terugkomen de training van die dag',async()=>{
 const wacht=uitgesteld(),c=await chat({gekozen:false,begin:LOOPT,schemas:async()=>{await wacht.belofte;return SCHEMA;}});
 c.stand.dag=MORGEN;wacht.los();await rust();c.terugOp(MORGEN);assert.deepEqual([c.actie.datum,/Begonnen op/.test(c.tekst())],[MORGEN,false]);
});
test('een kaart die gesloten is of niet meer op de pagina staat, verandert niet meer',async()=>{
 for(const weg of [c=>{c.actie.stand='gesloten';},c=>c.body.replaceChildren()]){
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});const kaart=c.kaart();weg(c);c.elders(erbij(BENCH,'80','7'));
  assert.deepEqual(c.sets(kaart),['80 x 8','- x -']);
 }
});
