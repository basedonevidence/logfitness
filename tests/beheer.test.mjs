import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createBeheerHandler,tokenInhoud,isPlatform} from '../lib/server/beheer-handler.mjs';

const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const token=(sub,aal='aal2')=>`${b64({alg:'HS256'})}.${b64({sub,aal})}.handtekening`;
const MDK='00000000-0000-4000-8000-000000000001',FIT='99999999-9999-4999-8999-999999999999';
const MAX='11111111-1111-4111-8111-111111111111',FLEUR='22222222-2222-4222-8222-222222222222',LOTTE='33333333-3333-4333-8333-333333333333',KLANT='44444444-4444-4444-8444-444444444444',BERT='55555555-5555-4555-8555-555555555555',EVA='66666666-6666-4666-8666-666666666666';
const profiel=(id,voornaam,role,zaak,extra={})=>({id,email:`${voornaam.toLowerCase()}@x.test`,voornaam,role,zaak_id:zaak,coach_id:null,titel:null,zaakbeheerder:false,platformbeheerder:false,neemt_klanten_aan:true,...extra});

// Een kleine nagebootste databank met de vraagbouwer van supabase-js (select, eq, in, order, limit, insert, update,
// maybeSingle, single). Profielen en zaken leven in het geheugen.
function opzet({factoren={},deleteFout=false,extraProfielen=[]}={}){
 const tabellen={
  zaken:[{id:MDK,naam:'Meer Dan Krachttraining',slug:'mdk',actief:true},{id:FIT,naam:'Fitters Gym',slug:'fitters-gym',actief:true}],
  profiles:[profiel(MAX,'Max','coach',MDK,{platformbeheerder:true}),profiel(FLEUR,'Fleur','admin',MDK),profiel(LOTTE,'Lotte','coach',MDK),
   profiel(KLANT,'Jan','client',MDK,{coach_id:LOTTE}),profiel(BERT,'Bert','coach',FIT,{zaakbeheerder:true}),profiel(EVA,'Eva','coach',FIT),...extraProfielen],
 };
 const gewist=[],logs=[],aangemaakt=[],mails=[];
 const vraag=tabel=>{
  let filters=[],enkel=null,actie='select',waarden=null;
  const q={
   select:()=>q,order:()=>q,limit:()=>q,
   eq:(k,v)=>{filters.push(r=>r[k]===v);return q;},
   in:(k,lijst)=>{filters.push(r=>lijst.includes(r[k]));return q;},
   insert:v=>{actie='insert';waarden=v;return q;},
   update:v=>{actie='update';waarden=v;return q;},
   maybeSingle:()=>{enkel='misschien';return q;},single:()=>{enkel='een';return q;},
   then:(ok,nok)=>{
    let rijen;
    if(actie==='insert'){
     if(tabel==='zaken'&&tabellen.zaken.some(z=>z.slug===waarden.slug))return Promise.resolve({data:null,error:{code:'23505',message:'duplicate key'}}).then(ok,nok);
     const rij={id:randomUUID(),actief:true,...waarden};tabellen[tabel].push(rij);rijen=[rij];
    }else{
     rijen=tabellen[tabel].filter(r=>filters.every(f=>f(r)));
     if(actie==='update'){
      if(waarden.platformbeheerder===false&&tabellen.profiles.filter(isPlatform).length<=1&&rijen.some(isPlatform))return Promise.resolve({data:null,error:{code:'PT409',message:'LAST_ADMIN'}}).then(ok,nok);
      for(const r of rijen)Object.assign(r,waarden);
     }
    }
    const data=enkel?(rijen[0]||null):rijen;
    return Promise.resolve({data,error:enkel==='een'&&!rijen[0]?{code:'PGRST116'}:null}).then(ok,nok);
   },
  };
  return q;
 };
 const serverClient={from:vraag,auth:{admin:{
  createUser:async({email,user_metadata})=>{const id=randomUUID();aangemaakt.push(email);tabellen.profiles.push(profiel(id,user_metadata.voornaam,'client',MDK,{email}));return {data:{user:{id}},error:null};},
  mfa:{
   listFactors:async({userId})=>({data:{factors:factoren[userId]||[]},error:null}),
   deleteFactor:async({userId,id})=>{if(deleteFout)return {data:null,error:{status:500}};gewist.push([userId,id]);return {data:{id},error:null};},
  },
 }}};
 const userClientForToken=async()=>({auth:{getUser:async tk=>{const i=tokenInhoud(tk);return i?.sub?{data:{user:{id:i.sub}},error:null}:{data:{user:null},error:{status:401}};}}});
 const handler=createBeheerHandler({serverClient,userClientForToken,log:r=>logs.push(r),wait:async()=>{},stuurMail:async b=>{mails.push(b);},env:{}});
 const roep=async(actie,{body,aal='aal2',wie=MAX,methode='POST',zonderToken=false}={})=>{
  const tekst=body===undefined?'':JSON.stringify(body);const req=Readable.from(tekst?[Buffer.from(tekst)]:[]);
  Object.assign(req,{url:`/api/v2/beheer/${actie}`,method:methode,headers:zonderToken?{}:{authorization:`Bearer ${token(wie,aal)}`}});
  let status,uit;const res={writeHead:s=>{status=s;},end:b=>{uit=JSON.parse(b);}};
  await handler(req,res);return {status,uit};
 };
 return {roep,gewist,logs,aangemaakt,tabellen,mails};
}

