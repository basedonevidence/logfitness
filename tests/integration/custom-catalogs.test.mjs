import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {createServices} from '../../assets/services/core.js';
const settings=localSettings();
const client=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const admin=client(settings.serverKey);
const check=result=>{if(result.error)throw result.error;return result.data;};
async function login(email){const data=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=client(settings.publicKey);check(await db.auth.verifyOtp({email,token:data.properties.email_otp,type:'email'}));return db;}

test('eigen catalogus: coach en admin schrijven, klant leest alleen',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),users={},sessions=[];
 const voedingsitem=naam=>({name:naam,aliases:['reep'],category:'TEST',subcategory:null,portie:{display:'45g',grams:45,unit:'g'},macros:{kcal:180,eiwit:20,vet:5,kh:12,vezels:0},micros:[]});
 const oefenitem=naam=>({id:null,name_nl:naam,name_en:null,spiergroep:'quadriceps',secundair:['glutes'],equipment:'machine',wger_id:null,demo_url:null,image_url:null});
 try{
  for(const [name,role] of [['coach','coach'],['klant','client']]){
   const email=`catalogus-${name}.${run}@mdk.example.test`;
   users[name]=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{voornaam:name}})).user;
   check(await admin.from('profiles').update({role}).eq('id',users[name].id));
  }
  check(await admin.from('profiles').update({coach_id:users.coach.id}).eq('id',users.klant.id));
  const coachDb=await login(users.coach.email),klantDb=await login(users.klant.email);sessions.push(coachDb,klantDb);
  const services=(db,name,role)=>createServices({client:db,getSession:async()=>({user:users[name],role})});
  const cs=services(coachDb,'coach','coach'),ks=services(klantDb,'klant','client');
  let food=null,oefening=null;
  await t.test('coach voegt toe, bewerkt en leest terug',async()=>{
   food=await cs.saveCustomFood(voedingsitem(`Testreep ${run}`));
   assert.ok(food.id);assert.equal(food.data.name,`Testreep ${run}`);
   food=await cs.saveCustomFood({...food.data,name:`Testreep ${run} v2`},food.id);
   assert.equal(food.data.name,`Testreep ${run} v2`);
   assert.ok((await cs.listCustomFoods()).some(rij=>rij.id===food.id));
   oefening=await cs.saveCustomExercise(oefenitem(`Belt Squat ${run}`));
   // De databanktrigger zet het catalogus-id, zodat programmaslots er stabiel naar verwijzen.
   assert.equal(oefening.data.id,`cx_${oefening.id}`);
   const bewerkt=await cs.saveCustomExercise({...oefening.data,id:'cx_vervalst',equipment:'pendulum'},oefening.id);
   assert.equal(bewerkt.data.id,`cx_${oefening.id}`,'ook na een bewerking herstelt de trigger het id');
  });
  await t.test('dubbele naam botst op de unieke index, hoofdletters negerend',async()=>{
   await assert.rejects(cs.saveCustomFood(voedingsitem(`TESTREEP ${run} V2`)),/bestaat al/);
   await assert.rejects(cs.saveCustomExercise(oefenitem(`belt squat ${run}`)),/bestaat al/);
  });
  await t.test('klant leest de eigen items maar schrijft niet',async()=>{
   assert.ok((await ks.listCustomFoods()).some(rij=>rij.id===food.id));
   assert.ok((await ks.listCustomExercises()).some(rij=>rij.id===oefening.id));
   await assert.rejects(ks.saveCustomFood(voedingsitem(`Smokkel ${run}`)),/alleen voor je coach/);
   // Ook rechtstreeks voorbij de servicelaag houdt RLS de klant tegen.
   assert.ok((await klantDb.from('custom_foods').insert({data:{name:`Smokkel direct ${run}`}})).error,'RLS weigert een klant-insert');
   assert.equal(check(await klantDb.from('custom_foods').update({data:voedingsitem('Gekaapt')}).eq('id',food.id).select()).length,0,'RLS laat een klant-update op nul rijen uitkomen');
   assert.equal(check(await klantDb.from('custom_foods').delete().eq('id',food.id).select()).length,0,'RLS laat een klant-delete op nul rijen uitkomen');
   assert.equal(check(await admin.from('custom_foods').select('data->>name').eq('id',food.id).single())['name'],`Testreep ${run} v2`);
  });
  await t.test('coach verwijdert en de lijst is weer leeg voor deze run',async()=>{
   await cs.deleteCustomFood(food.id);
   await cs.deleteCustomExercise(oefening.id);
   assert.ok(!(await cs.listCustomFoods()).some(rij=>rij.id===food.id));
   assert.ok(!(await cs.listCustomExercises()).some(rij=>rij.id===oefening.id));
   await assert.rejects(cs.deleteCustomFood(food.id),/niet bevestigd/);
  });
 }finally{
  for(const naam of ['custom_foods','custom_exercises'])await admin.from(naam).delete().eq('created_by',users.coach?.id??'00000000-0000-0000-0000-000000000000');
  for(const db of sessions)await db.auth.signOut();
  for(const user of Object.values(users).reverse())check(await admin.auth.admin.deleteUser(user.id));
 }
});
