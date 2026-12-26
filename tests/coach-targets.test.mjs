import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTargetInput, targetValue, targetFields, adherenceFields, adherenceValue } from '../assets/features/coach/target-fields.js';
const options={today:'2026-09-09',minDate:'2026-09-01'};
const input={valid_from:'2026-09-09',target_kcal:'2250',target_eiwit_g:'150',target_kh_g:'',target_vet_g:'65.5',target_vezels_g:'',target_stappen:'8000',fase:'maintenance',doel:'Sterker worden'};
test('targets preserve client context, optional nulls, numeric values and zero',()=>{
 const previous={custom:{key:'keep'},target_eiwit:100,gewicht_kg:84};
 const row=parseTargetInput({...input,target_eiwit_g:'0'},previous,options);
 assert.equal(row.data.target_eiwit_g,0);assert.equal(row.data.target_eiwit,0);
 assert.equal(row.data.target_kh_g,null);assert.equal(row.data.target_vet_g,65.5);
 assert.deepEqual(row.data.custom,{key:'keep'});assert.equal(row.data.gewicht_kg,84);
 assert.equal(row.valid_from,input.valid_from);assert.equal(previous.target_eiwit,100);
});
test('clearing a target also clears legacy aliases and never fabricates defaults',()=>{
 const row=parseTargetInput({...input,target_eiwit_g:''},{target_eiwit:120},options);
 assert.equal(row.data.target_eiwit_g,null);assert.equal(row.data.target_eiwit,null);
 const field=targetFields.find(f=>f.key==='target_eiwit_g');
 assert.equal(targetValue({target_eiwit_g:null,target_eiwit:120},field),'');
 assert.equal(targetValue({target_eiwit:120},field),120);
});
test('invalid, future or older effective dates cannot silently replace current targets',()=>{
 for(const valid_from of ['2026-02-30','2026-09-10','2026-08-31','09/09/2026',''])
  assert.throws(()=>parseTargetInput({...input,valid_from},{},options),/ingangsdatum/);
 assert.doesNotThrow(()=>parseTargetInput({...input,valid_from:'2024-02-29'},{},{today:'2026-09-09'}));
});
test('non-finite, negative, oversized and fractional count inputs are rejected',()=>{
 for(const target_kcal of ['-1','Infinity','15001','2.5','abc'])
  assert.throws(()=>parseTargetInput({...input,target_kcal},{},options),/Energie/);
 assert.throws(()=>parseTargetInput({...input,target_stappen:'2500.5'},{},options),/Stappen/);
});
test('unknown existing phase survives, arbitrary new phase and empty targets do not',()=>{
 assert.equal(parseTargetInput({...input,fase:'oude-fase'},{fase:'oude-fase'},options).data.fase,'oude-fase');
 assert.throws(()=>parseTargetInput({...input,fase:'injected'},{},options),/fase uit de lijst/);
 assert.throws(()=>parseTargetInput({valid_from:'2026-09-09'},{},options),/minstens één/);
});

const agreements = values => Object.fromEntries(adherenceFields.map(field => [`adherence_${field.key}`, values[field.key] ?? '']));
test('logging agreements never infer defaults and can be cleared on a new effective target version',()=>{
 const original={workouts_per_week:3,checkins_per_week:1,nutrition_days_per_week:7};
 assert.equal(parseTargetInput(input,{},options).data.adherence,undefined);
 assert.deepEqual(parseTargetInput(input,{adherence:original},options).data.adherence,original);
 assert.equal(parseTargetInput({...input,...agreements({})},{adherence:original},options).data.adherence,undefined);
 assert.deepEqual(original,{workouts_per_week:3,checkins_per_week:1,nutrition_days_per_week:7});
});
test('explicit zero and partial logging agreements remain distinct from not agreed',()=>{
 const row=parseTargetInput({...input,...agreements({workouts_per_week:0,checkins_per_week:2})},{},options);
 assert.deepEqual(row.data.adherence,{workouts_per_week:0,checkins_per_week:2,nutrition_days_per_week:null});
 assert.equal(adherenceValue(row.data,adherenceFields[0]),0);
 assert.equal(adherenceValue(row.data,adherenceFields[2]),'');
 assert.deepEqual(parseTargetInput({valid_from:input.valid_from,...agreements({workouts_per_week:3,checkins_per_week:0,nutrition_days_per_week:7})},{},options).data.adherence,{workouts_per_week:3,checkins_per_week:0,nutrition_days_per_week:7});
});
test('logging frequency rejects invalid values and keeps allzero explicitly nonapplicable',()=>{
 for(const field of adherenceFields){
  for(const invalid of ['-1','0.5','Infinity','NaN','abc',String(field.max+1)])
   assert.throws(()=>parseTargetInput({...input,[`adherence_${field.key}`]:invalid},{},options),/heel getal/);
  assert.equal(adherenceValue({adherence:{[field.key]:'3'}},field),'');
 }
 assert.deepEqual(parseTargetInput({...input,...agreements({workouts_per_week:0,checkins_per_week:0,nutrition_days_per_week:0})},{},options).data.adherence,{workouts_per_week:0,checkins_per_week:0,nutrition_days_per_week:0});
});