test('alleen een platformbeheerder of zaakbeheerder met de code uit zijn app komt binnen',async()=>{
 const {roep}=opzet();
 assert.equal((await roep('overzicht',{zonderToken:true})).status,401);
 assert.equal((await roep('overzicht',{aal:'aal1'})).uit.error.code,'MFA_REQUIRED');
 assert.equal((await roep('overzicht',{wie:LOTTE})).uit.error.code,'FORBIDDEN');
 assert.equal((await roep('overzicht',{wie:KLANT})).status,403);
 assert.equal((await roep('overzicht',{methode:'GET'})).status,405);
 assert.equal((await roep('iets-anders')).status,404);
 assert.equal((await roep('overzicht',{wie:FLEUR})).status,200,'de rol admin blijft werken');
});

test('overzicht: de platformbeheerder ziet alle zaken en coaches, met klanten en code, nooit klanten zelf',async()=>{
 const {roep}=opzet({factoren:{[MAX]:[{id:'f1',factor_type:'totp',status:'verified'}],[LOTTE]:[{id:'f2',factor_type:'totp',status:'unverified'}]}});
 const {status,uit}=await roep('overzicht');
 assert.equal(status,200);
 assert.deepEqual(uit.data.jij,{platform:true,zaakbeheerder:false,zaakId:MDK});
 assert.deepEqual(uit.data.zaken.map(z=>z.slug).sort(),['fitters-gym','mdk']);
 const per=Object.fromEntries(uit.data.coaches.map(c=>[c.voornaam,c]));
 assert.deepEqual(Object.keys(per).sort(),['Bert','Eva','Fleur','Lotte','Max']);
 assert.equal(per.Max.code,true);assert.equal(per.Lotte.code,false);assert.equal(per.Lotte.klanten,1);
 assert.equal(per.Max.platformbeheerder,true);assert.equal(per.Max.jij,true);assert.equal(per.Bert.zaakbeheerder,true);
 assert.ok(!JSON.stringify(uit).includes('jan@x.test'),'geen klanten in het overzicht');
 assert.ok(!JSON.stringify(uit).includes('f1'),'geen id van een factor naar de browser');
});

test('overzicht: een zaakbeheerder ziet alleen zijn eigen zaak',async()=>{
 const {uit}=await opzet().roep('overzicht',{wie:BERT});
 assert.deepEqual(uit.data.zaken.map(z=>z.slug),['fitters-gym']);
 assert.deepEqual(uit.data.coaches.map(c=>c.voornaam).sort(),['Bert','Eva']);
 assert.equal(uit.data.jij.platform,false);
});

