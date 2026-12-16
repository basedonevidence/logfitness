import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {zoekOp,logboekBereik} from '../../lib/server/vraag-opzoeken.mjs';
// Jouw MDK’tje zoekt op in het logboek (vraag-opzoeken.mjs), tegen de echte lokale databank met rijbeveiliging.
// Het belangrijkste hier: met de sessie van een klant komt alleen zijn eigen logboek terug, ook als de zoekfunctie
// per vergissing het id van een andere klant zou krijgen. Alleen synthetische accounts; alles wordt opgeruimd.
const settings=localSettings(),clients=[],users=[];
const db=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=db(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
async function account(){
 const email=`opzoeken.${randomUUID()}@mdk.example.test`;
 const user=check(await server.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;users.push(user);
 const link=check(await server.auth.admin.generateLink({email,type:'magiclink'}));
 const client=db(settings.publicKey);check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));clients.push(client);
 return {user,client};
}
const VANDAAG=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'});
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
async function vul(userId,merk,kg){
 check(await server.from('daily_logs').insert([0,20,150,400].map(terug=>({user_id:userId,log_date:dag(terug),data:{type:'daglog',gewicht:String(kg),stappen:'8000',notities:`notitie van ${merk}`}}))));
 check(await server.from('nutrition_logs').insert([1,45].map(terug=>({user_id:userId,log_date:dag(terug),request_id:randomUUID(),data:{name:'Maaltijd',maaltijd:'lunch',items:[{name:`portie van ${merk}`,grams:200,kcal:kg*10,eiwit:40,kh:60,vet:20}]}}))));
 check(await server.from('workout_logs').insert([3,60,500].map((terug,i)=>({user_id:userId,log_date:dag(terug),request_id:randomUUID(),data:{datum:dag(terug),workout_name:`Training van ${merk}`,sets:[{exercise_id:'ex_025',exercise_name:'Back Squat',set_num:1,reps:5,weight_kg:kg+10-i*5,rpe:8}]}}))));
 check(await server.from('body_metrics').insert([{user_id:userId,log_date:dag(10),data:{gewicht_kg:kg,fat_pct:20}}]));
}

test('opzoeken voor het MDK’tje: het eigen logboek volledig, dat van een ander nooit',{timeout:180000},async t=>{
 try{
  const a=await account(),b=await account();
  await vul(a.user.id,'Anna',70);await vul(b.user.id,'Bram',95);
  await t.test('de klant vindt zijn hele logboek terug, ook van meer dan een jaar geleden',async()=>{
   const checkins=await zoekOp(a.client,a.user.id,{soort:'checkins',van:dag(420)},VANDAAG);
   assert.equal(checkins.dagen_gelogd,4);assert.equal(checkins.per,'dag');
   assert.deepEqual(checkins.dagen.map(d=>d.datum),[dag(0),dag(20),dag(150),dag(400)]);
   assert.ok(checkins.dagen.every(d=>d.gewicht_kg===70&&d.notities==='notitie van Anna'));
   const standaard=await zoekOp(a.client,a.user.id,{soort:'checkins'},VANDAAG);
   assert.equal(standaard.dagen_gelogd,2,'zonder periode: de voorbije 90 dagen');
   const voeding=await zoekOp(a.client,a.user.id,{soort:'voeding',van:dag(60)},VANDAAG);
   assert.deepEqual(voeding.dagen.map(d=>[d.datum,d.kcal]),[[dag(1),700],[dag(45),700]]);
   const trainingen=await zoekOp(a.client,a.user.id,{soort:'trainingen',van:dag(600)},VANDAAG);
   assert.equal(trainingen.aantal_trainingen,3);assert.ok(trainingen.trainingen.every(x=>x.workout==='Training van Anna'));
   const squat=await zoekOp(a.client,a.user.id,{soort:'oefening',oefening:'squat'},VANDAAG);
   assert.equal(squat.aantal_sessies,3);assert.equal(squat.eerste_keer,dag(500));assert.equal(squat.zwaarste_set,`80 kg x 5 op ${dag(3)}`);
   const metingen=await zoekOp(a.client,a.user.id,{soort:'metingen'},VANDAAG);
   assert.deepEqual(metingen.metingen,[{datum:dag(10),gewicht_kg:70,vet_pct:20}]);
   assert.equal(metingen.periode.dagen,1100,'metingen zonder periode: alles');
   assert.deepEqual(await logboekBereik(a.client,a.user.id),{checkins:dag(400),voeding:dag(45),trainingen:dag(500),metingen:dag(10)});
  });
  await t.test('met de sessie van een klant komt er niets van een andere klant terug, ook niet met diens id',async()=>{
   for(const vraag of [{soort:'checkins',van:dag(420)},{soort:'voeding',van:dag(60)},{soort:'trainingen',van:dag(600)},{soort:'oefening',oefening:'squat'},{soort:'metingen'}]){
    const eigen=JSON.stringify(await zoekOp(a.client,a.user.id,vraag,VANDAAG));
    assert.doesNotMatch(eigen,/Bram|95|105/,`${vraag.soort}: niets van de andere klant in het eigen resultaat`);
    assert.equal(eigen.includes(a.user.id)||eigen.includes(b.user.id)||eigen.includes('@mdk.example.test'),false,'geen id of e-mailadres in het resultaat');
    const vreemd=JSON.stringify(await zoekOp(a.client,b.user.id,vraag,VANDAAG));
    assert.doesNotMatch(vreemd,/Bram|Anna|notitie|portie|Training van/,`${vraag.soort}: de rijbeveiliging geeft niets terug voor een ander id`);
   }
   assert.equal(await logboekBereik(a.client,b.user.id),null);
   // Ook de coach van een klant gebruikt de chat alleen met zijn eigen logboek: de zoekfunctie krijgt altijd het
   // id van wie de vraag stelt. (Dat de coach de rijen van zijn klant via andere wegen kan lezen, is zo bedoeld.)
   const zonderSessie=await zoekOp(db(settings.publicKey),a.user.id,{soort:'checkins',van:dag(420)},VANDAAG);
   assert.ok(zonderSessie.fout||zonderSessie.dagen_gelogd===0,'zonder sessie: niets');
  });
  await t.test('opzoeken schrijft niets',async()=>{
   const tel=async tabel=>check(await server.from(tabel).select('id').in('user_id',[a.user.id,b.user.id])).length;
   assert.deepEqual(await Promise.all(['daily_logs','nutrition_logs','workout_logs','body_metrics'].map(tel)),[8,4,6,2]);
  });
 }finally{for(const c of clients)await c.auth.signOut().catch(()=>{});for(const u of users.reverse())check(await server.auth.admin.deleteUser(u.id));}
});
