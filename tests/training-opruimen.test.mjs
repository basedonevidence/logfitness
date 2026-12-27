import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOutbox} from '../assets/services/outbox.js';
import {dagTerug} from '../assets/services/training-rekenen.js';
import {leesTrainingStaat,volgSchema,voegExtraToe,raakAan,trainingSleutel} from '../assets/features/client/training-staat.js';
import {oefeningenInTraining,trainingRij} from '../assets/features/client/mdktje-actie.js';
import {maakOefenzoeker} from '../assets/features/client/oefening-op-naam.js';
import {setsVingerafdruk} from '../assets/features/client/training-helpers.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import {ruimTrainingenOp} from '../assets/features/client/training-opruimen.js';

// Van elke training bleef de invoer op het toestel staan, en in de wachtrij twee keer de bewaarde rij (27/12/2026). Na
// enkele honderden trainingen was de opslag van de browser vol, en dan kon de klant geen training meer bewaren.
const KLANT='11111111-1111-4111-8111-111111111111',ANDER='22222222-2222-4222-8222-222222222222',PROGRAMMA='33333333-3333-4333-8333-333333333333';
const catalogus=[
 {id:'ex_001',name_nl:'Bench Press (Barbell)'},{id:'ex_002',name_nl:'Lat Pulldown (Cable)'},{id:'ex_003',name_nl:'Leg Press (Machine)'},
 {id:'ex_004',name_nl:'Incline Press (Dumbbell)'},{id:'ex_005',name_nl:'Romanian Deadlift (Barbell)'},{id:'ex_006',name_nl:'Seated Row (Cable)'},
 {id:'ex_c01',name_nl:'Lopen',cardio:true},
];
const zoeker=maakOefenzoeker(catalogus,null),opzoek=(id,slot)=>zoeker.vind(slot);
const slot=id=>({exercise_id:id,exercise_name:catalogus.find(o=>o.id===id).name_nl,sets:3,reps_target:'8'});
const SCHEMA={workout_id:'w1',workout_name:'Full body',exercises:['ex_001','ex_002','ex_003','ex_004','ex_005','ex_006'].map(slot)};
const DAG='2027-01-04';

// Een browser geeft een app 5 MB. Hier telt elk teken van een sleutel en van wat eronder staat.
function browser(ruimte=5*1024*1024){
 const data={};let vol=0;
 return Object.defineProperties(data,{
  getItem:{value:k=>data[k]??null},
  setItem:{value:(k,v)=>{const straks=vol+v.length+(k in data?-data[k].length:k.length);if(straks>ruimte)throw new Error('vol');vol=straks;data[k]=v;}},
  removeItem:{value:k=>{if(k in data)vol-=k.length+data[k].length;delete data[k];}},
  gebruikt:{get:()=>vol},
 });
}
// De trainingspagina, met haar eigen functies: openen, invullen, afronden. `lijn.weg`: geen verbinding.
function toestel(opslag=browser()){
 const server=new Map(),lijn={weg:false},wachtrij=createOutbox({storage:opslag,saveRecord:async(tabel,rij)=>{
  if(lijn.weg)throw new Error('geen verbinding');
  const id=`rij-${server.size+1}`;server.set(id,structuredClone({id,...rij}));return structuredClone(server.get(id));
 }});
 const sleutel=(dag,wie=KLANT)=>trainingSleutel(wie,PROGRAMMA,'w1',dag),bewaar=(t,wie)=>opslag.setItem(sleutel(t.dag,wie),JSON.stringify(t.staat));
 return {opslag,server,lijn,wachtrij,sleutel,bewaar,
  open(vandaag,{historie=[...server.values()],wie=KLANT}={}){ruimTrainingenOp({opslag,wachtrij,gebruiker:wie,historie,opzoek,vandaag});},
  begin(dag,schema=SCHEMA){
   const staat=leesTrainingStaat(null);staat.sessionId=crypto.randomUUID();
   return {dag,staat,workout:volgSchema(schema,staat,opzoek),rijen(){return oefeningenInTraining(this.workout,staat,opzoek);}};
  },
  async rondAf(t){
   const rij=trainingRij({gebruiker:KLANT,datum:t.dag,programId:PROGRAMMA,workout:t.workout,staat:t.staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet});
   try{const bewaard=await wachtrij.submit('workout_logs',rij,`workout-${t.dag}-${PROGRAMMA}-w1-${t.staat.sessionId}`);Object.assign(t.staat,{completedId:bewaard.id,opgeslagen:setsVingerafdruk(bewaard.data.sets)});}
   catch(error){if(!lijn.weg)throw error;t.staat.afgerond=Date.now()+1;}
   bewaar(t);return t;
  },
 };
}
const vul=(t,i,...sets)=>{t.staat.sets[t.rijen()[i].sleutel]=sets.map(set=>({reps:'',kg:'',rpe:'',done:false,...set}));raakAan(t.staat);return t;};
const alles=t=>{t.rijen().forEach((_,i)=>vul(t,i,{reps:'8',kg:'82,5',rpe:'8'},{reps:'8',kg:'82,5',rpe:'9'},{reps:'7',kg:'82,5'}));return t;};
const sleutels=opslag=>Object.keys(opslag).sort();

