import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createKookboekHandler,kookboekInstellingen,handoffAdres,veiligPad} from '../lib/server/kookboek-handler.mjs';
import {KOOKBOEK_URL,handoffAdresGeldig,handoffMelding} from '../assets/features/client/kookboek-model.js';

const kookboek={url:'https://kookboek.example.test',supabaseUrl:'https://kb.supabase.test',serviceKey:'service-geheim'};
const klant={id:'u1',email:'Sam@Example.test',user_metadata:{voornaam:'Sam'}};
// Nep-JWT's met alleen de aal-claim; auth.getUser is hierboven gestubd, de handtekening telt dus niet.
const jwt=aal=>`x.${Buffer.from(JSON.stringify({aal})).toString('base64url')}.y`;
const AAL1=jwt('aal1'),AAL2=jwt('aal2');

// Een nep-kookboek-Supabase: `gotrue(pad, body)` bepaalt het antwoord, elke oproep wordt bewaard.
function omgeving({profiel={id:'u1',role:'client',voornaam:'Sam'},user=klant,gotrue=pad=>pad==='/auth/v1/admin/users'?{status:422,json:{error_code:'email_exists',msg:'A user with this email address has already been registered'}}:{status:200,json:{hashed_token:'hash-1',verification_type:'magiclink'}},stuk=false,factoren=[]}={}){
 const oproepen=[];
 const userClientForToken=token=>({auth:{getUser:async()=>token==='goed'||token===AAL2||token===AAL1?{data:{user}}:{data:{user:null},error:{message:'bad'}}}});
 const serverClient={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:profiel})})})}),auth:{admin:{mfa:{listFactors:async()=>({data:{factors:factoren}})}}}};
 const fetchImpl=async(url,opties)=>{
  if(stuk)throw new TypeError('fetch failed');
  const u=new URL(url),body=JSON.parse(opties.body);
  oproepen.push({pad:u.pathname,body,headers:opties.headers});
  const r=gotrue(u.pathname,body,oproepen);
  return new Response(JSON.stringify(r.json??{}),{status:r.status});
 };
 return {oproepen,userClientForToken,serverClient,fetchImpl};
}
async function roep(handler,{methode='POST',actie='handoff',token='goed'}={}){
 const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const r=await fetch(`http://127.0.0.1:${server.address().port}/api/v2/kookboek/${actie}`,{method:methode,headers:token?{Authorization:`Bearer ${token}`}:{}});
  const tekst=await r.text();
  return {status:r.status,body:JSON.parse(tekst),tekst};
 }finally{await new Promise(r=>server.close(r));}
}

// --- instellingen -----------------------------------------------------------------------------
test('instellingen: ontbrekende variabelen worden bij naam genoemd, nooit de sleutel',()=>{
 const leeg=kookboekInstellingen({});
 assert.equal(leeg.klaar,false);
 assert.deepEqual(leeg.ontbreekt,['MDK_KOOKBOEK_URL','MDK_KOOKBOEK_SUPABASE_URL','MDK_KOOKBOEK_SERVICE_ROLE_KEY']);
 const half=kookboekInstellingen({MDK_KOOKBOEK_URL:'https://kookboek.example.test',MDK_KOOKBOEK_SERVICE_ROLE_KEY:'geheim'});
 assert.deepEqual(half.ontbreekt,['MDK_KOOKBOEK_SUPABASE_URL']);
 assert.ok(!half.reden.includes('geheim'));
});

test('instellingen: alleen https-oorsprongen, en nooit de eigen Loggen-database',()=>{
 const basis={MDK_KOOKBOEK_URL:'https://kookboek.example.test/',MDK_KOOKBOEK_SUPABASE_URL:'https://kb.supabase.test/',MDK_KOOKBOEK_SERVICE_ROLE_KEY:'geheim'};
 const goed=kookboekInstellingen(basis,{eigenSupabaseUrl:'https://loggen.supabase.test'});
 assert.equal(goed.klaar,true);
 assert.equal(goed.url,'https://kookboek.example.test','schuine streep achteraan valt weg');
 assert.equal(goed.supabaseUrl,'https://kb.supabase.test');
 assert.equal(kookboekInstellingen({...basis,MDK_KOOKBOEK_URL:'http://kookboek.example.test'}).klaar,false);
 assert.equal(kookboekInstellingen({...basis,MDK_KOOKBOEK_SUPABASE_URL:'https://kb.supabase.test/rest'}).klaar,false);
 assert.equal(kookboekInstellingen({...basis,MDK_KOOKBOEK_URL:'niet-een-adres'}).klaar,false);
 const zelfde=kookboekInstellingen(basis,{eigenSupabaseUrl:'https://kb.supabase.test'});
 assert.equal(zelfde.klaar,false);
 assert.match(zelfde.reden,/Loggen 2 zelf/);
});

