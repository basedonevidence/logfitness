import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {createServices} from '../../assets/services/core.js';
const settings=localSettings();
const connect=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const admin=connect(settings.serverKey),check=result=>{if(result.error)throw result.error;return result.data;};
async function login(email){const {properties}=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=connect(settings.publicKey);check(await db.auth.verifyOtp({email,token:properties.email_otp,type:'email'}));return db;}
const program=(id,extra={})=>({program_id:id,program_name:'Eigen schema',description:'',status:'concept',source:'kompas',request_id:randomUUID(),workouts:[{workout_id:randomUUID(),workout_name:'Dag 1',workout_focus:'',duration_min:null,rpe_range:'',exercises:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',sets:3,reps_target:'8',weight_target_kg:null,notes:'',rest_seconds:90,rpe_target:7}]}],...extra});
test('Kompas access, program ownership and idempotent saves are enforced by the database',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),users={},sessions=[];
 try{
  for(const [name,role] of [['coachA','coach'],['coachB','coach'],['alice','client'],['bob','client']]){
   users[name]=check(await admin.auth.admin.createUser({email:`kompas-${run}-${name.toLowerCase()}@mdk.example.test`,email_confirm:true,user_metadata:{voornaam:name,synthetic:true}})).user;
   check(await admin.from('profiles').update({role}).eq('id',users[name].id));
  }
  check(await admin.from('profiles').update({coach_id:users.coachA.id}).eq('id',users.alice.id));
  check(await admin.from('profiles').update({coach_id:users.coachB.id}).eq('id',users.bob.id));
  const alice=await login(users.alice.email),bob=await login(users.bob.email),coachA=await login(users.coachA.email),coachB=await login(users.coachB.email);sessions.push(alice,bob,coachA,coachB);
  const services=(db,name,role)=>createServices({client:db,getSession:async()=>({user:users[name],role,aal:'aal1'})});
  const as=services(alice,'alice','client'),bs=services(bob,'bob','client'),ca=services(coachA,'coachA','coach'),cb=services(coachB,'coachB','coach');
  await t.test('default state is coached without access; only self, assigned coach or admin may read it',async()=>{
   const state=await as.getKompasAccess();assert.equal(state.mode,'begeleiding');assert.equal(state.enabled,false);assert.equal(state.version,1);
   assert.equal((await bob.rpc('kompas_access_state',{p_user_id:users.alice.id})).error?.message,'FORBIDDEN');
   assert.equal((await coachB.rpc('kompas_access_state',{p_user_id:users.alice.id})).error?.message,'FORBIDDEN');
   assert.ok((await connect(settings.publicKey).rpc('kompas_access_state',{p_user_id:users.alice.id})).error,'anonymous cannot read');
   assert.equal((await coachA.rpc('kompas_access_state',{p_user_id:users.alice.id})).data.mode,'begeleiding');
  });
  await t.test('client without access cannot save a Kompas program; coach program ids stay coach-owned',async()=>{
   await assert.rejects(()=>as.saveKompasProgram(program(randomUUID())),/nog niet actief/);
   assert.ok((await alice.from('programs').insert({user_id:users.alice.id,data:{...program(randomUUID()),source:undefined}})).error);
   await assert.rejects(()=>as.saveKompasTargets({target_kcal:'2000'}),/nog niet actief/);
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,data:{target_kcal:2000}})).error?.message,'KOMPAS_REQUIRED');
  });
  let requestId=randomUUID(),enabled;
  await t.test('assigned coach enables Kompas idempotently; strangers and wrong versions are rejected',async()=>{
   await assert.rejects(()=>cb.setKompasMode({requestId:randomUUID(),userId:users.alice.id,action:'enable',expectedVersion:1}),/geen toegang/);
   await assert.rejects(()=>bs.setKompasMode({requestId:randomUUID(),userId:users.alice.id,action:'enable',expectedVersion:1}),/alleen voor je coach/);
   await assert.rejects(()=>ca.setKompasMode({requestId:randomUUID(),userId:users.coachB.id,action:'enable',expectedVersion:1}),/geen toegang/,'a coach is never a manageable target');
   await assert.rejects(()=>ca.setKompasMode({requestId:randomUUID(),userId:users.alice.id,action:'enable',expectedVersion:5}),/intussen gewijzigd/);
   enabled=await ca.setKompasMode({requestId,userId:users.alice.id,action:'enable',expectedVersion:1});
   assert.equal(enabled.mode,'kompas');assert.equal(enabled.enabled,true);assert.equal(enabled.grant_status,'active');assert.equal(enabled.version,2);assert.equal(enabled.changed_by,users.coachA.id);
   const replay=await ca.setKompasMode({requestId,userId:users.alice.id,action:'enable',expectedVersion:1});assert.deepEqual(replay,enabled);
   await assert.rejects(()=>ca.setKompasMode({requestId,userId:users.alice.id,action:'disable',expectedVersion:1}),/al voor een andere wijziging/);
   assert.equal((await as.getKompasAccess()).enabled,true);
   const profile=check(await admin.from('klant_profielen').select('workflow_flags,email').eq('user_id',users.alice.id).single());
   assert.equal(profile.workflow_flags.begeleidingstype,'kompas');assert.equal(profile.workflow_flags.kompas_toegang,true);assert.equal(profile.email,users.alice.email);
   assert.equal(check(await admin.from('profiles').select('role').eq('id',users.alice.id).single()).role,'client','no role escalation');
  });
  let saved;
  await t.test('entitled client saves own program versions once per request id; coach ids cannot be hijacked',async()=>{
   const draft=program(randomUUID());
   saved=await as.saveKompasProgram(draft);assert.equal(saved.data.source,'kompas');assert.equal(saved.data.authored_by,'client');assert.equal(saved.created_by,users.alice.id);
   const again=await as.saveKompasProgram(draft);assert.equal(again.id,saved.id,'same request id returns the first committed version');
   const second=await as.saveKompasProgram({...draft,request_id:randomUUID(),status:'actief',program_name:'Eigen schema v2'});assert.notEqual(second.id,saved.id);
   const versions=check(await alice.from('programs').select('id').eq('user_id',users.alice.id));assert.equal(versions.length,2);
   const coachProgram=check(await coachA.from('programs').insert({user_id:users.alice.id,data:{...program('coach-plan'),source:undefined,status:'actief'}}).select().single());
   await assert.rejects(()=>as.saveKompasProgram(program('coach-plan')),/door je coach gemaakt/);
   assert.equal(check(await alice.from('programs').select('id').eq('user_id',users.alice.id)).length,3);
   assert.ok((await alice.from('programs').insert({user_id:users.alice.id,data:program(randomUUID(),{status:'gek'})})).error,'unsupported status rejected');
   assert.ok((await bob.from('programs').select('id').eq('user_id',users.alice.id)).data.length===0,'other client cannot read');
   assert.equal(check(await coachA.from('programs').select('id').eq('user_id',users.alice.id)).length,3,'assigned coach reads all versions');
   assert.ok(coachProgram.id);
   // The coach may save a new version of the client's Kompas program; the copied request identity must not collide.
   const coachVersion=await ca.saveProgram(users.alice.id,{...second.data,program_name:'Door coach bijgestuurd'});
   assert.equal(coachVersion.data.source,'kompas');assert.equal('request_id' in coachVersion.data,false);assert.equal('authored_by' in coachVersion.data,false);assert.equal(coachVersion.created_by,users.coachA.id);
   const afterCoach=await as.saveKompasProgram({...coachVersion.data,request_id:randomUUID(),status:'actief'});assert.equal(afterCoach.data.authored_by,'client');assert.equal(afterCoach.data.program_name,'Door coach bijgestuurd');
   assert.equal(check(await alice.from('programs').select('id').eq('user_id',users.alice.id)).length,5);
  });
  await t.test('entitled client appends own nutrition targets; coach-owned fields and other clients stay protected',async()=>{
   const coachVersion=await ca.saveRecord('targets',{user_id:users.alice.id,valid_from:'2026-09-01',data:{target_kcal:2200,target_eiwit_g:150,target_eiwit:150,fase:'cut',doel:'Vet verliezen',adherence:{workouts_per_week:3,checkins_per_week:5,nutrition_days_per_week:5}}});
   assert.equal(coachVersion.set_by,users.coachA.id);
   const mine=await as.saveKompasTargets({target_kcal:'2300',target_eiwit_g:'170,5',target_kh_g:'',target_vet_g:'70',target_vezels_g:''});
   assert.equal(mine.set_by,users.alice.id);assert.equal(mine.data.authored_by,'client');assert.equal(mine.data.target_kcal,2300);assert.equal(mine.data.target_eiwit_g,170.5);assert.equal(mine.data.target_eiwit,170.5,'legacy alias follows the new value');assert.equal(mine.data.target_kh_g,null);
   assert.equal(mine.data.fase,'cut');assert.equal(mine.data.doel,'Vet verliezen');assert.deepEqual(mine.data.adherence,{workouts_per_week:3,checkins_per_week:5,nutrition_days_per_week:5});
   assert.equal((await as.getTargets()).id,mine.id,'the client version is now the current one');assert.equal((await ca.getTargets(users.alice.id)).id,mine.id,'the coach sees the same version');
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,data:{target_kcal:2000,fase:'surplus',doel:'Vet verliezen',adherence:mine.data.adherence}})).error?.message,'KOMPAS_TARGET_FIELDS','coach fields cannot change');
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,data:{...mine.data,gewicht_kg:80}})).error?.message,'KOMPAS_TARGET_FIELDS','unknown keys cannot be added');
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,data:{...mine.data,target_kcal:-5}})).error?.message,'VALIDATION');
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,data:{...mine.data,target_kcal:'2000'}})).error?.message,'VALIDATION','numbers only');
   assert.equal((await alice.from('targets').insert({user_id:users.alice.id,valid_from:'2026-01-01',data:{...mine.data}})).error?.message,'VALIDATION','no back-dated versions');
   await assert.rejects(()=>as.saveKompasTargets({target_kcal:'',target_eiwit_g:''}),/minstens één/);
   assert.ok((await bob.from('targets').insert({user_id:users.alice.id,data:{target_kcal:2000}})).error,'another client cannot write');
   check(await alice.from('targets').update({data:{target_kcal:1}}).eq('id',mine.id));
   assert.equal(check(await alice.from('targets').select('data').eq('id',mine.id).single()).data.target_kcal,2300,'versions are append-only for the client');
   await assert.rejects(()=>ca.saveKompasTargets({target_kcal:'2100'}),/Alleen de klant zelf/);
   const coachAgain=await ca.saveRecord('targets',{user_id:users.alice.id,valid_from:mine.valid_from,data:{...mine.data,fase:'maintenance'}});assert.equal(coachAgain.set_by,users.coachA.id);
   assert.equal(check(await coachA.from('targets').select('id').eq('user_id',users.alice.id)).length,3);
  });
  await t.test('back to coaching stops access immediately while programs and logs stay',async()=>{
   const disabled=await ca.setKompasMode({requestId:randomUUID(),userId:users.alice.id,action:'disable',expectedVersion:2});
   assert.equal(disabled.mode,'begeleiding');assert.equal(disabled.enabled,false);assert.equal(disabled.grant_status,'cancelled');assert.equal(disabled.version,3);
   await assert.rejects(()=>as.saveKompasProgram(program(randomUUID())),/nog niet actief/);
   await assert.rejects(()=>as.saveKompasTargets({target_kcal:'2000'}),/nog niet actief/);
   assert.equal(check(await alice.from('programs').select('id').eq('user_id',users.alice.id)).length,5,'existing programs remain readable');
   assert.equal(check(await alice.from('targets').select('id').eq('user_id',users.alice.id)).length,3,'own target versions remain readable');
   const profile=check(await admin.from('klant_profielen').select('workflow_flags').eq('user_id',users.alice.id).single());assert.equal(profile.workflow_flags.begeleidingstype,'begeleiding');assert.equal(profile.workflow_flags.kompas_toegang,false);
  });
  await t.test('AI ledger accepts the Kompas actions with their own quota',async()=>{
   const claim=check(await admin.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:randomUUID(),p_action:'kompas_advice',p_fingerprint:'a'.repeat(64)}));assert.equal(claim.state,'claimed');
   assert.equal(check(await admin.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:randomUUID(),p_action:'unknown',p_fingerprint:'a'.repeat(64)})).state,'conflict');
   const sectionId=randomUUID();assert.equal(check(await admin.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:sectionId,p_action:'kompas_section',p_fingerprint:'b'.repeat(64)})).state,'claimed');
   assert.equal(check(await admin.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:sectionId,p_action:'kompas_section',p_fingerprint:'b'.repeat(64)})).state,'pending','same identity returns the ledger entry');
   assert.equal(check(await admin.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:sectionId,p_action:'kompas_section',p_fingerprint:'c'.repeat(64)})).state,'conflict','another day or section conflicts');
   assert.ok((await alice.rpc('claim_ai_request',{p_user_id:users.alice.id,p_request_id:randomUUID(),p_action:'kompas_advice',p_fingerprint:'a'.repeat(64)})).error,'clients cannot claim directly');
  });
 }finally{
  for(const db of sessions)await db.auth.signOut({scope:'local'});
  for(const user of Object.values(users))await admin.auth.admin.deleteUser(user.id);
 }
});