test('vijf jaar lang vier keer per week trainen: de opslag raakt nooit vol, en alles staat op de server',async()=>{
 const t=toestel();
 for(let i=0;i<1040;i++){
  const dag=dagTerug(DAG,-Math.floor(i*7/4));
  t.open(dag);
  await assert.doesNotReject(t.rondAf(alles(t.begin(dag))),`de opslag is vol na ${i} trainingen`);
 }
 assert.equal(t.server.size,1040);
 assert.ok(t.opslag.gebruikt<250_000,`${t.opslag.gebruikt} tekens`);
});

test('pas na vier weken: tot dan leest de trainingspagina er nog uit dat een training bewaard is',async()=>{
 const t=toestel();await t.rondAf(alles(t.begin(DAG)));
 const erna=sleutels(t.opslag);assert.equal(erna.length,2,'de invoer en het bewijs');
 t.open(dagTerug(DAG,-28));assert.deepEqual(sleutels(t.opslag),erna);
 t.open(dagTerug(DAG,-29));assert.deepEqual(sleutels(t.opslag),[]);
});

test('elke soort oefening: op naam getypt, gewisseld, zelf toegevoegd, cardio, met een notitie',async()=>{
 const t=toestel(),training=t.begin(DAG,{...SCHEMA,exercises:[{exercise_name:'bench press (barbell)',sets:3},slot('ex_002'),slot('ex_c01'),{exercise_id:'eigen',exercise_name:'Oefening van de coach',sets:2},slot('ex_003')]});
 training.staat.swaps[1]={exercise:catalogus[5],original_id:'ex_002',original_name:'Lat Pulldown (Cable)'};
 voegExtraToe(training.staat,catalogus[4],'extra-1');
 vul(training,0,{reps:'8',kg:'80'});vul(training,1,{reps:'10',kg:'55'});vul(training,2,{min:'20',km:'3,5'});vul(training,3,{reps:'12',kg:'0'});vul(training,5,{},{reps:'6',kg:'90'});
 training.staat.notes[training.rijen()[1].sleutel]='  toestel 4 ';
 await t.rondAf(training);
 assert.deepEqual([...t.server.values()][0].data.sets.map(s=>[s.exercise_id,s.set_num,s.notes]),[['ex_001',1,''],['ex_006',1,'[Gewisseld van: Lat Pulldown (Cable)] toestel 4'],['ex_c01',1,''],['eigen',1,''],['ex_005',2,'[Extra oefening]']]);
 t.open('2027-03-01');
 assert.deepEqual(sleutels(t.opslag),[]);
});

test('zonder verbinding afgerond: ze blijft tot ze vertrokken is, en gaat dan na vier weken ook weg',async()=>{
 const t=toestel();t.lijn.weg=true;await t.rondAf(alles(t.begin(DAG)));
 const wacht={...t.opslag};
 t.open('2028-01-04');assert.deepEqual({...t.opslag},wacht,'een jaar later wacht ze nog altijd');
 t.lijn.weg=false;await t.wachtrij.retry(KLANT,t.wachtrij.pending(KLANT)[0].key);
 t.open('2028-01-04');assert.deepEqual(sleutels(t.opslag),[]);assert.equal(t.server.size,1);
});

