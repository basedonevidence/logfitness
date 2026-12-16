import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntime,createSessionReader } from '../assets/services/session-core.js';
const config={mode:'local',supabaseUrl:'http://127.0.0.1:54321',supabasePublishableKey:'sb_publishable_test',configured:true};
test('browser runtime rejects privileged keys, unsafe endpoints and production',()=>{
 for(const change of [{mode:'demo'},{supabaseUrl:'https://elsewhere.test'},{supabaseUrl:'http://name:password@localhost:54321'},{supabaseUrl:'file:///tmp/db'},{supabaseUrl:'http://localhost:54321/path'},{supabasePublishableKey:'sb_secret_secret'},{mode:'staging',supabaseUrl:'http://staging.example.test'},{mode:'staging',supabaseUrl:'https://geblokkeerdeproductie.supabase.co'}])assert.throws(()=>validateRuntime({...config,...change}));
 const key=role=>`eyJ.${Buffer.from(JSON.stringify({role})).toString('base64url')}.signature`;
 assert.throws(()=>validateRuntime({...config,supabasePublishableKey:key('service_role')}));
 assert.equal(validateRuntime({...config,supabasePublishableKey:key('anon')}).configured,true);
});
test('runtime is immutable and exposes only whitelisted fields',()=>{
 const result=validateRuntime({...config,secret:'never',configured:false,supabasePublishableKey:'sb_secret_no'});
 assert.equal(Object.isFrozen(result),true);assert.equal(result.supabasePublishableKey,'');assert.equal('secret' in result,false);
});
function client({role='client',aal='aal1',verifiedError=null,profileError=null,session=true,verifiedId='u1'}={}) {
 const user={id:'u1',email:'client@example.test',user_metadata:{role:'admin'}};
 const q={select(){return this;},eq(){return this;},single:async()=>({data:{id:'u1',role},error:profileError})};
 return {auth:{getSession:async()=>({data:{session:session?{user}:null}}),getUser:async()=>({data:{user:{...user,id:verifiedId}},error:verifiedError}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:aal}})}},from:()=>q};
}
test('session authorization uses server profile, never editable user metadata',async()=>{
 const result=await createSessionReader(client())();assert.equal(result.role,'client');assert.equal(result.aal,'aal1');
 await assert.rejects(()=>createSessionReader(client({role:'unknown'}))(),{code:'FORBIDDEN'});
});
test('expired or absent session returns login state, unverifiable account fails closed',async()=>{
 assert.equal(await createSessionReader(null)(),null);
 assert.equal(await createSessionReader(client({session:false}))(),null);
 assert.equal(await createSessionReader(client({verifiedError:{code:'session_not_found'}}))(),null);
 // supabase-js geeft een verdwenen sessie soms zonder code, alleen met deze naam.
 assert.equal(await createSessionReader(client({verifiedError:{name:'AuthSessionMissingError',message:'Auth session missing!'}}))(),null);
 await assert.rejects(()=>createSessionReader(client({verifiedId:'other'}))(),{code:'AUTH_UNCONFIRMED'});
 await assert.rejects(()=>createSessionReader(client({aal:null}))(),{code:'AUTH_UNCONFIRMED'});
 await assert.rejects(()=>createSessionReader(client({profileError:{code:'42501'}}))(),{code:'42501'});
});
// Elke query begint met een sessiecontrole. Zonder cache kostte het coachdashboard
// daardoor twee extra netwerkcalls per query; met cache mag de controle niet zo lang
// blijven staan dat een ingetrokken sessie onopgemerkt blijft.
function tellendeClient({role='client',faal=null,sessie=true}={}) {
 const user={id:'u1',email:'client@example.test'};
 const tel={getUser:0,profiel:0};
 const q={select(){return this;},eq(){return this;},single:async()=>{tel.profiel++;return {data:{id:'u1',role},error:null};}};
 const client={auth:{
  getSession:async()=>({data:{session:sessie?{user}:null}}),
  getUser:async()=>{tel.getUser++;if(faal)throw faal;return {data:{user},error:null};},
  mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1'}})},
 },from:()=>q};
 return {client,tel};
}
test('een bevestigde sessie wordt kort hergebruikt zodat honderden queries niet elk twee netwerkcalls kosten',async()=>{
 const {client,tel}=tellendeClient();
 let klok=1000;const lezer=createSessionReader(client,{geldigMs:30000,nu:()=>klok});
 // Gelijktijdige aanvragen delen dezelfde verificatie.
 const gelijktijdig=await Promise.all(Array.from({length:50},()=>lezer()));
 assert.equal(tel.getUser,1);assert.equal(tel.profiel,1);
 for(const sessie of gelijktijdig)assert.equal(sessie.role,'client');
 // Opeenvolgende aanvragen binnen het venster ook.
 klok+=29999;assert.equal((await lezer()).role,'client');assert.equal(tel.getUser,1);
 // Daarna wordt opnieuw geverifieerd: een ingetrokken sessie blijft niet staan.
 klok+=2;await lezer();assert.equal(tel.getUser,2);assert.equal(tel.profiel,2);
 // Vergeten dwingt meteen een nieuwe controle af, zoals bij uitloggen.
 lezer.vergeet();await lezer();assert.equal(tel.getUser,3);
});
test('een ontbrekende sessie of een fout wordt nooit bewaard',async()=>{
 const zonder=tellendeClient({sessie:false});
 const leeg=createSessionReader(zonder.client,{geldigMs:30000,nu:()=>1000});
 assert.equal(await leeg(),null);assert.equal(await leeg(),null);
 assert.equal(zonder.tel.getUser,0); // een lege sessie kost sowieso geen netwerkcall
 const stuk=tellendeClient({faal:new Error('netwerk weg')});
 const faalt=createSessionReader(stuk.client,{geldigMs:30000,nu:()=>1000});
 await assert.rejects(()=>faalt(),{code:'NETWORK_ERROR'});
 await assert.rejects(()=>faalt(),{code:'NETWORK_ERROR'});
 assert.equal(stuk.tel.getUser,2); // opnieuw geprobeerd, niet een bewaarde fout herhaald
});
test('uitloggen tijdens een lopende verificatie laat de oude sessie niet terugkeren',async()=>{
 let los;const wacht=new Promise(r=>{los=r;});
 const user={id:'u1',email:'client@example.test'};
 let verificaties=0;
 const q={select(){return this;},eq(){return this;},single:async()=>({data:{id:'u1',role:'client'},error:null})};
 const client={auth:{
  getSession:async()=>({data:{session:{user}}}),
  getUser:async()=>{verificaties++;if(verificaties===1)await wacht;return {data:{user},error:null};},
  mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1'}})},
 },from:()=>q};
 const lezer=createSessionReader(client,{geldigMs:30000,nu:()=>1000});
 const lopend=lezer();   // verificatie onderweg
 lezer.vergeet();        // de coach logt uit
 los();await lopend;     // het antwoord komt daarna alsnog binnen
 assert.equal(verificaties,1);
 // Dat late antwoord gaat over een sessie die niet meer geldt en mag dus niet bewaard
 // zijn: de volgende lezing moet echt opnieuw verifieren in plaats van uit de cache komen.
 await lezer();
 assert.equal(verificaties,2,'na uitloggen moet er opnieuw geverifieerd worden');
});

