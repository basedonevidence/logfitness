import test from 'node:test';
import assert from 'node:assert/strict';
import {ddmm,toNumber,dayOptions,MEAL_ORDER,MEAL_LABELS,nutritionTotals,mealGroups,macroBadge,setVolume,topSet,sessionShape,topSetText,volumeDelta,groupSessionsByWorkout,compareSessions,JOURNAL_FIELDS,journalRows} from '../assets/features/client/data-panel-model.js';

test('dates render as dd/mm and day options list the logged days newest first',()=>{
 assert.equal(ddmm('2026-09-12'),'12/09');assert.equal(ddmm('2026-09-12T10:00:00Z'),'12/09');assert.equal(ddmm(''),'');assert.equal(ddmm(null),'');
 const rows=[{log_date:'2026-09-10'},{log_date:'2026-09-12'},{log_date:'2026-09-10'},{log_date:'2026-09-11'}];
 assert.deepEqual(dayOptions(rows),[{value:'2026-09-12',label:'12/09'},{value:'2026-09-11',label:'11/09'},{value:'2026-09-10',label:'10/09'}]);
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

test('the macro badge keeps the Loggen 1 thresholds and never invents a target',()=>{
 assert.equal(macroBadge(2700,null),null);assert.equal(macroBadge(2700,0),null);assert.equal(macroBadge(null,2700),null);
 assert.deepEqual(macroBadge(2700,2700),{tone:'ok',text:'+0',delta:0});
 assert.deepEqual(macroBadge(2970,2700),{tone:'ok',text:'+270',delta:270});      // exact 10%
 assert.deepEqual(macroBadge(2971,2700),{tone:'warn',text:'+271',delta:271});
 assert.deepEqual(macroBadge(2025,2700),{tone:'warn',text:'-675',delta:-675});   // exact 25%
 assert.deepEqual(macroBadge(10,2700),{tone:'bad',text:'-2690',delta:-2690});
 assert.deepEqual(macroBadge(2820,2700),{tone:'ok',text:'+120',delta:120});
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
 assert.equal(topSetText(session.exercises[0]),'8×100kg');
 assert.equal(topSetText({best:{reps:6,weight:100,rpe:9}}),'6×100kg @9');
 assert.equal(topSetText({best:null}),'-');
 assert.equal(setVolume({reps:'6',kg:'100'}),600);                   // legacy field names
 assert.equal(setVolume({reps_done:5,weight_kg:20}),100);
 assert.deepEqual(topSet([]),null);
 assert.deepEqual(sessionShape({id:1,log_date:'2026-09-01',data:{sets:[]}}).exercises,[]);
 assert.equal(sessionShape({id:2,log_date:'2026-09-01',data:{}}).workoutId,'sessie');
});

test('only workouts with two sessions are comparable and the delta follows volume',()=>{
 // In Loggen 2 is workout_id een UUID; de klant mag dat nooit te zien krijgen.
 const PUSH='3f8c1f6e-52d1-4a0b-9c77-2b6de1f0a441',PULL='9a2d4c30-7e11-4b88-8f2a-1c6b0d5e7c92';
 const make=(id,date,workout,name,volume)=>({id,log_date:date,data:{workout_id:workout,workout_name:name,sets:[{exercise_id:'sq',exercise_name:'Squat',reps:10,weight_kg:volume/10}]}});
 const sessions=[make(4,'2026-09-12',PUSH,'Dag 2 Push',1440),make(3,'2026-09-10',PUSH,'Dag 2 Push',1200),make(2,'2026-09-09',PULL,'Dag 1 Pull',900),make(1,'2026-09-05',PUSH,'Dag 2 Push',1000)].map(sessionShape);
 const groups=groupSessionsByWorkout(sessions);
 assert.equal(groups.length,1);
 assert.deepEqual({key:groups[0].key,name:groups[0].name,label:groups[0].label,count:groups[0].count},{key:PUSH,name:'Dag 2 Push',label:'Dag 2 Push (3)',count:3});
 assert.ok(!groups[0].label.includes(PUSH),'de klant ziet de workoutnaam, nooit het UUID');
 const [latest,previous]=groups[0].sessions;
 assert.equal(latest.id,4);assert.equal(previous.id,3);
 const rows=compareSessions(previous,latest);
 assert.deepEqual(rows.map(r=>r.name),['Squat']);
 assert.deepEqual(rows[0].delta,{direction:'up',value:240,text:'▲ +240'});
 assert.deepEqual(volumeDelta({volume:1440},{volume:1400}),{direction:'down',value:-40,text:'▼ -40'});
 assert.deepEqual(volumeDelta({volume:100},{volume:100}),{direction:'eq',value:0,text:'='});
 assert.deepEqual(volumeDelta(null,{volume:100}),{direction:'none',value:0,text:'·'});
 assert.deepEqual(groupSessionsByWorkout([]),[]);
 // An exercise that only appears in one of the two sessions still shows, with no delta.
 const onlyLatest=compareSessions(sessionShape(make(5,'2026-09-01','a1b2c3d4-0000-4000-8000-000000000000','Dag 3 Benen',100)),latest);
 assert.deepEqual(onlyLatest.map(r=>r.name),['Squat']);
});

test('the journal panel shows the filled fields of a Loggen 2 daily log, in the Loggen 1 order',()=>{
 assert.deepEqual(JOURNAL_FIELDS.map(([key])=>key),['gewicht','slaap','slaapScore','stappen','energie','stemming','stress','training']);
 const rows=journalRows({type:'daglog',datum:'2026-09-12',gewicht:'82,4',slaap:'7',slaapScore:'85',stappen:'9000',energie:'4',stemming:'',stress:'3',training:'ja',notities:'Zware dag'});
 assert.deepEqual(rows,[
  {label:'Gewicht',value:'82,4 kg'},{label:'Slaap',value:'7'},{label:'Slaapscore',value:'85'},{label:'Stappen',value:'9000'},
  {label:'Energie',value:'4'},{label:'Stress',value:'3'},{label:'Training',value:'ja'},{label:'Notities',value:'Zware dag'},
 ]);
 assert.deepEqual(journalRows({notes:'Engels veld'}),[{label:'Notities',value:'Engels veld'}]);
 assert.deepEqual(journalRows({}),[]);assert.deepEqual(journalRows(null),[]);
});

// Whiteboard 30/10, blok 4 (punten 4 en 5). De dagboek-cirkels van punt 2 zijn
// op het whiteboard van 31/10 weer geschrapt ("hier geen cirkels").
import {volumeTrend,workoutOptions,exerciseOptions,exerciseTrend,metricDelta} from '../assets/features/client/data-panel-model.js';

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
 // De schakelaar: topgewicht stijgt met 100, volume met 100.
 assert.deepEqual(metricDelta(200,300),{direction:'up',value:100,text:'▲ +100'});
 assert.deepEqual(metricDelta(300,250),{direction:'down',value:-50,text:'▼ -50'});
 assert.deepEqual(metricDelta(75,75),{direction:'eq',value:0,text:'='});
 assert.deepEqual(metricDelta(null,80),{direction:'none',value:0,text:'·'});
 assert.deepEqual(metricDelta(62.5,63.75),{direction:'up',value:1.3,text:'▲ +1.3'});
});
