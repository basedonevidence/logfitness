import test from 'node:test';
import assert from 'node:assert/strict';
import { nutritionTargets, previousPerformance, remainingRestSeconds, exerciseHistory, heaviestSet } from '../assets/features/client/training-helpers.js';

test('missing or partial coach targets never invent nutrition advice',()=>{
 assert.deepEqual(nutritionTargets(null),{kcal:null,eiwit:null,kh:null,vet:null,vezels:null});
 assert.deepEqual(nutritionTargets({target_kcal:2100,target_eiwit:'150,5',target_kh_g:0,target_vet_g:'bad'}),{kcal:2100,eiwit:150.5,kh:null,vet:null,vezels:null});
});
test('previous performance chooses the most recent actual exercise and excludes current receipt',()=>{
 const row=(id,date,exercise,kg)=>({id,log_date:date,data:{sets:[{exercise_id:exercise,reps:8,weight_kg:kg}]}});
 const rows=[row(1,'2026-08-01','squat',70),row(2,'2026-08-09','bench',50),row(3,'2026-08-08','squat',80),row(4,'2026-08-10','squat',90)];
 assert.equal(previousPerformance(rows,'squat',{excludeId:4}).sets[0].weight_kg,80);
 assert.equal(previousPerformance(rows,'deadlift'),null);
 assert.equal(rows[0].id,1);
});
test('previous performance does not treat an original swapped exercise as performed',()=>{
 assert.equal(previousPerformance([{id:1,log_date:'2026-08-01',data:{sets:[{exercise_id:'leg-press',original_exercise_id:'squat'}]}}],'squat'),null);
});
test('rest timer uses the deadline across background pauses and never becomes negative',()=>{
 assert.equal(remainingRestSeconds(100000,1500),99);
 assert.equal(remainingRestSeconds(100000,99001),1);
 assert.equal(remainingRestSeconds(100000,150000),0);
 assert.equal(remainingRestSeconds(null,500),0);
});

const rij=(id,datum,sets,created='')=>({id,log_date:datum,created_at:created,data:{sets}});
const set=(exercise_id,reps,weight_kg,rpe=null)=>({exercise_id,reps,weight_kg,rpe});

test('exercise history lists every session with this exercise, newest first, and skips the others',()=>{
 const rows=[
  rij('1','2026-09-01',[set('squat',5,100),set('bench',8,60)]),
  rij('2','2026-09-08',[set('bench',8,62)]),
  rij('3','2026-09-05',[set('squat',5,105)]),
  rij('4','2026-09-10',[set('deadlift',3,140)]),
 ];
 const squat=exerciseHistory(rows,'squat');
 assert.deepEqual(squat.map(s=>s.date),['2026-09-05','2026-09-01']);
 assert.equal(squat[0].sets.length,1);
 // Sets van andere oefeningen uit dezelfde sessie horen er niet bij.
 assert.deepEqual(exerciseHistory(rows,'bench').map(s=>s.date),['2026-09-08','2026-09-01']);
 assert.equal(exerciseHistory(rows,'bench')[1].sets.length,1);
 // Een oefening die nooit gelogd is, geeft een lege lijst, geen fout.
 assert.deepEqual(exerciseHistory(rows,'onbekend'),[]);
 // De eerste regel is altijd wat 'vorige keer' toont.
 assert.deepEqual(squat[0],previousPerformance(rows,'squat'));
});

test('exercise history respects the limit and the excluded session',()=>{
 const rows=Array.from({length:30},(_,i)=>rij(String(i),`2026-08-${String(i+1).padStart(2,'0')}`,[set('squat',5,100+i)]));
 assert.equal(exerciseHistory(rows,'squat').length,20);
 assert.equal(exerciseHistory(rows,'squat',{limit:3}).length,3);
 // De sessie die nu open staat telt niet mee als historiek.
 const zonder=exerciseHistory(rows,'squat',{excludeId:'29'});
 assert.ok(!zonder.some(s=>s.date==='2026-08-30'));
});

test('heaviest set ignores empty weights and breaks ties on reps, then on the earliest date',()=>{
 assert.equal(heaviestSet([]),null);
 assert.equal(heaviestSet(null),null);
 // Een set zonder gewicht is geen record.
 assert.equal(heaviestSet([{date:'2026-09-01',sets:[set('squat',5,'')]}]),null);
 const zwaarste=heaviestSet([
  {date:'2026-09-01',sets:[set('squat',5,100),set('squat',3,110)]},
  {date:'2026-09-08',sets:[set('squat',8,105)]},
 ]);
 assert.deepEqual({kg:zwaarste.kg,reps:zwaarste.reps,date:zwaarste.date},{kg:110,reps:3,date:'2026-09-01'});
 // Bij gelijk gewicht wint meer herhalingen.
 assert.equal(heaviestSet([{date:'2026-09-01',sets:[set('x',5,100)]},{date:'2026-09-02',sets:[set('x',8,100)]}]).reps,8);
 // Bij gelijk gewicht en gelijke reps wint de eerste keer dat het gehaald werd.
 assert.equal(heaviestSet([{date:'2026-09-02',sets:[set('x',5,100)]},{date:'2026-09-01',sets:[set('x',5,100)]}]).date,'2026-09-01');
 // Komma's uit een toetsenbord mogen geen NaN geven.
 assert.equal(heaviestSet([{date:'2026-09-01',sets:[set('x',5,'62,5')]}]).kg,62.5);
});
