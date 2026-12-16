import test from 'node:test';
import assert from 'node:assert/strict';
import {setsVingerafdruk} from '../assets/features/client/training-helpers.js';

// 12/12/2026: de pagina vergelijkt wat op het toestel staat met de bewaarde training. De databank geeft de sleutels
// in een andere volgorde terug; dat mag geen wijziging lijken. Een extra of gewijzigde set wel.
const set=(n,kg)=>({exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:n,reps:3,weight_kg:kg,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''});
test('zelfde sets in een andere sleutelvolgorde geven dezelfde vingerafdruk',()=>{
 const uitDatabank=[{rpe:null,reps:3,notes:'',set_num:1,weight_kg:90,exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',original_exercise_id:'',original_exercise_name:''}];
 assert.equal(setsVingerafdruk(uitDatabank),setsVingerafdruk([set(1,90)]));
});
test('een set erbij of een ander gewicht is een wijziging',()=>{
 assert.notEqual(setsVingerafdruk([set(1,90),set(2,90)]),setsVingerafdruk([set(1,90)]));
 assert.notEqual(setsVingerafdruk([set(1,92.5)]),setsVingerafdruk([set(1,90)]));
});
test('ontbrekende of lege waarden tellen als leeg',()=>{
 assert.equal(setsVingerafdruk(undefined),'[]');
 assert.equal(setsVingerafdruk([{...set(1,90),rpe:undefined}]),setsVingerafdruk([set(1,90)]));
});
