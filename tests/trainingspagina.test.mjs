import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {volgTraining} from '../assets/features/client/training-volgen.js';
import {volgDag} from '../assets/features/client/dagwissel.js';
import {createOutbox} from '../assets/services/outbox.js';
import {maakOefenzoeker} from '../assets/features/client/oefening-op-naam.js';
import {nietBewaard} from '../assets/features/client/open-training-model.js';
import {setsVingerafdruk} from '../assets/features/client/training-helpers.js';
import {voegCatalogusSamen} from '../assets/features/catalog-items.js';
import {metVragen} from './helpers/vraag-venster.mjs';

// De trainingspagina (pagina-workout.js) met haar echte code voor alles wat sets bewaart: wat er op het toestel staat, overnemen wat
// er elders bijkwam, afronden met de vraag bij een set die niet af is, en de volgende ochtend. Nagebootst zijn het scherm en de databank.
const WORTEL=new URL('../',import.meta.url),BRON=readFileSync(new URL('assets/features/client/pagina-workout.js',WORTEL),'utf8');
// In de volgorde van de pagina zelf: wie eerst luistert, hoort eerst dat de klant terug is.
const STUKKEN=[['// --- wat er op het toestel staat','// --- laden'],['const opzoek = ','// --- het overzicht'],['let bladVolgt = null;',"document.getElementById('knop-afronden')"],['volgDag(today()','// --- de start']]
 .map(([van,tot])=>{const begin=BRON.indexOf(van),eind=BRON.indexOf(tot,begin);if(begin<0||eind<0)throw new Error(`dit stuk staat niet meer in de pagina: ${van}`);return {begin,tekst:BRON.slice(begin,eind)};})
 .sort((een,twee)=>een.begin-twee.begin).map(stuk=>stuk.tekst).join('\n');
const DAG='2026-12-27',MORGEN='2026-12-28',SLEUTEL=`mdk2-wo-klant-p-w-${DAG}`,BENCH='0_ex_001',LAT='1_ex_002';
const slot=(id,naam)=>({exercise_id:id,exercise_name:naam,sets:2}),PLAATSEN=[slot('ex_001','Bench Press'),slot('ex_002','Lat Pulldown')];
const rust=()=>new Promise(klaar=>setTimeout(klaar,5));
const uitgesteld=()=>{let los;const belofte=new Promise(klaar=>{los=klaar;});return {belofte,los};};

