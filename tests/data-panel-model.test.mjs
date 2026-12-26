import test from 'node:test';
import assert from 'node:assert/strict';
import {toNumber,dayOptions,MEAL_ORDER,MEAL_LABELS,nutritionTotals,mealGroups,doelVerschil,setVolume,topSet,sessionShape,JOURNAL_FIELDS,journalRows} from '../assets/features/client/data-panel-model.js';

// Sinds 22/12/2026 (werklijst nr. 26) staan de datums voluit in de keuzelijst: het model geeft enkel de dagen.
test('day options list the logged days newest first',()=>{
 const rows=[{log_date:'2026-09-10'},{log_date:'2026-09-12'},{log_date:'2026-09-10'},{log_date:'2026-09-11'}];
 assert.deepEqual(dayOptions(rows),['2026-09-12','2026-09-11','2026-09-10']);
 assert.deepEqual(dayOptions([]),[]);assert.deepEqual(dayOptions(null),[]);
 assert.equal(dayOptions(Array.from({length:40},(_,i)=>({log_date:`2026-08-${String(i%28+1).padStart(2,'0')}`}))).length,28);
 assert.equal(dayOptions(rows,{limit:2}).length,2);
 assert.equal(toNumber('170,5'),170.5);assert.equal(toNumber(''),null);assert.equal(toNumber(null),null);assert.equal(toNumber('x'),null);
});

test('nutrition totals and meal groups read the Loggen 2 nutrition_logs rows',()=>{
 const rows=[
  {log_date:'2026-09-12',data:{maaltijd:'ontbijt',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10,kh:50,vet:5,vezels:8},{name:'Melk',grams:200,kcal:100,eiwit:7,kh:9,vet:3}]}},
  {log_date:'2026-09-12',data:{maaltijd:'diner',items:[{name:'Kip',grams:200,kcal:'330',eiwit:'62',kh:0,vet:'7,5',vezels:'1,5'}]}},
  {log_date:'2026-09-12',data:{maaltijd:'onbekend',items:[{name:'Reep',kcal:200,eiwit:5,kh:20,vet:8}]}},
 ];
 assert.deepEqual(nutritionTotals(rows),{kcal:930,eiwit:84,kh:79,vet:23.5,vezels:9.5});
 assert.deepEqual(nutritionTotals([]),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
 const groups=mealGroups(rows);
 assert.deepEqual(groups.map(g=>g.meal),['ontbijt','diner','snack']);
 assert.deepEqual(groups[0],{meal:'ontbijt',label:'Ontbijt',items:[{name:'Havermout',grams:80,kcal:300},{name:'Melk',grams:200,kcal:100}]});
 assert.deepEqual(groups[2].items,[{name:'Reep',grams:null,kcal:200}]);
 assert.deepEqual(mealGroups([]),[]);
 assert.deepEqual(MEAL_ORDER,['ontbijt','lunch','diner','snack']);assert.equal(MEAL_LABELS.snack,'Snack');
});

// In de plaats van de badge met "-1174" in het rood (22/12/2026, werklijst nr. 26): hoeveel het nog is of hoeveel het
// erboven zit, zonder minteken en zonder oordeel.
test('the distance to a target is a plain amount, over or to go, and never invents a target',()=>{
 assert.equal(doelVerschil(2700,null),null);assert.equal(doelVerschil(2700,0),null);assert.equal(doelVerschil(null,2700),null);assert.equal(doelVerschil('x',2700),null);
 assert.deepEqual(doelVerschil(1126,2300),{rest:1174,boven:false});
 assert.deepEqual(doelVerschil(2820,2700),{rest:120,boven:true});
 assert.deepEqual(doelVerschil(2700,2700),{rest:0,boven:false});
 assert.deepEqual(doelVerschil(2700.3,2700),{rest:0,boven:false},'minder dan een halve kcal is geen verschil');
 assert.deepEqual(doelVerschil('71,3','165'),{rest:94,boven:false},'een getal met een komma telt mee');
});