test('zaak-nieuw: alleen platformbeheer, met een geldige korte link die nog niet bestaat',async()=>{
 const {roep,tabellen,logs}=opzet();
 assert.equal((await roep('zaak-nieuw',{wie:BERT,body:{naam:'Andere',slug:'andere'}})).status,403);
 assert.equal((await roep('zaak-nieuw',{body:{naam:'Gym X',slug:'Gym X'}})).status,400);
 assert.equal((await roep('zaak-nieuw',{body:{naam:'',slug:'gym-x'}})).status,400);
 assert.equal((await roep('zaak-nieuw',{body:{naam:'Nog eens',slug:'mdk'}})).uit.error.code,'BESTAAT_AL');
 const {status,uit}=await roep('zaak-nieuw',{body:{naam:'  Gym   X ',slug:'gym-x'}});
 assert.equal(status,200);assert.equal(uit.data.zaak.naam,'Gym X');
 assert.ok(tabellen.zaken.some(z=>z.slug==='gym-x'));
 assert.equal(JSON.parse(logs.at(-1)).beheer,'zaak-nieuw');
});

test('coach-nieuw: account aangemaakt als coach in de juiste zaak; een zaakbeheerder kan alleen in zijn eigen zaak',async()=>{
 const {roep,tabellen,aangemaakt,mails}=opzet();
 const {status,uit}=await roep('coach-nieuw',{body:{email:' Nieuwe@Coach.test ',voornaam:'Nina',titel:'Personal coach · kracht',zaakId:FIT,zaakbeheerder:true}});
 assert.equal(status,200,JSON.stringify(uit));
 const nina=tabellen.profiles.find(p=>p.email==='nieuwe@coach.test');
 assert.deepEqual([nina.role,nina.zaak_id,nina.titel,nina.zaakbeheerder],['coach',FIT,'Personal coach · kracht',true]);
 assert.equal(uit.data.inloggen,'/coach/login.html');
 // De welkomstmail (stap 4): naar de nieuwe coach, antwoorden naar wie hem toevoegde.
 assert.equal(uit.data.mail,'verstuurd');
 assert.deepEqual([mails[0].ontvanger,mails[0].antwoordAan],['nieuwe@coach.test','max@x.test']);
 assert.ok(mails[0].tekst.includes('bij Fitters Gym')&&mails[0].tekst.includes('QR-code'));
 assert.equal((await roep('coach-nieuw',{body:{email:'stil@coach.test',voornaam:'Stil',welkomstmail:false}})).uit.data.mail,'uit');
 assert.equal(mails.length,1);
 const vanBert=await roep('coach-nieuw',{wie:BERT,body:{email:'tom@coach.test',voornaam:'Tom',zaakId:MDK}});
 assert.equal(vanBert.status,200);
 assert.equal(tabellen.profiles.find(p=>p.email==='tom@coach.test').zaak_id,FIT,'een zaakbeheerder voegt altijd toe aan zijn eigen zaak');
 assert.equal((await roep('coach-nieuw',{body:{email:'lotte@x.test',voornaam:'Lotte'}})).uit.error.code,'BESTAAT_AL');
 assert.equal((await roep('coach-nieuw',{body:{email:'geen-adres',voornaam:'X'}})).status,400);
 assert.equal((await roep('coach-nieuw',{body:{email:'a@b.test',voornaam:'X',zaakId:'77777777-7777-4777-8777-777777777777'}})).status,404);
 assert.equal((await roep('coach-nieuw',{wie:LOTTE,body:{email:'c@d.test',voornaam:'Y'}})).status,403);
 assert.deepEqual(aangemaakt,['nieuwe@coach.test','stil@coach.test','tom@coach.test']);
});

