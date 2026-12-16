import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {localSettings} from '../../scripts/local-db.mjs';
import {createAdminServices} from '../../assets/services/admin-core.js';
import {createSessionReader} from '../../assets/services/session-core.js';
const settings=localSettings();
const connect=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const operator=connect(settings.serverKey),check=result=>{if(result.error)throw result.error;return result.data;};
async function login(email){const {properties}=check(await operator.auth.admin.generateLink({type:'magiclink',email}));const db=connect(settings.publicKey);check(await db.auth.verifyOtp({email,token:properties.email_otp,type:'email'}));return db;}
function sql(query){const r=spawnSync('docker',['exec','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-At','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8',timeout:10000});if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();}
test('real local admin RPC authorization, atomic audit, conflicts and concurrency',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),users={},sessions=[];
 const profile=async name=>check(await operator.from('profiles').select('*').eq('id',users[name].id).single());
 try{
  for(const [name,role]of [['adminA','admin'],['adminB','admin'],['coachA','coach'],['coachB','coach'],['raceCoach','coach'],['alice','client'],['bob','client'],['raceClient','client']]){
   users[name]=check(await operator.auth.admin.createUser({email:`admin-${run}-${name.toLowerCase()}@mdk.example.test`,email_confirm:true,user_metadata:{voornaam:`${run} ${name}`,role:'admin'}})).user;
   check(await operator.from('profiles').update({role}).eq('id',users[name].id));
  }
  check(await operator.from('profiles').update({coach_id:users.coachA.id}).eq('id',users.alice.id));
  check(await operator.from('profiles').update({coach_id:users.coachB.id}).eq('id',users.bob.id));
  check(await operator.from('daily_logs').insert({user_id:users.alice.id,log_date:'2026-09-09',data:{test:true}}));
  const admin=await login(users.adminA.email),otherAdmin=await login(users.adminB.email),coach=await login(users.coachA.email),alice=await login(users.alice.email);sessions.push(admin,otherAdmin,coach,alice);
  const api=createAdminServices({client:admin,getSession:createSessionReader(admin)});
  await t.test('email OTP admin succeeds; anonymous/client/coach fail through direct RPC',async()=>{
   for(const db of [connect(settings.publicKey),coach,alice])assert.ok((await db.rpc('admin_profiles',{})).error);
   assert.equal(check(await admin.auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel,'aal1');
   check(await admin.rpc('admin_profiles',{}));
   assert.equal((await coach.rpc('admin_profiles',{})).error.message,'ADMIN_REQUIRED');
   assert.equal((await alice.rpc('admin_assign_coach',{p_request_id:randomUUID(),p_user_id:users.alice.id,p_coach_id:null,p_expected_version:(await profile('alice')).version})).error.message,'ADMIN_REQUIRED');
  });
  await t.test('search/count/page and literal wildcard handling are truthful',async()=>{
   const first=await api.listAdminProfiles({query:run,limit:3});assert.equal(first.total,8);assert.equal(first.items.length,3);
   const second=await api.listAdminProfiles({query:run,offset:3,limit:3});assert.equal(new Set([...first.items,...second.items].map(r=>r.id)).size,6);
   assert.equal((await api.listAdminProfiles({query:run,offset:99})).total,8);
   assert.equal((await api.listAdminProfiles({query:'%_no_matching_profile'})).items.length,0);
  });
  await t.test('raw table updates are denied even to an email OTP admin',async()=>{
   for(const db of [admin,coach,alice])assert.ok((await db.from('profiles').update({role:'admin'}).eq('id',users.alice.id)).error);
   assert.equal((await profile('alice')).role,'client');
   assert.ok((await admin.schema('private').from('admin_audit_events').select('*')).error);
  });
  await t.test('reassignment revokes old coach; retry has exactly one version and audit',async()=>{
   assert.equal(check(await coach.from('daily_logs').select('id').eq('user_id',users.alice.id)).length,1);
   const before=await profile('alice'),requestId=randomUUID(),args={requestId,userId:before.id,coachId:users.coachB.id,expectedVersion:before.version};
   const saved=await api.assignCoach(args),again=await api.assignCoach(args);assert.equal(saved.version,before.version+1);assert.deepEqual(saved,again);
   assert.equal(check(await coach.from('daily_logs').select('id').eq('user_id',users.alice.id)).length,0);
   const audit=JSON.parse(sql(`select json_build_object('operations',(select count(*) from private.admin_operations where actor_id='${users.adminA.id}' and request_id='${requestId}'),'events',(select count(*) from private.admin_audit_events a join private.admin_operations o on o.id=a.operation_id where o.actor_id='${users.adminA.id}' and o.request_id='${requestId}'));`));
   assert.deepEqual(audit,{operations:1,events:1});
   await assert.rejects(()=>api.assignCoach({...args,coachId:null}),{code:'REQUEST_CONFLICT'});
   await assert.rejects(()=>api.assignCoach({...args,requestId:randomUUID(),coachId:null}),{code:'VERSION_CONFLICT'});
  });
  await t.test('promoting client clears assignment; assigned coach and self demotions rejected',async()=>{
   let p=await profile('alice');p=await api.changeProfileRole({requestId:randomUUID(),userId:p.id,role:'coach',expectedVersion:p.version});assert.equal(p.coach_id,null);assert.equal(p.role,'coach');
   p=await profile('coachB');await assert.rejects(()=>api.changeProfileRole({requestId:randomUUID(),userId:p.id,role:'client',expectedVersion:p.version}),{code:'COACH_HAS_CLIENTS'});
   p=await profile('adminA');await assert.rejects(()=>api.changeProfileRole({requestId:randomUUID(),userId:p.id,role:'coach',expectedVersion:p.version}),{code:'SELF_ROLE_CHANGE'});
  });
  await t.test('simultaneous assignment/demotion cannot create an invalid coach relationship',async()=>{
   const target=await profile('raceClient'),destination=await profile('raceCoach');
   const results=await Promise.allSettled([
    api.assignCoach({requestId:randomUUID(),userId:target.id,coachId:destination.id,expectedVersion:target.version}),
    api.changeProfileRole({requestId:randomUUID(),userId:destination.id,role:'client',expectedVersion:destination.version})
   ]);
   assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
   const after=await profile('raceClient'),coachAfter=await profile('raceCoach');assert.ok(after.coach_id===null||coachAfter.role==='coach');
  });
  await t.test('simultaneous stale writes have one winner and duplicate identical requests one audit',async()=>{
   const p=await profile('bob');const results=await Promise.allSettled([
    api.assignCoach({requestId:randomUUID(),userId:p.id,coachId:users.coachA.id,expectedVersion:p.version}),
    api.assignCoach({requestId:randomUUID(),userId:p.id,coachId:null,expectedVersion:p.version})
   ]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'VERSION_CONFLICT');
   const now=await profile('bob'),requestId=randomUUID(),args={requestId,userId:now.id,coachId:users.coachB.id,expectedVersion:now.version};
   const [a,b]=await Promise.all([api.assignCoach(args),api.assignCoach(args)]);assert.deepEqual(a,b);
   assert.equal(sql(`select count(*) from private.admin_audit_events a join private.admin_operations o on o.id=a.operation_id where o.actor_id='${users.adminA.id}' and o.request_id='${requestId}';`),'1');
  });
  await t.test('an admin waiting for the mutation lock is reauthorized after a concurrent downgrade',async()=>{
   const p=await profile('bob'),app=`admin-revoke-${run}`;
   const process=spawn('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{stdio:['pipe','pipe','pipe']});
   let stderr='';process.stderr.on('data',chunk=>{stderr+=chunk;});
   const completed=new Promise((resolve,reject)=>{process.on('error',reject);process.on('exit',status=>status===0?resolve():reject(Error(stderr)));});
   process.stdin.end(`set application_name='${app}';begin;update public.profiles set role='coach' where id='${users.adminB.id}';select pg_sleep(1);commit;`);
   let acquired=false;
   for(let attempt=0;attempt<30;attempt++){
    if(sql(`select count(*) from pg_locks l join pg_stat_activity a using(pid) where a.application_name='${app}' and l.locktype='advisory' and l.granted;`)!=='0'){acquired=true;break;}
    await new Promise(resolve=>setTimeout(resolve,10));
   }
   assert.ok(acquired,'concurrent transaction reached its authorization lock');
   const result=await otherAdmin.rpc('admin_assign_coach',{p_request_id:randomUUID(),p_user_id:p.id,p_coach_id:null,p_expected_version:p.version});
   await completed;
   assert.equal(result.error?.message,'ADMIN_REQUIRED');
   assert.equal((await otherAdmin.rpc('admin_profiles',{})).error.message,'ADMIN_REQUIRED');
  });
 }finally{
  for(const db of sessions)await db.auth.signOut({scope:'local'});
  for(const name of Object.keys(users).reverse())check(await operator.auth.admin.deleteUser(users[name].id));
 }
});
