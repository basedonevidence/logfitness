import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {localSettings} from '../../scripts/local-db.mjs';
import {createBackupHandler} from '../../lib/server/backup-handler.mjs';
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const server=createClient(settings.url,settings.serverKey,options),actors=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
async function account(role='client'){
 const email=`backup-${randomUUID()}@mdk.example.test`,user=check(await server.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;actors.push({user});
 if(role!=='client')check(await server.from('profiles').update({role}).eq('id',user.id));
 const link=check(await server.auth.admin.generateLink({email,type:'magiclink'})),db=createClient(settings.url,settings.publicKey,options);check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));actors.at(-1).db=db;return {user,db};
}
test('Google backup copies assigned data only; receipts are coach-only and browser read-only',{timeout:60000},async()=>{
 try{
  const coach=await account('coach'),client=await account(),foreign=await account(),otherCoach=await account('coach');
  check(await server.from('profiles').update({coach_id:coach.user.id}).eq('id',client.user.id));
  check(await client.db.from('daily_logs').insert({user_id:client.user.id,log_date:'2026-09-10',data:{stappen:6500}}));
  check(await foreign.db.from('daily_logs').insert({user_id:foreign.user.id,log_date:'2026-09-10',data:{stappen:9999}}));
  check(await server.from('dag_summaries').insert({user_id:client.user.id,summary_date:'2026-09-09',data:{samenvatting:'Synthetische dagsamenvatting',_migration:{batch:'batch-zzz',key:'synthetic/dag_summaries/1'}}}));
  check(await server.from('dag_summaries').insert({user_id:foreign.user.id,summary_date:'2026-09-09',data:{samenvatting:'Vreemde samenvatting 9999'}}));
  const handler=createBackupHandler({serverClient:server,coachId:coach.user.id,googleSubject:'sub',googleAudience:'aud',verifyIdentity:async()=>({sub:'sub',aud:'aud',email_verified:true})});
  async function call(action,body){const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{url:'/api/v2/backup/'+action,method:body?'POST':'GET',headers:{authorization:'Bearer fixture'}});let status,json;await handler(req,{writeHead(s){status=s;},end(v){json=JSON.parse(v);}});return {status,...json};}
  const snapshot=await call('snapshot?client_id='+client.user.id);assert.equal(snapshot.status,200);assert.equal(snapshot.snapshot.records.daily_logs[0].data.stappen,6500);assert.ok(!snapshot.report.includes('9999'));
  assert.equal(snapshot.snapshot.records.dag_summaries.length,1);assert.equal(snapshot.snapshot.records.dag_summaries[0].data.samenvatting,'Synthetische dagsamenvatting');assert.match(snapshot.report,/DAGSAMENVATTINGEN\n\n2026-09-09 · #\d+\nsamenvatting: Synthetische dagsamenvatting/);assert.ok(!snapshot.report.includes('batch-zzz'));
  assert.equal((await call('snapshot?client_id='+foreign.user.id)).status,403);
  const receipt={document_id:'synthetic_document_id',folder_id:'synthetic_folder_id',source_hash:snapshot.source_hash};assert.equal((await call('confirm?client_id='+client.user.id,receipt)).status,200);
  assert.equal(check(await coach.db.from('backup_documents').select('*')).length,1);
  assert.equal(check(await client.db.from('backup_documents').select('*')).length,0);
  assert.equal(check(await otherCoach.db.from('backup_documents').select('*')).length,0);
  assert.ok((await createClient(settings.url,settings.publicKey,options).from('backup_documents').select('*')).error);
  assert.ok((await coach.db.from('backup_documents').upsert({...receipt,user_id:client.user.id,coach_id:coach.user.id})).error);
  check(await server.from('profiles').update({coach_id:otherCoach.user.id}).eq('id',client.user.id));
  assert.equal(check(await coach.db.from('backup_documents').select('*')).length,0);assert.equal((await call('snapshot?client_id='+client.user.id)).status,403);
 }finally{for(const actor of actors.reverse()){if(actor.db)await actor.db.auth.signOut();check(await server.auth.admin.deleteUser(actor.user.id));}}
});