test('a workout row becomes a session with per-exercise top sets and volume',()=>{
 const row={id:7,log_date:'2026-09-12',data:{datum:'2026-09-12',workout_id:'dag_2',workout_name:'Dag 2 · Push',sets:[
  {exercise_id:'bench',exercise_name:'Bankdrukken',set_num:1,reps:8,weight_kg:80,rpe:7},
  {exercise_id:'bench',exercise_name:'Bankdrukken',set_num:2,reps:6,weight_kg:100,rpe:9},
  {exercise_id:'bench',exercise_name:'Bankdrukken',set_num:3,reps:8,weight_kg:100,rpe:null},
  {exercise_id:'dip',exercise_name:'Dips',set_num:1,reps:10,weight_kg:0},
 ]}};
 const session=sessionShape(row);
 assert.equal(session.workoutId,'dag_2');assert.equal(session.date,'2026-09-12');
 assert.equal(session.volume,8*80+6*100+8*100+0);
 assert.deepEqual(session.exercises[0],{name:'Bankdrukken',best:{reps:8,weight:100,rpe:null},volume:2040});
 assert.deepEqual(session.exercises[1],{name:'Dips',best:{reps:10,weight:0,rpe:null},volume:0});
 assert.equal(session.raw,row.data);
 assert.equal(setVolume({reps:'6',kg:'100'}),600);                   // legacy field names
 assert.equal(setVolume({reps_done:5,weight_kg:20}),100);
 assert.deepEqual(topSet([]),null);
 assert.deepEqual(sessionShape({id:1,log_date:'2026-09-01',data:{sets:[]}}).exercises,[]);
 assert.equal(sessionShape({id:2,log_date:'2026-09-01',data:{}}).workoutId,'sessie');
});

test('the journal panel shows the filled fields of a Loggen 2 daily log, in the Loggen 1 order',()=>{
 assert.deepEqual(JOURNAL_FIELDS.map(([key])=>key),['gewicht','slaap','slaapScore','stappen','energie','stemming','stress','training']);
 const rows=journalRows({type:'daglog',datum:'2026-09-12',gewicht:'82,4',slaap:'7',slaapScore:'85',stappen:'9000',energie:'4',stemming:'',stress:'3',training:'ja',notities:'Zware dag'});
 assert.deepEqual(rows,[
  {label:'Gewicht',value:'82,4 kg'},{label:'Slaap',value:'7'},{label:'Slaapscore',value:'85'},{label:'Stappen',value:'9000'},
  {label:'Gevoel',value:'4'},{label:'Stress',value:'3'},{label:'Training',value:'ja'},{label:'Notities',value:'Zware dag'},
 ]);
 assert.deepEqual(journalRows({notes:'Engels veld'}),[{label:'Notities',value:'Engels veld'}]);
 assert.deepEqual(journalRows({}),[]);assert.deepEqual(journalRows(null),[]);
});

// Whiteboard 30/10, blok 4 (punten 4 en 5). De dagboek-cirkels van punt 2 zijn
// op het whiteboard van 31/10 weer geschrapt ("hier geen cirkels").
import {volumeTrend,workoutOptions,exerciseOptions,exerciseTrend,besteReeks} from '../assets/features/client/data-panel-model.js';

const sessie=(id,date,workout,sets)=>sessionShape({id,log_date:date,data:{workout_id:workout,workout_name:workout,sets}});
const set=(name,reps,kg)=>({exercise_id:name,exercise_name:name,reps,weight_kg:kg});
const sessies=[ // nieuwste eerst, zoals listRecords ze aanlevert
 sessie(3,'2026-10-29','Dag 1',[set('Leg Press',7,300),set('Leg Curl',20,75)]),
 sessie(2,'2026-10-21','Dag 1',[set('Leg Press',10,200),set('Leg Curl',20,75)]),
 sessie(1,'2026-10-14','Dag 2',[set('Bench Press',8,80)]),
];

