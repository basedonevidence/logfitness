import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIntake,intakeSummary,latestKompasPrograms,versionCount,programSummary,executable,validateQuestion,bewaarPoging} from '../assets/features/client/kompas-model.js';
import {validateAdviceResult,kompasProgramPrompt} from '../lib/server/ai-model.mjs';
test('intake validation keeps only supported choices and bounded free text',()=>{
 const intake=validateIntake({goal:'kracht',experience:'beginner',days_per_week:'3',equipment:['dumbbells','dumbbells','bands'],limitations:' knie ',notes:''});
 assert.deepEqual(intake,{goal:'kracht',experience:'beginner',days_per_week:3,equipment:['dumbbells','bands'],limitations:'knie',notes:''});
 assert.throws(()=>validateIntake({goal:'x',experience:'beginner',days_per_week:3,equipment:['gym']}),/doel/);
 assert.throws(()=>validateIntake({goal:'kracht',experience:'beginner',days_per_week:8,equipment:['gym']}),/1 tot 7/);
 assert.throws(()=>validateIntake({goal:'kracht',experience:'beginner',days_per_week:3,equipment:[]}),/materiaal/);
 assert.throws(()=>validateIntake({goal:'kracht',experience:'beginner',days_per_week:3,equipment:['gym'],limitations:'x'.repeat(601)}),/600/);
 assert.equal(intakeSummary(intake),'Sterker worden · 3× per week · Beginner · Dumbbells, Weerstandsbanden');
 assert.match(kompasProgramPrompt(intake),/Beperkingen of klachten .*: knie/);
});
test('only the newest version of each Kompas program is listed; coach programs stay out',()=>{
 const rows=[
  {id:1,created_at:'2026-09-01T10:00:00Z',data:{program_id:'a',source:'kompas',status:'concept',program_name:'Eerste'}},
  {id:2,created_at:'2026-09-02T10:00:00Z',data:{program_id:'a',source:'kompas',status:'actief',program_name:'Tweede'}},
  {id:3,created_at:'2026-09-03T10:00:00Z',data:{program_id:'b',status:'actief',program_name:'Coach'}},
 ];
 const latest=latestKompasPrograms(rows);
 assert.equal(latest.length,1);assert.equal(latest[0].data.program_name,'Tweede');assert.equal(versionCount(rows,'a'),2);
 assert.equal(programSummary({workouts:[{exercises:[{},{}]},{exercises:[{}]}]}),'2 trainingen, 3 oefeningen');
 assert.equal(executable('concept'),false);assert.equal(executable('actief'),true);
});
test('advice validation trims, bounds and keeps facts separate from estimates',()=>{
 const result=validateAdviceResult({answer:' Train lichter. ',facts_used:['Energie 4/10 op 10 sep',''],estimates:['Herstel duurt 2 dagen'],next_step:'Wandel 20 minuten',caution:''});
 assert.deepEqual(result,{answer:'Train lichter.',facts_used:['Energie 4/10 op 10 sep'],estimates:['Herstel duurt 2 dagen'],next_step:'Wandel 20 minuten',caution:''});
 assert.throws(()=>validateAdviceResult({answer:'',facts_used:[],estimates:[],next_step:'',caution:''}));
 assert.throws(()=>validateAdviceResult({answer:'x',facts_used:'nope',estimates:[],next_step:'',caution:''}));
 assert.throws(()=>validateQuestion('kort'),/10 tekens/);assert.equal(validateQuestion('  Moet ik   lichter trainen?  '),'Moet ik lichter trainen?');
});
test('een schema opnieuw versturen houdt zijn nummer; is er iets gewijzigd, dan krijgt het een nieuw',()=>{
 let n=0;const nummer=()=>`nr-${++n}`,schema={program_name:'Basis',workouts:[{sets:3}]};
 const eerste=bewaarPoging(null,schema,nummer);assert.equal(eerste.nummer,'nr-1');
 assert.equal(bewaarPoging(eerste,structuredClone(schema),nummer),eerste);
 const tweede=bewaarPoging(eerste,{...schema,workouts:[{sets:4}]},nummer);assert.equal(tweede.nummer,'nr-2');
 // Terug naar hoe het was: de tweede versie kan intussen de nieuwste zijn, dus ook dat is een nieuwe.
 assert.equal(bewaarPoging(tweede,schema,nummer).nummer,'nr-3');
 assert.match(bewaarPoging(null,schema).nummer,/^[0-9a-f-]{36}$/);
});
