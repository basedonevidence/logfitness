// Een oefening zoeken in de oefenlijst (assets/features/oefening-zoek.js), voor klant en coach.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zoekOefeningen,zoekScore} from '../assets/features/oefening-zoek.js';
import {filterExercises} from '../assets/features/coach/program-domain.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const O=(name_nl,spiergroep,equipment,over={})=>({id:name_nl,name_nl,name_en:name_nl,spiergroep,equipment,spieren:[],secundair:[],...over});
const klein=[O('Seated Cable Row','rug','cable machine',{spieren:['lats']}),O('Cable Shrugs','rug','cable machine',{spieren:['trapezius']}),O('Dumbbell Shrug','rug','dumbbells'),
 O('Push-up','borst','bodyweight',{art:'push-up'}),O('Archer Push Up','borst','bodyweight',{source:'opengym'}),O('Pushups (Close and Wide Hand Positions)','borst','bodyweight',{source:'free-exercise-db',art:'x'}),
 O('Dumbbell Bench Press','borst','dumbbells'),O('Bench Press (Barbell)','borst','barbell + bench',{name_en:'Barbell Bench Press',art:'bench-press'}),O('Incline Bench Press','borst','barbell'),
 O('Roller Back Stretch','mobiliteit','foam roller',{secundair:['bovenrug'],source:'opengym'}),O('Calves Stretch','mobiliteit','bodyweight',{secundair:['kuiten'],source:'opengym'})];
const namen=(lijst,vraag,opties)=>zoekOefeningen(lijst,vraag,opties).map(o=>o.name_nl);

test('elk woord van de vraag moet passen: in de naam, de spiergroep, de spieren of het materiaal',()=>{
 assert.deepEqual(namen(klein,'cable row'),['Seated Cable Row']);
 assert.deepEqual(namen(klein,'row cable'),['Seated Cable Row'],'de volgorde van de woorden maakt niet uit');
 assert.deepEqual(namen(klein,'dumbbell borst'),['Dumbbell Bench Press']);
 assert.deepEqual(namen(klein,'lats'),['Seated Cable Row'],'op de spier');
 assert.deepEqual(namen(klein,'foam roller'),['Roller Back Stretch'],'op het materiaal');
 assert.deepEqual(namen(klein,'bench xyz'),[]);assert.deepEqual(namen(klein,'   '),klein.map(o=>o.name_nl),'zonder vraag blijft de lijst zoals ze was');
});

test('een woord past vanaf het begin van een woord: rug vindt geen shrug',()=>{
 assert.deepEqual(namen(klein,'rug').sort(),['Cable Shrugs','Dumbbell Shrug','Roller Back Stretch','Seated Cable Row'].sort(),'de groep rug, en de rekoefening voor de bovenrug');
 assert.equal(zoekScore(O('Cable Shrugs','schouders','cable machine'),'rug'),0);
 assert.equal(zoekScore(O('Barbell Curl','armen','barbell'),'bell'),0);
});

test('Nederlandse woorden vinden Engelse namen, en streepjes of spaties maken niet uit',()=>{
 assert.deepEqual(namen(klein,'kabel rug'),['Cable Shrugs','Seated Cable Row'],'bij gelijke stand de kortste naam eerst');
 assert.deepEqual(new Set(namen(klein,'halter borst')),new Set(['Bench Press (Barbell)','Dumbbell Bench Press','Incline Bench Press']),'een halter is een dumbbell of een barbell, in de naam of als materiaal');
 for(const vraag of ['pushup','push-up','push up','opdrukken','PUSH UP'])assert.deepEqual(new Set(namen(klein,vraag)),new Set(['Push-up','Archer Push Up','Pushups (Close and Wide Hand Positions)']),vraag);
 assert.deepEqual(namen(klein,'rekken kuit'),['Calves Stretch']);assert.deepEqual(namen(klein,'stretching'),['Calves Stretch','Roller Back Stretch']);
 // In het Engels vindt de klant ook de Engelse naam van een spiergroep.
 const vertaal=woord=>({borst:'chest'}[woord]||woord);
 assert.equal(namen(klein,'chest dumbbell',{vertaal}).length,1);
});



