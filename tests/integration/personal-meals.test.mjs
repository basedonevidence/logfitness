import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
const settings=localSettings(),clients=[],users=[];
const db=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=db(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
async function account(){const email=`meal.${randomUUID()}@mdk.example.test`;const user=check(await server.auth.admin.createUser({email,email_confirm:true})).user;users.push(user);const link=check(await server.auth.admin.generateLink({email,type:'magiclink'}));const client=db(settings.publicKey);check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));clients.push(client);return {client,user};}
const data={name:'Mijn ontbijt',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10,vet:6,kh:40,vezels:7}]};
test('personal library persists atomically, isolates owners and supports explicit copies',{timeout:120000},async t=>{
 try{const a=await account(),b=await account();let log,meal;
 await t.test('logging stores a private clean recipe and retry does not duplicate',async()=>{
 const request_id=randomUUID();log=check(await a.client.from('nutrition_logs').insert({user_id:a.user.id,request_id,log_date:'2026-09-10',data:{...data,asset_id:null,photoUrl:'private',email:'private'}}).select().single());
 const found=check(await a.client.from('personal_meals').select('*'));assert.equal(found.length,1);meal=found[0];assert.deepEqual(meal.data,data);
 const duplicate=check(await a.client.rpc('save_personal_meal',{p_data:data}));assert.equal(duplicate.id,meal.id);
 });
 await t.test('another account and anonymous users cannot read, edit or transfer ownership',async()=>{
 assert.equal(check(await b.client.from('personal_meals').select('*')).length,0);
 assert.ok((await b.client.from('personal_meals').insert({user_id:a.user.id,data})).error);
 assert.ok((await a.client.from('personal_meals').update({user_id:b.user.id}).eq('id',meal.id)).error);
 assert.equal(check(await b.client.from('personal_meals').delete().eq('id',meal.id).select()).length,0);
 assert.ok((await db(settings.publicKey).from('personal_meals').select('*')).error);
 });
 await t.test('day deletion leaves library, opt-out skips remembering, shared import gets own copy',async()=>{
 check(await a.client.from('nutrition_logs').delete().eq('id',log.id));assert.equal(check(await a.client.from('personal_meals').select('*')).length,1);
 check(await a.client.from('nutrition_logs').insert({user_id:a.user.id,request_id:randomUUID(),log_date:'2026-09-10',data:{...data,name:'Niet bewaren',remember:false}}));assert.equal(check(await a.client.from('personal_meals').select('*')).length,1);
 const copy=check(await b.client.rpc('save_personal_meal',{p_data:data}));assert.notEqual(copy.id,meal.id);assert.equal(copy.user_id,b.user.id);
 check(await a.client.from('personal_meals').delete().eq('id',meal.id));assert.equal(check(await b.client.from('personal_meals').select('*')).length,1);
 });
 await t.test('AI ledger is service-only, claims once and detects request conflicts and daily limits',async()=>{
 const id=randomUUID(),args={p_user_id:a.user.id,p_request_id:id,p_action:'meal',p_fingerprint:'a'.repeat(64)};
 const abandoned={...args,p_user_id:b.user.id,p_request_id:randomUUID()};assert.equal(check(await server.rpc('claim_ai_request',abandoned)).state,'claimed');check(await server.from('ai_requests').update({created_at:new Date(Date.now()-120000).toISOString()}).eq('user_id',b.user.id).eq('request_id',abandoned.p_request_id));assert.equal(check(await server.rpc('claim_ai_request',abandoned)).state,'failed');
 assert.ok((await a.client.rpc('claim_ai_request',args)).error);assert.ok((await a.client.from('ai_requests').select('*')).error);
 const results=await Promise.all([server.rpc('claim_ai_request',args),server.rpc('claim_ai_request',args)]);assert.deepEqual(results.map(r=>check(r).state).sort(),['claimed','pending']);
 assert.equal(check(await server.rpc('claim_ai_request',{...args,p_fingerprint:'b'.repeat(64)})).state,'conflict');
 check(await server.from('ai_requests').update({status:'completed',result:data}).eq('user_id',a.user.id).eq('request_id',id));assert.deepEqual(check(await server.rpc('claim_ai_request',args)).result,data);
 for(let i=1;i<20;i++)assert.equal(check(await server.rpc('claim_ai_request',{...args,p_request_id:randomUUID()})).state,'claimed');
 assert.equal(check(await server.rpc('claim_ai_request',{...args,p_request_id:randomUUID()})).state,'limited');
 });
 }finally{for(const c of clients)await c.auth.signOut();for(const u of users.reverse())check(await server.auth.admin.deleteUser(u.id));}
});