// Wat niet zeker bij de server staat, blijft op het toestel. Telkens een jaar later nagekeken.
const naBewaren=wijzig=>async t=>{const training=await t.rondAf(alles(t.begin(DAG)));wijzig(training.staat,training.rijen().map(r=>r.sleutel));t.bewaar(training);};
for(const [wat,doe] of Object.entries({
 'een training die nooit afgerond is':async t=>t.bewaar(vul(t.begin(DAG),0,{reps:'8',kg:'80'})),
 'een gewicht dat na het bewaren nog veranderde':naBewaren((staat,[eerste])=>{staat.sets[eerste][0].kg='85';}),
 'een set die er na het bewaren bijkwam':naBewaren((staat,[eerste])=>{staat.sets[eerste].push({reps:'6',kg:'80',rpe:''});}),
 'een set die na het bewaren wegging':naBewaren((staat,[eerste])=>{staat.sets[eerste].pop();}),
 'een set waar nog iets ontbreekt':naBewaren((staat,[eerste])=>{staat.sets[eerste].push({reps:'6',kg:'',rpe:''});}),
 'een bewaarde set waar het gewicht uit is':naBewaren((staat,[eerste])=>{staat.sets[eerste][0].kg='';}),
 'dezelfde sets bij een andere oefening':naBewaren((staat,[eerste,tweede])=>{staat.sets[eerste][0].kg='60';staat.sets[tweede][1].kg='60';}),
 'een notitie van na het bewaren':naBewaren((staat,[eerste])=>{staat.notes[eerste]='schouder deed pijn';}),
}))test(`blijft staan: ${wat}`,async()=>{
 const t=toestel();await doe(t);const voor=t.opslag[t.sleutel(DAG)];
 t.open('2028-01-04');
 assert.ok(voor);assert.equal(t.opslag[t.sleutel(DAG)],voor);
});

test('blijft staan: een notitie bij een oefening die niet gedaan is, want die gaat niet mee naar de server',async()=>{
 const t=toestel(),training=vul(t.begin(DAG),0,{reps:'8',kg:'80'});training.staat.notes[training.rijen()[2].sleutel]='overgeslagen, knie';
 await t.rondAf(training);assert.doesNotMatch(JSON.stringify([...t.server.values()]),/knie/);
 t.open('2028-01-04');assert.match(t.opslag[t.sleutel(DAG)],/knie/);
});
test('blijft staan: zo\'n notitie ook als er bij een andere oefening hetzelfde staat',async()=>{
 for(const notitie of ['te zwaar','zwaar']){
  const t=toestel(),training=vul(t.begin(DAG),0,{reps:'8',kg:'80'}),[eerste,,derde]=training.rijen();
  Object.assign(training.staat.notes,{[eerste.sleutel]:'te zwaar',[derde.sleutel]:notitie});await t.rondAf(training);
  t.open('2028-01-04');assert.equal(JSON.parse(t.opslag[t.sleutel(DAG)]??'{}').notes?.[derde.sleutel],notitie);
 }
});
test('een notitie die de klant weer leegmaakte, houdt een training niet op het toestel',async()=>{
 const t=toestel(),training=vul(t.begin(DAG),0,{reps:'8',kg:'80'});training.staat.notes[training.rijen()[2].sleutel]=' ';await t.rondAf(training);
 t.open('2028-01-04');assert.equal(t.opslag[t.sleutel(DAG)],undefined);
});

