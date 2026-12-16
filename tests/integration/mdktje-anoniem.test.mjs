import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
import {anoniemeRij,profielVoorKopie,leesVoorKopie,ANONIEM_TABEL} from '../../lib/server/vraag-anoniem.mjs';
import {aiKeuze} from '../../assets/features/client/consent-model.js';
// Jouw MDK’tje: de kenmerken van de klant en de kopie zonder naam van zijn gesprekken, tegen de echte lokale
// databank (migratie 20261118090000). Alleen synthetische accounts; alles wordt na afloop opgeruimd.
const settings=localSettings(),clients=[],users=[],merk=`integratietest-${randomUUID()}`;
const db=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=db(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
async function account(){
 const email=`anoniem.${randomUUID()}@mdk.example.test`;
 const user=check(await server.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:'Proefnaam'}})).user;users.push(user);
 const link=check(await server.auth.admin.generateLink({email,type:'magiclink'}));
 const client=db(settings.publicKey);check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));clients.push(client);
 return {user,client};
}
const vandaag=new Date().toISOString().slice(0,10);

test('kenmerken en kopie zonder naam: de klant beheert alleen zijn eigen kenmerken, en alleen de server raakt de kopie',{timeout:120000},async t=>{
 try{
  const a=await account(),b=await account();
  await t.test('een klant bewaart, wijzigt en leest zijn eigen kenmerken; een ander ziet ze niet',async()=>{
   const eerste=check(await a.client.from('klant_kenmerken').upsert({user_id:a.user.id,geslacht:'man',geboortejaar:1999,beroep:'personal trainer'},{onConflict:'user_id'}).select().single());
   assert.equal(eerste.user_id,a.user.id);
   const tweede=check(await a.client.from('klant_kenmerken').upsert({user_id:a.user.id,geslacht:null,geboortejaar:1999,beroep:'bakker'},{onConflict:'user_id'}).select('geslacht,geboortejaar,beroep').single());
   assert.deepEqual(tweede,{geslacht:null,geboortejaar:1999,beroep:'bakker'});
   assert.deepEqual(check(await b.client.from('klant_kenmerken').select('user_id')),[],'een andere klant leest niets');
   assert.ok((await b.client.from('klant_kenmerken').insert({user_id:a.user.id,geslacht:'vrouw'})).error,'en schrijft niet voor een ander');
   assert.equal(check(await b.client.from('klant_kenmerken').update({beroep:'gekaapt'}).eq('user_id',a.user.id).select()).length,0);
   for(const fout of [{geslacht:'x'},{geboortejaar:1800},{beroep:''},{beroep:'x'.repeat(61)}])assert.ok((await b.client.from('klant_kenmerken').upsert({user_id:b.user.id,...fout},{onConflict:'user_id'})).error,JSON.stringify(fout));
   assert.ok((await db(settings.publicKey).from('klant_kenmerken').select('user_id')).error,'zonder aanmelding geen toegang');
  });
  await t.test('de server leest met de sessie van de klant wat bij de kopie hoort, en volgt zijn keuze',async()=>{
   check(await a.client.from('daily_logs').insert({user_id:a.user.id,log_date:vandaag,data:{gewicht:'81,4'}}));
   const gelezen=await leesVoorKopie(a.client,a.user.id,vandaag);
   assert.deepEqual({aan:gelezen.aan,kenmerken:gelezen.kenmerken,gewicht:gelezen.gewicht},{aan:true,kenmerken:{geslacht:null,geboortejaar:1999,beroep:'bakker'},gewicht:81.4});
   check(await a.client.from('consents').insert({user_id:a.user.id,data:aiKeuze('mdktje_bewaren',false,randomUUID())}));
   assert.deepEqual(await leesVoorKopie(a.client,a.user.id,vandaag),{aan:false});
   assert.equal((await leesVoorKopie(b.client,b.user.id,vandaag)).aan,true,'zonder keuze staat de kopie aan');
  });
  await t.test('alleen de server schrijft en leest de kopie; er staat geen account in',async()=>{
   const rij=anoniemeRij({berichten:[{role:'user',content:'Ik ben Proefnaam. Wat mag er anders aan mijn schema?'}],antwoord:'Wissel Leg Press voor Squat.',voornaam:'Proefnaam',vandaag,masterprompt:merk,test:true,profiel:profielVoorKopie({kenmerken:{geslacht:'man',geboortejaar:1999,beroep:'personal trainer'},gewicht:81.4,klanttype:'Kompas-lid',vandaag})});
   for(const client of [a.client,b.client,db(settings.publicKey)]){
    assert.ok((await client.from(ANONIEM_TABEL).insert(rij)).error,'een klant of een bezoeker schrijft niet');
    const lezen=await client.from(ANONIEM_TABEL).select('id');
    assert.ok(lezen.error||lezen.data.length===0,'en leest niet');
   }
   const bewaard=check(await server.from(ANONIEM_TABEL).insert(rij).select().single());
   const leeftijd=Number(vandaag.slice(0,4))-1999;
   assert.equal(bewaard.kenmerken,`man, ${leeftijd} jaar, 80 kg, personal trainer`);
   assert.equal(bewaard.vraag,'Ik ben [naam]. Wat mag er anders aan mijn schema?');
   assert.deepEqual(Object.keys(bewaard).sort(),['afgekapt','antwoord','beroep','beurt','dag','geslacht','gewicht_kg','id','kenmerken','klanttype','leeftijd','masterprompt','met_feiten','met_voorstel','test','vraag','voorgaand'].sort());
   const tekst=JSON.stringify(bewaard);
   for(const geheim of [a.user.id,a.user.email,'Proefnaam'])assert.equal(tekst.includes(geheim),false,geheim);
   for(const fout of [{vraag:''},{antwoord:''},{beurt:0},{leeftijd:5},{gewicht_kg:500},{geslacht:'x'},{voorgaand:{geen:'lijst'}}])assert.ok((await server.from(ANONIEM_TABEL).insert({...rij,...fout})).error,JSON.stringify(fout));
  });
  await t.test('een rij ouder dan een jaar gaat weg bij de volgende nieuwe rij',async()=>{
   const basis={dag:vandaag,beurt:1,vraag:'Vraag',antwoord:'Antwoord',masterprompt:merk,test:true};
   const oud=new Date(Date.now()-400*24*3600*1000).toISOString().slice(0,10),bijna=new Date(Date.now()-300*24*3600*1000).toISOString().slice(0,10);
   check(await server.from(ANONIEM_TABEL).insert([{...basis,dag:oud,vraag:'Heel oud'},{...basis,dag:bijna,vraag:'Nog geen jaar'}]));
   check(await server.from(ANONIEM_TABEL).insert({...basis,vraag:'Nieuw'}));
   const over=check(await server.from(ANONIEM_TABEL).select('vraag').eq('masterprompt',merk)).map(r=>r.vraag).sort();
   assert.deepEqual(over,['Ik ben [naam]. Wat mag er anders aan mijn schema?','Nieuw','Nog geen jaar'].sort());
  });
 }finally{
  await server.from(ANONIEM_TABEL).delete().eq('masterprompt',merk);
  for(const client of clients)await client.auth.signOut().catch(()=>{});
  for(const user of users)await server.auth.admin.deleteUser(user.id).catch(()=>{});
 }
});
