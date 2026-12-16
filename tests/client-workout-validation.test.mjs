import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkoutSet, prescriptionDetails } from '../assets/features/client/workout-validation.js';
import { previousPerformance } from '../assets/features/client/training-helpers.js';
test('workout logging preserves real zero load and unknown RPE with canonical numeric payload',()=>{
 assert.deepEqual(validateWorkoutSet({reps:'8',kg:'0',rpe:''}),{reps:8,weight_kg:0,rpe:null});
 assert.deepEqual(validateWorkoutSet({reps:12,kg:'12,5',rpe:'8,5'}),{reps:12,weight_kg:12.5,rpe:8.5});
});
test('empty,negative,non-finite,fractional reps or partial numeric text never convert into stored zero',()=>{
 for(const reps of ['',-1,'NaN','Infinity','8x',1.5,1001])assert.throws(()=>validateWorkoutSet({reps,kg:20,rpe:8}));
 for(const kg of ['',-1,'NaN','Infinity','20kg',1501])assert.throws(()=>validateWorkoutSet({reps:8,kg,rpe:8}));
 for(const rpe of [-1,0,11,'NaN','8x'])assert.throws(()=>validateWorkoutSet({reps:8,kg:20,rpe}));
});
test('invalid field identity supports inline focus,error and accessible descriptions',()=>{
 for(const [field,value]of [['reps',''],['kg',''],['rpe','11']]){try{validateWorkoutSet({reps:8,kg:20,rpe:8,[field]:value});assert.fail('Expected validation failure');}catch(error){assert.equal(error.field,field);}}
});
test('rich prescriptions show known notes,rest and RPE equally for custom or library slots',()=>{
 const content={notes:'Tempo rustig.\nVolledige beweging.',rest_seconds:75,rpe_target:7.5};
 assert.deepEqual(prescriptionDetails({exercise_id:'custom:stable',...content}),prescriptionDetails({exercise_id:'ex_001',...content}));
 assert.deepEqual(prescriptionDetails(content),{notes:content.notes,restSeconds:75,rpeTarget:7.5});
 assert.deepEqual(prescriptionDetails({rest_seconds:0,rpe_target:8}),{notes:'',restSeconds:0,rpeTarget:8});
});
test('missing or invalid prescription never invents a coach instruction or timer',()=>{
 assert.deepEqual(prescriptionDetails({}),{notes:'',restSeconds:null,rpeTarget:null});
 assert.deepEqual(prescriptionDetails({notes:{text:'wrong shape'},rest_seconds:-1,rpe_target:99}),{notes:'',restSeconds:null,rpeTarget:null});
});
test('actual swapped exercise history remains separate from original prescribed exercise',()=>{
 const rows=[{id:2,log_date:'2026-09-09',data:{sets:[{exercise_id:'alternate',original_exercise_id:'custom:stable',reps:8,weight_kg:20}]}},{id:1,log_date:'2026-09-08',data:{sets:[{exercise_id:'custom:stable',reps:10,weight_kg:10}]}}];
 assert.equal(previousPerformance(rows,'alternate').date,'2026-09-09');
 assert.equal(previousPerformance(rows,'custom:stable').date,'2026-09-08');
 assert.equal(previousPerformance(rows,'alternate',{excludeId:2}),null);
});
