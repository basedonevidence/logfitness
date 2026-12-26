// Cardio (lopen, fietsen, roeien ...): een set met minuten en kilometers in plaats van herhalingen en kilo's.
// Hier staat wat zo'n set is, hoe ze gecontroleerd en getoond wordt, en dat elk scherm dat sets leest er juist
// mee omgaat: geen record, geen spier, geen getild gewicht, wel een set en een training.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateCardioSet,validateWorkoutSet} from '../assets/features/client/workout-validation.js';
import {trainingRij,leesTrainingStaat} from '../assets/features/client/mdktje-actie.js';
import {isCardioSet,cardioTekst,cardioDoel,doelMinuten,previousPerformance,exerciseHistory,heaviestSet} from '../assets/features/client/training-helpers.js';
import {sessiesPerOefening,oefenOverzicht} from '../assets/features/client/records-model.js';
import {spierSets} from '../assets/features/client/spieren-model.js';
import {maandCijfers,kaartGegevens} from '../assets/features/client/deelkaart-model.js';
import {sessionShape,topSet} from '../assets/features/client/data-panel-model.js';
import {kompasChatFacts,kompasSectionFacts,sessionShort} from '../lib/server/kompas-facts.mjs';
import {prescribeExercise,validateProgramDraft,newProgram,newWorkout} from '../assets/features/coach/program-domain.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const oefeningen=JSON.parse(lees('data/exercises.json')).exercises;
const LOPEN={exercise_id:'ex_338',exercise_name:'Lopen'},SQUAT={exercise_id:'ex_025',exercise_name:'Back Squat'};
const cardio=(minuten,km=null,rest={})=>({...LOPEN,set_num:1,duration_min:minuten,distance_km:km,rpe:null,notes:'',...rest});
const kracht=(reps,kg,rest={})=>({...SQUAT,set_num:1,reps,weight_kg:kg,rpe:null,notes:'',...rest});
const rij=(datum,sets,id=datum)=>({id,log_date:datum,data:{datum,workout_name:'Dag 1',sets}});

test('een cardio-set: minuten verplicht, kilometers mogen leeg blijven, een komma mag',()=>{
 assert.deepEqual(validateCardioSet({min:'25',km:'4,2',rpe:''}),{duration_min:25,distance_km:4.2,rpe:null});
 assert.deepEqual(validateCardioSet({min:'12.5',km:'',rpe:'7'}),{duration_min:12.5,distance_km:null,rpe:7});
 assert.deepEqual(validateCardioSet({min:'0,5'}),{duration_min:0.5,distance_km:null,rpe:null},'een halve minuut touwspringen');
 assert.deepEqual(validateCardioSet({min:'30',km:'0'}),{duration_min:30,distance_km:null,rpe:null},'nul kilometer is geen afstand');
 // De opgeslagen namen worden ook gelezen: een set die al gelogd is, kan opnieuw gecontroleerd worden.
 assert.deepEqual(validateCardioSet({duration_min:40,distance_km:10}),{duration_min:40,distance_km:10,rpe:null});
 for(const [set,veld,melding] of [
  [{min:'',km:'3'},'min',/^Typ het aantal minuten, bijvoorbeeld 20\.$/],[{min:'0'},'min',/minuten/],[{min:'1441'},'min',/minuten/],
  [{min:'veel'},'min',/minuten/],[{min:'-5'},'min',/minuten/],[{min:'20',km:'1001'},'km',/^Typ de afstand in km, bijvoorbeeld 4,2\.$/],
  [{min:'20',km:'ver'},'km',/afstand/],[{min:'20',rpe:'11'},'rpe',/^Typ hoe zwaar het was, van 1 tot 10\.$/],
 ])assert.throws(()=>validateCardioSet(set),fout=>fout.field===veld&&melding.test(fout.message),JSON.stringify(set));
 // De gewone set is niet veranderd.
 assert.deepEqual(validateWorkoutSet({reps:'8',kg:'62,5',rpe:''}),{reps:8,weight_kg:62.5,rpe:null});
 assert.throws(()=>validateWorkoutSet({reps:'0',kg:'10'}),/^Error: Typ de herhalingen als een heel getal, bijvoorbeeld 10\.$/);
});

