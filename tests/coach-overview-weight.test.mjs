import test from 'node:test';
import assert from 'node:assert/strict';
import {recordedWeight,latestOverviewWeight} from '../assets/features/coach/client-overview-model.js';
import {summarizeRosterClient} from '../assets/features/coach/roster-summary.js';
const row=(log_date,data)=>({log_date,data});
test('current baseline/form weight field matches roster 78kg on same date',()=>{
 const metrics=[row('2026-09-09',{type:'tanita',weight:78,fat:20,muscle:58})];
 const summary=latestOverviewWeight({metrics});assert.deepEqual(summary,{weight:78,log_date:'2026-09-09',source:'metrics'});
 assert.equal(summary.weight,summarizeRosterClient({id:'fixture'},{metrics},{},'2026-09-09').weight.latest);
});
test('all existing legacy aliases and decimal comma are accepted without defaults',()=>{
 for(const key of ['gewicht_kg','gewicht','weight_kg','weight','tanitaGewicht'])assert.equal(recordedWeight({[key]:'78,5'}),78.5);
 for(const data of [{},{weight:null},{weight:''},{weight:'  '},{weight:0},{weight:-1},{weight:'NaN'},{weight:'78kg'},{weight:true},{muscle:58}])assert.equal(recordedWeight(data),null);
 assert.equal(recordedWeight({weight_kg:'',weight:78}),78);
});
test('newest valid recorded day wins and body measurement wins same-day check-in',()=>{
 const daily=[row('2026-09-09',{gewicht:79}),row('2026-09-08',{gewicht:80})],metrics=[row('2026-09-08',{weight:78})];
 assert.deepEqual(latestOverviewWeight({daily,metrics}),{weight:79,log_date:'2026-09-09',source:'daily'});
 metrics.push(row('2026-09-09',{weight:78.5}));assert.deepEqual(latestOverviewWeight({daily,metrics}),{weight:78.5,log_date:'2026-09-09',source:'metrics'});
});
test('missing/invalid measurements remain unknown and do not overwrite an older valid measurement',()=>{
 assert.equal(latestOverviewWeight(),null);assert.equal(latestOverviewWeight({metrics:[row('2026-09-09',{fat:20})]}),null);
 assert.equal(latestOverviewWeight({metrics:[row('2026-09-09',{weight:'bad'}),row('2026-09-08',{weight:78})]}).log_date,'2026-09-08');
});
