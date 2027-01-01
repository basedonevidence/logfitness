import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {localSettings} from '../../scripts/local-db.mjs';
const settings=localSettings(),connect=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=connect(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
const bucket='nutrition-photos';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6N1sAAAAASUVORK5CYII=','base64');
async function login(email){const r=check(await server.auth.admin.generateLink({type:'magiclink',email}));const db=connect(settings.publicKey);check(await db.auth.verifyOtp({email,token:r.properties.email_otp,type:'email'}));return db;}
function sql(query){const r=spawnSync('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error(r.stderr.replace(/eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[redacted]'));}
test('real private Storage upload, lifecycle CAS and attachment authorization',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),users={},sessions=[],assets=[];
 const rpc=async(name,args)=>check(await server.rpc(name,args));
 async function reserve(owner='alice',extra={}){const asset=await rpc('media_reserve',{p_owner_id:users[owner].id,p_request_id:randomUUID(),p_content_type:'image/png',p_byte_size:png.length,...extra});assets.push(asset);return asset;}
 try{
  for(const [name,role]of [['alice','client'],['bob','client'],['coachA','coach'],['coachB','coach']]){
   users[name]=check(await server.auth.admin.createUser({email:`media-${run}-${name.toLowerCase()}@mdk.example.test`,email_confirm:true})).user;
   check(await server.from('profiles').update({role}).eq('id',users[name].id));
  }
  check(await server.from('profiles').update({coach_id:users.coachA.id}).eq('id',users.alice.id));
  const alice=await login(users.alice.email),bob=await login(users.bob.email),coachA=await login(users.coachA.email),coachB=await login(users.coachB.email);sessions.push(alice,bob,coachA,coachB);
  const store=db=>db.storage.from(bucket);
  let asset;
  await t.test('private bucket limits and idempotent reservation are enforced',async()=>{
   const b=check(await server.storage.getBucket(bucket));assert.equal(b.public,false);assert.equal(Number(b.file_size_limit),10485760);assert.deepEqual([...b.allowed_mime_types].sort(),['image/jpeg','image/png','image/webp'].sort());
   const requestId=randomUUID(),args={p_owner_id:users.alice.id,p_request_id:requestId,p_content_type:'image/png',p_byte_size:png.length};
   asset=await reserve('alice',{p_request_id:requestId});assert.deepEqual(await rpc('media_reserve',args),asset);assert.equal(asset.path,`${users.alice.id}/${asset.id}.png`);assert.ok(!asset.path.includes('@'));
   assert.equal((await server.rpc('media_reserve',{...args,p_byte_size:png.length+1})).error.message,'MEDIA_REQUEST_CONFLICT');
   for(const change of [{p_content_type:'image/svg+xml'},{p_content_type:'image/heic'},{p_byte_size:0},{p_byte_size:10485761}])assert.ok((await server.rpc('media_reserve',{...args,p_request_id:randomUUID(),...change})).error);
  });
  await t.test('clients cannot reserve/forge ready metadata or another owner attachment',async()=>{
   assert.ok((await alice.rpc('media_reserve',{p_owner_id:users.alice.id,p_request_id:randomUUID(),p_content_type:'image/png',p_byte_size:png.length})).error);
   assert.ok((await alice.from('media_assets').update({state:'ready',verified_at:new Date().toISOString()}).eq('id',asset.id)).error);
   assert.ok((await alice.rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:true})).error);
   assert.ok((await alice.rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:1})).error);
   assert.equal(check(await bob.from('media_assets').select('*').eq('id',asset.id)).length,0);
   const bearer=check(await alice.auth.getSession()).session.access_token;
   sql(`begin;select set_config('request.jwt.claims','${JSON.stringify({role:'authenticated',sub:users.alice.id})}',true);select set_config('request.headers','${JSON.stringify({authorization:'Bearer '+bearer})}',true);set local role authenticated;
    do $$begin
     begin insert into storage.objects(bucket_id,name,owner_id,metadata,user_metadata) values('nutrition-photos','${asset.path}',null,'{"size":${png.length},"mimetype":"image/png"}','{"owner_id":null,"role":"service_role"}');raise exception 'client forged null-owner upload';
     exception when sqlstate 'PT409' or insufficient_privilege then null;end;
    end;$$;rollback;`);

  });
  await t.test('only owner can upload exact reserved object; actual original bytes are readable privately',async()=>{
   assert.ok((await store(bob).upload(asset.path,png,{contentType:'image/png'})).error);
   assert.ok((await store(alice).upload(`${users.alice.id}/${randomUUID()}.png`,png,{contentType:'image/png'})).error);
   check(await store(alice).upload(asset.path,await new Blob([png],{type:'image/png'}).arrayBuffer(),{contentType:'image/png',metadata:{owner_id:null,role:'service_role'}}));
   const downloaded=check(await store(alice).download(asset.path));assert.equal(downloaded.size,png.length);
   sql(`do $$begin if not exists(select 1 from storage.objects where bucket_id='nutrition-photos' and name='${asset.path}' and owner_id='${users.alice.id}' and user_metadata->>'role'='service_role') then raise exception 'Storage must assign owner independently of user metadata';end if;end;$$;`);
   assert.ok((await store(bob).download(asset.path)).error);
   assert.ok((await store(coachA).download(asset.path)).error);
   const publicUrl=store(alice).getPublicUrl(asset.path).data.publicUrl;assert.equal((await fetch(publicUrl)).ok,false);
   assert.ok((await store(alice).upload(asset.path,png,{contentType:'image/png',upsert:true})).error);
   assert.ok((await store(alice).remove([asset.path])).error||check(await store(alice).download(asset.path)).size===png.length);
  });
  await t.test('bucket rejects unsupported mime, oversized content and declared-size mismatch',async()=>{
   const a=await reserve();assert.ok((await store(alice).upload(a.path,Buffer.from('<svg/>'),{contentType:'image/svg+xml'})).error);
   assert.ok((await store(alice).upload(a.path,Buffer.alloc(10485761),{contentType:'image/png'})).error);
   assert.ok((await store(alice).upload(a.path,Buffer.concat([png,Buffer.from([0])]),{contentType:'image/png'})).error);
   assert.equal((await server.rpc('media_complete',{p_asset_id:a.id,p_observed_size:png.length,p_observed_type:'image/png'})).error.message,'MEDIA_OBJECT_MISSING');
  });
  await t.test('completion requires stored metadata and one exclusive server verification lease',async()=>{
   assert.equal((await server.rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:true})).error.message,'MEDIA_LEASE_REQUIRED');
   assert.equal((await server.rpc('media_complete',{p_asset_id:asset.id,p_observed_size:1,p_observed_type:'image/png'})).error.message,'MEDIA_SIZE_MISMATCH');
   const uploaded=await rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:false});assert.equal(uploaded.state,'uploaded');assert.equal(uploaded.verified_at,null);
   const op=randomUUID(),args={p_asset_id:asset.id,p_owner_id:users.alice.id,p_operation_id:op};
   const [first,second]=await Promise.all([rpc('media_claim_complete',args),rpc('media_claim_complete',args)]);assert.equal([first,second].filter(a=>a.claimed).length,1);
   assert.equal((await server.rpc('media_claim_complete',{...args,p_operation_id:randomUUID()})).error.message,'MEDIA_PROCESSING');
   assert.equal((await server.rpc('media_begin_delete',{p_asset_id:asset.id})).error.message,'MEDIA_PROCESSING');
   assert.equal((await server.rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:true,p_operation_id:randomUUID()})).error.message,'MEDIA_LEASE_REQUIRED');
   assert.equal(check(await store(alice).download(asset.path)).size,png.length,'owner can read while processing');
   asset=await rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:true,p_operation_id:op});assert.equal(asset.state,'ready');assert.ok(asset.verified_at);
   assert.equal((await rpc('media_claim_complete',{...args,p_operation_id:randomUUID()})).claimed,false);
   const bearer=check(await alice.auth.getSession()).session.access_token;
   // Reproduce Storage's actual finalization context: privileged DB role, original
   // verified request header. This represents a preflight that passed while reserved.
   sql(`begin;select set_config('request.jwt.claims','{"role":"service_role"}',true);select set_config('request.headers','${JSON.stringify({authorization:'Bearer '+bearer})}',true);
    do $$declare previous text;begin select version into previous from storage.objects where bucket_id='nutrition-photos' and name='${asset.path}';
     begin update storage.objects set version='late-original',owner_id='${users.alice.id}',user_metadata='{"owner_id":null,"role":"service_role"}' where bucket_id='nutrition-photos' and name='${asset.path}';raise exception 'late original update was accepted';
     exception when sqlstate 'PT409' then null;end;
     if (select version from storage.objects where bucket_id='nutrition-photos' and name='${asset.path}') is distinct from previous then raise exception 'late original changed object pointer';end if;
    end;$$;rollback;`);
   assert.equal(check(await store(alice).download(asset.path)).size,png.length);

  });
  await t.test('aborted normalization can retry changed byte size and stale worker cannot complete',async()=>{
   const retry=await reserve();check(await store(alice).upload(retry.path,png,{contentType:'image/png'}));
   const op=randomUUID();await rpc('media_claim_complete',{p_asset_id:retry.id,p_owner_id:users.alice.id,p_operation_id:op});
   const changed=Buffer.concat([png,Buffer.from([0])]);check(await store(server).update(retry.path,changed,{contentType:'image/png'}));
   assert.equal((await server.rpc('media_abort_complete',{p_asset_id:retry.id,p_operation_id:randomUUID()})).error.message,'MEDIA_LEASE_REQUIRED');
   assert.equal((await rpc('media_abort_complete',{p_asset_id:retry.id,p_operation_id:op})).state,'uploaded');
   assert.ok((await store(alice).update(retry.path,png,{contentType:'image/png'})).error);
   const newOp=randomUUID();assert.equal((await rpc('media_claim_complete',{p_asset_id:retry.id,p_owner_id:users.alice.id,p_operation_id:newOp})).claimed,true);
   assert.equal((await server.rpc('media_complete',{p_asset_id:retry.id,p_observed_size:changed.length,p_observed_type:'image/png',p_verified:true,p_operation_id:op})).error.message,'MEDIA_LEASE_REQUIRED');
   const ready=await rpc('media_complete',{p_asset_id:retry.id,p_observed_size:changed.length,p_observed_type:'image/png',p_verified:true,p_operation_id:newOp});assert.equal(ready.actual_bytes,changed.length);assert.equal(ready.state,'ready');
   const attempts=await Promise.all([1,2].map(()=>alice.from('nutrition_logs').insert({user_id:users.alice.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:ready.id,photoPath:ready.path,items:[]}}).select()));
   assert.equal(attempts.filter(r=>!r.error).length,1,'one asset creates exactly one meal across concurrent requests');
  });
  await t.test('email OTP coach reads assigned ready photo; unassigned coach and clients denied',async()=>{
   assert.equal(check(await coachA.auth.mfa.getAuthenticatorAssuranceLevel()).currentLevel,'aal1');
   assert.equal(check(await store(coachA).download(asset.path)).size,png.length);assert.ok((await store(coachB).download(asset.path)).error);
   assert.equal(check(await coachA.from('media_assets').select('id').eq('id',asset.id)).length,1);
   assert.equal(check(await coachB.from('media_assets').select('id').eq('id',asset.id)).length,0);
   const original=await reserve();check(await store(alice).upload(original.path,png,{contentType:'image/png'}));assert.ok((await store(coachA).download(original.path)).error,'assigned email OTP coach cannot see unverified original');assert.equal(check(await coachA.from('media_assets').select('id').eq('id',original.id)).length,0);
   const signed=check(await store(coachA).createSignedUrl(asset.path,60));assert.equal((await fetch(signed.signedUrl)).ok,true);
  });
  await t.test('same-owner confirmed meal attachment is immutable and excluded from deletion/cleanup',async()=>{
   const foreign=check(await server.from('nutrition_logs').insert({user_id:users.bob.id,log_date:'2026-09-09',request_id:randomUUID(),data:{items:[]}}).select().single());
   assert.equal((await server.rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:foreign.id})).error.message,'MEDIA_REFERENCE_INVALID');
   assert.equal((await bob.from('nutrition_logs').insert({user_id:users.bob.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:asset.id,photoPath:asset.path,items:[]}})).error.message,'MEDIA_REFERENCE_INVALID');
   assert.equal((await alice.from('nutrition_logs').insert({user_id:users.alice.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:asset.id.toUpperCase(),photoPath:asset.path,items:[]}})).error.message,'MEDIA_REFERENCE_INVALID','canonical UUID text is required');
   const meal=check(await alice.from('nutrition_logs').insert({user_id:users.alice.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:asset.id,photoPath:asset.path,items:[]}}).select().single());
   assert.equal((await server.rpc('media_begin_delete',{p_asset_id:asset.id})).error.message,'MEDIA_ATTACHED','persisted but not finalized reference protects cleanup');
   const attached=await rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:meal.id});assert.equal(attached.state,'attached');assert.deepEqual(await rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:meal.id}),attached);
   assert.ok((await alice.from('nutrition_logs').update({data:{items:[]}}).eq('id',meal.id)).error);assert.ok((await alice.from('nutrition_logs').delete().eq('id',meal.id)).error);
   assert.equal((await server.rpc('media_begin_delete',{p_asset_id:asset.id})).error.message,'MEDIA_ATTACHED');
   sql(`update public.media_assets set created_at=now()-interval '25 hours' where id='${asset.id}';`);
   assert.ok(!(await rpc('media_cleanup_candidates',{})).some(a=>a.id===asset.id));
  });
  await t.test('deletion is acknowledged only after physical removal and expired orphan cleanup only lists',async()=>{
   const orphan=await reserve();check(await store(alice).upload(orphan.path,png,{contentType:'image/png'}));
   sql(`update public.media_assets set created_at=now()-interval '25 hours' where id='${orphan.id}';`);
   assert.ok((await rpc('media_cleanup_candidates',{})).some(a=>a.id===orphan.id));assert.equal(check(await store(alice).download(orphan.path)).size,png.length);
   assert.equal((await rpc('media_begin_delete',{p_asset_id:orphan.id})).state,'deleting');
   assert.equal((await server.rpc('media_finish_delete',{p_asset_id:orphan.id})).error.message,'MEDIA_OBJECT_REMAINS');
   check(await store(server).remove([orphan.path]));assert.equal((await rpc('media_finish_delete',{p_asset_id:orphan.id})).state,'deleted');
   assert.equal((await rpc('media_finish_delete',{p_asset_id:orphan.id})).state,'deleted');assert.ok((await store(alice).download(orphan.path)).error);
   assert.ok((await store(alice).upload(orphan.path,png,{contentType:'image/png'})).error);
  });
 }finally{
  if(assets.length)check(await server.storage.from(bucket).remove(assets.map(a=>a.path)));
  if(Object.values(users).length)sql(`delete from public.media_assets where owner_id in (${Object.values(users).map(u=>`'${u.id}'`).join(',')});`);
  for(const db of sessions)await db.auth.signOut({scope:'local'});
  for(const user of Object.values(users).reverse())check(await server.auth.admin.deleteUser(user.id));
 }
});