// `op`: wat er al op het toestel staat. `bewaar`: wat er gebeurt voor de databank een training bewaart, `onderweg`: terwijl haar antwoord
// nog onderweg is. `laadt`: het schema is er nog niet. `figuur`: de figuur voor het blad na de training, of null als ze er niet op tijd is.
async function pagina({op=null,oefeningen=PLAATSEN,bewaar=async()=>{},onderweg=async()=>{},wachtrij={},laadt=false,lichaamsgewicht=[],figuur=async()=>({})}={}){
 const kast={},net={weg:false,dag:DAG},server=[],gebeurd=[],afloop=[],venster=new EventTarget(),melding={textContent:''},blad={scrollTop:0};let geschreven=0,adres='';
 const localStorage=new Proxy(kast,{get:(_,naam)=>naam==='getItem'?k=>kast[k]??null:naam==='setItem'?(k,v)=>{geschreven++;kast[k]=v;}:naam==='removeItem'?k=>{delete kast[k];}:kast[naam]});
 if(op)kast[SLEUTEL]=JSON.stringify(op);
 for(const [code,saved] of Object.entries(wachtrij))kast[`mdk2-pending-klant-${code}`]=JSON.stringify({table:'workout_logs',row:{user_id:'klant',log_date:DAG,request_id:code,data:{sets:[]}},saved});
 const document=Object.assign(new EventTarget(),{visibilityState:'visible',getElementById:id=>id==='melding'?melding:null,querySelector:kies=>kies==='#modal-oefening .modal'?blad:null});
 const saveRecord=async(tabel,rij)=>{
  await bewaar(rij);if(net.weg)throw new Error('geen verbinding');
  // Zoals lib/server/log-handler.mjs: een herhaalde aanvraag geeft terug wat er al stond.
  const eerder=rij.id?null:server.find(r=>r.request_id===rij.request_id),bewaard=eerder??structuredClone({id:`rij-${server.length+1}`,...rij}),plek=server.findIndex(r=>r.id===bewaard.id);if(plek<0)server.push(bewaard);else server[plek]=bewaard;
  const antwoord=structuredClone(bewaard);await onderweg(rij);return antwoord;
 };
 const nodig={document,localStorage,melding,blad,gebeurd,afloop,figuur,sessionStorage:{setItem(){},removeItem(){}},zoeker:maakOefenzoeker([],{lichaamsgewicht}),SCHEMA:laadt?null:{workout_id:'w',workout_name:'Training A',exercises:oefeningen},
  sessie:{user:{id:'klant'}},programId:'p',workoutId:'w',datum:DAG,STATE_KEY:SLEUTEL,saveRecord,outbox:createOutbox({storage:localStorage,saveRecord}),
  today:()=>net.dag,geenVerbinding:async()=>{await net.proef?.();return net.weg;},recordsVanWorkout:()=>[],
  volgTraining:(sleutel,bijNieuwer,opties)=>volgTraining(sleutel,bijNieuwer,{...opties,opslag:()=>localStorage,doc:document,venster}),
  volgDag:(laatst,bijNieuweDag,opties)=>volgDag(laatst,bijNieuweDag,{...opties,dag:()=>net.dag,doc:document,venster}),
  history:{state:null,replaceState:(_,__,naar)=>{adres=naar;}},location:{replace:naar=>{adres=`nieuw ${naar}`;}}};
 for(const [,namen,pad] of BRON.matchAll(/^import \{([^}]+)\} from '\/([^']+)';$/gm))for(const paar of namen.split(',')){
  const [echt,hier=echt]=paar.trim().split(' as ');if(!(hier in nodig)&&new RegExp(`\\b${hier}\\b`).test(STUKKEN))nodig[hier]=(await import(new URL(pad,WORTEL)))[echt];
 }
 const p=await new (async()=>{}).constructor(...Object.keys(nodig),`
  let schema=null,workout=null,rijen=[],historie=[],openIdx=0,bezig=false;const modalStack=[];
  const toonMelding=tekst=>{melding.textContent=tekst;},meldOk=toonMelding,meldFout=toonMelding,toonKnoppen=()=>{},naarBeginscherm=()=>{afloop.push('beginscherm');},wachtOpFiguur=()=>figuur(),
   toonKlaar=(rij,kaart)=>{if(!kaart)return false;afloop.push('blad: '+rij.data.sets.map(set=>set.reps).join(' '));return true;};
  const render=()=>{herlees();gebeurd.push('overzicht');};
  const openOefening=idx=>{openIdx=idx;if(!modalStack.includes('modal-oefening'))modalStack.push('modal-oefening');blad.scrollTop=0;gebeurd.push('blad van '+herlees()[idx].oefening.name_nl);};
  const sluitModal=id=>{modalStack.splice(modalStack.indexOf(id));gebeurd.push('blad dicht');};
  ${STUKKEN}
  if(SCHEMA){schema=SCHEMA;volg();render();}
  return {rondAf,heeftWijzigingen,openOefening,modalStack,vul(sleutel,...sets){state.sets[sleutel]=sets;gewijzigd();render();},stand:()=>state,sets:()=>rijen.map(rij=>[rij.oefening.name_nl,(rij.sets||[]).map(set=>set.reps).join(' ')])};`)(...Object.values(nodig));
 gebeurd.length=0;
 const keerTerug={beeld(){document.visibilityState='visible';document.dispatchEvent(new Event('visibilitychange'));},geheugen(){document.visibilityState='visible';venster.dispatchEvent(new Event('pageshow'));}};
 return {...p,server,gebeurd,afloop,blad,net,adres:()=>adres,melding:()=>melding.textContent,geschreven:()=>geschreven,
  staat:()=>JSON.parse(kast[SLEUTEL]),opToestel:()=>Object.fromEntries(Object.entries(JSON.parse(kast[SLEUTEL]).sets).map(([sleutel,sets])=>[sleutel,sets.filter(set=>set.reps).map(set=>`${set.kg} x ${set.reps}`)]).filter(([,sets])=>sets.length)),
  opServer:()=>server.map(r=>r.data.sets.map(s=>`${s.weight_kg} x ${s.reps}`)),
  weg(){document.visibilityState='hidden';document.dispatchEvent(new Event('visibilitychange'));},
  terug:hoe=>keerTerug[hoe](),
  // In de chat of in een ander venster verandert er iets aan dezelfde training. Zonder `teken` hoort deze pagina dat niet.
  elders(doe,{teken=true}={}){const staat=JSON.parse(kast[SLEUTEL]);doe(staat);kast[SLEUTEL]=JSON.stringify(staat);if(teken)venster.dispatchEvent(new Event('storage'));}};
}
const set=(reps,kg='80')=>({reps,kg});
const metSets=(sets,meer={})=>({sessionId:'s1',plaatsen:PLAATSEN.map(({sets,...plek})=>plek),sets,...meer});
const erbij=(sleutel,...nieuw)=>staat=>{(staat.sets[sleutel]??=[]).push(...nieuw);staat.gewijzigd=Date.now();};
const andereSessie=staat=>{for(const veld of Object.keys(staat))delete staat[veld];Object.assign(staat,metSets({[LAT]:[set('10','50')]},{sessionId:'s2'}));};

