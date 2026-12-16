import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import sharp from 'sharp';
import {localSettings} from '../../scripts/local-db.mjs';
import {createMediaHandler} from '../../lib/server/media-handler.mjs';
import {normalizeMediaImage} from '../../lib/server/media-normalize.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options);
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
test('real HTTP media upload, attachment and retryable meal deletion',{timeout:90000},async t=>{
 const users=[],assets=[],sessions=[];let server;
 try{
  async function fixture(name){const email=`media-http-${name}-${randomUUID()}@mdk.example.test`;const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;users.push(user);const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);const {session}=check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));sessions.push(db);return {user,db,token:session.access_token};}
  const alice=await fixture('alice'),bob=await fixture('bob');
  let removeFailure=false;
  const serverClient={supabaseUrl:admin.supabaseUrl,rpc:admin.rpc.bind(admin),storage:{from(bucket){const storage=admin.storage.from(bucket);return {upload:storage.upload.bind(storage),remove:async paths=>removeFailure?{error:{message:'synthetic transport interruption'}}:storage.remove(paths)};}}};
  const handler=createMediaHandler({serverClient,userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),normalizeImage:(bytes,opts)=>normalizeMediaImage(bytes,{...opts,sharp})});
  server=http.createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  async function call(action,body,token=alice.token){const response=await fetch(`${base}/api/v2/media/${action}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});return {status:response.status,...await response.json()};}
  assert.equal((await call('reserve',{},null)).status,401);
  const bytes=await sharp({create:{width:48,height:36,channels:3,background:'#e5ec17'}}).png().toBuffer();
  const request_id=randomUUID();const reservation=await call('reserve',{request_id,content_type:'image/png',byte_size:bytes.length});assert.equal(reservation.ok,true,JSON.stringify(reservation));const asset=reservation.data;assets.push(asset);
  assert.equal((await call('reserve',{request_id,content_type:'image/png',byte_size:bytes.length})).data.id,asset.id);
  check(await alice.db.storage.from('nutrition-photos').upload(asset.path,bytes,{contentType:'image/png',upsert:false}));
  assert.equal((await call('complete',{asset_id:asset.id,request_id},bob.token)).status,404);
  const completed=await call('complete',{asset_id:asset.id,request_id});assert.equal(completed.ok,true,JSON.stringify(completed));assert.equal(completed.data.state,'ready');
  assert.equal((await call('complete',{asset_id:asset.id,request_id})).data.state,'ready');
  const preview=await call('preview',{asset_id:asset.id});assert.equal(preview.ok,true,JSON.stringify(preview));const downloaded=await fetch(preview.data.url);assert.equal(downloaded.status,200);const metadata=await sharp(Buffer.from(await downloaded.arrayBuffer())).metadata();assert.equal(metadata.width,48);assert.equal(metadata.height,36);assert.equal(metadata.exif,undefined);
  assert.equal((await call('preview',{asset_id:asset.id},bob.token)).status,404);
  const saved=check(await alice.db.from('nutrition_logs').insert({user_id:alice.user.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:asset.id,photoPath:asset.path,items:[{name:'Synthetic image fixture'}]}}).select().single());
  const attached=await call('attach',{asset_id:asset.id,nutrition_log_id:saved.id});assert.equal(attached.ok,true,JSON.stringify(attached));assert.equal(attached.data.state,'attached');assert.equal((await call('attach',{asset_id:asset.id,nutrition_log_id:saved.id})).data.nutrition_log_id,saved.id);
  assert.equal((await call('delete',{asset_id:asset.id})).status,409);
  const publicResponse=await fetch(`${settings.url}/storage/v1/object/public/nutrition-photos/${asset.path}`);assert.notEqual(publicResponse.status,200);
  const deletion={asset_id:asset.id,nutrition_log_id:saved.id};
  assert.equal((await call('delete-meal',deletion,bob.token)).status,404);
  assert.equal((await call('delete-meal',{...deletion,nutrition_log_id:saved.id+1})).ok,false);
  removeFailure=true;
  const interrupted=await call('delete-meal',deletion);assert.equal(interrupted.status,503);assert.equal(interrupted.ok,false);
  const pending=check(await alice.db.from('nutrition_logs').select('id').eq('id',saved.id));assert.equal(pending.length,1,'meal is retained while physical deletion is unconfirmed');
  assert.equal((await call('preview',{asset_id:asset.id})).status,409);
  assert.equal((await call('delete',{asset_id:asset.id})).status,409);
  removeFailure=false;
  const deleted=await call('delete-meal',deletion);assert.equal(deleted.ok,true,JSON.stringify(deleted));assert.equal(deleted.data.state,'deleted');assert.equal(String(deleted.data.deleted_nutrition_log_id),String(saved.id));assert.equal(deleted.data.nutrition_log_id,null);
  assert.equal(check(await alice.db.from('nutrition_logs').select('id').eq('id',saved.id)).length,0);
  assert.ok((await admin.storage.from('nutrition-photos').info(asset.path)).error,'physical object removed');
  assert.notEqual((await fetch(preview.data.url)).status,200,'old signed URL cannot fetch deleted bytes');
  const replay=await call('delete-meal',deletion);assert.equal(replay.ok,true);assert.equal(String(replay.data.deleted_nutrition_log_id),String(saved.id));
  assert.equal((await call('delete-meal',{...deletion,nutrition_log_id:saved.id+1})).ok,false);

 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  for(const db of sessions)await db.auth.signOut({scope:'local'});
  if(assets.length)check(await admin.storage.from('nutrition-photos').remove(assets.map(asset=>asset.path)));
  removeSyntheticMediaRows(users.map(user=>user.id));
  for(const user of users){check(await admin.from('nutrition_logs').delete().eq('user_id',user.id));check(await admin.auth.admin.deleteUser(user.id));}
 }
});
