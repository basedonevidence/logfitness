import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {GEZONDHEID_MERK} from '../../assets/services/gezondheid-regels.js';

// Gegevens van een toestel van begin tot eind, tegen de echte lokale databank: een echte HTTP-aanvraag,
// de serveractie /api/v2/log/gezondheid en de toegangsregels van de databank.
const settings=localSettings(),opties={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const maak=(sleutel,extra={})=>createClient(settings.url,sleutel,{...opties,...extra});
const admin=maak(settings.serverKey);
const check=r=>{if(r.error)throw Error(r.error.message||String(r.error.code));return r.data;};

test('gegevens van een toestel in de check-in: echte databank, echte aanvraag',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),mensen={};let server;
 try{
  for(const [naam,rol] of [['alice','client'],['bob','client'],['coach','coach'],['vreemd','coach']]){
   const email=`gezondheid-${naam}-${run}@mdk.example.test`;
   const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;
   mensen[naam]={user};
   check(await admin.from('profiles').update({role:rol}).eq('id',user.id));
   const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
   mensen[naam].token=check(await maak(settings.publicKey).auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session.access_token;
  }
  check(await admin.from('profiles').update({coach_id:mensen.coach.user.id}).eq('id',mensen.alice.user.id));
  server=http.createServer(createLogHandler({userClientForToken:token=>maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${token}`}}})}));
  await new Promise(klaar=>server.listen(0,'127.0.0.1',klaar));
  const basis=`http://127.0.0.1:${server.address().port}/api/v2/log`;
  const stuur=async(wie,actie,body)=>{const antwoord=await fetch(`${basis}/${actie}`,{method:'POST',headers:{...(wie?{Authorization:`Bearer ${mensen[wie].token}`}:{}),'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:antwoord.status,body:await antwoord.json()};};
  const alice=mensen.alice.user.id;
  const dagen=async()=>check(await admin.from('daily_logs').select('*').eq('user_id',alice).order('log_date'));
  // De dag van vandaag en gisteren, zoals de server ze rekent: een dag in de toekomst weigert hij.
  const datum=terug=>{const d=new Date(Date.now()-terug*86400000);return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(d);};
  const vandaag=datum(0),gisteren=datum(1),eergisteren=datum(2);

  await t.test('een lege dag wordt aangemaakt; een bestaande check-in houdt wat de klant invulde',async()=>{
   const bewaard=await stuur('alice','save',{table:'daily_logs',row:{log_date:gisteren,data:{type:'daglog',datum:gisteren,energie:'6',stappen:'9000',notities:'Wandeling'}}});
   assert.equal(bewaard.status,200);
   const res=await stuur('alice','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:4000,slaap_min:452,gewicht:76.44},{log_date:gisteren,stappen:7000,slaap_min:400}]});
   assert.equal(res.status,200);
   assert.deepEqual(res.body.data.dagen,[{log_date:vandaag,bewaard:['stappen','slaap','gewicht'],overgeslagen:[],ongewijzigd:[]},{log_date:gisteren,bewaard:['slaap'],overgeslagen:['stappen'],ongewijzigd:[]}]);
   const [oud,nieuw]=await dagen();
   assert.deepEqual({...oud.data,[GEZONDHEID_MERK]:undefined},{type:'daglog',datum:gisteren,energie:'6',stappen:'9000',notities:'Wandeling',slaap:'6u40',[GEZONDHEID_MERK]:undefined});
   assert.deepEqual(oud.data[GEZONDHEID_MERK].velden,{slaap:'6u40'});
   assert.deepEqual({...nieuw.data,[GEZONDHEID_MERK]:undefined},{type:'daglog',datum:vandaag,stappen:'4000',slaap:'7u32',gewicht:'76.4',[GEZONDHEID_MERK]:undefined});
   assert.equal(nieuw.data[GEZONDHEID_MERK].bron,'apple-gezondheid');
  });
  await t.test('stappen lopen mee, ook nadat de klant zijn check-in bewaarde; een verbetering met de hand blijft',async()=>{
   // De klant vult zijn check-in in zoals het formulier dat doet: alleen zijn eigen velden, zonder merkteken.
   assert.equal((await stuur('alice','save',{table:'daily_logs',row:{log_date:vandaag,data:{type:'daglog',datum:vandaag,stappen:'4000',slaap:'7u32',gewicht:'76.4',energie:'8'}}})).status,200);
   const avond=await stuur('alice','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:11250,slaap_min:452}]});
   assert.deepEqual(avond.body.data.dagen,[{log_date:vandaag,bewaard:['stappen'],overgeslagen:[],ongewijzigd:['slaap']}]);
   let rij=(await dagen()).at(-1);
   assert.equal(rij.data.stappen,'11250');assert.equal(rij.data.energie,'8');
   // Dezelfde gegevens nog eens: niets geschreven, de rij blijft zoals ze was.
   const stempel=rij.updated_at;
   const zelfde=await stuur('alice','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:11250}]});
   assert.deepEqual(zelfde.body.data.dagen[0],{log_date:vandaag,bewaard:[],overgeslagen:[],ongewijzigd:['stappen']});
   assert.equal((await dagen()).at(-1).updated_at,stempel);
   // De klant verbetert zijn slaap met de hand: het toestel raakt dat veld niet meer aan.
   assert.equal((await stuur('alice','save',{table:'daily_logs',row:{log_date:vandaag,data:{...rij.data,slaap:'6u00',[GEZONDHEID_MERK]:{bron:'nep',op:'x',velden:{slaap:'6u00'}}}}})).status,200);
   const later=await stuur('alice','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:12000,slaap_min:452}]});
   assert.deepEqual(later.body.data.dagen,[{log_date:vandaag,bewaard:['stappen'],overgeslagen:['slaap'],ongewijzigd:[]}]);
   rij=(await dagen()).at(-1);
   assert.equal(rij.data.slaap,'6u00');assert.equal(rij.data.stappen,'12000');assert.equal(rij.data[GEZONDHEID_MERK].bron,'apple-gezondheid');
   assert.equal((await dagen()).length,2);
  });
  await t.test('bewaart de klant zijn check-in tussen het lezen en het schrijven, dan blijft zijn versie staan',async()=>{
   // Een serveractie waarbij, vlak voor haar eerste schrijfstap, de check-in van gisteren in de databank verandert.
   let tussenkomst=async()=>{const [rij]=await dagen();check(await admin.from('daily_logs').update({data:{...rij.data,energie:'9',hrv:'70'}}).eq('id',rij.id));};
   const metTussenkomst=http.createServer(createLogHandler({userClientForToken:token=>{
    const client=maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${token}`}}}),from=client.from.bind(client);
    client.from=naam=>{const q=from(naam),update=q.update.bind(q);q.update=(...args)=>{const bouwer=update(...args),uitvoeren=bouwer.then.bind(bouwer),eerst=tussenkomst;tussenkomst=null;if(eerst)bouwer.then=(ok,fout)=>eerst().then(()=>uitvoeren(ok,fout));return bouwer;};return q;};
    return client;
   }}));
   await new Promise(klaar=>metTussenkomst.listen(0,'127.0.0.1',klaar));
   try{
    const antwoord=await fetch(`http://127.0.0.1:${metTussenkomst.address().port}/api/v2/log/gezondheid`,{method:'POST',headers:{Authorization:`Bearer ${mensen.alice.token}`,'Content-Type':'application/json'},body:JSON.stringify({bron:'apple-gezondheid',dagen:[{log_date:gisteren,rhr:54,hrv:61}]})});
    assert.equal(antwoord.status,200);
    assert.deepEqual((await antwoord.json()).data.dagen,[{log_date:gisteren,bewaard:['rhr'],overgeslagen:['hrv'],ongewijzigd:[]}]);
    assert.equal(tussenkomst,null,'de tussenkomst is gebeurd');
    const [rij]=await dagen();
    assert.equal(rij.data.energie,'9');assert.equal(rij.data.hrv,'70');assert.equal(rij.data.rhr,'54');assert.equal(rij.data.notities,'Wandeling');
   }finally{await new Promise(klaar=>metTussenkomst.close(klaar));}
  });
  await t.test('onzin en een dag in de toekomst komen niet in de databank',async()=>{
   const voor=JSON.stringify(await dagen());
   for(const body of [{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:500000}]},{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:'4000'}]},{bron:'apple-gezondheid',dagen:[{log_date:datum(-3),stappen:4000}]},{bron:'apple-gezondheid',dagen:[{log_date:vandaag,energie:9}]},{dagen:[{log_date:vandaag,stappen:4000}]}])assert.equal((await stuur('alice','gezondheid',body)).status,400);
   assert.equal((await stuur(null,'gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:4000}]})).status,401);
   assert.equal(JSON.stringify(await dagen()),voor);
  });
  await t.test('niemand levert aan voor een ander: een klant niet, en een coach alleen voor zijn eigen klant',async()=>{
   const voorAlice=log_date=>({user_id:alice,bron:'apple-gezondheid',dagen:[{log_date,stappen:1}]});
   const voor=JSON.stringify(await dagen());
   assert.equal((await stuur('bob','gezondheid',voorAlice(vandaag))).status,403);
   // Een coach die deze klant niet beheert: de databank weigert, voor een bestaande dag en voor een nieuwe.
   for(const dag of [vandaag,eergisteren]){const res=await stuur('vreemd','gezondheid',voorAlice(dag));assert.ok([403,409].includes(res.status),`status ${res.status}`);}
   assert.equal(JSON.stringify(await dagen()),voor);
   const eigen=await stuur('coach','gezondheid',voorAlice(eergisteren));
   assert.equal(eigen.status,200);assert.deepEqual(eigen.body.data.dagen[0].bewaard,['stappen']);
   assert.equal((await dagen()).length,3);
  });
 }finally{
  if(server)await new Promise(klaar=>server.close(klaar));
  for(const {user} of Object.values(mensen).reverse())await admin.auth.admin.deleteUser(user.id);
 }
});
