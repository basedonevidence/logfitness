import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {localSettings} from '../../scripts/local-db.mjs';
// Jouw MDK’tje: de bewaarde gesprekken en de telling van de vragen, tegen de echte lokale databank
// (migratie 20261117100000). Alleen synthetische accounts; alles wordt na afloop opgeruimd.
const settings=localSettings(),clients=[],users=[];
const db=key=>createClient(settings.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const server=db(settings.serverKey),check=r=>{if(r.error)throw r.error;return r.data;};
async function account(){
 const email=`mdktje.${randomUUID()}@mdk.example.test`;
 const user=check(await server.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;users.push(user);
 const link=check(await server.auth.admin.generateLink({email,type:'magiclink'}));
 const client=db(settings.publicKey);check(await client.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'}));clients.push(client);
 return {user,client};
}
const gesprek=n=>[{role:'user',content:`Vraag ${n}`},{role:'assistant',content:`Antwoord ${n}`}];
const teller=(client,uur,dag,boek)=>client.rpc('mdktje_vraag_teller',{p_per_uur:uur,p_per_dag:dag,p_boek:boek});

test('gesprekken en telling van het MDK’tje: alleen de eigenaar, vaste grenzen, en een telling die niet te wissen is',{timeout:180000},async t=>{
 try{
  const a=await account(),b=await account();let eerste;
  await t.test('een klant bewaart, leest, wijzigt en verwijdert zijn eigen gesprekken',async()=>{
   eerste=check(await a.client.from('mdktje_gesprekken').insert({titel:'Vraag 1',berichten:gesprek(1)}).select().single());
   assert.equal(eerste.user_id,a.user.id,'de eigenaar komt van de databank zelf');
   assert.deepEqual(eerste.berichten,gesprek(1));
   await new Promise(klaar=>setTimeout(klaar,20));
   const gewijzigd=check(await a.client.from('mdktje_gesprekken').update({titel:'Vraag 1',berichten:[...gesprek(1),...gesprek(2)]}).eq('id',eerste.id).select().single());
   assert.equal(gewijzigd.berichten.length,4);assert.equal(gewijzigd.created_at,eerste.created_at,'de aanmaakdatum ligt vast');
   assert.ok(new Date(gewijzigd.updated_at)>new Date(eerste.updated_at),'het tijdstip van wijziging loopt mee');
   assert.deepEqual(check(await a.client.from('mdktje_gesprekken').select('id,titel').order('updated_at',{ascending:false}).limit(50)),[{id:eerste.id,titel:'Vraag 1'}]);
  });
  await t.test('de databank weigert een gesprek met een verkeerde vorm',async()=>{
   const fout=async rij=>assert.ok((await a.client.from('mdktje_gesprekken').insert(rij)).error,JSON.stringify(rij).slice(0,80));
   await fout({titel:'',berichten:gesprek(1)});
   await fout({titel:'x'.repeat(81),berichten:gesprek(1)});
   await fout({titel:'Leeg',berichten:[]});
   await fout({titel:'Geen lijst',berichten:{role:'user'}});
   await fout({titel:'Te veel',berichten:Array.from({length:41},(_,i)=>({role:'user',content:String(i)}))});
   await fout({titel:'Te groot',berichten:[{role:'user',content:'x'.repeat(200001)}]});
   assert.equal(check(await a.client.from('mdktje_gesprekken').select('id')).length,1);
  });
  await t.test('een andere klant, de coach van de klant en een bezoeker zonder sessie lezen of wijzigen niets',async()=>{
   // b wordt de coach van a: ook dan blijven de gesprekken van a voor hem onzichtbaar.
   check(await server.from('profiles').update({role:'coach'}).eq('id',b.user.id));
   check(await server.from('profiles').update({coach_id:b.user.id}).eq('id',a.user.id));
   assert.deepEqual(check(await b.client.from('mdktje_gesprekken').select('*')),[]);
   assert.deepEqual(check(await b.client.from('mdktje_gesprekken').select('*').eq('user_id',a.user.id)),[]);
   assert.deepEqual(check(await b.client.from('mdktje_gesprekken').update({titel:'Gekaapt'}).eq('id',eerste.id).select()),[]);
   assert.deepEqual(check(await b.client.from('mdktje_gesprekken').delete().eq('id',eerste.id).select()),[]);
   assert.ok((await b.client.from('mdktje_gesprekken').insert({user_id:a.user.id,titel:'Voor een ander',berichten:gesprek(9)})).error,'niet schrijven op naam van een ander');
   assert.ok((await db(settings.publicKey).from('mdktje_gesprekken').select('*')).error,'zonder sessie geen toegang');
   // De eigenaar kan zijn gesprek niet aan een ander geven.
   const poging=await a.client.from('mdktje_gesprekken').update({user_id:b.user.id}).eq('id',eerste.id).select();
   assert.ok(poging.error||poging.data.every(rij=>rij.user_id===a.user.id));
   assert.equal(check(await server.from('mdktje_gesprekken').select('user_id,titel').eq('id',eerste.id).single()).user_id,a.user.id);
   assert.equal(check(await server.from('mdktje_gesprekken').select('titel').eq('id',eerste.id).single()).titel,'Vraag 1');
   check(await server.from('profiles').update({coach_id:null}).eq('id',a.user.id));
   check(await server.from('profiles').update({role:'client'}).eq('id',b.user.id));
  });
  await t.test('per klant blijven de 50 recentste gesprekken staan, en wat ouder is dan 90 dagen gaat weg',async()=>{
   for(let i=2;i<=53;i++)check(await a.client.from('mdktje_gesprekken').insert({titel:`Vraag ${i}`,berichten:gesprek(i)}));
   const over=check(await a.client.from('mdktje_gesprekken').select('titel').order('updated_at',{ascending:false}));
   assert.equal(over.length,50);assert.equal(over[0].titel,'Vraag 53');
   assert.ok(!over.some(rij=>['Vraag 1','Vraag 2','Vraag 3'].includes(rij.titel)),'de oudste drie zijn weg');
   // Een gesprek van meer dan 90 dagen geleden verdwijnt bij het opruimen (hier: meteen na het invoegen).
   const oud=new Date(Date.now()-91*24*3600*1000).toISOString();
   check(await server.from('mdktje_gesprekken').insert({user_id:a.user.id,titel:'Heel oud',berichten:gesprek(0),updated_at:oud,created_at:oud}));
   assert.equal(check(await server.from('mdktje_gesprekken').select('id').eq('user_id',a.user.id).eq('titel','Heel oud')).length,0);
   // De gesprekken van een andere klant blijven buiten schot.
   check(await b.client.from('mdktje_gesprekken').insert({titel:'Van b',berichten:gesprek(1)}));
   check(await a.client.from('mdktje_gesprekken').insert({titel:'Vraag 54',berichten:gesprek(54)}));
   assert.equal(check(await b.client.from('mdktje_gesprekken').select('id')).length,1);
   assert.equal(check(await a.client.from('mdktje_gesprekken').delete().neq('titel','').select('id')).length,50,'de klant wist zijn eigen gesprekken');
   assert.equal(check(await b.client.from('mdktje_gesprekken').select('id')).length,1);
  });
  await t.test('de telling: per uur en per dag, per klant, en niet te lezen of te wissen door de klant',async()=>{
   assert.deepEqual(check(await teller(a.client,3,4,false)),{state:'ok',vandaag:0,uur:0});
   for(const n of [1,2,3])assert.deepEqual(check(await teller(a.client,3,4,true)),{state:'ok',vandaag:n,uur:n});
   assert.deepEqual(check(await teller(a.client,3,4,true)),{state:'uur',vandaag:3,uur:3},'de grens per uur');
   assert.deepEqual(check(await teller(a.client,10,4,true)),{state:'ok',vandaag:4,uur:4});
   assert.deepEqual(check(await teller(a.client,10,4,true)),{state:'dag',vandaag:4,uur:4},'de grens per dag');
   assert.deepEqual(check(await teller(a.client,10,4,false)),{state:'ok',vandaag:4,uur:4},'de status telt niets bij');
   assert.deepEqual(check(await teller(b.client,3,4,false)),{state:'ok',vandaag:0,uur:0},'elke klant heeft zijn eigen telling');
   // De klant heeft geen rechten op de tabel: hij kan zijn telling niet lezen en niet wissen.
   assert.ok((await a.client.from('mdktje_vragen').select('*')).error);
   assert.ok((await a.client.from('mdktje_vragen').delete().eq('user_id',a.user.id)).error);
   assert.equal(check(await server.from('mdktje_vragen').select('id').eq('user_id',a.user.id)).length,4);
   // Zonder sessie en met onzinnige grenzen: een fout.
   assert.ok((await teller(db(settings.publicKey),3,4,true)).error,'zonder sessie');
   for(const [uur,dag] of [[0,4],[3,0],[1001,4],[3,null]])assert.ok((await teller(a.client,uur,dag,true)).error,`grenzen ${uur}/${dag}`);
   // Vragen van eergisteren tellen niet mee voor vandaag of het voorbije uur.
   check(await server.from('mdktje_vragen').update({created_at:new Date(Date.now()-2*24*3600*1000).toISOString()}).eq('user_id',a.user.id));
   assert.deepEqual(check(await teller(a.client,3,4,false)),{state:'ok',vandaag:0,uur:0});
   // Vragen van meer dan een uur geleden, maar van vandaag in België, tellen voor de dag en niet voor het uur.
   const nu=new Date(),middernacht=new Date(nu.toLocaleString('sv-SE',{timeZone:'Europe/Brussels'}).slice(0,10)+'T00:00:00Z'),verschil=nu-new Date(nu.toLocaleString('sv-SE',{timeZone:'Europe/Brussels'}).replace(' ','T')+'Z');
   const sindsMiddernacht=nu-(middernacht.getTime()+verschil);
   if(sindsMiddernacht>2*3600*1000){
    check(await server.from('mdktje_vragen').update({created_at:new Date(Date.now()-90*60*1000).toISOString()}).eq('user_id',a.user.id));
    assert.deepEqual(check(await teller(a.client,3,10,false)),{state:'ok',vandaag:4,uur:0});
   }
  });
  await t.test('vijf vragen tegelijk gaan nooit over de grens',async()=>{
   const c=await account();
   const uit=await Promise.all(Array.from({length:5},()=>teller(c.client,10,2,true)));
   assert.deepEqual(uit.map(r=>check(r).state).sort(),['dag','dag','dag','ok','ok']);
   assert.equal(check(await server.from('mdktje_vragen').select('id').eq('user_id',c.user.id)).length,2);
  });
  await t.test('wordt een klant verwijderd, dan gaan zijn gesprekken en zijn telling mee weg',async()=>{
   const d=await account();
   check(await d.client.from('mdktje_gesprekken').insert({titel:'Tijdelijk',berichten:gesprek(1)}));check(await teller(d.client,3,4,true));
   check(await server.auth.admin.deleteUser(d.user.id));users.splice(users.indexOf(d.user),1);
   assert.equal(check(await server.from('mdktje_gesprekken').select('id').eq('user_id',d.user.id)).length,0);
   assert.equal(check(await server.from('mdktje_vragen').select('id').eq('user_id',d.user.id)).length,0);
  });
 }finally{for(const c of clients)await c.auth.signOut().catch(()=>{});for(const u of users.reverse())check(await server.auth.admin.deleteUser(u.id));}
});
