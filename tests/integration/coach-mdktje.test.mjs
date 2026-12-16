import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {leesCoachFeiten,leesKlantToestemming} from '../../lib/server/coach-mdktje.mjs';
import {aiKeuze} from '../../assets/features/client/consent-model.js';
// Het MDK’tje van de coach tegen de echte lokale databank (migratie 20261125090000): de bewaarde gesprekken per
// klant, en wat de server met de sessie van de coach leest. Alleen synthetische accounts; alles gaat na afloop weg.
const settings=localSettings(),clients=[],users=[];
const db=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=db(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
async function account(rol='client'){
 const email=`coachmdktje.${randomUUID()}@mdk.example.test`;
 const user=check(await server.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:'Proef'}})).user;users.push(user);
 if(rol!=='client')check(await server.from('profiles').update({role:rol}).eq('id',user.id));
 const link=check(await server.auth.admin.generateLink({email,type:'magiclink'}));
 const client=db(settings.publicKey);check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));clients.push(client);
 return {user,client};
}
const gesprek=n=>[{role:'user',content:`Vraag ${n}`},{role:'assistant',content:`Antwoord ${n}`}];
const vandaag=new Date().toISOString().slice(0,10);
const T='coach_mdktje_gesprekken';

test('het MDK’tje van de coach: gesprekken alleen voor de coach van die klant, en de server leest met zijn sessie',{timeout:180000},async t=>{
 try{
  const coach=await account('coach'),ander=await account('coach'),klant=await account(),vreemd=await account();
  check(await server.from('profiles').update({coach_id:coach.user.id}).eq('id',klant.user.id));
  check(await server.from('profiles').update({coach_id:ander.user.id}).eq('id',vreemd.user.id));
  let eerste;
  await t.test('een coach bewaart, wijzigt en leest gesprekken over zijn eigen klant; eigenaar en klant liggen vast',async()=>{
   eerste=check(await coach.client.from(T).insert({klant_id:klant.user.id,titel:'Vraag 1',berichten:gesprek(1)}).select().single());
   assert.equal(eerste.coach_id,coach.user.id,'de coach komt van de databank zelf');
   await new Promise(klaar=>setTimeout(klaar,20));
   const gewijzigd=check(await coach.client.from(T).update({titel:'Vraag 1',berichten:[...gesprek(1),...gesprek(2)],klant_id:vreemd.user.id,coach_id:ander.user.id}).eq('id',eerste.id).select().single());
   assert.deepEqual([gewijzigd.coach_id,gewijzigd.klant_id,gewijzigd.created_at,gewijzigd.berichten.length],[coach.user.id,klant.user.id,eerste.created_at,4]);
   assert.ok(new Date(gewijzigd.updated_at)>new Date(eerste.updated_at));
   for(const fout of [{titel:'',berichten:gesprek(1)},{titel:'x'.repeat(81),berichten:gesprek(1)},{titel:'Leeg',berichten:[]},{titel:'Te veel',berichten:Array.from({length:41},(_,i)=>({role:'user',content:String(i)}))}])assert.ok((await coach.client.from(T).insert({klant_id:klant.user.id,...fout})).error,JSON.stringify(fout).slice(0,60));
  });
  await t.test('de klant, een andere coach en een bezoeker lezen en schrijven niets',async()=>{
   for(const iemand of [klant,ander,vreemd]){
    assert.deepEqual(check(await iemand.client.from(T).select('id')),[]);
    assert.deepEqual(check(await iemand.client.from(T).delete().eq('id',eerste.id).select('id')),[]);
   }
   assert.ok((await db(settings.publicKey).from(T).select('id')).error,'zonder aanmelding geen toegang');
   assert.ok((await coach.client.from(T).insert({klant_id:vreemd.user.id,titel:'Niet mijn klant',berichten:gesprek(1)})).error);
   assert.ok((await ander.client.from(T).insert({coach_id:coach.user.id,klant_id:vreemd.user.id,titel:'Op naam van een ander',berichten:gesprek(1)})).error);
   assert.ok((await klant.client.from(T).insert({klant_id:klant.user.id,titel:'Klant schrijft',berichten:gesprek(1)})).error);
   assert.ok((await coach.client.from(T).insert({klant_id:coach.user.id,titel:'Over mezelf',berichten:gesprek(1)})).error);
  });
  await t.test('per coach en klant blijven de 30 recentste gesprekken staan',async()=>{
   for(let i=2;i<=32;i++)check(await coach.client.from(T).insert({klant_id:klant.user.id,titel:`Vraag ${i}`,berichten:gesprek(i)}));
   const over=check(await coach.client.from(T).select('titel').eq('klant_id',klant.user.id).order('updated_at',{ascending:false}));
   assert.equal(over.length,30);assert.equal(over[0].titel,'Vraag 32');assert.ok(!over.some(r=>['Vraag 1','Vraag 2'].includes(r.titel)));
  });
  await t.test('de server leest de feiten en de keuze van de klant met de sessie van zijn coach, en een andere coach leest niets',async()=>{
   check(await server.from('daily_logs').insert({user_id:klant.user.id,log_date:vandaag,data:{type:'daglog',gewicht:'70,5'}}));
   check(await server.from('targets').insert({user_id:klant.user.id,set_by:coach.user.id,valid_from:vandaag,data:{target_kcal:2000,target_eiwit_g:140}}));
   const feiten=await leesCoachFeiten(coach.client,klant.user.id,vandaag);
   assert.equal(feiten.doelen.kcal,2000);assert.equal(feiten.checkins_laatste_14_dagen[0].gewicht_kg,70.5);assert.equal(feiten.klanttype,'klant in begeleiding bij een MDK-coach');
   const tekst=JSON.stringify(feiten);
   for(const geheim of [klant.user.id,klant.user.email,'Proef'])assert.equal(tekst.includes(geheim),false,geheim);
   const leeg=await leesCoachFeiten(ander.client,klant.user.id,vandaag);
   assert.deepEqual([leeg.doelen,leeg.checkins_laatste_14_dagen],[null,[]],'rijbeveiliging: een andere coach krijgt niets van deze klant');
   assert.equal(await leesKlantToestemming(coach.client,klant.user.id),'ja');
   check(await klant.client.from('consents').insert({user_id:klant.user.id,data:aiKeuze('ai_vraag',false,randomUUID())}));
   assert.equal(await leesKlantToestemming(coach.client,klant.user.id),'nee');
  });
  await t.test('hoort de klant niet meer bij de coach, dan leest hij de gesprekken niet meer; wordt de klant verwijderd, dan gaan ze weg',async()=>{
   check(await server.from('profiles').update({coach_id:null}).eq('id',klant.user.id));
   assert.deepEqual(check(await coach.client.from(T).select('id')),[]);
   assert.equal(check(await server.from(T).select('id').eq('klant_id',klant.user.id)).length,30,'ze staan er nog, maar zijn niet meer te lezen');
   check(await server.auth.admin.deleteUser(klant.user.id));users.splice(users.indexOf(klant.user),1);
   assert.equal(check(await server.from(T).select('id').eq('klant_id',klant.user.id)).length,0);
  });
 }finally{for(const c of clients)await c.auth.signOut().catch(()=>{});for(const u of users.reverse())await server.auth.admin.deleteUser(u.id).catch(()=>{});}
});