// Een eerdere poging bleef hangen: die gaat eerst naar de server, en pas na zijn antwoord volgen de sets die dan op het toestel staan en
// af zijn. Zijn er geen, dan gaat mee wat er daarnet stond, behalve als de klant intussen elders iets anders bewaarde dan die eerdere
// poging: dat is nieuwer, en dan gaat er niets. Ook na het begin van een nieuwe sessie gaat er niets.
const EERSTE_POGING=setsVingerafdruk([{exercise_id:'ex_001',set_num:1,weight_kg:80,reps:8}]),lichter=staat=>{staat.sets[BENCH][1].kg='60';},leeg=staat=>{staat.sets={};},nieuweSessie=staat=>{Object.assign(staat,{sessionId:'s2',sets:{},completedId:undefined,opgeslagen:undefined});};
const INTUSSEN=[['wijzigde hij elders een set',lichter,null,'80 x 8, 60 x 7'],
 ['begon hij elders aan een volgende set',erbij(BENCH,set('','60')),null,'80 x 8, 70 x 7'],
 ['wiste hij elders alle sets',leeg,null,'80 x 8, 70 x 7'],
 // Op het andere scherm kwam enkel die eerdere poging zelf aan: de set die hij hier afwerkte, zit daar niet in.
 ['kwam die ook elders aan en begon hij daar aan een volgende set',staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:EERSTE_POGING});erbij(BENCH,set('','60'))(staat);},null,'80 x 8, 70 x 7'],
 ['kwam die ook elders aan en was hij de kilo’s net aan het overtypen',staat=>{Object.assign(staat,{completedId:'rij-1',opgeslagen:EERSTE_POGING});for(const set of staat.sets[BENCH])set.kg='';},null,'80 x 8, 70 x 7'],
 ['typte hij elders iets dat niet klopt',erbij(BENCH,set('abc','60')),null,'80 x 8, 70 x 7'],
 ['haalde hij elders een set weg en typte hij bij een andere iets dat niet klopt',staat=>{staat.sets[BENCH][1]=set('abc','60');},null,'80 x 8'],
 ['bewaarde hij elders een andere versie',lichter,()=>{},'80 x 8, 60 x 7'],
 ['bewaarde hij elders een andere versie en begon hij aan een volgende set',lichter,erbij(BENCH,set('','60')),'80 x 8, 60 x 7'],
 // Daar staan dan net de sets van die eerdere poging. Wat hij wegdeed, komt niet terug.
 ['haalde hij elders een set weg, rondde hij daar af en begon hij aan een volgende set',staat=>{staat.sets[BENCH].pop();},erbij(BENCH,set('','60')),'80 x 8'],
 ['bewaarde hij elders een andere versie en wiste hij dan alles',lichter,leeg,'80 x 8, 60 x 7'],
 ['bewaarde hij elders een andere versie en begon hij een nieuwe sessie',lichter,nieuweSessie,'80 x 8, 60 x 7'],
 ['bewaarde hij elders een andere versie en deed hij al een set van een nieuwe sessie',lichter,staat=>{nieuweSessie(staat);erbij(BENCH,set('5','40'))(staat);},'80 x 8, 60 x 7']];
// Ze kan ook aangekomen zijn terwijl enkel het antwoord wegviel. Dan geeft de server terug wat er intussen van gemaakt is.
for(const [wat,doe,daarna,bewaard] of INTUSSEN)for(const kwamAan of [false,true])for(const teken of [true,false])test(`bleef een eerdere poging ${kwamAan?'zonder antwoord':'hangen'} en ${wat} terwijl die ${kwamAan?'opnieuw':'alsnog'} vertrok, dan houdt het logboek de juiste versie (${teken?'met':'zonder'} teken)`,async()=>{
 let traag=null;const duurt=()=>traag?.belofte,p=await pagina(kwamAan?{bewaar:duurt,onderweg:async()=>{if(!traag)throw new Error('geen verbinding');}}:{onderweg:duurt});
 p.vul(BENCH,set('8'));p.net.weg=!kwamAan;await p.rondAf();assert.deepEqual(p.opServer(),kwamAan?[['80 x 8']]:[]);
 p.net.weg=false;traag=uitgesteld();p.vul(BENCH,set('8'),set('7','70'));const klaar=p.rondAf();await rust();
 p.elders(staat=>{
  doe(staat);if(!daarna)return;
  // Afronden op het andere scherm: die versie staat op de server, en dat staat op het toestel.
  p.server[0].data.sets=staat.sets[BENCH].map(({kg,reps},i)=>({exercise_id:'ex_001',set_num:i+1,weight_kg:Number(kg),reps:Number(reps)}));
  Object.assign(staat,{completedId:p.server[0].id,opgeslagen:setsVingerafdruk(p.server[0].data.sets)});daarna(staat);
 },{teken});
 traag.los();await klaar;assert.deepEqual(p.opServer().map(sets=>sets.join(', ')),[bewaard]);
 assert.equal(p.heeftWijzigingen(),Boolean(p.stand().completedId)&&!/^(wijzigde hij|bewaarde hij elders een andere versie$)/.test(wat));
});