// Trainingen van voor de app bijhield welke oefening waar staat (plaatsen): daar zegt enkel de sleutel nog bij welke oefening
// een set hoort, en bij een getypte oefening zelfs die niet.
async function vanVroeger(exercises,los={}){
 const t=toestel(),training=vul(t.begin(DAG,{...SCHEMA,exercises}),0,{reps:'8',kg:'80'});await t.rondAf(training);
 delete training.staat.plaatsen;training.staat.sets={...los,...training.staat.sets};t.bewaar(training);
 const voor=t.opslag[t.sleutel(DAG)];t.open('2028-01-04');
 return {voor,na:t.opslag[t.sleutel(DAG)],sleutels:training.rijen().map(r=>r.sleutel)};
}
test('een training van voor deze versie gaat weg als alles op de server staat',async()=>{
 assert.equal((await vanVroeger([slot('ex_001'),slot('ex_002')])).na,undefined);
 assert.equal((await vanVroeger([slot('ex_001'),{exercise_name:'Eigen oefening'}])).na,undefined,'met een getypte oefening die niet gedaan is');
});
for(const [wat,exercises,sleutel] of [
 ['een getypte oefening',[slot('ex_001'),{exercise_name:'Eigen oefening'}],'1_undefined'],
 ['een getypte oefening met een leeg nummer',[slot('ex_001'),{exercise_id:'',exercise_name:'Eigen oefening'}],'1_'],
 ['een oefening die de coach verving',[slot('ex_001')],'0_ex_002'],
 ['dezelfde oefening op een tweede plaats',[slot('ex_001'),slot('ex_001')],'1_ex_001'],
])test(`blijft staan, ook van voor deze versie: een set die niet bewaard is, van ${wat}`,async()=>{
 const {voor,na,sleutels}=await vanVroeger(exercises,{[sleutel]:[{reps:'12',kg:'40',rpe:''}]});
 if(exercises[1])assert.equal(sleutels[1],sleutel,'de sleutel is die van de app');
 assert.equal(na,voor);
});

test('blijft een training staan, dan ook het bewijs dat ze bewaard is: anders komt er bij heropenen een tweede bij',async()=>{
 const t=toestel();t.lijn.weg=true;const training=await t.rondAf(alles(t.begin(DAG)));
 training.staat.sets[training.rijen()[0].sleutel].push({reps:'6',kg:'80',rpe:''});t.bewaar(training);
 t.lijn.weg=false;const [{key}]=t.wachtrij.pending(KLANT);await t.wachtrij.retry(KLANT,key);
 t.open('2028-01-04');
 assert.deepEqual(sleutels(t.opslag),[key,t.sleutel(DAG)].sort());
});

test('geeft de server de training niet terug, dan blijft alles staan',async()=>{
 const t=toestel();await t.rondAf(alles(t.begin(DAG)));const voor={...t.opslag};
 t.open('2028-01-04',{historie:[]});
 assert.deepEqual({...t.opslag},voor);
});

test('van een ander blijft hij af, en van alles wat hij niet kent',async()=>{
 const t=toestel(),training=await t.rondAf(alles(t.begin(DAG)));
 const rest={[t.sleutel(DAG,ANDER)]:JSON.stringify(training.staat),[t.sleutel(DAG,`coach-${KLANT}`)]:JSON.stringify(training.staat),[`mdk2-pending-${KLANT}-stuk`]:'{',[`mdk2-wo-${KLANT}-rommel`]:'{',[`mdk2-daglog-concept-${KLANT}`]:'{}',iets:'anders'};
 for(const [k,v] of Object.entries(rest))t.opslag.setItem(k,v);
 t.open('2028-01-04');assert.deepEqual({...t.opslag},rest);
 // Een coach die in de chat voor zijn klant logt, heeft enkel de invoer op zijn toestel. Die staat onder een eigen naam.
 t.open('2028-01-04',{wie:`coach-${KLANT}`});assert.equal(t.sleutel(DAG,`coach-${KLANT}`) in t.opslag,false);assert.equal(t.sleutel(DAG,ANDER) in t.opslag,true);
});

test('de trainingspagina en de chat ruimen op zodra de historiek van de server er is',()=>{
 const lees=naam=>readFileSync(new URL(`../assets/features/client/${naam}`,import.meta.url),'utf8');
 assert.match(lees('pagina-workout.js'),/ {4}render\(\);\n(?: {4}[^\n]*\n)+ {4}try \{ ruimTrainingenOp\(\{ opslag: localStorage, wachtrij: outbox, gebruiker: sessie\.user\.id, historie, opzoek \}\); \} catch \{/);
 assert.match(lees('mdktje-training.js'),/for\(const wie of \[gebruiker,`coach-\$\{gebruiker\}`\]\)try\{ruimTrainingenOp\(\{opslag:opslag\(\),wachtrij:outbox,gebruiker:wie,historie,opzoek:\(id,slot\)=>zoeker\.vind\(slot\)\}\);\}catch\{/);
});
