import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {createAccountHandler,EXPORT_TABELLEN,BEVESTIG_WOORD} from '../lib/server/account-handler.mjs';

const KLANT={id:'11111111-2222-4333-8444-555555555555',email:'klant@example.com'};
function userClient({role='client',tabellen={},fouten=[]}={}){
 const gelezen=[];
 return {gelezen,auth:{getUser:async token=>token==='goed'?{data:{user:KLANT},error:null}:{data:{user:null},error:{message:'x'}}},
  from:tabel=>{const q={kolom:null,waarde:null,select(){return q;},eq(k,v){q.kolom=k;q.waarde=v;return q;},
   maybeSingle:async()=>({data:tabel==='profiles'?{id:KLANT.id,role}:null,error:null}),
   range:async(van,tot)=>{gelezen.push({tabel,kolom:q.kolom,waarde:q.waarde,van,tot});if(fouten.includes(tabel))return {data:null,error:{message:'rls'}};return {data:(tabellen[tabel]||[]).slice(van,tot+1),error:null};}};return q;}};
}
// `lijstFout`: de map die niet te lezen is. `zonderRapportmap`: een databank waar de rapporttabel nog niet op staat.
function serverClient({bestanden=['a.jpg','b.jpg'],rapporten=[],lijstFout=null,zonderRapportmap=false,verwijderFout=false}={}){
 const log={gelezen:[],stappen:[],gebruikers:[]},rest={'nutrition-photos':[...bestanden],'client-reports':[...rapporten]};
 const lijst=(bucket,map)=>{
  log.gelezen.push([bucket,map]);
  if(bucket===lijstFout)return {data:null,error:{message:'x'}};
  if(bucket==='client-reports'&&zonderRapportmap)return {data:null,error:{message:'Bucket not found',status:400,statusCode:'404'}};
  return {data:rest[bucket].map(name=>({name})),error:null};
 };
 return {log,storage:{from:bucket=>({list:async map=>lijst(bucket,map),remove:async paden=>{log.stappen.push([bucket,...paden]);rest[bucket]=[];return {data:[],error:null};}})},
  auth:{admin:{deleteUser:async id=>{log.stappen.push(['account',id]);log.gebruikers.push(id);return verwijderFout?{data:null,error:{message:'fk'}}:{data:{},error:null};}}}};
}
async function roep(handler,{actie='export',token='goed',methode='POST',body={}}={}){
 const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);
 Object.assign(req,{url:`/api/v2/account/${actie}`,method:methode,headers:token?{authorization:`Bearer ${token}`}:{}});
 const res={status:0,headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h||{});},end(t){this.body=JSON.parse(t);}};
 await handler(req,res);return res;
}

test('export: alle tabellen van de klant, met zijn eigen sessie en alleen op zijn eigen id',async()=>{
 const client=userClient({tabellen:{nutrition_logs:[{log_date:'2026-11-25',data:{items:[]}}],consents:[{data:{ai_vraag:'ja'}}]},fouten:['dag_summaries']});
 const res=await roep(createAccountHandler({userClientForToken:async()=>client,serverClient:null,now:()=>new Date('2026-11-26T10:00:00Z')}));
 assert.equal(res.status,200);assert.equal(res.headers['Cache-Control'],'no-store');
 const d=res.body.data;
 assert.equal(d.gemaakt,'2026-11-26T10:00:00.000Z');assert.deepEqual(d.account,{id:KLANT.id,email:KLANT.email});
 assert.deepEqual(Object.keys(d.tabellen),EXPORT_TABELLEN.map(t=>t[0]));
 assert.equal(d.tabellen.nutrition_logs.length,1);assert.equal(d.opmerkingen.dag_summaries,'niet te lezen','een tabel die niet te lezen is, stopt de export niet');
 for(const g of client.gelezen)assert.equal(g.waarde,KLANT.id,`${g.tabel} op het eigen id`);
 assert.ok(client.gelezen.some(g=>g.tabel==='media_assets'&&g.kolom==='owner_id'));
 assert.equal(EXPORT_TABELLEN.some(t=>t[0]==='mdktje_anonieme_gesprekken'),false,'de kopie zonder naam hoort niet bij het account');
});

