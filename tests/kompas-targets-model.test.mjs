import test from 'node:test';
import assert from 'node:assert/strict';
import {KOMPAS_TARGET_FIELDS,currentTargetValue,validateKompasTargets,targetsAuthoredByClient} from '../assets/features/client/kompas-targets-model.js';
import {ADVICE_SECTIONS,SECTION_META,validateSection,sectionRequestId,normalizeSectionAdvice,adviceIsEmpty} from '../assets/features/client/kompas-advice-model.js';
import {validateSectionAdvice,sectionInstructions,sectionAdviceSchema} from '../lib/server/ai-model.mjs';
test('a Kompas client changes numbers only; coach fields and legacy aliases are carried over',()=>{
 const previous={target_kcal:2200,target_eiwit_g:150,target_eiwit:150,fase:'cut',doel:'Vet verliezen',adherence:{workouts_per_week:3},authored_by:'client'};
 const data=validateKompasTargets({target_kcal:'2300',target_eiwit_g:'170,5',target_kh_g:'',target_vet_g:'70',target_vezels_g:'30'},previous);
 assert.deepEqual(data,{target_kcal:2300,target_eiwit_g:170.5,target_eiwit:170.5,target_kh_g:null,target_vet_g:70,target_vezels_g:30,fase:'cut',doel:'Vet verliezen',adherence:{workouts_per_week:3}});
 assert.throws(()=>validateKompasTargets({target_kcal:'-5'},{}),/Energie/);
 assert.throws(()=>validateKompasTargets({target_kcal:'2000.5'},{}),/zonder decimalen/);
 assert.throws(()=>validateKompasTargets({target_eiwit_g:'1501'},{}),/0 en 1500/);
 assert.throws(()=>validateKompasTargets({target_kcal:'',target_eiwit_g:''},{fase:'cut'}),/minstens één/);
 assert.equal(currentTargetValue({target_eiwit:140},KOMPAS_TARGET_FIELDS[1]),140);
 assert.equal(currentTargetValue({target_eiwit_g:null,target_eiwit:140},KOMPAS_TARGET_FIELDS[1]),140);
 assert.equal(currentTargetValue({},KOMPAS_TARGET_FIELDS[0]),'');
 assert.equal(targetsAuthoredByClient({data:{authored_by:'client'}}),true);assert.equal(targetsAuthoredByClient({data:{}}),false);
});
test('section advice identity is deterministic per user, section and day and is a valid request id',async()=>{
 const a=await sectionRequestId('11111111-1111-4111-8111-111111111111','voeding','2026-09-12');
 assert.equal(a,await sectionRequestId('11111111-1111-4111-8111-111111111111','voeding','2026-09-12'));
 assert.match(a,/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.notEqual(a,await sectionRequestId('11111111-1111-4111-8111-111111111111','dagboek','2026-09-12'));
 assert.notEqual(a,await sectionRequestId('11111111-1111-4111-8111-111111111111','voeding','2026-09-13'));
 assert.notEqual(a,await sectionRequestId('22222222-2222-4222-8222-222222222222','voeding','2026-09-12'));
 // Per taal een eigen code (19/11/2026); Nederlands en geen taal geven de code van altijd.
 assert.equal(a,await sectionRequestId('11111111-1111-4111-8111-111111111111','voeding','2026-09-12',undefined,'nl'));
 assert.notEqual(a,await sectionRequestId('11111111-1111-4111-8111-111111111111','voeding','2026-09-12',undefined,'en'));
 assert.deepEqual(ADVICE_SECTIONS,['dagboek','voeding','training']);assert.equal(validateSection(' training '),'training');assert.throws(()=>validateSection('slaap'),/geldig onderdeel/);
 for(const section of ADVICE_SECTIONS)assert.ok(SECTION_META[section].button&&SECTION_META[section].title&&SECTION_META[section].hint);
 assert.ok(!Object.values(SECTION_META).some(meta=>/[—\p{Extended_Pictographic}]/u.test(Object.values(meta).join(' '))),'client copy has no em-dashes or emoji');
});
test('section advice output is bounded and trimmed on both server and client side',()=>{
 const result=validateSectionAdvice({opvalt:[' Gemiddeld 1850 kcal van de 2300 ','',' Eiwit 140 van de 180 g'],acties:['Voeg een eiwitrijke snack toe'],aanmoediging:' Je logt consequent, hou dat vast. '});
 assert.deepEqual(result,{opvalt:['Gemiddeld 1850 kcal van de 2300','Eiwit 140 van de 180 g'],acties:['Voeg een eiwitrijke snack toe'],aanmoediging:'Je logt consequent, hou dat vast.'});
 assert.throws(()=>validateSectionAdvice({opvalt:'x',acties:[],aanmoediging:''}),/gecontroleerd/);
 assert.throws(()=>validateSectionAdvice({opvalt:[],acties:['x'.repeat(401)],aanmoediging:''}),/gecontroleerd/);
 assert.throws(()=>validateSectionAdvice(null),/bruikbaar/);
 assert.deepEqual(sectionAdviceSchema.required,['opvalt','acties','aanmoediging']);
 assert.match(sectionInstructions('voeding'),/FOCUS voor dit advies: de voeding/);assert.match(sectionInstructions('dagboek'),/Geen macro-analyse/);assert.match(sectionInstructions('training'),/Zeg niets over voeding/);
 assert.throws(()=>sectionInstructions('x'),/geldig onderdeel/);
 assert.ok(!/—/.test(sectionInstructions('voeding')),'prompt asks for copy without em-dashes and contains none itself');
 const normalized=normalizeSectionAdvice({opvalt:['a','','b'],acties:null,aanmoediging:' z '});assert.deepEqual(normalized,{opvalt:['a','b'],acties:[],aanmoediging:'z'});
 assert.equal(adviceIsEmpty(normalizeSectionAdvice({})),true);assert.equal(adviceIsEmpty(normalized),false);
});