test('zo leest een cardio-set, en zo leest het doel dat de coach schreef',()=>{
 assert.equal(isCardioSet(cardio(25,4.2)),true);assert.equal(isCardioSet({duration_min:'30'}),true);
 for(const geen of [kracht(8,60),{},null,{duration_min:0},{duration_min:''},{duration_min:null,distance_km:5}])assert.equal(isCardioSet(geen),false,JSON.stringify(geen));
 assert.equal(cardioTekst(cardio(25,4.2)),'25 min · 4,2 km');assert.equal(cardioTekst(cardio(12.5)),'12,5 min');assert.equal(cardioTekst(cardio(90,21.0975)),'90 min · 21,1 km');
 // Een kaal getal zijn minuten; wat de coach voluit schreef, blijft staan; meer dan één reeks krijgt het aantal ervoor.
 assert.equal(cardioDoel(1,'20'),'20 min');assert.equal(cardioDoel(4,'5'),'4 × 5 min');assert.equal(cardioDoel(1,'5 km'),'5 km');
 assert.equal(cardioDoel(2,'20 min'),'2 × 20 min');assert.equal(cardioDoel(1,'12,5'),'12,5 min');assert.equal(cardioDoel(1,''),'?');assert.equal(cardioDoel(1,null),'?');
 // De minuten uit dat doel, als voorbeeldwaarde in het invulvak.
 assert.equal(doelMinuten('20'),20);assert.equal(doelMinuten(' 20 min '),20);assert.equal(doelMinuten('12,5 minuten'),12.5);assert.equal(doelMinuten('1 minuut'),1);
 for(const geen of ['5 km','8-10','zone 2','',null,undefined])assert.equal(doelMinuten(geen),null,String(geen));
});

test('de vorige keer en de historiek geven een cardio-set terug zoals ze gelogd is',()=>{
 const rijen=[rij('2026-11-10',[cardio(25,4.2),kracht(8,100)]),rij('2026-11-03',[cardio(20)])];
 assert.deepEqual(previousPerformance(rijen,'ex_338'),{date:'2026-11-10',sets:[cardio(25,4.2)]});
 assert.deepEqual(exerciseHistory(rijen,'ex_338').map(s=>[s.date,s.sets.map(cardioTekst)]),[['2026-11-10',['25 min · 4,2 km']],['2026-11-03',['20 min']]]);
 // Geen "zwaarste set" voor cardio: er is geen gewicht.
 assert.equal(heaviestSet(exerciseHistory(rijen,'ex_338')),null);
});

test('cardio telt niet als record, kleurt geen spier en tilt geen gewicht, maar is wel een set en een training',()=>{
 const vandaag='2026-11-12';
 const rijen=[rij('2026-11-12',[cardio(30,5)]),rij('2026-11-10',[cardio(25,4.2),kracht(8,100),kracht(8,100)]),rij('2026-11-03',[kracht(8,95)])];
 // Records en verloop: alleen de squat.
 assert.deepEqual(sessiesPerOefening(rijen).map(o=>o.sleutel),['ex_025']);
 assert.deepEqual(oefenOverzicht(rijen,vandaag).map(o=>o.naam),['Back Squat']);
 // Spierkaart: de drie krachtsets; de cardio-sets tellen niet mee en staan ook niet bij "onbekend".
 const stand=spierSets(rijen,oefeningen,{vanaf:'2026-11-01',tot:vandaag});
 assert.equal(stand.sets,3);assert.equal(stand.onbekend,0);assert.equal(stand.spieren.find(s=>s.spier==='quadriceps').sets,3);
 // Deelkaart "Mijn maand": drie trainingen (ook de dag met alleen lopen), vijf sets, en alleen het getilde gewicht.
 const maand=maandCijfers(rijen,vandaag);
 assert.equal(maand.trainingen,3);assert.equal(maand.sets,5);assert.equal(maand.volume,8*100*2+8*95);
 assert.deepEqual(maand.top,[{naam:'Back Squat',sets:3},{naam:'Lopen',sets:2}]);
 assert.deepEqual(kaartGegevens('maand',{rijen:[rij(vandaag,[cardio(30,5)])],vandaag}).cijfers,[['1','training'],['1','set'],['0','kg getild']],'een maand met alleen cardio geeft nog altijd een kaart');
 // Een krachtset blijft tellen zoals voorheen; een set zonder iets telt niet.
 assert.equal(maandCijfers([rij(vandaag,[{...SQUAT,reps:null,weight_kg:null},{...LOPEN,duration_min:0}])],vandaag).trainingen,0);
});

test('het gegevenspaneel toont van een cardio-oefening de langste set, met haar afstand',()=>{
 assert.deepEqual(topSet([cardio(20,3),cardio(35,6.5,{rpe:6}),cardio(10)]),{reps:0,weight:0,rpe:6,minutes:35,km:6.5});
 assert.deepEqual(topSet([cardio(12.5)]),{reps:0,weight:0,rpe:null,minutes:12.5,km:null});
 // Kracht is niet veranderd.
 assert.deepEqual(topSet([kracht(8,100),kracht(6,110,{rpe:8})]),{reps:6,weight:110,rpe:8});
 const sessie=sessionShape(rij('2026-11-10',[cardio(25,4.2),kracht(8,100)]));
 assert.equal(sessie.volume,800);assert.deepEqual(sessie.exercises.map(o=>[o.name,o.best.minutes??null,o.best.km??null,o.best.weight,o.volume]),[['Lopen',25,4.2,0,0],['Back Squat',null,null,100,800]]);
});

// Dezelfde nagebootste databank als tests/ai-kompas.test.mjs: elke vraag geeft de rijen van die tabel.
function tabel(data){return {select(){return this;},eq(){return this;},gte(){return this;},lte(){return this;},order(){return this;},limit(){return this;},then(resolve){resolve({data,error:null});}};}
const databank=records=>({from:naam=>tabel(records[naam]||[])});

