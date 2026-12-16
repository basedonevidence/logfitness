import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClientProgress, selectClientSeries, CLIENT_PROGRESS_METRICS, progressNumber, sleepHours, estimateOneRepMax } from '../assets/features/coach/client-progress-model.js';
const today='2026-09-11';
const row=(date,data={},id=1)=>({id,log_date:date,data});
const workout=(date,sets,id=1)=>row(date,{workout_name:'Sessie',sets},id);
const set=(kg,reps,extra={})=>({exercise_id:'squat',exercise_name:'Squat',weight_kg:kg,reps,...extra});
const stat=(model,key)=>model.stats.find(item=>item.key===key);

test('strict numerical parsing preserves explicit zero and rejects missing/non-finite/boolean data',()=>{
 for(const value of [null,undefined,'',' ',true,false,'invalid',Infinity,NaN,[],{},'7kg'])assert.equal(progressNumber(value),null);
 assert.equal(progressNumber(0),0);assert.equal(progressNumber('0'),0);assert.equal(progressNumber('80,25'),80.25);assert.equal(progressNumber('-1'),null);assert.equal(progressNumber('1.5',{integer:true}),null);
});
test('latest overview reads all historical sources while selectable range only affects chartpoints',()=>{
 const model=buildClientProgress({daily:[row('2026-01-01',{gewicht:85},1),row('2026-09-10',{gewicht:80},2)]},{},today);
 const before=structuredClone(model.stats);const short=selectClientSeries(model,{metric:'weight',range:'14'}),all=selectClientSeries(model,{metric:'weight',range:'all'});
 assert.equal(stat(model,'weight').value,80);assert.equal(short.series[0].points.length,1);assert.equal(all.series[0].points.length,2);assert.equal(all.from,'2026-01-01');assert.deepEqual(model.stats,before);
});
test('allhistory supports more than500 points without a hidden data cap',()=>{
 const daily=Array.from({length:600},(_,id)=>{const d=new Date(`${today}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-id);return row(d.toISOString().slice(0,10),{gewicht:80-id*.01},id);});
 const model=buildClientProgress({daily},{},today);assert.equal(model.series.weight.length,600);assert.equal(selectClientSeries(model,{metric:'weight',range:'all'}).series[0].points.length,600);assert.equal(stat(model,'weight').value,80);
});
test('future and impossible dates never become currentstats or historicalpoints',()=>{
 const model=buildClientProgress({daily:[row('2026-09-12',{gewicht:99},1),row('2026-02-30',{gewicht:95},2),row('2026-09-10',{gewicht:80},3)],metrics:[row('2027-01-01',{weight:100,fat_pct:25})],workouts:[workout('2026-09-12',[set(100,5)])]},{},today);
 assert.deepEqual(model.series.weight.map(p=>p.value),[80]);assert.equal(model.latest.workout,null);assert.equal(stat(model,'lastCheckin').date,'2026-09-10');
 assert.throws(()=>buildClientProgress({}, {},'2026-02-30'),/geldige datum/);
});
test('14/30/90/365 filtering includes exactfirstday andtoday; all is oldestactualdate',()=>{
 for(const range of [14,30,90,365]){
  const d=new Date(`${today}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-(range-1));const from=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()-1);const before=d.toISOString().slice(0,10);
  const model=buildClientProgress({daily:[row(before,{stappen:100},1),row(from,{stappen:200},2),row(today,{stappen:300},3)]},{},today);const selected=selectClientSeries(model,{metric:'steps',range:String(range)});
  assert.equal(selected.from,from);assert.deepEqual(selected.series[0].points.map(p=>p.value),[200,300]);
 }
 assert.throws(()=>selectClientSeries(buildClientProgress({}, {},today),{metric:'unknown'}),/bekende grafiek/);
 assert.throws(()=>selectClientSeries(buildClientProgress({}, {},today),{range:'7'}),/geldige periode/);
});
test('same-day measurements override checkins fieldbyfield; updateddayrecord replacesolderduplicate',()=>{
 const model=buildClientProgress({daily:[row('2026-09-10',{gewicht:90,tanitaVet:24},1)],metrics:[{...row('2026-09-10',{weight:81,fat_pct:21},4),updated_at:'2026-09-10T08:00:00Z'},{...row('2026-09-10',{weight:80},5),updated_at:'2026-09-10T09:00:00Z'}]},{},today);
 assert.equal(stat(model,'weight').value,80);assert.equal(stat(model,'weight').source,'metrics');assert.equal(stat(model,'fatPct').value,21);assert.equal(model.series.weight.length,1);
});
test('weekly custom end dates and Tanita aliases contribute datedbodymeasurements',()=>{
 const model=buildClientProgress({weekly:[{id:1,week:'2026-W20',data:{weekTot:'2026-09-09',tanitaGewicht:'78,5',tanitaVet:'18,5',tanitaSpier:'60,2'}}]},{},today);
 assert.equal(stat(model,'weight').value,78.5);assert.equal(stat(model,'fatPct').value,18.5);assert.equal(stat(model,'muscleKg').value,60.2);assert.equal(stat(model,'lastCheckin').date,'2026-09-09');
});
test('muscle mass staysdistinct from leanmass; lean requires explicitvalue or same-rowweight+fat',()=>{
 const model=buildClientProgress({metrics:[row('2026-09-10',{weight:80,fat_pct:20,muscle:60},1)]},{},today);
 assert.equal(stat(model,'muscleKg').value,60);assert.equal(stat(model,'leanKg').value,64);assert.equal(stat(model,'leanKg').derived,true);assert.match(stat(model,'leanKg').detail,/Berekend/);
 const explicit=buildClientProgress({metrics:[row('2026-09-10',{weight:80,fat_pct:20,muscle:60,lean_mass_kg:63},1)]},{},today);assert.equal(stat(explicit,'leanKg').value,63);assert.equal(stat(explicit,'leanKg').derived,false);
 const unmatched=buildClientProgress({daily:[row('2026-09-10',{gewicht:80})],metrics:[row('2026-09-10',{fat_pct:20,muscle:60})]},{},today);assert.equal(stat(unmatched,'leanKg').value,null);
});
test('sleepduration parsing handles explicit hours andminutes without inventing durationfromclocktimes',()=>{
 assert.equal(sleepHours({slaap_uren:'7,5'}),7.5);assert.equal(sleepHours({slaap:'7'}),7);assert.equal(sleepHours({slaap:'7u, 23u–06u'}),7);assert.equal(sleepHours({slaap:'7u30'}),7.5);assert.equal(sleepHours({slaap:'7 uur 30 minuten'}),7.5);assert.equal(sleepHours({slaap:'0 uur'}),0);
 for(const text of ['23u-06u','23u – 06u','7:30','slecht','7u90','25u'])assert.equal(sleepHours({slaap:text}),null,text);
 const model=buildClientProgress({daily:[row('2026-09-09',{slaap:'7'},1),row('2026-09-10',{slaap:'Vaak wakker'},2)]},{},today);assert.equal(stat(model,'sleep').value,'Vaak wakker');assert.equal(stat(model,'sleep').date,'2026-09-10');assert.equal(model.series.sleep.length,1);
});
test('wellness zeros and gaps remain honest, with independentlatestdates',()=>{
 const model=buildClientProgress({daily:[row('2026-09-09',{energie:8,stemming:7,stress:3,stappen:4000},1),row('2026-09-10',{energie:0,stemming:'',stress:null,stappen:0},2)]},{},today);
 assert.equal(stat(model,'steps').value,0);assert.equal(stat(model,'energy').value,8);assert.equal(stat(model,'mood').date,'2026-09-09');assert.equal(model.series.stress.length,1);
});
test('nutrition sums all recordeditems once perday, honors aliases and explicitzero',()=>{
 const model=buildClientProgress({nutrition:[row('2026-09-10',{kcal:999,items:[{kcal:100,eiwit:10,kh:5,vet:0},{calories:200,protein:20,carbs:30,fat:5}]},1),row('2026-09-10',{kcal:50,protein:0,carbs:10,fat:1},2)]},{},today);
 assert.equal(stat(model,'kcal').value,350);assert.equal(stat(model,'protein').value,30);assert.equal(stat(model,'carbs').value,45);assert.equal(stat(model,'fat').value,6);assert.equal(model.series.kcal.length,1);assert.equal(model.series.kcal[0].meals,2);assert.equal(model.series.kcal[0].partial,false);assert.match(stat(model,'kcal').detail,/niet bevestigd/);
});
test('nutritionunknownitems yieldpartialknownsum; unmeasured latestday doesnotinheritoldertotals',()=>{
 const model=buildClientProgress({nutrition:[row('2026-09-09',{items:[{kcal:200,eiwit:20},{kcal:100,eiwit:null}]},1),row('2026-09-10',{items:[{name:'Onbekend product'}]},2)]},{},today);
 assert.equal(model.series.protein[0].value,20);assert.equal(model.series.protein[0].partial,true);assert.equal(model.series.protein[1].value,null);assert.equal(stat(model,'protein').value,null);assert.equal(stat(model,'protein').date,'2026-09-10');assert.equal(stat(model,'protein').status,'unknown');
 const typed=buildClientProgress({daily:[row('2026-09-10',{ontbijt:'Havermout'})]},{},today);assert.equal(typed.series.kcal[0].value,null);assert.equal(typed.series.kcal[0].partial,true);assert.match(selectClientSeries(typed,{metric:'kcal'}).note,/Getypte maaltijden/);
});
test('duplicate record IDs and requestIDs do not inflate daily food or sessionvolume',()=>{
 const meal=row('2026-09-10',{kcal:100,protein:5,carbs:10,fat:2},1);
 const model=buildClientProgress({nutrition:[meal,structuredClone(meal)],workouts:[{...workout('2026-09-10',[set(40,8)],1),request_id:'one'},{...workout('2026-09-10',[set(40,8)],2),request_id:'one'}]},{},today);
 assert.equal(stat(model,'kcal').value,100);assert.equal(model.series.sessionVolume.length,1);assert.equal(model.series.sessionVolume[0].value,320);
});
test('strength counts onlycompletedsets; canonical persistedsets need no completionflag',()=>{
 const model=buildClientProgress({workouts:[workout('2026-09-10',[set(40,8,{set_num:1}),set(100,5,{done:false,set_num:2}),set(200,5,{completed:false,set_num:3}),set(300,5,{status:'planned',set_num:4}),set(50,5,{done:true,set_num:5})])]},{},today);
 assert.equal(model.strength.squat.topSet[0].value,50);assert.equal(model.strength.squat.topSet[0].reps,5);assert.equal(model.series.sessionVolume[0].value,570);assert.equal(model.series.sessionVolume[0].completedSets,2);assert.equal(model.strength.squat.e1rm[0].value,58.33);
});
test('top-set useshighestweight while e1RM maycome fromanothereligible set',()=>{
 const model=buildClientProgress({workouts:[workout('2026-09-10',[set(100,1,{set_num:1}),set(90,10,{set_num:2}),set(110,20,{set_num:3})])]},{},today);
 assert.equal(model.strength.squat.topSet[0].value,110);assert.equal(model.strength.squat.e1rm[0].value,120);assert.equal(model.strength.squat.e1rm[0].weight,90);assert.equal(estimateOneRepMax(100,1),100);assert.equal(estimateOneRepMax(100,11),null);assert.equal(estimateOneRepMax(0,8),null);
 assert.equal(estimateOneRepMax('100','1'),100);
 const selected=selectClientSeries(model,{metric:'strength',exerciseId:'squat'});assert.equal(selected.series.length,2);assert.match(selected.note,/geen gemeten maximum/);
});
test('weekly session count uses Mondayboundary and excludes explicitlyuncompleted workouts',()=>{
 const model=buildClientProgress({workouts:[workout('2026-09-06',[set(40,8)],1),workout('2026-09-07',[set(40,8)],2),workout('2026-09-08',[set(40,8)],3),row('2026-09-10',{done:false,sets:[set(100,5)]},4)],daily:[row('2026-09-09',{training:'Ja, krachttraining'})]},{},today);
 assert.equal(stat(model,'trainingThisWeek').value,2);assert.equal(stat(model,'trainingThisWeek').from,'2026-09-07');assert.equal(model.latest.workout.date,'2026-09-08');assert.equal(model.series.sessionVolume.length,3);
 assert.equal(stat(buildClientProgress({}, {},today),'trainingThisWeek').value,0);assert.equal(stat(buildClientProgress({}, {workouts:'Fail'},today),'trainingThisWeek').value,null);
});
test('missing kg/reps do notcreate volume or guessed bodyweight, explicit0kg contributesonlyexternal0',()=>{
 const model=buildClientProgress({workouts:[workout('2026-09-10',[set(40,8,{set_num:1}),set(null,10,{set_num:2}),set(0,12,{set_num:3}),set(50,null,{set_num:4})])]},{},today);
 assert.equal(model.series.sessionVolume[0].value,320);assert.equal(model.series.sessionVolume[0].partial,true);assert.equal(model.series.sessionVolume[0].unknownSets,2);assert.equal(model.strength.squat.volume[0].value,320);assert.equal(model.strength.squat.e1rm.length,1);
 const unknown=buildClientProgress({workouts:[workout('2026-09-10',[set(null,10)])]},{},today);assert.equal(unknown.series.sessionVolume[0].value,null);assert.equal(unknown.strength.squat.topSet.length,0);
});
test('differentexerciseIDs and sessionsonthesameday remainseparate; volume usesactualperformedexerciseafter swaps',()=>{
 const model=buildClientProgress({workouts:[workout('2026-09-10',[set(40,8,{exercise_id:'front-squat',original_exercise_id:'squat',exercise_name:'Front squat',set_num:1}),set(40,8,{exercise_id:'front-squat',exercise_name:'Front squat',set_num:1}),set(20,10,{exercise_id:'row',exercise_name:'Row'})],1),workout('2026-09-10',[set(50,5)],2)]},{},today);
 assert.equal(model.exercises.length,3);assert.equal(model.strength['front-squat'].volume[0].value,320);assert.equal(model.strength.row.volume[0].value,200);assert.equal(model.series.sessionVolume.length,2);assert.deepEqual(model.series.sessionVolume.map(p=>p.value),[520,250]);
 assert.equal(selectClientSeries(model,{metric:'exerciseVolume',exerciseId:'not-real'}).series[0].points.length,0);
});
test('sourcefailure suppresses thatsourcevalues, labelsotherknownbodydata partial, and cannotlooklikeempty success',()=>{
 const model=buildClientProgress({daily:[row('2026-09-10',{gewicht:80,slaap:8})],metrics:[row('2026-09-11',{weight:75})],nutrition:[row('2026-09-10',{kcal:400})],workouts:[workout('2026-09-10',[set(50,5)])]},{metrics:'Server failed',nutrition:'Server failed',workouts:'Server failed'},today);
 assert.equal(stat(model,'weight').value,80);assert.equal(stat(model,'weight').partial,true);assert.equal(stat(model,'weight').status,'partial');assert.equal(stat(model,'kcal').value,null);assert.equal(stat(model,'kcal').status,'unknown');assert.equal(model.series.sessionVolume.length,0);assert.ok(selectClientSeries(model,{metric:'strength'}).error);assert.ok(selectClientSeries(model,{metric:'weight'}).error);
 assert.equal(selectClientSeries(model,{metric:'sleep'}).error,null);const empty=buildClientProgress({}, {},today);assert.equal(stat(empty,'weight').status,'missing');assert.equal(selectClientSeries(empty,{metric:'weight'}).error,null);
});
test('allmetricoptions have selectable series andselectiondoesnotmutate them',()=>{
 const model=buildClientProgress({daily:[row(today,{gewicht:80})],workouts:[workout(today,[set(40,8)])]},{},today);
 for(const {key}of CLIENT_PROGRESS_METRICS){const selected=selectClientSeries(model,{metric:key,range:'all'});assert.ok(selected.series.length>0);assert.equal(selected.to,today);}
 const selected=selectClientSeries(model,{metric:'weight'});selected.series[0].points[0].value=999;assert.equal(model.series.weight[0].value,80);
});
