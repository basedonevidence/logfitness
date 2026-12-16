import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {createServices,today} from '../../assets/services/core.js';
const settings=localSettings();
const client=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const admin=client(settings.serverKey);
const check=result=>{if(result.error)throw result.error;return result.data;};
async function login(email){const data=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=client(settings.publicKey);check(await db.auth.verifyOtp({email,token:data.properties.email_otp,type:'email'}));return db;}
test('real isolated coaching lifecycle and direct Data API authorization',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),users={},sessions=[];
 try{
  for(const [name,role] of [['coachA','coach'],['coachB','coach'],['alice','client'],['bob','client'],['admin','admin']]){
   const email=`${name.toLowerCase()}.${run}@mdk.example.test`;
   users[name]=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{voornaam:name,role:'admin'}})).user;
   assert.equal(check(await admin.from('profiles').select('role').eq('id',users[name].id).single()).role,'client','user metadata cannot assign a role');
   check(await admin.from('profiles').update({role}).eq('id',users[name].id));
  }
  for(const [name,coach] of [['alice','coachA'],['bob','coachB']])check(await admin.from('profiles').update({coach_id:users[coach].id}).eq('id',users[name].id));
  await t.test('real OTP endpoint accepts existing account and blocks public signup',async()=>{
   const anonymous=client(settings.publicKey);
   check(await anonymous.auth.signInWithOtp({email:users.alice.email,options:{shouldCreateUser:false}}));
   const denied=await anonymous.auth.signInWithOtp({email:`unknown.${run}@mdk.example.test`,options:{shouldCreateUser:true}});
   assert.ok(denied.error,'public account creation must remain disabled');
  });
  const alice=await login(users.alice.email),coach=await login(users.coachA.email),bob=await login(users.bob.email),otherCoach=await login(users.coachB.email),adminUser=await login(users.admin.email);sessions.push(alice,coach,bob,otherCoach,adminUser);
  const services=(db,name,role)=>createServices({client:db,getSession:async()=>({user:users[name],role,aal:check(await db.auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel})});
  const as=services(alice,'alice','client'),cs=services(coach,'coachA','coach');
  await t.test('client own writes, cross-account read/write rejection and no role escalation',async()=>{
   const saved=await as.saveRecord('daily_logs',{log_date:today(),data:{energie:8,notitie:'Integration test'}});assert.equal(saved.user_id,users.alice.id);
   assert.equal(check(await bob.from('daily_logs').select('*').eq('user_id',users.alice.id)).length,0);
   assert.ok((await bob.from('daily_logs').insert({user_id:users.alice.id,log_date:today(),data:{}})).error);
   assert.ok((await alice.from('profiles').update({role:'admin'}).eq('id',users.alice.id)).error);assert.equal(check(await alice.from('profiles').select('role').eq('id',users.alice.id).single()).role,'client');
   assert.ok((await alice.from('feedback').insert({user_id:users.alice.id,log_date:today(),data:{text:'forged'}})).error);
  });
  await t.test('coach email OTP session is scoped to assigned client',async()=>{
   assert.equal(check(await coach.auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel,'aal1');
   const clients=await cs.listClients();assert.ok(clients.some(c=>c.id===users.alice.id));assert.ok(!clients.some(c=>c.id===users.bob.id));
   assert.equal(check(await otherCoach.from('daily_logs').select('*').eq('user_id',users.alice.id)).length,0);
   assert.ok((await coach.from('daily_logs').insert({user_id:users.bob.id,log_date:today(),data:{}})).error);
   const all=await services(adminUser,'admin','admin').listClients();assert.ok(all.some(c=>c.id===users.alice.id)&&all.some(c=>c.id===users.bob.id));
  });
  await t.test('private draft → published feedback → reload in client; notes remain private',async()=>{
   const draft=await cs.saveFeedback(users.alice.id,{log_date:today(),text:'Goed gewerkt',status:'draft'});
   assert.equal((await as.listFeedback()).length,0);
   await cs.saveRecord('coach_notes',{user_id:users.alice.id,log_date:today(),data:{text:'Privécontext'}});
   assert.equal(check(await alice.from('coach_notes').select('*')).length,0);
   await cs.saveFeedback(users.alice.id,{id:draft.id,log_date:today(),text:'Goed gewerkt',actions:'Volgende workout',status:'published'});
   const reloaded=await login(users.alice.email);sessions.push(reloaded);
   const feedback=await services(reloaded,'alice','client').listFeedback();assert.equal(feedback.length,1);assert.equal(feedback[0].data.actions,'Volgende workout');
  });
  await t.test('nutrition retry returns original record; server delete is visible to coach',async()=>{
   const row={log_date:today(),request_id:randomUUID(),data:{items:[{name:'Test',kcal:300}]}};
   const one=await as.saveRecord('nutrition_logs',row),two=await as.saveRecord('nutrition_logs',row);assert.equal(one.id,two.id);
   assert.equal((await cs.listRecords('nutrition_logs',{userId:users.alice.id})).length,1);
   await as.deleteRecord('nutrition_logs',one.id);assert.equal((await cs.listRecords('nutrition_logs',{userId:users.alice.id})).length,0);
  });
  await t.test('program versions preserve historical workout data and reject client writes',async()=>{
   const program={program_id:'test',program_name:'Original',status:'actief',start_date:today(),weeks_total:6,workouts:[{workout_id:'w1',workout_name:'Full body',exercises:[{exercise_id:'e1',sets:3,reps_target:'8',weight_target_kg:20}]}]};
   await cs.saveProgram(users.alice.id,program);
   await as.saveRecord('workout_logs',{log_date:today(),request_id:randomUUID(),data:{program_id:'test',sets:[{exercise_id:'e1',reps:8,weight_kg:20}]}});
   await cs.saveProgram(users.alice.id,{...program,program_name:'Revision'});
   assert.equal((await as.listPrograms())[0].data.program_name,'Revision');assert.equal((await as.listRecords('workout_logs'))[0].data.sets[0].weight_kg,20);
   assert.ok((await alice.from('programs').insert({user_id:users.alice.id,data:program})).error);
  });
  await t.test('complete pagination beyond REST default max rows',async()=>{
   const rows=Array.from({length:1101},(_,n)=>({user_id:users.alice.id,log_date:today(),request_id:randomUUID(),data:{n}}));check(await admin.from('nutrition_logs').insert(rows));
   assert.equal((await cs.listAllRecords('nutrition_logs',{userId:users.alice.id})).length,1101);
  });
 }finally{
  for(const db of sessions)await db.auth.signOut();
  for(const user of Object.values(users).reverse())check(await admin.auth.admin.deleteUser(user.id));
 }
});