test('verwijder: alleen een klant, alleen met het woord VERWIJDER, eerst de foto\'s en dan het account',async()=>{
 const server=serverClient();
 const maak=(opties={})=>createAccountHandler({userClientForToken:async()=>userClient(opties),serverClient:server});
 assert.equal((await roep(maak(),{actie:'verwijder',body:{}})).body.error.code,'ACCOUNT_BEVESTIG');
 assert.equal((await roep(maak(),{actie:'verwijder',body:{bevestig:'verwijder'}})).status,400,'precies het woord');
 for(const role of ['coach','admin']){const r=await roep(maak({role}),{actie:'verwijder',body:{bevestig:BEVESTIG_WOORD}});assert.equal(r.status,403);assert.equal(r.body.error.code,'ACCOUNT_STAF');}
 assert.deepEqual(server.log.gebruikers,[],'nog niets verwijderd');
 const ok=await roep(maak(),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(ok.status,200);assert.deepEqual(ok.body.data,{verwijderd:true});
 assert.ok(server.log.gelezen.every(([,map])=>map===KLANT.id),'enkel in zijn eigen map');
 assert.deepEqual(server.log.stappen,[['nutrition-photos',`${KLANT.id}/a.jpg`,`${KLANT.id}/b.jpg`],['account',KLANT.id]]);
});

test('verwijder: lukt het opruimen van de foto\'s niet, dan blijft het account; mislukt het account, dan zegt de app het',async()=>{
 const lijstKapot=serverClient({lijstFout:'nutrition-photos'});
 let r=await roep(createAccountHandler({userClientForToken:async()=>userClient(),serverClient:lijstKapot}),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(r.status,503);assert.equal(r.body.error.code,'ACCOUNT_FOTOS');assert.deepEqual(lijstKapot.log.gebruikers,[]);
 const fk=serverClient({verwijderFout:true});
 r=await roep(createAccountHandler({userClientForToken:async()=>userClient(),serverClient:fk}),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(r.status,503);assert.equal(r.body.error.code,'ACCOUNT_VERWIJDEREN');
});

// Een rapport is een PDF met zijn naam, bewaard in een eigen map (28/12/2026). De databank ruimt bestanden niet zelf op.
test('verwijder: ook de bewaarde rapporten gaan weg, voor het account',async()=>{
 const server=serverClient({rapporten:['r1.pdf','r2.pdf']});
 const r=await roep(createAccountHandler({userClientForToken:async()=>userClient(),serverClient:server}),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(r.status,200);
 assert.deepEqual(server.log.stappen,[['nutrition-photos',`${KLANT.id}/a.jpg`,`${KLANT.id}/b.jpg`],['client-reports',`${KLANT.id}/r1.pdf`,`${KLANT.id}/r2.pdf`],['account',KLANT.id]]);
});

test('verwijder: zijn de rapporten niet te lezen, dan blijft het account; bestaat hun map nog niet, dan is er niets te wissen',async()=>{
 const kapot=serverClient({lijstFout:'client-reports'});
 let r=await roep(createAccountHandler({userClientForToken:async()=>userClient(),serverClient:kapot}),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(r.status,503);assert.deepEqual(kapot.log.gebruikers,[]);
 const zonder=serverClient({zonderRapportmap:true});
 r=await roep(createAccountHandler({userClientForToken:async()=>userClient(),serverClient:zonder}),{actie:'verwijder',body:{bevestig:'VERWIJDER'}});
 assert.equal(r.status,200);assert.deepEqual(zonder.log.gebruikers,[KLANT.id]);
 assert.ok(zonder.log.gelezen.some(([bucket])=>bucket==='client-reports'),'er is wel gekeken');
});

test('export: ook de rapporten die de klant kreeg',()=>assert.ok(EXPORT_TABELLEN.some(([tabel,kolom])=>tabel==='client_reports'&&kolom==='user_id')));

test('de route: aanmelden verplicht, alleen POST, alleen de twee acties; de app, het menu en de functielijst zijn aangesloten',async()=>{
 const h=createAccountHandler({userClientForToken:async()=>userClient(),serverClient:serverClient()});
 assert.equal((await roep(h,{token:null})).status,401);assert.equal((await roep(h,{token:'fout'})).status,401);
 assert.equal((await roep(h,{methode:'GET'})).status,405);assert.equal((await roep(h,{actie:'iets'})).status,404);
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 assert.match(lees('api/v2/account/[action].js'),/accountRoute\(vercelRequest\(req\),res\)/);
 assert.match(lees('vercel.json'),/"api\/v2\/account\/\*\.js"/);
 assert.ok(lees('assets/features/client/account.js').includes('verwijderMijnAccount(\'VERWIJDER\')'));
 // Het privacybeleid heeft sinds 22/12/2026 een eigen rij op Meer, naast Account en gegevens.
 assert.ok(lees('assets/features/client/meer-model.js').includes("adres:privacyAdres()"));
 const functies=lees('vercel.json').match(/"api\/v2\/[^"]+\.js"/g)||[];assert.ok(functies.length<=12,'binnen het maximum van Vercel');
});
