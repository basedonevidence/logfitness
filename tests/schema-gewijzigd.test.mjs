import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leesTrainingStaat,volgSchema,voegExtraToe,raakAan} from '../assets/features/client/training-staat.js';
import {oefeningenInTraining,trainingRij} from '../assets/features/client/mdktje-actie.js';
import {openTraining} from '../assets/features/client/open-training-model.js';
import {maakOefenzoeker} from '../assets/features/client/oefening-op-naam.js';
import {setsVingerafdruk,zelfdeVingerafdruk} from '../assets/features/client/training-helpers.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';

// De coach wijzigt een schema terwijl een klant ermee aan het trainen is (27/12/2026). De sets op het toestel hangen aan
// hun plaats: schoof een oefening op, dan vond het scherm ze niet terug en bewaarde het de training zonder die sets.
const catalogus=[
 {id:'ex_001',name_nl:'Bench Press'},{id:'ex_002',name_nl:'Lat Pulldown'},{id:'ex_003',name_nl:'Leg Press'},
 {id:'ex_004',name_nl:'Dumbbell Press'},{id:'ex_c01',name_nl:'Lopen',cardio:true},
];
const zoeker=maakOefenzoeker(catalogus,{namen:{bankdrukken:'ex_001'}}),opzoek=(id,slot)=>zoeker.vind(slot);
const slot=(id,naam=catalogus.find(o=>o.id===id)?.name_nl,sets=3)=>({exercise_id:id,exercise_name:naam,sets,reps_target:'8',weight_target_kg:60});
const training=(...oefeningen)=>({workout_id:'w1',workout_name:'Upper A',exercises:oefeningen});
const BENCH=slot('ex_001'),LAT=slot('ex_002'),LEG=slot('ex_003'),PRESS=slot('ex_004');

// Wat de pagina doet: de toestand van het toestel lezen en naast het schema leggen.
const open=(schema,ruw=null)=>{const staat=leesTrainingStaat(ruw),workout=volgSchema(schema,staat,opzoek);return {staat,workout,rijen:()=>oefeningenInTraining(workout,staat,opzoek)};};
const herlaad=(schema,{staat})=>open(schema,JSON.stringify(staat));
const vul=(t,i,...sets)=>{t.staat.sets[t.rijen()[i].sleutel]=sets.map(([reps,kg])=>({reps,kg,rpe:'',done:false}));raakAan(t.staat);};
const LEEG=['',''];
const gelogd=({staat,workout})=>trainingRij({gebruiker:'u1',datum:'2026-12-27',programId:'p1',workout,staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet}).data.sets;
const kort=t=>gelogd(t).map(s=>`${s.exercise_name} ${s.set_num}: ${s.weight_kg} x ${s.reps}`);
const namen=t=>t.rijen().map(r=>r.oefening.name_nl);

test('komt er een oefening voor, dan blijven de sets bij hun oefening',()=>{
 const voor=open(training(BENCH,LAT));
 vul(voor,0,['8','80'],['7','80'],LEEG);vul(voor,1,['10','50']);
 const na=herlaad(training(LEG,BENCH,LAT),voor);
 assert.deepEqual(kort(na),['Bench Press 1: 80 x 8','Bench Press 2: 80 x 7','Lat Pulldown 1: 50 x 10']);
 assert.deepEqual(na.rijen()[0].sets,[],'de nieuwe oefening is nog leeg');
 // Ook als de klant de pagina daarna nog eens opent, of als de coach alles terugzet.
 assert.deepEqual(kort(herlaad(training(LEG,BENCH,LAT),na)),kort(na));
 assert.deepEqual(kort(herlaad(training(BENCH,LAT),na)),kort(voor));
});

test('wisselen twee oefeningen van plaats, dan wisselen hun sets mee',()=>{
 const voor=open(training(BENCH,LAT));
 vul(voor,0,['8','80']);vul(voor,1,['10','50']);
 const na=herlaad(training(LAT,BENCH),voor);
 assert.deepEqual(kort(na),['Lat Pulldown 1: 50 x 10','Bench Press 1: 80 x 8']);
});