test('het handoff-adres codeert de token en laat alleen een pad binnen het kookboek toe',()=>{
 assert.equal(handoffAdres('https://kb.test','a b/c','/recept.html?id=1'),'https://kb.test/api/auth?op=handoff&token_hash=a%20b%2Fc&next=%2Frecept.html%3Fid%3D1');
 assert.ok(handoffAdres('https://kb.test','h','//evil.test').endsWith('next=%2F'));
 assert.ok(handoffAdres('https://kb.test','h','https://evil.test').endsWith('next=%2F'));
 assert.ok(handoffAdres('https://kb.test','h','/x\r\nSet-Cookie: a=b').endsWith('next=%2F'));
 for(const kwaad of ['/\\evil.test','/\t/evil.test','/..//evil.test','/ /evil.test','//evil.test/','\\evil.test'])assert.equal(veiligPad(kwaad),'/',JSON.stringify(kwaad));
 assert.equal(veiligPad('/weekplanner.html?dag=ma#top'),'/weekplanner.html?dag=ma#top');
 assert.equal(veiligPad('/recept/../info.html'),'/info.html','genormaliseerd pad');
});

// --- toegang ----------------------------------------------------------------------------------
test('zonder geldige Loggen-sessie komt er geen token',async()=>{
 const o=omgeving();const handler=createKookboekHandler({...o,kookboek});
 assert.equal((await roep(handler,{token:null})).status,401);
 const fout=await roep(handler,{token:'vals'});
 assert.equal(fout.status,401);assert.equal(fout.body.error.code,'AUTH_REQUIRED');
 assert.equal(o.oproepen.length,0,'het kookboek wordt niet eens aangesproken');
});

test('alleen een account met een geldig profiel en een e-mailadres mag door',async()=>{
 const zonderProfiel=omgeving({profiel:null});
 assert.equal((await roep(createKookboekHandler({...zonderProfiel,kookboek}))).body.error.code,'FORBIDDEN');
 const zonderMail=omgeving({user:{id:'u1',email:''}});
 assert.equal((await roep(createKookboekHandler({...zonderMail,kookboek}))).body.error.code,'EMAIL_REQUIRED');
 const vreemdeRol=omgeving({profiel:{id:'u1',role:'gast'}});
 assert.equal((await roep(createKookboekHandler({...vreemdeRol,kookboek}))).status,403);
});

test('niet ingesteld: eerlijke 503 met code, pas na de sessiecontrole',async()=>{
 const o=omgeving();const handler=createKookboekHandler({...o,kookboek:null});
 assert.equal((await roep(handler,{token:null})).status,401,'aanmelding gaat voor');
 const r=await roep(handler);
 assert.equal(r.status,503);assert.equal(r.body.error.code,'KOOKBOEK_NOT_CONFIGURED');
});

// --- de doorlogin zelf ------------------------------------------------------------------------
test('bestaand kookboek-account: aanmaken zegt 422, dan één generate_link; token in het adres, sleutel en adres blijven binnen',async()=>{
 const o=omgeving();const handler=createKookboekHandler({...o,kookboek});
 const r=await roep(handler);
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(r.body.data.url,'https://kookboek.example.test/api/auth?op=handoff&token_hash=hash-1&next=%2F');
 assert.deepEqual(o.oproepen.map(x=>x.pad),['/auth/v1/admin/users','/auth/v1/admin/generate_link']);
 assert.deepEqual(o.oproepen[1].body,{type:'magiclink',email:'sam@example.test'},'adres uit de sessie, in kleine letters');
 assert.equal(o.oproepen[1].headers.apikey,'service-geheim');
 assert.ok(!r.tekst.includes('service-geheim')&&!r.tekst.toLowerCase().includes('sam@example.test'),'geen sleutel of adres naar de browser');
});

