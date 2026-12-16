import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createBackupHandler,backupReport} from '../lib/server/backup-handler.mjs';
const coach='11111111-1111-4111-8111-111111111111',client='22222222-2222-4222-8222-222222222222';
function harness({claims={sub:'google-coach',aud:'script-audience',email_verified:true},assigned=true,errorTable,coachRole='coach'}={}){
 const writes=[],reads=[];const serverClient={from(table){const filters={};let limit=Infinity;const q={select(){return q;},eq(k,v){filters[k]=v;return q;},gt(k,v){filters.after=v;return q;},order(){return q;},limit(n){limit=n;return q;},range(){return q;},upsert(v){writes.push(v);return Promise.resolve({data:null});},maybeSingle(){if(table==='profiles')return Promise.resolve({data:filters.id===coach?{id:coach,role:coachRole}:assigned?{id:client,email:'test@example.test',voornaam:'Klant'}:null});},then(resolve){reads.push({table,filters:{...filters}});if(table===errorTable)return resolve({error:{message:'secret database detail'}});const rows=table==='profiles'?[{id:client,email:'test@example.test',voornaam:'Klant'}]:table==='nutrition_logs'?Array.from({length:201},(_,i)=>({id:i+1,log_date:'2026-09-10',data:{items:[{name:'Rijst',grams:100,kcal:130}]}})):[];resolve({data:rows.filter(x=>!filters.after||x.id>filters.after).slice(0,limit)});}};return q;}};
 const handler=createBackupHandler({serverClient,coachId:coach,googleSubject:'google-coach',googleAudience:'script-audience',verifyIdentity:async()=>claims});
 async function request(action,{method='GET',authorization='Bearer test-token',body}={}){const req=Readable.from(body?[JSON.stringify(body)]:[]);Object.assign(req,{url:`/api/v2/backup/${action}`,method,headers:{authorization}});let status,output;await handler(req,{writeHead(s){status=s;},end(v){output=JSON.parse(v);}});return {status,...output};}
 return {request,writes,reads};
}
test('backup requires the exact verified Google user and script audience',async()=>{
 for(const claims of [{sub:'other',aud:'script-audience',email_verified:true},{sub:'google-coach',aud:'other',email_verified:true},{sub:'google-coach',aud:'script-audience',email_verified:false}]){const h=harness({claims});assert.equal((await h.request('clients')).status,403);assert.equal(h.reads.length,0);}
 assert.equal((await harness().request('clients',{authorization:''})).status,401);
 assert.equal((await harness({coachRole:'client'}).request('clients')).status,403);
});
test('backup rejects cross-coach clients and never writes registration data',async()=>{
 const h=harness({assigned:false});assert.equal((await h.request(`snapshot?client_id=${client}`)).status,403);assert.equal(h.writes.length,0);assert.equal(h.reads.length,0);
});
test('backup paginates the full source and preserves all original values',async()=>{
 const h=harness(),r=await h.request(`snapshot?client_id=${client}`);assert.equal(r.status,200);assert.equal(r.snapshot.records.nutrition_logs.length,201);assert.match(r.report,/Rijst/);assert.match(r.source_hash,/^[a-f0-9]{64}$/);assert.equal(h.writes.length,0);assert.ok(h.reads.filter(x=>x.table!=='profiles').every(x=>x.filters.user_id===client));
 assert.ok(!Object.keys(r.snapshot.records).some(x=>['auth','ai_requests','media_assets'].includes(x)));
});
test('failed source cannot be mistaken for a successful or empty snapshot',async()=>{
 const r=await harness({errorTable:'workout_logs'}).request(`snapshot?client_id=${client}`);assert.equal(r.status,503);assert.equal(r.snapshot,undefined);assert.ok(!JSON.stringify(r).includes('secret database detail'));
});
test('only a validated receipt can update the isolated backup status',async()=>{
 const h=harness(),body={document_id:'document_12345678',folder_id:'folder_12345678',source_hash:'a'.repeat(64)};
 assert.equal((await h.request(`confirm?client_id=${client}`,{method:'POST',body})).status,200);assert.equal(h.writes[0].coach_id,coach);assert.equal(h.writes[0].user_id,client);
 assert.equal((await h.request(`confirm?client_id=${client}`,{method:'POST',body:{...body,document_id:'https://evil.test'}})).status,400);assert.equal(h.writes.length,1);
});
test('readable report omits media credentials and retains zero measurements',()=>{
 const r=backupReport({client:{id:client,email:'test@example.test'},records:{body_metrics:[{id:1,data:{steps:0,photoPath:'private/path'}}]}});assert.match(r,/steps: 0/);assert.ok(!r.includes('private/path'));
});
test('snapshot exports dag_summaries per client and the report gets a Dagsamenvattingen section',async()=>{
 const h=harness(),r=await h.request(`snapshot?client_id=${client}`);assert.equal(r.status,200);assert.ok(Array.isArray(r.snapshot.records.dag_summaries));
 const read=h.reads.find(x=>x.table==='dag_summaries');assert.ok(read);assert.equal(read.filters.user_id,client);assert.match(r.report,/\nDAGSAMENVATTINGEN\n/);
});
test('readable report omits migration metadata, legacy photo links and source-only keys',()=>{
 const secret={_migration:{batch:'batch-zzz',key:'geblokkeerdeproductie/daily_logs/42'},legacyPhotoUrl:'https://res.cloudinary.test/legacy.jpg',remember:false,timestamp:'2026-09-10T06:00:00Z',_sheets:'pending',klant_email:'test@example.test'};
 const r=backupReport({client:{id:client,email:'test@example.test'},records:{daily_logs:[{id:1,log_date:'2026-09-10',data:{stappen:6500,...secret,items:[{name:'Rijst',...secret}]}}],dag_summaries:[{id:7,summary_date:'2026-09-09',data:{samenvatting:'Rustige dag',...secret}}]}});
 assert.match(r,/stappen: 6500/);assert.match(r,/Naam: Rijst/);assert.match(r,/2026-09-09 · #7\nsamenvatting: Rustige dag/);
 for(const needle of ['batch-zzz','geblokkeerdeproductie','legacy.jpg','remember','timestamp','2026-09-10T06','pending','klant email','migration'])assert.ok(!r.includes(needle),`report bevat ${needle}`);
});

test('backup text omits the embedded e-mail and raw profile shift keys',async()=>{
 const {backupReport}=await import('../lib/server/backup-handler.mjs');
 const text=backupReport({client:{id:'c',email:'x@mdk.example.test',voornaam:'X'},records:{daily_logs:[{id:1,log_date:'2026-09-01',data:{email:'leak@mdk.example.test',gewicht:80,_raw_begeleidingstype:'2026-08-18T07:00:00.000Z'}}]}});
 assert.ok(!text.includes('leak@'));assert.ok(!text.includes('2026-08-18T07'));assert.ok(text.includes('gewicht: 80'));
});