test('de notitie en een wissel van de klant verhuizen mee',()=>{
 const voor=open(training(BENCH,LAT));
 voor.staat.swaps[0]={exercise:catalogus[3],original_id:'ex_001',original_name:'Bench Press'};
 vul(voor,0,['9','30']);voor.staat.notes[voor.rijen()[0].sleutel]='bank was bezet';
 voor.staat.notes[voor.rijen()[1].sleutel]='brede greep';
 const na=herlaad(training(LAT,LEG,BENCH),voor);
 assert.deepEqual(na.rijen().map(r=>[r.oefening.name_nl,r.wissel?.original_name??null]),[['Lat Pulldown',null],['Leg Press',null],['Dumbbell Press','Bench Press']]);
 assert.deepEqual(gelogd(na),gelogd(voor));
 assert.equal(gelogd(na)[0].notes,'[Gewisseld van: Bench Press] bank was bezet');
 assert.equal(na.staat.notes[na.rijen()[0].sleutel],'brede greep');
});

test('verdwijnt een oefening uit het schema, dan blijft staan wat de klant deed',()=>{
 const voor=open(training(BENCH,LAT,LEG));
 vul(voor,0,['8','80'],LEEG,['6','80'],LEEG);vul(voor,1,LEEG,LEEG,LEEG);vul(voor,2,['10','120']);
 const na=herlaad(training(PRESS,LEG),voor);
 assert.deepEqual(namen(na),['Dumbbell Press','Leg Press','Bench Press'],'wat gedaan is, staat onderaan; wat leeg was, is weg');
 assert.deepEqual(kort(na),['Leg Press 1: 120 x 10','Bench Press 1: 80 x 8','Bench Press 3: 80 x 6']);
 assert.deepEqual(gelogd(na).map(s=>[s.exercise_id,s.notes]),[['ex_003',''],['ex_001',''],['ex_001','']],'de klant voegde ze niet zelf toe: geen markering');
 // De lege sets op het einde vragen niets meer: de coach haalde de oefening weg.
 assert.equal(na.rijen()[2].sets.length,3);assert.equal(na.rijen()[2].slot.sets,3);
 // Ze blijft staan bij een volgende keer openen, en gaat terug naar haar plaats als de coach ze terugzet.
 assert.deepEqual(kort(herlaad(training(PRESS,LEG),na)),kort(na));
 const terug=herlaad(training(PRESS,BENCH,LEG),na);
 assert.deepEqual(namen(terug),['Dumbbell Press','Bench Press','Leg Press']);
 assert.deepEqual(kort(terug),['Bench Press 1: 80 x 8','Bench Press 3: 80 x 6','Leg Press 1: 120 x 10']);
});

test('ook cardio die uit het schema verdwijnt, blijft in de training',()=>{
 const voor=open(training(slot('ex_c01',undefined,1),BENCH));
 voor.staat.sets[voor.rijen()[0].sleutel]=[{min:'20',km:'3',rpe:''}];
 const na=herlaad(training(BENCH),voor);
 assert.deepEqual(gelogd(na).map(s=>[s.exercise_id,s.duration_min,s.distance_km]),[['ex_c01',20,3]]);
});

test('staat dezelfde oefening er twee keer in, dan houdt elke haar eigen sets',()=>{
 const voor=open(training(BENCH,LAT,BENCH));
 vul(voor,0,['5','90']);vul(voor,2,['12','60']);
 const na=herlaad(training(LEG,BENCH,LAT,BENCH),voor);
 assert.deepEqual(na.rijen().map(r=>r.sets.map(s=>s.kg)),[[],['90'],[],['60']]);
});

test('een oefening waarvan de coach enkel de naam typte, wordt aan die naam herkend',()=>{
 // Allebei zonder id: zonder de naam kwamen de sets van de ene bij de andere terecht.
 for(const id of ['',undefined,null]){
  const row=slot(id,'Chest supported row'),hip=slot(id,'Hip Thrust'),voor=open(training(row,hip));
  vul(voor,0,['10','40']);vul(voor,1,['8','100']);
  assert.deepEqual(kort(herlaad(training(hip,row),voor)),['Hip Thrust 1: 100 x 8','Chest supported row 1: 40 x 10']);
  assert.deepEqual(kort(herlaad(training(hip,LEG,row),voor)),['Hip Thrust 1: 100 x 8','Chest supported row 1: 40 x 10']);
 }
});

