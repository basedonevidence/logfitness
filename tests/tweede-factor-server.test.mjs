// Tweede factor voor staf op de serverroutes (26/11/2026, doorlichting van de beveiliging, bevinding H1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {tweedeFactorOk,tokenAal} from '../lib/server/tweede-factor.mjs';
import {createCoachClientHandler} from '../lib/server/coach-client-handler.mjs';
import {createReportHandler} from '../lib/server/report-handler.mjs';
import {createAiHandler} from '../lib/server/ai-handler.mjs';

const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const token=aal=>`${b64({alg:'HS256'})}.${b64({sub:'u1',aal})}.handtekening`;
const COACH='11111111-1111-4111-8111-111111111111';
const metFactoren=(factoren,{fout=false,gooit=false}={})=>({auth:{admin:{mfa:{listFactors:async({userId})=>{
 assert.equal(userId,COACH);if(gooit)throw Error('weg');return fout?{data:null,error:{message:'x'}}:{data:{factors:factoren},error:null};}}}}});
const CODE=[{factor_type:'totp',status:'verified'}],HALF=[{factor_type:'totp',status:'unverified'}];

test('het niveau komt uit het token; een kapot token geeft niets',()=>{
 assert.equal(tokenAal(token('aal2')),'aal2');assert.equal(tokenAal(token('aal1')),'aal1');
 assert.equal(tokenAal('geen-token'),null);assert.equal(tokenAal(undefined),null);
});

test('de regel: klant altijd, staf met code alleen met aal2, staf zonder code zoals voorheen, bij twijfel dicht',async()=>{
 const vraag=(over)=>tweedeFactorOk({token:token('aal1'),userId:COACH,role:'coach',serverClient:metFactoren(CODE),...over});
 assert.equal(await vraag({role:'client',serverClient:null}),true,'een klant wordt niet opgezocht');
 assert.equal(await vraag({}),false);
 assert.equal(await vraag({role:'admin'}),false);
 assert.equal(await vraag({token:token('aal2'),serverClient:null}),true,'met aal2 is opzoeken niet nodig');
 assert.equal(await vraag({serverClient:metFactoren([])}),true);
 assert.equal(await vraag({serverClient:metFactoren(HALF)}),true,'een niet bevestigde code telt niet');
 assert.equal(await vraag({serverClient:metFactoren([],{fout:true})}),false);
 assert.equal(await vraag({serverClient:metFactoren([],{gooit:true})}),false);
 assert.equal(await vraag({serverClient:{}}),false);
 assert.equal(await vraag({token:'kapot'}),false);
});

// De drie routes: een coach met een ingestelde code en een sessie zonder code krijgt 403 voor er iets gebeurt.
const profielClient=rol=>({auth:{getUser:async()=>({data:{user:{id:COACH}},error:null})},
 from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:COACH,role:rol,voornaam:'Max',email:'max@mdk.example.test',zaak_id:null},error:null})})})})});
function verzoek(url,body,tok){const tekst=JSON.stringify(body);const req=Readable.from([Buffer.from(tekst)]);
 Object.assign(req,{method:'POST',url,headers:{authorization:`Bearer ${tok}`,'content-type':'application/json','content-length':String(Buffer.byteLength(tekst))}});return req;}
function antwoord(){const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(s){this.statusCode=s;},end(s){this.uit=s?JSON.parse(s):null;}};return res;}

test('klant toevoegen: 403 MFA_REQUIRED zonder bevestigde code, en er wordt geen account gemaakt',async()=>{
 let gemaakt=0;
 const serverClient={...metFactoren(CODE),from:()=>{throw Error('de databank mag niet geraakt worden');}};
 serverClient.auth.admin.createUser=async()=>{gemaakt++;return {data:null,error:null};};
 const handler=createCoachClientHandler({serverClient,userClientForToken:async()=>profielClient('coach'),wait:async()=>{},stuurMail:async()=>{throw Error('geen mail');},env:{}});
 const res=antwoord();await handler(verzoek('/api/v2/coach/client',{email:'nieuw@mdk.example.test',voornaam:'Nieuw'},token('aal1')),res);
 assert.equal(res.statusCode,403);assert.equal(res.uit.error.code,'MFA_REQUIRED');assert.equal(gemaakt,0);
});

test('rapport: 403 MFA_REQUIRED zonder bevestigde code',async()=>{
 const serverClient={...metFactoren(CODE),from:()=>{throw Error('de databank mag niet geraakt worden');},rpc:async()=>{throw Error('geen rpc');}};
 const handler=createReportHandler({serverClient,userClientForToken:async()=>profielClient('coach'),env:{},verzender:async()=>{throw Error('geen mail');}});
 const res=antwoord();await handler(verzoek('/api/v2/coach/report/preview',{klant:COACH},token('aal1')),res);
 assert.equal(res.statusCode,403);assert.equal(res.uit.error.code,'MFA_REQUIRED');
});

test('programma-assistent: 403 zonder bevestigde code, en het model wordt niet opgeroepen',async()=>{
 let oproepen=0;
 const serverClient={...metFactoren(CODE),rpc:async()=>{throw Error('geen rpc');},from:()=>{throw Error('geen databank');}};
 const handler=createAiHandler({userClientForToken:async()=>profielClient('coach'),serverClient,apiKey:'server-only-test-secret',fetchImpl:async()=>{oproepen++;return {ok:true,status:200,json:async()=>({})};}});
 const res=antwoord();await handler(verzoek('/api/v2/ai/program',{request_id:'22222222-2222-4222-8222-222222222222',client_id:COACH,prompt:'Een schema van drie dagen voor een beginner.'},token('aal1')),res);
 assert.equal(res.statusCode,403);assert.equal(oproepen,0);assert.match(JSON.stringify(res.uit),/code uit je app/);
});
