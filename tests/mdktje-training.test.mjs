import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {volgTraining} from '../assets/features/client/training-volgen.js';
import {setsVingerafdruk} from '../assets/features/client/training-helpers.js';
import {createOutbox} from '../assets/services/outbox.js';
import {metVragen} from './helpers/vraag-venster.mjs';

// De kaart waarmee de klant in de chat een training volgt, met de echte code van mdktje-training.js en van de vraag bij een set die
// niet af is, en met de echte wachtrij. Nagebootst zijn enkel de pagina en de databank.
const MAP=new URL('../assets/features/client/',import.meta.url),BRON=readFileSync(new URL('mdktje-training.js',MAP),'utf8');
const DAG='2026-12-27',SLEUTEL=`mdk2-wo-klant-p-w-${DAG}`,BENCH='0_ex_001',LAT='1_ex_002';
const SCHEMA=[{id:1,data:{program_id:'p',program_name:'Full Body',status:'actief',workouts:[{workout_id:'w',workout_name:'Training A',exercises:[
 {exercise_id:'ex_001',exercise_name:'Bench Press',sets:2},{exercise_id:'ex_002',exercise_name:'Lat Pulldown',sets:2}]}]}}];
class Blok{
 constructor(soort){Object.assign(this,{soort,className:'',value:'',dataset:{},delen:[],classList:{toggle(){}}});}
 setAttribute(){}
 append(...delen){for(const deel of delen){if(deel instanceof Blok)deel.ouder=this;this.delen.push(deel);}}
 replaceChildren(...delen){for(const deel of this.delen)if(deel instanceof Blok)deel.ouder=null;this.delen=[];this.append(...delen);}
 replaceWith(nieuw){const {ouder}=this;ouder?.replaceChildren(...ouder.delen.map(deel=>deel===this?nieuw:deel));}
 get isConnected(){return this.soort==='body'||Boolean(this.ouder?.isConnected);}
 get alle(){return this.delen.flatMap(deel=>deel instanceof Blok?[deel,...deel.alle]:[]);}
 querySelectorAll(kies){const [,klasse,naam,waarde]=/^(?:\.([\w-]+)$|\[data-(\w+)="(\w+)"\]$)?/.exec(kies);return this.alle.filter(blok=>klasse?blok.className.split(' ').includes(klasse):naam?blok.dataset[naam]===waarde:blok.soort===kies);}
 querySelector(kies){return this.querySelectorAll(kies)[0]??null;}
 get textContent(){return this.delen.map(deel=>deel.textContent??deel).join(' ');}
 set textContent(tekst){this.replaceChildren(String(tekst));}
 click(){if(!this.disabled)this.onclick?.();}
 focus(){Blok.actief=this;}
}
const rust=()=>new Promise(klaar=>setTimeout(klaar,5));
// `bewaar`: wat er gebeurt voor de databank een training bewaart, `onderweg`: terwijl haar antwoord nog onderweg is. `lijst`: de
// oefenlijst; zonder laadt ze niet.
async function chat({bewaar=async()=>{},onderweg=async()=>{},historie=[],coach=null,lichaamsgewicht=[],lijst=null,eigen=[],schema=SCHEMA}={}){
 const kast=new Map(),server=[],stand={vol:false},venster=new EventTarget(),body=new Blok('body');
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
 const nep={today:()=>DAG,listPrograms:async()=>schema,listAllRecords:async()=>historie,listCustomExercises:async()=>eigen,laadOefeningExtra:async()=>({lichaamsgewicht}),
  outbox:createOutbox({storage:opslag,saveRecord:(tabel,rij)=>naarServer(rij)}),saveRecord:(tabel,rij)=>naarServer(rij),
  lokaalLichaam:()=>'man',leesLichaam:async()=>'man',bewaarLichaam(){},
  volgTraining:(sleutel,bijNieuwer,opties)=>volgTraining(sleutel,bijNieuwer,{...opties,opslag:()=>opslag,doc:pagina,venster})};
 const nodig={window:{localStorage:opslag},document:pagina,fetch:async()=>({ok:Boolean(lijst),json:async()=>({exercises:lijst})})};
 for(const [,namen,pad] of BRON.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm))for(const naam of namen.split(',').map(naam=>naam.trim()))nodig[naam]=nep[naam]??(await import(new URL(pad,MAP)))[naam];
 const {trainingKaart}=new Function(...Object.keys(nodig),`${BRON.replace(/^import .*$/gm,'').replace(/^export /gm,'')}\nreturn {trainingKaart};`)(...Object.values(nodig));
 const actie={stand:'kies'};body.append(trainingKaart(actie,{gebruiker:'klant',coach}));await rust();
 const kaart=()=>body.delen[0],tik=kies=>{const knop=kaart().querySelector(kies)??kaart().querySelectorAll('button').find(blok=>blok.textContent===kies);if(!knop)throw new Error(`geen knop ${kies}`);knop.click();};
 tik('.vraag-actie-keuze');
 return {actie,server,stand,tik,kast,body,kaart,hertekend(){body.replaceChildren(trainingKaart(actie,{gebruiker:'klant',coach}));},nogEenKaart(){body.append(trainingKaart({...actie},{gebruiker:'klant',coach}));return ()=>body.delen[1];},tekst:()=>kaart().textContent,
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
 const c=await chat(),[eerste]=c.body.delen,tweede=c.nogEenKaart();await rust();
 c.vul(0,{reps:'8'});c.vul(1,{reps:'7'});eerste.querySelector('[data-verder="afronden"]').click();
 open().antwoord('80');assert.deepEqual(c.sets(tweede()),['80 x 8','- x 7']);open().antwoord('82,5');
 await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
}));
test('sluit de klant die vraag, dan is er niets afgerond, staat alles er nog en is de knop waarop hij tikte weer actief',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});Blok.actief=null;c.tik('[data-verder="afronden"]');open().sluit();await rust();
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
test('komt er een antwoord in het gesprek terwijl de vraag openstaat, dan is de kaart opnieuw getekend en rondt de klant toch af',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.tik('[data-verder="afronden"]');c.hertekend();await rust();
 open().antwoord('80');assert.ok(!open());await rust();
 assert.deepEqual([opServer(c),c.actie.stand],[[['80 x 8']],'klaar']);assert.match(c.tekst(),/Deze training is vandaag al afgerond\./);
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
// Een eerdere poging bleef hangen: die gaat eerst naar de server, en pas na zijn antwoord volgt wat er dan op het toestel staat. Is dat
// leeg of niet af, dan gaat mee wat er daarnet stond, behalve als de klant intussen elders iets anders bewaarde dan die eerdere poging:
// dat is nieuwer, en dan gaat er niets. Ook na het begin van een nieuwe sessie gaat er niets.
const EERSTE_POGING=setsVingerafdruk([{exercise_id:'ex_001',set_num:1,weight_kg:80,reps:8}]),lichter=staat=>{staat.sets[BENCH][1].kg='60';},leeg=staat=>{staat.sets={};},nieuweSessie=staat=>{Object.assign(staat,{sessionId:'s2',sets:{},completedId:undefined,opgeslagen:undefined});};
const INTUSSEN=[['wijzigde hij elders een set',lichter,null,'80 x 8, 60 x 7','klaar'],
 ['begon hij elders aan een volgende set',erbij(BENCH,'60',''),null,'80 x 8, 70 x 7','bezig'],
 ['wiste hij elders alle sets',leeg,null,'80 x 8, 70 x 7','bezig'],
 // De trainingspagina leest bij het openen in de wachtrij dat de eerdere poging aankwam. Dat nummer zegt niet dat hij daar iets bewaarde.
 ['opende hij de trainingspagina en begon hij aan een volgende set',staat=>{staat.completedId='rij-1';erbij(BENCH,'60','')(staat);},null,'80 x 8, 70 x 7','bezig'],
 // Op het andere scherm kwam enkel die eerdere poging zelf aan: de set die hij hier afwerkte, zit daar niet in.
 ['kwam die ook elders aan en begon hij daar aan een volgende set',staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:EERSTE_POGING});erbij(BENCH,'60','')(staat);},null,'80 x 8, 70 x 7','bezig'],
 ['bewaarde hij elders een andere versie',lichter,()=>{},'80 x 8, 60 x 7','klaar'],
 ['bewaarde hij elders een andere versie en begon hij aan een volgende set',lichter,erbij(BENCH,'60',''),'80 x 8, 60 x 7','bezig'],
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
 if(stand==='bezig')assert.equal(c.kaart().querySelector('[data-verder="volgende"]').disabled,false,'de knop werkt weer');
});
test('beantwoordt de klant een vraag en sluit hij de volgende, dan staat zijn antwoord op het toestel en op de kaart',()=>metVragen(async({open})=>{
 const c=await chat();c.vul(0,{reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');open().antwoord('82,5');open().sluit();await rust();
 assert.deepEqual([c.opToestel()[BENCH],c.sets(),c.server.length],[['82.5 x 8',' x 7'],['82,5 x 8','- x 7'],0]);
}));
for(const teken of [true,false]){
 const hoe=teken?'met teken':'zonder teken',EERST=[['ex_001',1,80,8]];
 for(const coach of [null,{naam:'Testklant Sam'}])test(`raakt de training elders afgerond terwijl de kaart naar een ontbrekend getal vraagt, dan gaat het antwoord mee in die training (${coach?'coach':'klant'}, ${hoe})`,()=>metVragen(async({open})=>{
  const c=await chat({coach});c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');
  c.rondEldersAf(EERST,{teken});open().antwoord('82,5');assert.ok(!open());await rust();
  assert.deepEqual([opServer(c),c.actie.stand,c.server[0].data.logged_by],[[['80 x 8','82.5 x 7']],'klaar',coach?'coach':undefined]);
 }));
 test(`raakt de training elders afgerond zonder een set die de klant hier net invulde, dan kan hij die op de kaart nog bewaren (${hoe})`,async()=>{
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.vul(1,{kg:'80',reps:'7'});c.rondEldersAf(EERST,{teken});
  assert.doesNotMatch(c.tekst(),/al afgerond/);assert.deepEqual(c.sets(),['80 x 8','80 x 7']);
  c.tik('[data-verder="afronden"]');await rust();
  assert.deepEqual([opServer(c),c.actie.stand,c.staat().opgeslagen],[[['80 x 8','80 x 7']],'klaar',setsVingerafdruk(c.server[0].data.sets)]);
 });
 test(`is die set nog niet af, dan vraagt de kaart er eerst naar (${hoe})`,()=>metVragen(async({open})=>{
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.rondEldersAf(EERST,{teken});
  c.tik('[data-verder="afronden"]');open().antwoord('82,5');await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
 }));
}
test('lukt het niet om zo een set nog mee te geven, dan staat dat er en kan de klant het opnieuw proberen',()=>metVragen(async({open})=>{
 let faalt=true;const c=await chat({bewaar:async()=>{if(faalt)throw new Error('de server antwoordt niet');}});
 c.vul(0,{kg:'80',reps:'8'});c.vul(1,{reps:'7'});c.tik('[data-verder="afronden"]');c.rondEldersAf([['ex_001',1,80,8]]);
 open().antwoord('82,5');await rust();
 assert.match(c.tekst(),/Opslaan mislukt: de server antwoordt niet/);assert.deepEqual(opServer(c),[['80 x 8']]);
 faalt=false;c.tik('[data-verder="afronden"]');await rust();assert.deepEqual(opServer(c),[['80 x 8','82.5 x 7']]);
}));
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
 c.elders(nieuweSessie);c.actie.stand='bezig';c.hertekend();await rust();assert.ok(c.tekst().includes(`Vorige keer: ${vorige}`),c.tekst());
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
for(const coach of [null,{naam:'Testklant Sam'}])test(`haalt de klant een set weg terwijl die nog bewaard wordt, dan komen de sets en de knop terug, en gaat ook dat mee (${coach?'coach':'klant'})`,async()=>{
 let wacht=null;const c=await chat({coach,onderweg:()=>wacht?.belofte}),af=()=>c.tik('[data-verder="afronden"]');
 c.vul(0,{kg:'80',reps:'8'});const staat=()=>JSON.parse([...c.kast].find(([sleutel])=>sleutel.startsWith('mdk2-wo-'))[1]);
 // De training is al bewaard, met een set. Een tweede gaat mee als bijwerking, en op een ander scherm gaat die weer weg.
 const sets=[{exercise_id:'ex_001',set_num:1,reps:8,weight_kg:80}];c.server.push({id:'rij-1',data:{sets}});
 c.elders(erbij(LAT,'50','10'));c.elders(staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:setsVingerafdruk(sets)});});
 wacht=uitgesteld();af();await rust();assert.deepEqual(opServer(c),[['80 x 8','50 x 10']]);
 c.elders(staat=>{staat.sets[LAT]=[];});assert.match(c.tekst(),/al af/);
 wacht.los();await rust();assert.deepEqual([c.sets()[0],c.actie.stand],['80 x 8','bezig']);assert.equal(staat().completedId,'rij-1');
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
test('een kaart die gesloten is of niet meer op de pagina staat, verandert niet meer',async()=>{
 for(const weg of [c=>{c.actie.stand='gesloten';},c=>c.body.replaceChildren()]){
  const c=await chat();c.vul(0,{kg:'80',reps:'8'});const kaart=c.kaart();weg(c);c.elders(erbij(BENCH,'80','7'));
  assert.deepEqual(c.sets(kaart),['80 x 8','- x -']);
 }
});