test('coach-wijzig: titel, klanten aannemen, zaakbeheerder; platformbeheerder alleen door platformbeheer',async()=>{
 const {roep,tabellen}=opzet();
 const lotte=()=>tabellen.profiles.find(p=>p.id===LOTTE);
 assert.equal((await roep('coach-wijzig',{body:{userId:LOTTE,titel:'Coach voeding',neemtKlantenAan:false}})).status,200);
 assert.deepEqual([lotte().titel,lotte().neemt_klanten_aan],['Coach voeding',false]);
 assert.equal((await roep('coach-wijzig',{body:{userId:LOTTE,platformbeheerder:true}})).status,200);
 assert.equal(lotte().platformbeheerder,true);
 assert.equal((await roep('coach-wijzig',{wie:BERT,body:{userId:EVA,platformbeheerder:true}})).status,403,'een zaakbeheerder maakt niemand platformbeheerder');
 assert.equal((await roep('coach-wijzig',{wie:BERT,body:{userId:LOTTE,titel:'Overgenomen'}})).status,403,'een zaakbeheerder wijzigt geen coach van een andere zaak');
 assert.equal((await roep('coach-wijzig',{wie:BERT,body:{userId:EVA,zaakbeheerder:true}})).status,200);
 assert.equal((await roep('coach-wijzig',{wie:BERT,body:{userId:BERT,zaakbeheerder:false}})).uit.error.code,'SELF_ROLE_CHANGE');
 assert.equal((await roep('coach-wijzig',{body:{userId:MAX,platformbeheerder:false}})).uit.error.code,'SELF_ROLE_CHANGE');
 assert.equal((await roep('coach-wijzig',{body:{userId:KLANT,titel:'x y'}})).status,404,'een klant is geen coach');
 assert.equal((await roep('coach-wijzig',{body:{userId:LOTTE}})).status,400,'niets te wijzigen');
 assert.equal((await roep('coach-wijzig',{body:{userId:LOTTE,neemtKlantenAan:'ja'}})).status,400);
});

test('coach-wijzig: een andere platformbeheerder mag een platformbeheerder terugzetten',async()=>{
 const {roep}=opzet();
 const uit=await roep('coach-wijzig',{wie:FLEUR,body:{userId:MAX,platformbeheerder:false}});
 assert.equal(uit.status,200,'Fleur (rol admin) blijft over, dus dit mag');
});

test('code wissen: een ander, binnen je bevoegdheid, met een spoor in het logboek',async()=>{
 const {roep,gewist,logs}=opzet({factoren:{[LOTTE]:[{id:'fa',factor_type:'totp',status:'verified'},{id:'fb',factor_type:'totp',status:'unverified'},{id:'fc',factor_type:'phone',status:'verified'}],[EVA]:[{id:'fe',factor_type:'totp',status:'verified'}]}});
 assert.equal((await roep('code-wissen',{body:{userId:MAX}})).uit.error.code,'EIGEN_CODE');
 assert.equal((await roep('code-wissen',{body:{userId:KLANT}})).status,404);
 assert.equal((await roep('code-wissen',{body:{userId:'geen-id'}})).status,400);
 assert.equal((await roep('code-wissen',{wie:BERT,body:{userId:LOTTE}})).status,403,'een zaakbeheerder wist geen code buiten zijn zaak');
 assert.equal((await roep('code-wissen',{wie:BERT,body:{userId:MAX}})).status,403);
 assert.deepEqual(gewist,[],'niets gewist bij een afgewezen verzoek');
 const {status,uit}=await roep('code-wissen',{body:{userId:LOTTE}});
 assert.equal(status,200);assert.equal(uit.data.gewist,2);
 assert.deepEqual(gewist,[[LOTTE,'fa'],[LOTTE,'fb']],'alleen app-codes, geen andere factoren');
 assert.equal((await roep('code-wissen',{wie:BERT,body:{userId:EVA}})).status,200,'binnen zijn zaak mag de zaakbeheerder het');
 const spoor=JSON.parse(logs.find(l=>l.includes(LOTTE)));
 assert.equal(spoor.beheer,'code-wissen');assert.equal(spoor.door,MAX);
 assert.ok(!logs.join('').includes('@'),'geen e-mailadressen in het logboek');
});

test('een fout bij het wissen wordt gemeld, niet verzwegen',async()=>{
 const {status,uit}=await opzet({deleteFout:true,factoren:{[LOTTE]:[{id:'fx',factor_type:'totp',status:'verified'}]}}).roep('code-wissen',{body:{userId:LOTTE}});
 assert.equal(status,502);assert.equal(uit.error.retryable,true);
});

test('de route is ingeschreven en Vercel blijft binnen 12 functies',()=>{
 assert.match(readFileSync('api/v2/beheer/[action].js','utf8'),/beheerRoute\(vercelRequest\(req\),res\)/);
 assert.match(readFileSync('vercel.json','utf8'),/"api\/v2\/beheer\/\*\.js"/);
 assert.match(readFileSync('scripts/serve.mjs','utf8'),/\/api\/v2\/beheer\//);
});