test('de chat en het Kompas-advies lezen een cardio-set als minuten en kilometers',async()=>{
 const workout_logs=[{log_date:'2026-11-10',data:{workout_name:'Dag 1',sets:[cardio(25,4.2,{rpe:6}),cardio(10),kracht(8,100,{rpe:8})]}}];
 const chat=await kompasChatFacts(databank({workout_logs}),'gebruiker','2026-11-12');
 assert.deepEqual(chat.trainingen_laatste_28_dagen,[{datum:'2026-11-10',workout:'Dag 1',oefeningen:[{naam:'Lopen',sets:'25 min, 4.2 km (RPE 6), 10 min'},{naam:'Back Squat',sets:'100 kg x 8 (RPE 8)'}]}]);
 const advies=await kompasSectionFacts(databank({workout_logs}),'gebruiker','2026-11-12','training');
 assert.equal(advies.sessies[0].volume_kg,800,'alleen het getilde gewicht');
 assert.deepEqual(advies.sessies[0].oefeningen,[{naam:'Lopen',sets:2,duur_min:35,afstand_km:4.2},{naam:'Back Squat',sets:1,beste_set:{reps:8,kg:100,rpe:8},volume_kg:800}]);
 // Zonder afstand staat er geen afstand.
 const zonder=await kompasSectionFacts(databank({workout_logs:[{log_date:'2026-11-11',data:{sets:[cardio(12.5)]}}]}),'gebruiker','2026-11-12','training');
 assert.deepEqual(zonder.sessies[0].oefeningen,[{naam:'Lopen',sets:1,duur_min:12.5}]);
 assert.deepEqual(sessionShort(workout_logs[0]),{datum:'2026-11-10',workout:'Dag 1',sets:3,oefeningen:['Lopen','Back Squat']});
});

test('de trainingspagina vraagt bij cardio minuten en kilometers, en bewaart ze onder hun eigen naam',()=>{
 const html=lees('app/workout.html');
 for(const stuk of [
  "valideerCardio: validateCardioSet","velden = cardio ? ['min', 'km'] : ['reps', 'kg']","min: 'Set {n} minuten', km: 'Set {n} kilometers'",
  "${cardio ? t('Minuten') : t('Herhalingen')}","${cardio ? 'Km' : 'Kg'}",
 ])assert.ok(html.includes(stuk),stuk);
 // De rij voor het logboek komt van trainingRij, ook in de chat: minuten en kilometers onder hun eigen naam.
 // De open oefenlijst heeft ex_338 (Lopen) niet: neem een conditie-oefening die er wel in staat.
 const loop=oefeningen.find(o=>o.cardio).id;
 const wandeling={workout_id:'w',workout_name:'Dag 1',exercises:[{exercise_id:loop,exercise_name:'Lopen',sets:1,reps_target:'20 min'}]};
 const gelogd=trainingRij({gebruiker:'u',datum:'2026-12-22',programId:'p',workout:wandeling,staat:leesTrainingStaat(JSON.stringify({sets:{[`0_${loop}`]:[{min:'25',km:'4.2',rpe:''}]}})),opzoek:id=>oefeningen.find(o=>o.id===id),valideer:validateWorkoutSet,valideerCardio:validateCardioSet});
 const [enige]=gelogd.data.sets;
 assert.deepEqual([enige.duration_min,enige.distance_km,enige.exercise_id],[25,4.2,loop]);
 assert.ok(!('reps' in enige)&&!('weight_kg' in enige),'geen herhalingen of kilo\'s bij cardio');
 // setIngevuld krijgt altijd uitdrukkelijk te horen of het om cardio gaat: als hulpje van filter of every zou het
 // tweede argument de plaats in de rij zijn.
 assert.doesNotMatch(html,/(filter|every|some)\(setIngevuld\)/);
 // De coach ziet dezelfde set in dezelfde tabel, en in het klantdocument.
 const coach=lees('assets/features/coach/client.js');
 assert.ok(coach.includes("isCardioSet(s)?`<td>${e(n(s.duration_min))} min</td>"));assert.ok(coach.includes("<th>Oefening</th><th>Herhalingen</th><th>Gewicht</th><th>RPE</th><th>Notitie</th>"),'de kolommen van de coach');
 // Sinds 22/12/2026 heet de kolom enkel RPE (nr. 5). Een ingevoerde log met enkel RIR zegt dat er in het vak zelf bij.
 assert.ok(coach.includes("(s.rpe??'')===''&&(s.rir??'')!==''?`RIR ${e(n(s.rir))}`:e(n(s.rpe))"),'RIR staat nooit als RPE in de tabel');
 assert.ok(lees('coach/doc.html').includes("Number(s.duration_min) > 0 ? `${num(s.duration_min)} min"));
 assert.ok(lees('lib/server/backup-handler.mjs').includes("duration_min:'Duur (min)',distance_km:'Afstand (km)'"));
});