test('nieuw adres: account aanmaken zonder mail, met voornaam, daarna de token',async()=>{
 const o=omgeving({gotrue:(pad,body)=>pad==='/auth/v1/admin/users'?{status:200,json:{id:'kb-1',email:body.email}}:{status:200,json:{properties:{hashed_token:'hash-2',verification_type:'magiclink'}}}});
 const r=await roep(createKookboekHandler({...o,kookboek}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.deepEqual(o.oproepen.map(x=>x.pad),['/auth/v1/admin/users','/auth/v1/admin/generate_link']);
 assert.deepEqual(o.oproepen[0].body,{email:'sam@example.test',email_confirm:true,user_metadata:{voornaam:'Sam',bron:'loggen2'}});
 assert.ok(r.body.data.url.includes('token_hash=hash-2'));
});

test('een inschrijf- of uitnodigingstoken komt nooit in het adres',async()=>{
 for(const soort of ['signup','invite','']){
  const o=omgeving({gotrue:pad=>pad==='/auth/v1/admin/users'?{status:422,json:{error_code:'email_exists'}}:{status:200,json:{id:'kb-9',hashed_token:'hash-x',verification_type:soort}}});
  const r=await roep(createKookboekHandler({...o,kookboek}));
  assert.equal(r.status,502,soort);assert.equal(r.body.error.code,'KOOKBOEK_UNAVAILABLE');
  assert.ok(!r.tekst.includes('hash-x'),'de token lekt niet');
 }
});

test('kan het account niet aangemaakt worden, dan komt er geen token',async()=>{
 const o=omgeving({gotrue:pad=>pad==='/auth/v1/admin/users'?{status:500,json:{msg:'boom'}}:{status:200,json:{hashed_token:'hash-3',verification_type:'magiclink'}}});
 const r=await roep(createKookboekHandler({...o,kookboek}));
 assert.equal(r.status,502);assert.equal(r.body.error.code,'KOOKBOEK_UNAVAILABLE');
 assert.deepEqual(o.oproepen.map(x=>x.pad),['/auth/v1/admin/users'],'generate_link wordt niet eens geprobeerd');
});

test('het kookboek plat of zonder token: 502 met een nette melding',async()=>{
 const plat=omgeving({stuk:true});
 const r1=await roep(createKookboekHandler({...plat,kookboek}));
 assert.equal(r1.status,502);assert.equal(r1.body.error.code,'KOOKBOEK_UNAVAILABLE');
 const leeg=omgeving({gotrue:pad=>pad==='/auth/v1/admin/users'?{status:422,json:{error_code:'email_exists'}}:{status:200,json:{}}});
 const r2=await roep(createKookboekHandler({...leeg,kookboek}));
 assert.equal(r2.status,502);
 const weigert=omgeving({gotrue:pad=>pad==='/auth/v1/admin/users'?{status:422,json:{error_code:'email_exists'}}:{status:500,json:{msg:'boom'}}});
 assert.equal((await roep(createKookboekHandler({...weigert,kookboek}))).status,502);
});

test('per gebruiker hoogstens zes tokens per vijf minuten',async()=>{
 let t=0;const o=omgeving();const handler=createKookboekHandler({...o,kookboek,now:()=>t});
 for(let i=0;i<6;i++)assert.equal((await roep(handler)).status,200);
 const teveel=await roep(handler);
 assert.equal(teveel.status,429);assert.equal(teveel.body.error.code,'RATE_LIMITED');
 t=6*60*1000;
 assert.equal((await roep(handler)).status,200,'na het venster mag het weer');
});

test('status: alleen de coach, en nooit de sleutel',async()=>{
 const klantKant=omgeving();
 assert.equal((await roep(createKookboekHandler({...klantKant,kookboek}),{methode:'GET',actie:'status'})).status,403);
 const coachKant=omgeving({profiel:{id:'c1',role:'coach',voornaam:'Max'}});
 const inst=kookboekInstellingen({MDK_KOOKBOEK_URL:'https://kookboek.example.test'});
 const r=await roep(createKookboekHandler({...coachKant,kookboek:null,instellingen:inst}),{methode:'GET',actie:'status'});
 assert.equal(r.status,200);assert.equal(r.body.data.klaar,false);
 assert.deepEqual(r.body.data.ontbreekt,['MDK_KOOKBOEK_SUPABASE_URL','MDK_KOOKBOEK_SERVICE_ROLE_KEY']);
 const ok=await roep(createKookboekHandler({...coachKant,kookboek,instellingen:{...kookboek,klaar:true,reden:null,ontbreekt:[]}}),{methode:'GET',actie:'status'});
 assert.equal(ok.body.data.klaar,true);assert.equal(ok.body.data.kookboek,'https://kookboek.example.test');
 assert.ok(!ok.tekst.includes('service-geheim'));
 assert.equal((await roep(createKookboekHandler({...coachKant,kookboek}),{methode:'GET',actie:'onzin'})).status,404);
});

test('status: een coach met een code uit de app komt alleen door met een aal2-sessie',async()=>{
 const metCode=omgeving({profiel:{id:'c1',role:'coach',voornaam:'Max'},factoren:[{id:'f1',status:'verified'}]});
 const zonder=await roep(createKookboekHandler({...metCode,kookboek}),{methode:'GET',actie:'status',token:AAL1});
 assert.equal(zonder.status,403);assert.equal(zonder.body.error.code,'MFA_REQUIRED');
 assert.equal((await roep(createKookboekHandler({...metCode,kookboek}),{methode:'GET',actie:'status',token:AAL2})).status,200);
 // Kan de server de factoren niet lezen, dan gaat de deur dicht.
 const stuk=omgeving({profiel:{id:'c1',role:'coach',voornaam:'Max'}});
 stuk.serverClient.auth.admin.mfa.listFactors=async()=>({data:null,error:{message:'down'}});
 assert.equal((await roep(createKookboekHandler({...stuk,kookboek}),{methode:'GET',actie:'status',token:AAL1})).status,403);
 // De klantroutes vragen geen tweede factor: een klant met aal1 krijgt gewoon de receptenlijst.
 assert.equal((await roep(createKookboekHandler({...omgeving(),kookboek:null}),{methode:'GET',actie:'recepten',token:AAL1})).status,200);
});

// --- de brug in de browser (zuivere delen) ----------------------------------------------------
test('de app volgt alleen een echt handoff-adres over https of naar een lokale testserver',()=>{
 assert.equal(handoffAdresGeldig('https://kookboek.example.test/api/auth?op=handoff&token_hash=abc&next=%2F'),true);
 assert.equal(handoffAdresGeldig('http://127.0.0.1:4321/nep-kookboek/api/auth?op=handoff&token_hash=abc'),true);
 assert.equal(handoffAdresGeldig('http://kookboek.example.test/api/auth?op=handoff&token_hash=abc'),false);
 assert.equal(handoffAdresGeldig('https://kookboek.example.test/api/auth?op=logout&token_hash=abc'),false);
 assert.equal(handoffAdresGeldig('https://kookboek.example.test/api/auth?op=handoff'),false);
 assert.equal(handoffAdresGeldig('javascript:alert(1)'),false);
 assert.equal(handoffAdresGeldig(''),false);
 assert.equal(KOOKBOEK_URL,'https://kookboek.meerdankrachttraining.com');
});

test('elke mislukking krijgt een titel en een uitweg, in de huisstijl',()=>{
 for(const code of ['KOOKBOEK_NOT_CONFIGURED','AUTH_REQUIRED','RATE_LIMITED','OFFLINE','KOOKBOEK_UNAVAILABLE','MISLUKT',undefined]){
  const m=handoffMelding(code);
  assert.ok(m.titel.length>8&&m.uitleg.length>20,code);
  assert.ok(!/[—]|[\u{1F300}-\u{1FAFF}]/u.test(m.titel+m.uitleg),'geen em-dash of emoji');
 }
 assert.match(handoffMelding('KOOKBOEK_NOT_CONFIGURED').uitleg,/straks opnieuw/);
 assert.match(handoffMelding('MISLUKT').uitleg,/eerder in het kookboek/,'de code-weg alleen voor wie al een account heeft');
});