test('op een spierwoord gaat de oefening voor die spier voor, niet de hulpspier of een toevallig woord in de naam',()=>{
 const A=O('Calf Raise','kuiten','bodyweight',{spieren:['kuiten']}),B=O('Clean','benen','barbell',{spieren:['quadriceps'],secundair:['kuiten']});
 assert.deepEqual(namen([B,A],'kuiten'),['Calf Raise','Clean'],'de hoofdspier voor de hulpspier');
 const C=O('Cable Seated Lats Focused Row','rug','cable machine',{spieren:['lats'],source:'opengym'}),D=O('Pull-up','rug','pull-up bar',{spieren:['lats']});
 assert.deepEqual(namen([C,D],'rug'),['Pull-up','Cable Seated Lats Focused Row'],'"rug" telt niet als het woord lats in een naam');
 assert.deepEqual(namen([C,D],'lats'),['Cable Seated Lats Focused Row','Pull-up'],'wie "lats" typt, vindt het woord wel in de naam');
 const E=O('Zwemmen (Rugslag)','cardio','overig',{cardio:true});
 assert.deepEqual(namen([E,D],'rug'),['Pull-up'],'een spierwoord past in de naam alleen als heel woord: "Rugslag" is geen rugoefening');
 const lijst=JSON.parse(lees('data/exercises.json')).exercises;
 for(const [vraag,groep] of [['rug','rug'],['kuiten','kuiten'],['borst','borst'],['billen','billen']]){
  const top=zoekOefeningen(lijst,vraag).slice(0,10);
  assert.ok(top.every(o=>o.spiergroep===groep||(o.spieren||[]).some(s=>s.includes(vraag)||groep==='rug'&&['lats','bovenrug','onderrug'].includes(s))),`${vraag}: ${top.map(o=>`${o.name_nl} (${o.spiergroep})`).join(', ')}`);
 }
});

test('op een oefennaam staat de basisoefening bovenaan: eigen lijst, minste woorden erbij, het hele woord',()=>{
 const A=O('Squat (Smith Machine)','benen','smith machine'),B=O('Back Squat','benen','barbell'),C=O('Squat Jerk','benen','barbell',{source:'free-exercise-db',art:'x'});
 assert.deepEqual(namen([A,C,B],'squat'),['Back Squat','Squat (Smith Machine)','Squat Jerk'],'de eigen oefening met één woord erbij eerst');
 const D=O('Rowing Boat Yoga Pose','mobiliteit','bodyweight',{source:'opengym',art:'x'}),E=O('Barbell Row','rug','barbell');
 assert.deepEqual(namen([D,E],'rows'),['Barbell Row','Rowing Boat Yoga Pose'],'het hele woord voor het begin van een woord');
 const lijst=JSON.parse(lees('data/exercises.json')).exercises;
 for(const [vraag,eerste] of [['squat','Back Squat'],['squats','Back Squat'],['bench press','Bench Press (Barbell)'],['deadlift','Deadlift'],['lat pulldown','Lat Pulldown'],['push up','Push-up'],['hip thrust','Hip Thrust'],['leg press','Leg Press'],['plank','Plank'],['kniebuigen','Back Squat']])
  assert.equal(zoekOefeningen(lijst,vraag)[0].name_nl,eerste,vraag);
 assert.ok(zoekOefeningen(lijst,'rows').slice(0,10).every(o=>/\brows?\b/i.test(o.name_nl)),'bij rows geen yogahouding in de eerste tien');
 assert.ok(zoekOefeningen(lijst,'squat').slice(0,10).every(o=>!o.source||o.source==='workout-guide'),'bij squat eerst de eigen oefeningen en die van Workout Guide');
});

test('de beste treffer staat bovenaan: de naam die klopt, dan wie ermee begint, en bij gelijke stand een tekening',()=>{
 assert.equal(namen(klein,'push-up')[0],'Push-up');
 assert.deepEqual(namen(klein,'bench press'),['Bench Press (Barbell)','Incline Bench Press','Dumbbell Bench Press'],'wie ermee begint eerst, daarna de kortste naam');
 assert.ok(zoekScore(klein[7],'bench press')>zoekScore(klein[6],'bench press'));
 // Een treffer op de naam gaat voor een treffer op alleen de spiergroep.
 assert.deepEqual(namen([O('Leg Press','benen','machine'),O('Borst Press Machine','borst','machine')],'borst'),['Borst Press Machine']);
 assert.deepEqual(namen([O('Chest Fly','borst','machine'),O('Borst Opener','mobiliteit','bodyweight')],'borst'),['Borst Opener','Chest Fly']);
});

test('de bouwers van coach en klant zoeken met dezelfde functie, binnen hun filters',()=>{
 assert.deepEqual(filterExercises(klein,{query:'press',equipment:'dumbbells'}).map(o=>o.name_nl),['Dumbbell Bench Press']);
 assert.deepEqual(filterExercises(klein,{muscle:'mobiliteit'}).map(o=>o.name_nl),['Roller Back Stretch','Calves Stretch']);
 assert.equal(filterExercises(klein,{query:'kabel',muscle:'rug'}).length,2);
 assert.equal(filterExercises([...klein,{...klein[0],id:'eigen',custom:true}],{customOnly:true}).length,1);
 const domein=lees('assets/features/coach/program-domain.js'),workout=lees('app/workout.html'),kompas=lees('assets/features/client/kompas.js');
 assert.match(domein,/import \{zoekOefeningen\} from '\.\.\/oefening-zoek\.js';/);
 assert.ok(workout.includes("import { zoekOefeningen } from '/assets/features/oefening-zoek.js';"));
 assert.ok(workout.includes("anderen.filter((e) => e.spiergroep === huidig.spiergroep)"),'zonder zoekvraag eerst dezelfde spiergroep');
 assert.ok(kompas.includes('filterExercises(catalog,{query,muscle,equipment,vertaal:engels?t:null})'));
});