// Sneller laden (19/11/2026): het profiel wordt tegelijk met de bevestiging opgevraagd, zodat een pagina één ronde
// naar de databank minder wacht. De controles en hun volgorde blijven wat ze waren.
test('het profiel wordt tegelijk met de bevestiging opgevraagd, en pas gebruikt als de bevestiging klopt',async()=>{
 const user={id:'user-1',email:'klant@mdk.example.test'};
 function maak({verified={data:{user},error:null},profiel={data:{id:'user-1',role:'client'},error:null},profielGooit=null}={}){
  const stappen=[];let laatBevestigingLos;const wacht=new Promise(r=>{laatBevestigingLos=r;});
  const q={select(kolommen){stappen.push(`select ${kolommen}`);return q;},eq(kolom,waarde){stappen.push(`eq ${kolom} ${waarde}`);return q;},single:async()=>{stappen.push('profiel gevraagd');if(profielGooit)throw profielGooit;return profiel;}};
  const client={auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>{stappen.push('bevestiging gevraagd');await wacht;stappen.push('bevestiging klaar');return verified;},mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1'}})}},from:tabel=>{stappen.push(`from ${tabel}`);return q;}};
  return {client,stappen,laatBevestigingLos};
 }
 // Het profiel is al gevraagd terwijl de bevestiging nog loopt, met de gebruiker van de sessie.
 const goed=maak(),lezing=createSessionReader(goed.client)();
 await new Promise(r=>setTimeout(r,5));
 assert.deepEqual(goed.stappen,['from profiles','select id,email,voornaam,role,coach_id','eq id user-1','profiel gevraagd','bevestiging gevraagd'].sort((a,b)=>goed.stappen.indexOf(a)-goed.stappen.indexOf(b)));
 assert.ok(goed.stappen.includes('profiel gevraagd')&&!goed.stappen.includes('bevestiging klaar'),'het profiel wacht niet op de bevestiging');
 goed.laatBevestigingLos();
 const sessie=await lezing;assert.equal(sessie.role,'client');assert.equal(sessie.user.id,'user-1');assert.equal(sessie.profile.id,'user-1');
 // Zegt de bevestiging dat de sessie weg is, dan is er geen sessie, wat het profiel ook antwoordde of gooide.
 for(const extra of [{},{profiel:{data:null,error:{code:'PGRST301'}}},{profielGooit:new TypeError('Load failed')}]){
  const weg=maak({verified:{data:{user:null},error:{code:'session_not_found'}},...extra});const p=createSessionReader(weg.client)();weg.laatBevestigingLos();
  assert.equal(await p,null);
 }
 // Noemt de bevestiging een andere gebruiker, dan wordt het profiel niet gebruikt.
 const ander=maak({verified:{data:{user:{id:'user-2'}},error:null}});const pAnder=createSessionReader(ander.client)();ander.laatBevestigingLos();
 await assert.rejects(()=>pAnder,{code:'AUTH_UNCONFIRMED'});
 // Een fout van het profiel komt pas na een geslaagde bevestiging naar boven, zoals voorheen.
 const zonderRecht=maak({profiel:{data:null,error:{code:'42501',message:'geen toegang'}}});const pRecht=createSessionReader(zonderRecht.client)();zonderRecht.laatBevestigingLos();
 await assert.rejects(()=>pRecht,{code:'42501'});
 const netwerk=maak({profielGooit:new TypeError('Load failed')});const pNet=createSessionReader(netwerk.client)();netwerk.laatBevestigingLos();
 await assert.rejects(()=>pNet,{code:'NETWORK_ERROR'});
 // Er blijft per lezing één bevestiging en één profiel.
 assert.equal(goed.stappen.filter(s=>s==='bevestiging gevraagd').length,1);assert.equal(goed.stappen.filter(s=>s==='profiel gevraagd').length,1);
});