// --- overnemen ----------------------------------------------------------------------------------------------------------
for(const hoe of ['beeld','geheugen'])test(`met Terug op een oud scherm: het toont wat er elders bijkwam, en een volgende set komt erbij (${hoe})`,async()=>{
 const p=await pagina();p.vul(BENCH,set('8'));p.weg();
 p.elders(erbij(BENCH,set('7')),{teken:false});p.elders(erbij(LAT,set('10','50')),{teken:false});
 assert.deepEqual(p.sets(),[['Bench Press','8'],['Lat Pulldown','']]);
 p.terug(hoe);
 assert.deepEqual(p.sets(),[['Bench Press','8 7'],['Lat Pulldown','10']]);
 p.vul(BENCH,...p.stand().sets[BENCH],set('6'));
 assert.deepEqual(p.opToestel(),{[BENCH]:['80 x 8','80 x 7','80 x 6'],[LAT]:['50 x 10']});
});
test('wat er elders bijkwam, staat bij de juiste oefening in het schema van deze pagina, en overnemen schrijft niets',async()=>{
 // De pagina laadde nadat de coach een oefening vooraan zette, de chat ervoor.
 const p=await pagina({oefeningen:[slot('ex_003','Overhead Press'),...PLAATSEN]}),toen=p.geschreven();
 p.elders(staat=>{Object.assign(staat,metSets({[BENCH]:[set('8'),set('7')],[LAT]:[set('10')]},{sessionId:staat.sessionId}));});
 assert.deepEqual(p.sets(),[['Overhead Press',''],['Bench Press','8 7'],['Lat Pulldown','10']]);
 assert.deepEqual([p.gebeurd,p.geschreven()],[['overzicht'],toen]);
});
test('laadt de pagina nog, dan onthoudt ze al wat er elders bijkwam',async()=>{
 const p=await pagina({laadt:true});p.elders(erbij(BENCH,set('8')));
 assert.equal(p.stand().sets[BENCH][0].reps,'8');assert.deepEqual(p.gebeurd,[]);
});
test('kwam er elders iets bij, dan gaat de melding weg die niet meer klopt',async()=>{
 const p=await pagina();await p.rondAf();assert.equal(p.melding(),'Vul eerst minstens één set in.');
 p.elders(erbij(BENCH,set('8')));assert.equal(p.melding(),'');
});
test('ligt het blad van een oefening open, dan wordt het opnieuw getekend, op dezelfde hoogte; is ze er niet meer, dan gaat het dicht',async()=>{
 const eigen=(...ids)=>ids.map(id=>({id:`e-${id}`,exercise:{id,name_nl:`Eigen ${id}`}})),op=metSets({},{extra:eigen('ex_008','ex_009')});
 const blijft=await pagina({op});blijft.openOefening(1);blijft.modalStack.push('modal-wissel');blijft.blad.scrollTop=240;blijft.gebeurd.length=0;
 blijft.elders(erbij(BENCH,set('8')));
 assert.deepEqual([blijft.gebeurd,blijft.blad.scrollTop],[['overzicht','blad van Lat Pulldown'],240],'en het blijft staan waar de klant was');
 const schuift=await pagina({op});schuift.openOefening(3);schuift.gebeurd.length=0;
 schuift.elders(staat=>{staat.extra=eigen('ex_009');});
 assert.deepEqual(schuift.gebeurd,['overzicht','blad van Eigen ex_009'],'dezelfde oefening, een plaats hoger');
 const weg=await pagina({op});weg.openOefening(3);weg.gebeurd.length=0;
 weg.elders(staat=>{staat.extra=[];});
 assert.deepEqual(weg.gebeurd,['overzicht','blad dicht']);
 // Welke oefening dat is, onthoudt de pagina zodra het blad opengaat.
 assert.ok(/function openOefening\([^\n]*\n  if \(!herlees\(\)\[idx\]\) return;\n  openIdx = idx;\n/.test(BRON),'openOefening onthoudt niet meer meteen in openIdx welke oefening openligt');
});
test('ligt er een zoekblad boven het blad van de oefening, dan blijft het vak actief waarin de klant zoekt',()=>{
 const openModal=/function openModal\([\s\S]*?\n\}/.exec(BRON)?.[0];assert.ok(openModal,'openModal staat niet meer in de pagina zoals deze test ze zoekt');
 const open=modalStack=>{
  const gebeurd=[],blad={classList:{add(){}},querySelector:()=>({setAttribute(){}})};
  const omgeving={modalStack,modalTriggers:new Map(),modalLabels:{},previousOverflow:'',t:tekst=>tekst,syncModals(){},focusModal:()=>gebeurd.push('focus naar het blad'),
   document:{getElementById:()=>blad,activeElement:{blur:()=>gebeurd.push('vak verlaten')},body:{style:{}}}};
  new Function(...Object.keys(omgeving),`${openModal}\nopenModal('modal-oefening');`)(...Object.values(omgeving));
  return gebeurd;
 };
 assert.deepEqual(open(['modal-oefening','modal-wissel']),[]);
 for(const bovenaan of [[],['modal-oefening']])assert.deepEqual(open(bovenaan),['vak verlaten','focus naar het blad']);
});
test('sluit de klant het blad van een oefening die hij net toevoegde, dan staat hij weer op de knop waarmee hij begon',async()=>{
 const code=/function openModal\([\s\S]*?\n\}\nfunction sluitModal\([\s\S]*?\n\}/.exec(BRON)?.[0];assert.ok(code,'openModal en sluitModal staan niet meer in de pagina zoals deze test ze zoekt');
 const ids=new Map(),body={isConnected:true,dataset:{},style:{},closest:()=>null,focus(){},blur(){}},document={body,activeElement:body,getElementById:id=>ids.get(id),querySelector:()=>null};
 const element=id=>{const nieuw={id,isConnected:true,dataset:{},classList:{add(){},remove(){}},closest:()=>null,contains:()=>false,querySelector:()=>({setAttribute(){}}),querySelectorAll:()=>[],focus(){document.activeElement=this;},blur(){document.activeElement=body;}};
  if(ids.has(id))ids.get(id).isConnected=false;ids.set(id,nieuw);return nieuw;};
 const omgeving={document,modalStack:[],modalTriggers:new Map(),modalLabels:{},previousOverflow:'',t:tekst=>tekst,syncModals(){},focusModal:blad=>blad.focus(),naarBeginscherm(){}};
 const {openModal,sluitModal}=new Function(...Object.keys(omgeving),`${code}\nreturn {openModal,sluitModal};`)(...Object.values(omgeving)),rust=()=>new Promise(setImmediate),actief=()=>document.activeElement.id;
 for(const id of ['modal-wissel','modal-oefening'])element(id);
 element('knop-oefening-erbij').focus();openModal('modal-wissel');
 sluitModal('modal-wissel');element('knop-oefening-erbij');openModal('modal-oefening');await rust();assert.equal(actief(),'modal-oefening');   // het overzicht is intussen opnieuw getekend
 sluitModal('modal-oefening');await rust();assert.equal(actief(),'knop-oefening-erbij');assert.ok(document.activeElement.isConnected);
 // Wie vanuit het blad van een oefening wisselt, gaat daarna nog altijd terug naar waar hij dat blad opende.
 element('kaart').focus();openModal('modal-oefening');element('knop-wissel').focus();openModal('modal-wissel');sluitModal('modal-wissel');openModal('modal-oefening');await rust();
 sluitModal('modal-oefening');await rust();assert.equal(actief(),'kaart');
});
test('een training krijgt bij het openen een nummer en houdt dat, en wat al bij de server raakte, blijft bewaard',async()=>{
 const nieuw=await pagina(),nummer=nieuw.staat().sessionId;assert.ok(nummer);
 nieuw.elders(erbij(BENCH,set('8')));nieuw.vul(LAT,set('10'));assert.equal(nieuw.staat().sessionId,nummer);
 const wachtrij={[`workout-${DAG}-p-w-s1`]:{id:'rij-9'}},p=await pagina({op:metSets({}),wachtrij});
 p.elders(erbij(BENCH,set('8')));assert.equal(p.stand().completedId,'rij-9');
 p.elders(andereSessie);assert.equal(p.stand().completedId,undefined);
});

test('wat nog op verbinding wacht, gaat bij het openen mee, behalve de training van deze pagina: daar kan de klant nog aan werken',async()=>{
 const code=nummer=>`workout-${DAG}-p-w-${nummer}`,p=await pagina({op:metSets({[BENCH]:[set('8')]}),wachtrij:{[code('s1')]:undefined,[code('s0')]:undefined}});
 assert.deepEqual([p.server.map(r=>r.request_id),p.stand().completedId],[[code('s0')],undefined]);
});

// --- afronden -----------------------------------------------------------------------------------------------------------
test('kreeg de pagina geen teken, dan neemt afronden toch mee wat er elders bijkwam',async()=>{
 const p=await pagina();p.vul(BENCH,set('8'));p.elders(erbij(BENCH,set('7')),{teken:false});
 await p.rondAf();
 assert.deepEqual(p.opServer(),[['80 x 8','80 x 7']]);assert.equal(p.staat().completedId,'rij-1');
 assert.deepEqual([p.melding(),p.heeftWijzigingen()],['Training opgeslagen: 2 sets.',false]);
});
for(const teken of [true,false])test(`komt er tijdens het bewaren een set bij, dan blijft die, als nog niet bewaard (${teken?'met':'zonder'} teken)`,async()=>{
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));
 const klaar=p.rondAf();await rust();p.elders(erbij(BENCH,set('7')),{teken});wacht.los();await klaar;
 assert.deepEqual([p.opServer(),p.opToestel()],[[['80 x 8']],{[BENCH]:['80 x 8','80 x 7']}]);
 assert.equal(p.staat().completedId,'rij-1');assert.equal(p.heeftWijzigingen(),true);
 await p.rondAf();
 assert.deepEqual(p.opServer(),[['80 x 8','80 x 7']],'dezelfde training, geen tweede erbij');assert.equal(p.heeftWijzigingen(),false);assert.equal(p.melding(),'Training bijgewerkt: 2 sets.');
});
test('na het afronden komt het blad met de spieren, en zonder figuur meteen het beginscherm',async()=>{
 for(const [figuur,afloop] of [[async()=>({}),['blad: 8']],[async()=>null,['beginscherm']]]){const p=await pagina({figuur});p.vul(BENCH,set('8'));await p.rondAf();assert.deepEqual(p.afloop,afloop);}
});
for(const wanneer of ['bewaar','figuur'])for(const kaart of [{},null])for(const teken of [true,false])test(`komt er een set bij terwijl de pagina ${wanneer==='bewaar'?'bewaart':'op de figuur wacht'}, dan blijft ze staan, en ${kaart?'komt het blad':'gaat ze naar het beginscherm'} pas als ook die set bewaard is (${teken?'met':'zonder'} teken)`,async()=>{
 const wacht=uitgesteld(),p=await pagina({figuur:async()=>kaart,[wanneer]:async()=>{await wacht.belofte;return kaart;}});p.vul(BENCH,set('8'));
 const klaar=p.rondAf();await rust();p.elders(erbij(BENCH,set('7')),{teken});wacht.los();await klaar;
 assert.deepEqual([p.afloop,p.opServer(),p.heeftWijzigingen()],[[],[['80 x 8']],true]);
 await p.rondAf();assert.deepEqual([p.afloop,p.opServer()],[[kaart?'blad: 8 7':'beginscherm'],[['80 x 8','80 x 7']]]);
});
test('het blad komt één keer per training: wijzigt de klant er daarna nog iets aan, dan blijft hij op de pagina',async()=>{
 const p=await pagina();p.vul(BENCH,set('8'));await p.rondAf();p.vul(BENCH,set('8'),set('7'));await p.rondAf();
 assert.deepEqual([p.afloop,p.opServer()],[['blad: 8'],[['80 x 8','80 x 7']]]);
});
test('begon de klant intussen elders aan een nieuwe sessie, dan komt het blad van deze training toch',async()=>{
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));
 const klaar=p.rondAf();await rust();p.elders(andereSessie);wacht.los();await klaar;assert.deepEqual(p.afloop,['blad: 8']);
});
test('wijzigt de klant een training die al bewaard was, dan blijft hij daarna op de pagina',async()=>{
 const p=await pagina({op:metSets({[BENCH]:[set('8'),set('7')]},{completedId:'rij-1'})});p.server.push({id:'rij-1',data:{sets:[]}});
 await p.rondAf();assert.deepEqual([p.afloop,p.melding(),p.opServer()],[[],'Training bijgewerkt: 2 sets.',[['80 x 8','80 x 7']]]);
});
// Valt het antwoord op een bijwerking weg, dan weet de app niet of ze aankwam. De training is pas weer bewaard als een volgende keer lukt.
test('valt het antwoord op een bijwerking weg en zet de klant zijn wijziging terug, dan is er nog iets te bewaren, en komt het logboek weer gelijk',async()=>{
 let valtWeg=false;const p=await pagina({onderweg:async()=>{if(valtWeg)throw new Error('geen verbinding');}});p.vul(BENCH,set('8'));await p.rondAf();
 valtWeg=true;p.vul(BENCH,set('8'),set('7'));await p.rondAf();assert.deepEqual(p.opServer(),[['80 x 8','80 x 7']]);
 p.vul(BENCH);assert.equal(p.heeftWijzigingen(),true,'ook als hij alles weghaalt');
 valtWeg=false;p.vul(BENCH,set('8'));assert.equal(p.heeftWijzigingen(),true);
 await p.rondAf();assert.deepEqual([p.opServer(),p.heeftWijzigingen()],[[['80 x 8']],false]);
});
test('komt een eerdere poging toch nog aan en valt het antwoord op de bijwerking weg, dan gaat ook mee wat de klant daarna weghaalt',async()=>{
 let valtWeg=true;const p=await pagina({onderweg:async rij=>{if(rij.id&&valtWeg)throw new Error('geen verbinding');}});
 p.vul(BENCH,set('8'));p.net.weg=true;await p.rondAf();assert.deepEqual(p.opServer(),[]);
 p.net.weg=false;p.vul(BENCH,set('8'),set('7'));await p.rondAf();assert.deepEqual(p.opServer(),[['80 x 8','80 x 7']]);
 assert.deepEqual(p.afloop,[]);
 valtWeg=false;p.vul(BENCH,set('8'));await p.rondAf();assert.deepEqual([p.opServer(),p.heeftWijzigingen(),p.afloop],[[['80 x 8']],false,['blad: 8']]);
});
for(const [wanneer,zonder] of [['de training was al bewaard',false],['de eerste keer afronden ging zonder verbinding',true]])test(`komt een bijwerking niet aan, dan staat de training weer op het beginscherm, tot ze bewaard is (${wanneer})`,async()=>{
 let kapot=false;const p=await pagina({bewaar:async rij=>{if(rij.id&&kapot)throw new Error('geen verbinding');}});
 p.vul(BENCH,set('8'));p.net.weg=zonder;await p.rondAf();assert.equal(nietBewaard(p.staat()),false);
 p.net.weg=false;kapot=true;p.vul(BENCH,set('8'),set('7'));await p.rondAf();assert.deepEqual([p.opServer(),nietBewaard(p.staat())],[[['80 x 8']],true]);
 kapot=false;await p.rondAf();assert.deepEqual([p.opServer(),nietBewaard(p.staat())],[[['80 x 8','80 x 7']],false]);
});
test('begint de klant elders een nieuwe sessie terwijl deze bewaard wordt, dan krijgt die niet het nummer van deze training',async()=>{
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));
 const klaar=p.rondAf();await rust();p.elders(andereSessie);wacht.los();await klaar;
 assert.deepEqual([p.staat().sessionId,p.staat().completedId,p.opToestel()],['s2',undefined,{[LAT]:['50 x 10']}]);
 await p.rondAf();assert.deepEqual(p.opServer(),[['80 x 8'],['50 x 10']]);
});
test('valt de verbinding weg bij het afronden, dan wacht de training; kwam er intussen een set bij, dan is ze nog bezig',async()=>{
 const stil=await pagina();stil.vul(BENCH,set('8'));stil.net.weg=true;await stil.rondAf();
 assert.match(stil.melding(),/^Geen verbinding\. Je training staat op dit toestel/);assert.equal(nietBewaard(stil.staat()),false);
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));await rust();p.net.weg=true;
 const klaar=p.rondAf();await rust();p.elders(erbij(BENCH,set('7')));await rust();wacht.los();await klaar;
 assert.equal(nietBewaard(p.staat()),true);assert.deepEqual(p.opToestel(),{[BENCH]:['80 x 8','80 x 7']});
});
test('wacht de training op verbinding en komt er nog een set bij, dan belooft de pagina enkel dat ze verstuurd wordt als alle sets wachten',async()=>{
 const p=await pagina();p.net.weg=true;p.vul(BENCH,set('8'));await p.rondAf();await rust();
 for(const anders of [[set('8'),set('7')],[set('8','85')]]){p.vul(BENCH,...anders);await p.rondAf();assert.match(p.melding(),/^Opslaan is niet gelukt\. /);assert.equal(nietBewaard(p.staat()),true);}
 p.vul(BENCH,set('8'));await p.rondAf();assert.match(p.melding(),/^Geen verbinding\. Je training staat op dit toestel/);assert.equal(nietBewaard(p.staat()),false);
});
test('komt er iets bij terwijl het bewaren hangt en valt dan de verbinding weg, dan belooft de pagina niet dat alles verstuurd wordt',async()=>{
 for(const doe of [p=>p.vul(BENCH,set('8'),set('7')),p=>p.vul(BENCH,set('8'),set('7','')),p=>p.vul(BENCH,set('8','85')),p=>p.elders(erbij(BENCH,set('7')),{teken:false})]){
  const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));
  const klaar=p.rondAf();await rust();doe(p);p.net.weg=true;wacht.los();await klaar;
  assert.deepEqual([p.melding(),nietBewaard(p.staat())],['Opslaan is niet gelukt. geen verbinding',true]);
 }
});
test('komt er een set bij terwijl de pagina nog nakijkt of er verbinding is, dan belooft ze niet dat alles verstuurd wordt',async()=>{
 for(const doe of [p=>p.vul(BENCH,set('8'),set('7')),p=>p.elders(erbij(BENCH,set('7')),{teken:false})]){
  const p=await pagina();p.vul(BENCH,set('8'));p.net.weg=true;p.net.proef=()=>doe(p);await p.rondAf();
  assert.deepEqual([p.melding(),nietBewaard(p.staat())],['Opslaan is niet gelukt. geen verbinding',true]);
 }
});
test('zet de klant al iets klaar voor de volgende oefening terwijl het bewaren hangt en valt dan de verbinding weg, dan wordt verstuurd wat af is, en is de training nog bezig',async()=>{
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));const klaar=p.rondAf();await rust();
 p.elders(staat=>{staat.notes={[LAT]:'smalle greep'};staat.gewijzigd=Date.now();});p.net.weg=true;wacht.los();await klaar;
 assert.match(p.melding(),/^Geen verbinding\. Je training staat op dit toestel/);assert.equal(nietBewaard(p.staat()),true);
});
test('begint de klant elders een nieuwe sessie terwijl het bewaren hangt en valt dan de verbinding weg, dan wordt deze training verstuurd, en dat zegt de pagina',async()=>{
 const wacht=uitgesteld(),p=await pagina({bewaar:()=>wacht.belofte});p.vul(BENCH,set('8'));const klaar=p.rondAf();await rust();
 p.elders(andereSessie);p.net.weg=true;wacht.los();await klaar;assert.match(p.melding(),/^Geen verbinding\. Je training staat op dit toestel/);
});
test('wacht er ook nog een andere training op verbinding, dan zegt de pagina van deze toch dat ze verstuurd wordt',async()=>{
 const p=await pagina({wachtrij:{ander:undefined},bewaar:async rij=>{if(rij.request_id==='ander')throw new Error('de server antwoordt niet');}});
 p.net.weg=true;p.vul(BENCH,set('8'));await p.rondAf();assert.match(p.melding(),/^Geen verbinding\. Je training staat op dit toestel/);assert.equal(nietBewaard(p.staat()),false);
});
test('is er wel verbinding maar lukt het bewaren niet, dan zegt de pagina dat, en is de training nog bezig',async()=>{
 const p=await pagina({bewaar:async()=>{throw new Error('De server antwoordt niet.');}});p.vul(BENCH,set('8'));await p.rondAf();
 assert.deepEqual([p.melding(),nietBewaard(p.staat())],['Opslaan is niet gelukt. De server antwoordt niet.',true]);
});
test('beantwoordt de klant een vraag en sluit hij de volgende, dan staat zijn antwoord op het toestel en in het overzicht',()=>metVragen(async({open})=>{
 const p=await pagina();p.vul(BENCH,set('8',''),set('7',''));p.gebeurd.length=0;
 const klaar=p.rondAf();open().antwoord('82,5');open().sluit();await klaar;
 assert.deepEqual([p.opToestel()[BENCH],p.gebeurd,p.server.length],[['82.5 x 8',' x 7'],['overzicht'],0]);
}));
test('komt er elders een set bij die niet af is terwijl de klant een vraag beantwoordt, dan vraagt de pagina ook daarnaar',()=>metVragen(async({open})=>{
 const p=await pagina();p.vul(BENCH,set('8',''));
 const klaar=p.rondAf();p.elders(erbij(LAT,set('10','')));open().antwoord('60');open().antwoord('50');await klaar;
 assert.ok(!open());assert.deepEqual(p.opServer(),[['60 x 8','50 x 10']]);
}));
test('is de training al bewaard, dan staat dat op de knop van de vraag',()=>metVragen(async({open})=>{
 for(const [meer,knop] of [[{},'Bewaren en afronden'],[{completedId:'rij-1'},'Wijzigingen bewaren']]){
  const p=await pagina({op:metSets({[BENCH]:[set('8','')]},meer)}),klaar=p.rondAf();assert.equal(open().knop,knop);
  p.elders(staat=>{staat.completedId='rij-1';});assert.equal(open().knop,'Wijzigingen bewaren','ook als dat elders gebeurt terwijl de vraag openstaat');open().sluit();await klaar;
 }
}));
test('ontbreekt het gewicht bij een oefening met het eigen gewicht, dan zegt de vraag dat 0 mag',()=>metVragen(async({open})=>{
 for(const [lichaamsgewicht,hulp] of [[['ex_001'],true],[[],false]]){
  const p=await pagina({lichaamsgewicht});p.vul(BENCH,set('8',''));const klaar=p.rondAf();assert.equal(/Enkel je eigen gewicht\? Vul 0 in\./.test(open().regel),hulp);open().sluit();await klaar;
 }
}));
const NIEUWER={'elders vulde hij die set in':[staat=>{staat.sets[BENCH][0].kg='70';},{[BENCH]:['70 x 8','85 x 8']}],
 'elders haalde hij die set weg':[staat=>{staat.sets[BENCH].shift();},{[BENCH]:['85 x 8']}],
 'elders rondde hij ze af en begon hij een nieuwe sessie':[staat=>andereSessie(staat),{[LAT]:['50 x 10']}],
 'elders begon hij een nieuwe sessie, met net zo een set':[staat=>{staat.sessionId='s2';staat.sets[BENCH].pop();},{[BENCH]:[' x 8']}]};