test('kiest de coach de getypte oefening nu uit de lijst, dan zijn het dezelfde sets',()=>{
 const voor=open(training(slot('','Bankdrukken'),LAT));
 vul(voor,0,['8','80']);
 assert.deepEqual(kort(voor),['Bench Press 1: 80 x 8']);
 const na=herlaad(training(LAT,BENCH),voor);
 assert.deepEqual(namen(na),['Lat Pulldown','Bench Press']);assert.deepEqual(kort(na),kort(voor));
});

test('zet de coach in het schema waar de klant al naar wisselde, dan staan zijn sets daar',()=>{
 const voor=open(training(BENCH,LAT));
 voor.staat.swaps[0]={exercise:catalogus[3],original_id:'ex_001',original_name:'Bench Press'};vul(voor,0,['9','30']);
 const na=herlaad(training(LAT,PRESS),voor);
 assert.deepEqual(na.rijen().map(r=>[r.oefening.name_nl,r.sets.length]),[['Lat Pulldown',0],['Dumbbell Press',1]]);
 // Het blijft een wissel, want dat was het toen hij ze deed: een training die al bewaard is, lijkt anders gewijzigd.
 assert.deepEqual(gelogd(na),gelogd(voor));
});

test('een training die al bezig was voor de app de plaatsen bijhield',()=>{
 const oud=JSON.stringify({sessionId:'s',swaps:{1:{exercise:catalogus[3],original_id:'ex_002',original_name:'Lat Pulldown'}},notes:{},
  sets:{'0_ex_001':[{reps:'8',kg:'80'}],'1_ex_004':[{reps:'9',kg:'30'}]}});
 assert.deepEqual(kort(open(training(BENCH,LAT),oud)),['Bench Press 1: 80 x 8','Dumbbell Press 1: 30 x 9'],'niets gewijzigd');
 assert.deepEqual(kort(open(training(LEG,BENCH,LAT),oud)),['Bench Press 1: 80 x 8','Dumbbell Press 1: 30 x 9']);
 assert.deepEqual(kort(open(training(LAT),oud)),['Dumbbell Press 1: 30 x 9','Bench Press 1: 80 x 8']);
 // Vulde de klant de oefening op haar nieuwe plaats al opnieuw in, dan telt ze geen twee keer.
 const dubbel=JSON.stringify({sets:{'0_ex_001':[{reps:'8',kg:'80'}],'1_ex_001':[{reps:'8',kg:'80'}]}});
 assert.deepEqual(kort(open(training(LEG,BENCH),dubbel)),['Bench Press 1: 80 x 8']);
});

test('ook als de klant toen wisselde naar een oefening die al in het schema stond, houden beide hun sets',()=>{
 const oud=JSON.stringify({swaps:{1:{exercise:catalogus[0],original_id:'ex_002',original_name:'Lat Pulldown'}},
  sets:{'0_ex_001':[{reps:'8',kg:'80'}],'1_ex_001':[{reps:'12',kg:'60'}]}});
 const na=open(training(LAT,BENCH),oud);
 assert.deepEqual(gelogd(na).map(s=>[s.exercise_name,s.weight_kg,s.original_exercise_name]),[['Bench Press',60,'Lat Pulldown'],['Bench Press',80,'']]);
});

