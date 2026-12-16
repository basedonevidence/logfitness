import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {localSettings} from '../../scripts/local-db.mjs';
import {removeSyntheticMediaRows} from '../helpers/media-fixtures.mjs';
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const connect=key=>createClient(settings.url,key,options),server=connect(settings.serverKey);
const check=r=>{if(r.error)throw r.error;return r.data;};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6N1sAAAAASUVORK5CYII=','base64');
function sql(query){const r=spawnSync('docker',['exec','-i','supabase_db_mdk-loggen2','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:query,encoding:'utf8',timeout:10000});if(r.status!==0)throw Error(r.stderr);return r.stdout;}
test('explicit owner meal deletion preserves pending history then atomically deletes exact log',{timeout:90000},async t=>{
 const users=[],sessions=[],assets=[];const bucket='nutrition-photos';
 const rpc=async(name,args)=>check(await server.rpc(name,args));
 const args=pair=>({p_owner_id:pair.owner.id,p_asset_id:pair.asset.id,p_nutrition_log_id:pair.meal.id});
 let alice,bob,coach,pair;
 try{
  async function user(name,role='client'){const row=check(await server.auth.admin.createUser({email:`meal-delete-${name}-${randomUUID()}@mdk.example.test`,email_confirm:true,user_metadata:{synthetic:true}})).user;users.push(row);if(role!=='client')check(await server.from('profiles').update({role}).eq('id',row.id));const link=check(await server.auth.admin.generateLink({type:'magiclink',email:row.email}));const db=connect(settings.publicKey);check(await db.auth.verifyOtp({email:row.email,token:link.properties.email_otp,type:'email'}));sessions.push(db);return {...row,db};}
  alice=await user('alice');bob=await user('bob');coach=await user('coach','coach');check(await server.from('profiles').update({coach_id:coach.id}).eq('id',alice.id));
  async function readyMeal({attach=true,owner=alice}={}){const request=randomUUID();let asset=await rpc('media_reserve',{p_owner_id:owner.id,p_request_id:request,p_content_type:'image/png',p_byte_size:png.length});assets.push(asset);check(await owner.db.storage.from(bucket).upload(asset.path,png,{contentType:'image/png'}));const op=randomUUID();await rpc('media_claim_complete',{p_asset_id:asset.id,p_owner_id:owner.id,p_operation_id:op});asset=await rpc('media_complete',{p_asset_id:asset.id,p_observed_size:png.length,p_observed_type:'image/png',p_verified:true,p_operation_id:op});const meal=check(await owner.db.from('nutrition_logs').insert({user_id:owner.id,log_date:'2026-09-09',request_id:randomUUID(),data:{asset_id:asset.id,photoPath:asset.path,items:[{name:'Synthetic deletion fixture'}]}}).select().single());if(attach)asset=await rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:meal.id});return {asset,meal,owner};}
  pair=await readyMeal();
  const unrelated=check(await bob.db.from('nutrition_logs').insert({user_id:bob.id,log_date:'2026-09-09',request_id:randomUUID(),data:{items:[]}}).select().single());
  await t.test('RPCs are service-only and server calls require exact owner and log pair',async()=>{
   for(const db of [alice.db,bob.db,coach.db])for(const method of ['media_begin_meal_delete','media_finish_meal_delete'])assert.ok((await db.rpc(method,args(pair))).error);
   assert.equal((await server.rpc('media_begin_meal_delete',{...args(pair),p_owner_id:bob.id})).error.message,'MEDIA_NOT_FOUND');
   assert.equal((await server.rpc('media_begin_meal_delete',{...args(pair),p_nutrition_log_id:unrelated.id})).error.message,'MEDIA_REFERENCE_INVALID');
   assert.equal((await server.rpc('media_finish_meal_delete',args(pair))).error.message,'MEDIA_REFERENCE_INVALID');
   assert.equal(check(await alice.db.storage.from(bucket).download(pair.asset.path)).size,png.length);
  });
  let pending;
  await t.test('begin is idempotent and retains exact meal/ref while every write is blocked',async()=>{
   const begun=await Promise.all([rpc('media_begin_meal_delete',args(pair)),rpc('media_begin_meal_delete',args(pair))]);assert.deepEqual(begun[0],begun[1]);pending=begun[0];assert.equal(pending.state,'deleting');assert.equal(pending.deletion_kind,'meal');assert.equal(pending.nutrition_log_id,pair.meal.id);assert.equal(pending.deleted_nutrition_log_id,pair.meal.id);
   assert.equal(check(await alice.db.from('nutrition_logs').select('id').eq('id',pair.meal.id)).length,1);
   for(const db of [alice.db,server]){assert.equal((await db.from('nutrition_logs').delete().eq('id',pair.meal.id)).error.message,'MEDIA_DELETE_PENDING');assert.equal((await db.from('nutrition_logs').update({data:{...pair.meal.data,items:[]}}).eq('id',pair.meal.id)).error.message,'MEDIA_DELETE_PENDING');}
   assert.equal((await server.rpc('media_finish_meal_delete',args(pair))).error.message,'MEDIA_OBJECT_REMAINS');
   assert.equal(check(await server.from('nutrition_logs').select('id').eq('id',pair.meal.id)).length,1);
   assert.deepEqual(await rpc('media_begin_meal_delete',args(pair)),pending);
  });
  await t.test('older deletion, attachment and stale meal save cannot bypass pending deletion',async()=>{
   for(const method of ['media_begin_delete','media_finish_delete'])assert.equal((await server.rpc(method,{p_asset_id:pair.asset.id})).error.message,'MEDIA_MEAL_DELETE_REQUIRED');
   assert.equal((await server.rpc('media_attach',{p_asset_id:pair.asset.id,p_nutrition_log_id:pair.meal.id})).error.message,'MEDIA_STATE_CONFLICT');
   assert.ok((await alice.db.from('nutrition_logs').insert({...pair.meal,id:undefined,request_id:randomUUID()})).error);
   assert.ok((await alice.db.storage.from(bucket).upload(pair.asset.path,png,{contentType:'image/png'})).error);
   assert.ok(!(await rpc('media_cleanup_candidates',{})).some(a=>a.id===pair.asset.id));
  });
  let deleted;
  await t.test('only absent bytes permit concurrent finish, one exact log removed and receipt retained',async()=>{
   check(await server.storage.from(bucket).remove([pair.asset.path]));
   const finished=await Promise.all([rpc('media_finish_meal_delete',args(pair)),rpc('media_finish_meal_delete',args(pair))]);assert.deepEqual(finished[0],finished[1]);deleted=finished[0];assert.equal(deleted.state,'deleted');assert.equal(deleted.nutrition_log_id,null);assert.equal(deleted.deleted_nutrition_log_id,pair.meal.id);
   assert.equal(check(await server.from('nutrition_logs').select('id').eq('id',pair.meal.id)).length,0);assert.equal(check(await bob.db.from('nutrition_logs').select('id').eq('id',unrelated.id)).length,1);
   assert.deepEqual(await rpc('media_begin_meal_delete',args(pair)),deleted);assert.deepEqual(await rpc('media_finish_meal_delete',args(pair)),deleted);
   assert.equal((await server.rpc('media_finish_meal_delete',{...args(pair),p_owner_id:bob.id})).error.message,'MEDIA_NOT_FOUND');
   assert.equal((await server.rpc('media_finish_meal_delete',{...args(pair),p_nutrition_log_id:unrelated.id})).error.message,'MEDIA_REFERENCE_INVALID');
   for(const method of ['media_begin_delete','media_finish_delete'])assert.equal((await server.rpc(method,{p_asset_id:pair.asset.id})).error.message,'MEDIA_MEAL_DELETE_REQUIRED');
  });
  await t.test('even a reused old numeric ID cannot make deletion replay remove another meal',async()=>{
   assert.ok((await bob.db.from('nutrition_logs').insert({id:pair.meal.id,user_id:bob.id,log_date:'2026-09-09',request_id:randomUUID(),data:{items:[]}})).error,'identity IDs cannot normally be reused by clients');
   // Model a privileged restoration reusing an ID; retry must still never delete it.
   sql(`insert into public.nutrition_logs(id,user_id,log_date,request_id,data) overriding system value values(${pair.meal.id},'${bob.id}','2026-09-09','${randomUUID()}','{"items":[]}');`);
   assert.deepEqual(await rpc('media_finish_meal_delete',args(pair)),deleted);assert.deepEqual(await rpc('media_begin_meal_delete',args(pair)),deleted);
   assert.equal(check(await bob.db.from('nutrition_logs').select('id').eq('id',pair.meal.id)).length,1);
   assert.ok((await alice.db.from('nutrition_logs').insert({user_id:alice.id,log_date:'2026-09-09',request_id:pair.meal.request_id,data:pair.meal.data})).error,'stale photo outbox cannot resurrect deleted asset');
  });
  await t.test('saved meal with ready photo deletes safely before attachment was finalized',async()=>{
   const ready=await readyMeal({attach:false});assert.equal((await alice.db.from('nutrition_logs').update({data:{items:[]}}).eq('id',ready.meal.id)).error.message,'MEDIA_IMMUTABLE');
   const [rawDelete,started]=await Promise.all([alice.db.from('nutrition_logs').delete().eq('id',ready.meal.id),server.rpc('media_begin_meal_delete',args(ready))]);assert.ok(['MEDIA_ATTACHED','MEDIA_DELETE_PENDING'].includes(rawDelete.error?.message));const begin=check(started);assert.equal(begin.nutrition_log_id,ready.meal.id);assert.equal(begin.deletion_kind,'meal');assert.equal(check(await alice.db.from('nutrition_logs').select('id').eq('id',ready.meal.id)).length,1);
   check(await server.storage.from(bucket).remove([ready.asset.path]));assert.equal((await rpc('media_finish_meal_delete',args(ready))).state,'deleted');assert.equal(check(await alice.db.from('nutrition_logs').select('id').eq('id',ready.meal.id)).length,0);
  });
  await t.test('concurrent attach and begin delete converge without orphaning log or asset',async()=>{
   const race=await readyMeal({attach:false});const [attach,begin]=await Promise.all([server.rpc('media_attach',{p_asset_id:race.asset.id,p_nutrition_log_id:race.meal.id}),server.rpc('media_begin_meal_delete',args(race))]);assert.equal(begin.error,null);if(attach.error)assert.equal(attach.error.message,'MEDIA_STATE_CONFLICT');assert.equal(begin.data.state,'deleting');assert.equal(check(await server.from('nutrition_logs').select('id').eq('id',race.meal.id)).length,1);
   check(await server.storage.from(bucket).remove([race.asset.path]));assert.equal((await rpc('media_finish_meal_delete',args(race))).state,'deleted');
  });
  await t.test('failed exact-log deletion rolls back its tombstone so finish remains recoverable',async()=>{
   const recover=await readyMeal();await rpc('media_begin_meal_delete',args(recover));check(await server.storage.from(bucket).remove([recover.asset.path]));
   // Fault injection is limited to this synthetic row and is always removed.
   const fn=`meal_delete_test_${randomUUID().replaceAll('-','')}`;
   try{
    sql(`create function private.${fn}() returns trigger language plpgsql as $$begin if old.id=${recover.meal.id} then raise exception 'synthetic finish failure';end if;return old;end;$$;create trigger ${fn} before delete on public.nutrition_logs for each row execute function private.${fn}();`);
    assert.ok((await server.rpc('media_finish_meal_delete',args(recover))).error);
    const still=check(await server.from('media_assets').select('*').eq('id',recover.asset.id).single());assert.equal(still.state,'deleting');assert.equal(still.nutrition_log_id,recover.meal.id);assert.equal(check(await server.from('nutrition_logs').select('id').eq('id',recover.meal.id)).length,1);
   }finally{sql(`drop trigger if exists ${fn} on public.nutrition_logs;drop function if exists private.${fn}();`);}
   assert.equal((await rpc('media_finish_meal_delete',args(recover))).state,'deleted');
  });
 }finally{
  if(assets.length)check(await server.storage.from(bucket).remove(assets.map(a=>a.path)));
  removeSyntheticMediaRows(users.map(u=>u.id));
  for(const db of sessions)await db.auth.signOut({scope:'local'});
  for(const u of users)check(await server.auth.admin.deleteUser(u.id));
 }
});
