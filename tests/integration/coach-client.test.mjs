import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {createCoachClientHandler} from '../../lib/server/coach-client-handler.mjs';

const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options);
const check=result=>{if(result.error)throw Error(result.error.message);return result.data;};

test('a coach adds a client over HTTP: the account is created, linked and never duplicated',{timeout:60000},async()=>{
 const users=[];let server;
 try{
  async function account(name,role='client'){
   const email=`coach-add-${name}-${randomUUID()}@mdk.example.test`;
   const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;
   users.push(user);
   if(role!=='client')check(await admin.from('profiles').update({role}).eq('id',user.id));
   const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
   const db=createClient(settings.url,settings.publicKey,options);
   const session=check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session;
   return {user,email,token:session.access_token};
  }
  const coach=await account('coach','coach'),otherCoach=await account('andere','coach'),client=await account('klant');

  const handler=createCoachClientHandler({
   serverClient:admin,
   userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}}),
   wait:()=>Promise.resolve(),
  });
  server=http.createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  async function call(body,token=coach.token,{method='POST',contentType='application/json'}={}){
   const sendBody=method==='GET'||method==='HEAD'?undefined:JSON.stringify(body);
   const response=await fetch(`${base}/api/v2/coach/client`,{method,headers:{...(contentType?{'Content-Type':contentType}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:sendBody});
   return {status:response.status,body:await response.json()};
  }

  // Alleen een ingelogde coach mag dit.
  assert.equal((await call({email:'x@mdk.example.test',voornaam:'X'},null)).status,401);
  assert.equal((await call({email:'x@mdk.example.test',voornaam:'X'},client.token)).status,403);
  assert.equal((await call({email:'x@mdk.example.test',voornaam:'X'},coach.token,{method:'GET'})).status,405);
  assert.equal((await call({email:'geen-adres',voornaam:'X'})).status,400);
  assert.equal((await call({email:'x@mdk.example.test',voornaam:''})).status,400);
  // Een coach kan geen rol of een andere coach meesturen.
  assert.equal((await call({email:'x@mdk.example.test',voornaam:'X',role:'admin'})).status,400);

  const email=`coach-add-nieuw-${randomUUID()}@mdk.example.test`;
  const created=await call({email:email.toUpperCase(),voornaam:'  Nieuwe  Klant '});
  assert.equal(created.status,200,JSON.stringify(created.body));
  assert.equal(created.body.data.status,'aangemaakt');
  assert.equal(created.body.data.client.email,email);
  assert.equal(created.body.data.client.voornaam,'Nieuwe Klant');
  users.push({id:created.body.data.client.id});

  // Het profiel hangt aan deze coach, met de rol client en de voornaam ingevuld.
  const profile=check(await admin.from('profiles').select('id,email,voornaam,role,coach_id').eq('id',created.body.data.client.id).single());
  assert.deepEqual({role:profile.role,coach:profile.coach_id,voornaam:profile.voornaam,email:profile.email},
   {role:'client',coach:coach.user.id,voornaam:'Nieuwe Klant',email});

  // Het account bestaat in de aanmelding, is bevestigd en kreeg geen uitnodiging.
  const authUser=check(await admin.auth.admin.getUserById(created.body.data.client.id)).user;
  assert.ok(authUser.email_confirmed_at,'het account is meteen bevestigd');
  assert.equal(authUser.user_metadata.added_by_coach,true);
  assert.equal(authUser.invited_at??null,null,'er vertrekt geen uitnodigingsmail');

  // Twee keer dezelfde klant toevoegen maakt geen tweede account.
  const again=await call({email,voornaam:'Nieuwe Klant'});
  assert.equal(again.status,200);
  assert.equal(again.body.data.status,'bestond_al');
  assert.equal(again.body.data.client.id,created.body.data.client.id);
  assert.equal(check(await admin.from('profiles').select('id').eq('email',email)).length,1);

  // Een andere coach kan de klant niet naar zich toe halen.
  const stolen=await call({email,voornaam:'Nieuwe Klant'},otherCoach.token);
  assert.equal(stolen.status,409);
  assert.equal(stolen.body.error.code,'CLIENT_EXISTS');
  assert.equal(check(await admin.from('profiles').select('coach_id').eq('email',email).single()).coach_id,coach.user.id);

  // Een bestaand adres van iemand anders wordt niet overgenomen.
  const bestaand=await call({email:client.email,voornaam:'Klant'});
  assert.equal(bestaand.status,409);
  assert.equal(check(await admin.from('profiles').select('coach_id').eq('id',client.user.id).single()).coach_id,null);
 } finally {
  if(server)await new Promise(resolve=>server.close(resolve));
  for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
 }
});