test('is er niets gewijzigd, dan verandert er niets, en wat de klant toevoegde blijft altijd staan',()=>{
 const voor=open(training(BENCH,slot('',''),LAT));
 vul(voor,0,['8','80']);vul(voor,1,['5','5']);
 const extra=voegExtraToe(voor.staat,catalogus[2],'a1');voor.staat.sets[`x-${extra.id}_ex_003`]=[{reps:'15',kg:'20'}];
 const kopie=structuredClone(voor.staat),zelfde=herlaad(training(BENCH,slot('',''),LAT),voor);
 assert.deepEqual(zelfde.staat,kopie);
 const na=herlaad(training(LAT,BENCH),voor);
 assert.deepEqual(kort(na).slice(0,1),['Bench Press 1: 80 x 8']);assert.equal(kort(na).at(-1),'Leg Press 1: 20 x 15');
 assert.equal(na.staat.gewijzigd,voor.staat.gewijzigd,'de klant wijzigde niets: het tijdstip blijft');
});

test('het beginscherm telt dezelfde sets, en raakt de toestand op het toestel niet aan',()=>{
 const voor=open(training(BENCH,LAT));vul(voor,0,['8','80'],['8','80'],LEEG);
 const concepten=[{plaats:'p1-w1',datum:'2026-12-27',staat:voor.staat}],nu=voor.staat.gewijzigd+1000,kopie=structuredClone(voor.staat);
 const tegel=schema=>{const {gedaan,totaal}=openTraining({concepten,programmas:[{program_id:'p1',workouts:[schema]}],nu});return [gedaan,totaal];};
 assert.deepEqual(tegel(training(BENCH,LAT)),[2,6]);
 assert.deepEqual(tegel(training(LEG,BENCH,LAT)),[2,9]);
 assert.deepEqual(tegel(training(LAT)),[2,5],'drie van het schema, en de twee die gedaan zijn');
 assert.deepEqual(voor.staat,kopie);
});

// De knop "Wijzigingen bewaren" schrijft over de bewaarde training heen. Voor deze oplossing kwam die knop er
// zodra een gedane oefening opschoof of uit het schema ging, met minder sets dan er bewaard waren.
test('een bewaarde training die enkel verschoven is, is niet gewijzigd',()=>{
 const voor=open(training(BENCH,LAT,LEG));
 vul(voor,0,['8','80'],['7','80']);vul(voor,1,['10','50']);vul(voor,2,['10','120']);
 const bewaard=setsVingerafdruk(gelogd(voor));
 for(const schema of [training(LAT,BENCH,LEG),training(PRESS,BENCH,LAT,LEG),training(LEG,LAT)])assert.equal(zelfdeVingerafdruk(setsVingerafdruk(gelogd(herlaad(schema,voor))),bewaard),true);
 const na=herlaad(training(LAT,BENCH,LEG),voor);
 na.staat.sets[na.rijen()[1].sleutel][0].kg='82.5';
 assert.equal(zelfdeVingerafdruk(setsVingerafdruk(gelogd(na)),bewaard),false,'een ander gewicht is wel een wijziging');
 na.staat.sets[na.rijen()[1].sleutel].splice(0,1);
 assert.equal(zelfdeVingerafdruk(setsVingerafdruk(gelogd(na)),bewaard),false,'een set minder ook');
});

test('de trainingspagina en de chat leggen de training naast het schema voor ze iets tonen',()=>{
 const lees=naam=>readFileSync(new URL(`../assets/features/client/${naam}`,import.meta.url),'utf8');
 const pagina=lees('pagina-workout.js'),chat=lees('mdktje-training.js');
 const leg=/const volg = \(\) => \{ workout = volgSchema\(schema, state, opzoek\); bewaarState\(\); \};/;
 assert.match(pagina,leg);
 assert.match(pagina,/schema = \(programma\.workouts \|\| \[\]\)\.find\(\(w\) => w\.workout_id === workoutId\);\n\s+if \(!schema\) throw[^\n]+\n\s+volg\(\);\n\s+render\(\);/);
 // Een nieuwe sessie begint met het schema van nu, zonder wat er in de vorige onderaan bleef staan.
 assert.match(pagina,/sessionId: crypto\.randomUUID\(\) \};\n\s+volg\(\); toonMelding\(''\); render\(\);/);
 assert.match(pagina,/!zelfdeVingerafdruk\(nu, oud\)/);
 assert.match(chat,/const workout=volgSchema\(gekozen\.workout,staat,opzoek\);/);
});