for(const [naam,[doe,blijft]] of Object.entries(NIEUWER))for(const teken of [true,false])test(`de vraag van een set die niet meer klopt, gaat dicht en rondt niets af: ${naam} (${teken?'met':'zonder'} teken)`,()=>metVragen(async({open})=>{
 const p=await pagina();p.vul(BENCH,set('8',''),set('8','85'));
 const klaar=p.rondAf();p.elders(doe,{teken});if(!teken)open().antwoord('82');
 assert.ok(!open());await klaar;assert.deepEqual([p.opToestel(),p.server.length],[blijft,0]);
}));

// --- de volgende ochtend --------------------------------------------------------------------------------------------------
for(const hoe of ['beeld','geheugen'])test(`vulde de klant 's avonds elders nog sets in, dan staan die 's ochtends in beeld, onder gisteren (${hoe})`,async()=>{
 const p=await pagina();p.weg();p.elders(erbij(BENCH,set('8')),{teken:false});
 p.net.dag=MORGEN;p.terug(hoe);
 assert.equal(p.adres(),`/app/workout.html?program=p&workout=w&datum=${DAG}`);assert.deepEqual(p.sets(),[['Bench Press','8'],['Lat Pulldown','']]);
});

// Welke oefeningen de pagina kent. De chat (laadBron in mdktje-training.js) kent zonder de vaste lijst de eigen oefeningen van de coach nog.
// Deed de pagina dat niet, dan kreeg een getypte eigen oefening op elk scherm een ander nummer, en vroeg de app telkens opnieuw om te bewaren.
async function bibliotheek(laad){
 const van=BRON.indexOf('async function laadBibliotheek()'),bron=BRON.slice(van,BRON.indexOf('\n}\n',van)+3),eigen=[{id:1,data:{id:'cx_1',name_nl:'Mijn press',spiergroep:'borst'}}];
 return new (async()=>{}).constructor('fetch','laadIndex','laadOefeningExtra','listCustomExercises','voegCatalogusSamen','maakOefenzoeker','teKiezen',`let alleOefeningen=[],bibliotheek=[],videoIndex=null,zoeker=maakOefenzoeker([],null);${bron}await laadBibliotheek();return {alleOefeningen,bibliotheek,zoeker};`)
  (laad,async()=>null,async()=>null,async()=>eigen,voegCatalogusSamen,maakOefenzoeker,lijst=>lijst);
}
const VAST={exercises:[{id:'ex_001',name_nl:'Bench Press',spiergroep:'borst'}]},nummer=({zoeker},id,naam)=>zoeker.vind({exercise_id:id,exercise_name:naam,spiergroep:'borst'}).id;
for(const [wat,laad] of [['de server geeft een fout',async()=>({ok:false,json:async()=>VAST})],['de verbinding valt weg',async()=>{throw new TypeError('Failed to fetch');}],['het bestand komt maar half binnen',async()=>({ok:true,json:async()=>{throw new SyntaxError('half');}})]])
 test(`laadt de oefenlijst niet (${wat}), dan kent de pagina de eigen oefeningen van de coach nog, zoals de chat`,async()=>{
  const p=await bibliotheek(laad);
  assert.deepEqual([nummer(p,'custom:1','Mijn press'),nummer(p,'ex_001','Mijn press'),p.zoeker.vind({exercise_id:'ex_001',exercise_name:'Bench Press'}).zonderLijst],['cx_1','ex_001',true]);
  // Kiezen uit de lijst en de spieren na de training kunnen niet met enkel de eigen oefeningen: die blijven leeg.
  assert.deepEqual([p.alleOefeningen,p.bibliotheek],[[],[]]);
 });
test('laadt de oefenlijst wel, dan kent de pagina de vaste oefeningen en de eigen',async()=>{
 const p=await bibliotheek(async()=>({ok:true,json:async()=>VAST}));
 assert.deepEqual([p.alleOefeningen.map(o=>o.id),p.bibliotheek.map(o=>o.id),nummer(p,'custom:1','Mijn press'),nummer(p,'','Bench Press'),p.zoeker.vind({exercise_id:'ex_001'}).zonderLijst],[['ex_001','cx_1'],['ex_001','cx_1'],'cx_1','ex_001',undefined]);
});