test('de volumegrafiek loopt van oud naar nieuw en knipt op de limiet',()=>{
 const trend=volumeTrend(sessies);
 assert.deepEqual(trend.map(p=>p.date),['2026-10-14','2026-10-21','2026-10-29']);
 assert.deepEqual(trend.map(p=>p.volume),[640,3500,3600]);
 assert.deepEqual(volumeTrend(sessies,{limit:2}).map(p=>p.date),['2026-10-21','2026-10-29']);
 assert.deepEqual(volumeTrend([]),[]);assert.deepEqual(volumeTrend(null),[]);
});

// Whiteboard 31/10 (2e ronde): het workout-balkje boven de volumegrafiek.
test('workoutOptions geeft unieke workouts, laatst getraind eerst, met telling',()=>{
 const opties=workoutOptions(sessies);
 assert.deepEqual(opties,[{key:'Dag 1',label:'Dag 1',count:2},{key:'Dag 2',label:'Dag 2',count:1}]);
 assert.deepEqual(workoutOptions([]),[]);assert.deepEqual(workoutOptions(null),[]);
});

test('de oefening-vergelijker kiest per oefening en meet topgewicht of volume',()=>{
 // Laatst getraind eerst: dat is wat de kiezer bovenaan toont.
 assert.deepEqual(exerciseOptions(sessies),['Leg Press','Leg Curl','Bench Press']);
 assert.deepEqual(exerciseOptions([]),[]);
 const trend=exerciseTrend(sessies,'Leg Press');
 assert.deepEqual(trend.map(p=>p.date),['2026-10-21','2026-10-29']);
 assert.deepEqual(trend.map(p=>p.best.weight),[200,300]);
 assert.deepEqual(trend.map(p=>p.volume),[2000,2100]);
 assert.deepEqual(exerciseTrend(sessies,'Bestaat niet'),[]);
});

// De lijn onder "Per oefening" (22/12/2026): één getal per keer, in de eenheid die bij de oefening past.
test('de beste sets als één reeks: kilo\'s, op lichaamsgewicht herhalingen, bij cardio minuten',()=>{
 assert.deepEqual(besteReeks(exerciseTrend(sessies,'Leg Press')),{soort:'kg',punten:[{date:'2026-10-21',waarde:200},{date:'2026-10-29',waarde:300}]});
 const los=[sessie(5,'2026-10-29','Dag 1',[set('Pull-up',12,0)]),sessie(4,'2026-10-21','Dag 1',[set('Pull-up',10,0)])];
 assert.deepEqual(besteReeks(exerciseTrend(los,'Pull-up')),{soort:'reps',punten:[{date:'2026-10-21',waarde:10},{date:'2026-10-29',waarde:12}]});
 const fiets=(id,date,min)=>sessionShape({id,log_date:date,data:{workout_id:'Dag 1',workout_name:'Dag 1',sets:[{exercise_id:'fiets',exercise_name:'Fiets',duration_min:min}]}});
 assert.deepEqual(besteReeks(exerciseTrend([fiets(7,'2026-10-29',30),fiets(6,'2026-10-21',25)],'Fiets')),{soort:'min',punten:[{date:'2026-10-21',waarde:25},{date:'2026-10-29',waarde:30}]});
 // Een keer zonder kilo's bij een oefening met kilo's is een gat in de lijn, geen nul.
 assert.deepEqual(besteReeks([{date:'2026-10-21',best:{weight:60,reps:8}},{date:'2026-10-22',best:{weight:0,reps:8}},{date:'2026-10-23',best:null}]),{soort:'kg',punten:[{date:'2026-10-21',waarde:60}]});
 assert.deepEqual(besteReeks([]),{soort:'reps',punten:[]});assert.deepEqual(besteReeks(null),{soort:'reps',punten:[]});
});
