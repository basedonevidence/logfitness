import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError, binnenTijd, createServices, isoWeek, validateWeek, validateDate, today, resultData, idGroepen } from '../assets/services/core.js';
import { createAuth } from '../assets/services/auth-core.js';
const userId = '11111111-1111-4111-8111-111111111111';
const requestId = '22222222-2222-4222-8222-222222222222';
const validProgram=()=>({program_id:'p',program_name:'Basis',status:'pauze',start_date:'2026-09-09',weeks_total:4,workouts:[{workout_id:'w',workout_name:'Basis',exercises:[{exercise_id:'custom:stable',sets:3,reps_target:'8'}]}]});
test('shared program service rejects invalid rich prescriptions before writes',async()=>{
 for(const mutate of [p=>p.end_date='2026-09-08',p=>p.workouts_per_week=1.5,p=>p.workouts[0].duration_min=NaN,p=>p.workouts[0].rpe_range='9–2',p=>p.workouts[0].exercises[0].rest_seconds=-1,p=>p.workouts[0].exercises[0].rpe_target=11]){const p=validProgram();mutate(p);const {services,calls}=setup({role:'coach',aal:'aal2'});await assert.rejects(()=>services.saveProgram(userId,p),{code:'VALIDATION'});assert.equal(calls.length,0);}
});
test('paused and previous programs retain their status in append-only service writes',async()=>{
 for(const status of ['pauze','vorig']){const p={...validProgram(),status};const {services,calls}=setup({role:'coach',aal:'aal2',results:[{data:{id:1,data:p}}]});await services.saveProgram(userId,p);assert.equal(calls[0].ops.find(op=>op[0]==='insert')[1].data.status,status);}
});
function setup({ role='client', aal='aal1', results=[], session=true, auth={} }={}) {
  const calls=[];
  const client={auth,from(name){const call={name,ops:[]};calls.push(call);const q={then(resolve,reject){const result=results.shift();return Promise.resolve(typeof result==='function'?result(call):result??{data:[],error:null}).then(resolve,reject);}};for(const method of ['select','eq','neq','gte','lte','gt','in','limit','order','range','insert','upsert','update','delete','single'])q[method]=(...args)=>{call.ops.push([method,...args]);return q;};return q;}};
  return { calls,services:createServices({client,getSession:async()=>session?{user:{id:userId},role,aal}:null}) };
}
test('Brussels calendar and ISO weeks handle midnight and year boundaries',()=>{
 assert.equal(today(new Date('2026-09-08T22:30:00Z')),'2026-09-09');
 assert.equal(isoWeek('2021-01-01'),'2020-W53');assert.equal(isoWeek('2024-12-30'),'2025-W01');
 assert.equal(validateWeek('2020-W53'),'2020-W53');assert.throws(()=>validateWeek('2021-W53'));assert.throws(()=>validateDate('2026-02-30'));
});
test('anonymous and non-coach foreign reads fail before querying',async()=>{
 for(const options of [{session:false},{}]){const {services,calls}=setup(options);await assert.rejects(()=>services.listRecords('daily_logs',{userId:'someone-else'}));assert.equal(calls.length,0);}
});
test('coach email-code session can list clients; client cannot write coach feedback',async()=>{
 const {services,calls}=setup({role:'coach'});assert.deepEqual(await services.listClients(),[]);assert.equal(calls.length,1);
 await assert.rejects(()=>setup().services.saveFeedback(userId,{log_date:'2026-09-09',text:'Hello'}),{code:'FORBIDDEN'});
});
test('own record reads are scoped and weekly date filters use ISO week keys',async()=>{
 const {services,calls}=setup();await services.listRecords('weekly_summaries',{from:'2024-12-30',to:'2025-01-05'});
 assert.ok(calls[0].ops.some(op=>op[0]==='eq'&&op[1]==='user_id'&&op[2]===userId));
 assert.deepEqual(calls[0].ops.filter(op=>['gte','lte'].includes(op[0])),[['gte','week','2025-W01'],['lte','week','2025-W01']]);
});
test('weekly saves preserve existing YYYY-Www storage contract',async()=>{
 const {services,calls}=setup({results:[{data:{id:1}}]});await services.saveRecord('weekly_summaries',{week:'2026-W37',data:{vraag:'Help'}});
 const op=calls[0].ops.find(op=>op[0]==='upsert');assert.equal(op[1].week,'2026-W37');assert.equal(op[2].onConflict,'user_id,week');
});
test('append retry returns first committed record without rewriting it',async()=>{
 const saved={id:42,user_id:userId,request_id:requestId,data:{kcal:300}};
 const {services,calls}=setup({results:[{data:null},{data:saved}]});
 assert.deepEqual(await services.saveRecord('nutrition_logs',{log_date:'2026-09-09',request_id:requestId,data:{kcal:999},author_id:'spoof'}),saved);
 const op=calls[0].ops.find(op=>op[0]==='upsert');assert.equal(op[2].ignoreDuplicates,true);assert.equal(op[1].author_id,undefined);
 assert.ok(calls[1].ops.some(op=>op[1]==='request_id'&&op[2]===requestId));
});
test('append without idempotency key and unconfirmed delete cannot report success',async()=>{
 await assert.rejects(()=>setup().services.saveRecord('workout_logs',{log_date:'2026-09-09',data:{sets:[]}}),{code:'VALIDATION'});
 await assert.rejects(()=>setup().services.deleteRecord('nutrition_logs',1),{code:'WRITE_UNCONFIRMED'});
});
test('coach write uses authenticated author and validated publication status',async()=>{
 const {services,calls}=setup({role:'coach',aal:'aal2',results:[{data:{id:1}}]});
 await services.saveRecord('feedback',{user_id:'client-b',log_date:'2026-09-09',status:'published',author_id:'spoof',data:{text:'Goed'}});
 const row=calls[0].ops.find(op=>op[0]==='insert')[1];assert.equal(row.author_id,userId);assert.equal(row.status,'published');
});
test('paginated history does not stop at default API page',async()=>{
 const {services,calls}=setup({results:[{data:Array.from({length:500},(_,id)=>({id}))},{data:[{id:501}]}]});
 assert.equal((await services.listAllRecords('daily_logs')).length,501);assert.deepEqual(calls[1].ops.find(op=>op[0]==='range'),['range',500,999]);
});
test('backend errors do not expose raw database detail',()=>{
 assert.throws(()=>resultData({error:{code:'42501',message:'private secret data'}}),error=>error.code==='42501'&&!error.message.includes('secret'));
});
test('OTP requires explicit existing-account request and confirmed session',async()=>{
 let request;const auth=createAuth({auth:{signInWithOtp:async args=>{request=args;return {data:{}};},verifyOtp:async()=>({data:{session:null}})}});
 await auth.vraagCode(' Client@Example.test ');assert.deepEqual(request,{email:'client@example.test',options:{shouldCreateUser:false}});
 await assert.rejects(()=>auth.verifieerCode('client@example.test','123456'),{code:'AUTH_UNCONFIRMED'});
});

import { createOutbox } from '../assets/services/outbox.js';
function storage(){const data={};Object.defineProperties(data,{getItem:{value:key=>data[key]??null},setItem:{value:(key,value)=>{data[key]=value;}},removeItem:{value:key=>{delete data[key];}}});return data;}
test('lost response and reload reuse the persisted request identity',async()=>{
 const local=storage();let sent=[];let first=true;const saveRecord=async(name,row)=>{sent.push(row);if(first){first=false;throw Error('lost response');}return {id:1,...row};};
 const row={user_id:userId,log_date:'2026-09-09',data:{kcal:300}};
 let queue=createOutbox({storage:local,saveRecord,randomUUID:()=>requestId});
 await assert.rejects(()=>queue.submit('nutrition_logs',row,'meal'));
 queue=createOutbox({storage:local,saveRecord,randomUUID:()=>{throw Error('must reuse');}});
 const saved=await queue.submit('nutrition_logs',row,'meal');assert.equal(saved.id,1);assert.equal(sent[0].request_id,sent[1].request_id);
 assert.equal((await queue.submit('nutrition_logs',row,'meal')).id,1);assert.equal(sent.length,2);
});
test('pending changes cannot silently replace the first attempted payload',async()=>{
 const queue=createOutbox({storage:storage(),saveRecord:async()=>{throw Error('offline');},randomUUID:()=>requestId});
 await assert.rejects(()=>queue.submit('nutrition_logs',{user_id:userId,log_date:'2026-09-09',data:{kcal:300}},'meal'));
 await assert.rejects(()=>queue.submit('nutrition_logs',{user_id:userId,log_date:'2026-09-09',data:{kcal:400}},'meal'),{code:'PENDING_WRITE'});
 assert.equal(queue.pending('other-account').length,0);
});
test('unavailable browser storage stops before a non-retriable network write',async()=>{
 let wrote=false;const queue=createOutbox({storage:{getItem:()=>null,setItem:()=>{throw Error('quota');}},saveRecord:async()=>{wrote=true;},randomUUID:()=>requestId});
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,data:{}},'workout'),{code:'STORAGE_ERROR'});assert.equal(wrote,false);
});

test('weekly history accepts stored ISO week ranges',async()=>{
 const {services,calls}=setup();await services.listRecords('weekly_summaries',{from:'2026-W01',to:'2026-W53'});
 assert.deepEqual(calls[0].ops.filter(op=>['gte','lte'].includes(op[0])),[['gte','week','2026-W01'],['lte','week','2026-W53']]);
});
test('effective targets exclude future versions with deterministic same-day ordering',async()=>{
 const {services,calls}=setup();await services.getTargets();
 assert.ok(calls[0].ops.some(op=>op[0]==='lte'&&op[1]==='valid_from'&&op[2]===today()));
 assert.deepEqual(calls[0].ops.filter(op=>op[0]==='order').map(op=>op[1]),['valid_from','id']);
});
test('target save rejects invalid numeric values before querying',async()=>{
 const {services,calls}=setup({role:'coach',aal:'aal2'});
 for(const target_kcal of [-100,Infinity,'2000',20000]) await assert.rejects(()=>services.saveRecord('targets',{valid_from:'2026-09-09',data:{target_kcal}}),{code:'VALIDATION'});
 assert.equal(calls.length,0);
});
test('unhandled transport failures become safe recoverable application errors',async()=>{
 const {services}=setup({results:[()=>{throw new Error('private query secret');}]});
 await assert.rejects(()=>services.listRecords('daily_logs'),error=>error.code==='SERVICE_ERROR'&&!error.message.includes('secret'));
 const auth=createAuth({auth:{verifyOtp:async()=>{throw Error('private secret');}}});
 await assert.rejects(()=>auth.verifieerCode('client@example.test','123456'),error=>error.code==='NETWORK_ERROR'&&!error.message.includes('secret'));
});
test('OTP rate and configuration errors remain visible; unknown users remain neutral',async()=>{
 for(const [error,expected] of [[{status:429},'RATE_LIMIT'],[{status:503,code:'service_down'},'MAIL_UNAVAILABLE'],[{status:422,code:'signup_disabled'},'INVITATION_REQUIRED']]) {
  await assert.rejects(()=>createAuth({auth:{signInWithOtp:async()=>({error})}}).vraagCode('client@example.test'),{code:expected});
 }
 // Een adres zonder account: de aanmeldserver zegt `otp_disabled` (422), vroeger `user_not_found`. De app gaat gewoon door.
 for(const error of [{code:'user_not_found'},{status:422,code:'otp_disabled',message:'Signups not allowed for otp'}])assert.deepEqual(await createAuth({auth:{signInWithOtp:async()=>({error})}}).vraagCode('unknown@example.test'),{ok:true});
 // De limiet van één code per minuut geldt per adres en dus enkel voor een bekend adres; het inlogscherm van de klant kan ze herkennen.
 const vraag=error=>createAuth({auth:{signInWithOtp:async()=>({error})}}).vraagCode('client@example.test');
 await assert.rejects(()=>vraag({status:429,code:'over_email_send_rate_limit',message:'For security purposes, you can only request this after 43 seconds.'}),{code:'RATE_LIMIT',onderweg:true});
 for(const error of [{status:429,code:'over_email_send_rate_limit',message:'email rate limit exceeded'},{status:429,code:'over_request_rate_limit',message:'Request rate limit reached'}])await assert.rejects(()=>vraag(error),e=>e.code==='RATE_LIMIT'&&e.onderweg===undefined);
});
test('pending operation identity also protects its table and date',async()=>{
 const queue=createOutbox({storage:storage(),saveRecord:async()=>{throw Error('offline');},randomUUID:()=>requestId});
 const row={user_id:userId,log_date:'2026-09-09',data:{value:1}};
 await assert.rejects(()=>queue.submit('nutrition_logs',row,'same-operation'));
 await assert.rejects(()=>queue.submit('nutrition_logs',{...row,log_date:'2026-09-10'},'same-operation'),{code:'PENDING_WRITE'});
 await assert.rejects(()=>queue.submit('workout_logs',row,'same-operation'),{code:'PENDING_WRITE'});
});
test('one damaged outbox entry does not hide others, including malicious stored key',async()=>{
 const local=storage();const queue=createOutbox({storage:local,saveRecord:async()=>{throw Error('offline');},randomUUID:()=>requestId});
 local.setItem(queue.key(userId,'bad'),'not-json');
 await assert.rejects(()=>queue.submit('nutrition_logs',{user_id:userId,data:{}},'good'));
 const rows=queue.pending(userId);assert.equal(rows.length,2);assert.equal(rows[0].invalid,true);assert.equal(rows[1].row.request_id,requestId);
});
test('outbox coalesces concurrent retry requests and receipts do not resend',async()=>{
 const local=storage();let resolve;let calls=0;const queue=createOutbox({storage:local,saveRecord:()=>{calls++;return new Promise(r=>{resolve=r;});},randomUUID:()=>requestId});
 const row={user_id:userId,data:{}};const first=queue.submit('nutrition_logs',row,'meal');const second=queue.submit('nutrition_logs',row,'meal');
 assert.equal(calls,1);resolve({id:11,...row});assert.equal((await first).id,11);assert.equal((await second).id,11);
 assert.equal((await queue.retry(userId,queue.key(userId,'meal'))).id,11);assert.equal(calls,1);
});
test('outbox cannot acknowledge while its write is still running',async()=>{
 let resolve;const queue=createOutbox({storage:storage(),saveRecord:()=>new Promise(r=>{resolve=r;}),randomUUID:()=>requestId});
 const request=queue.submit('nutrition_logs',{user_id:userId,data:{}},'meal');
 assert.throws(()=>queue.acknowledge(userId,queue.key(userId,'meal')),{code:'PENDING_WRITE'});
 resolve({id:1});await request;queue.acknowledge(userId,queue.key(userId,'meal'));assert.equal(queue.pending(userId).length,0);
});

test('target service validates optional adherence agreements before querying',async()=>{
 for(const adherence of [[],false,'3', {workouts_per_week:'3'}, {workouts_per_week:22}, {checkins_per_week:8}, {nutrition_days_per_week:-1}, {checkins_per_week:1.5}, {nutrition_days_per_week:Infinity}]){
  const {services,calls}=setup({role:'coach'});
  await assert.rejects(()=>services.saveRecord('targets',{valid_from:'2026-09-09',data:{adherence}}),{code:'VALIDATION'});
  assert.equal(calls.length,0);
 }
});
test('target service keeps historical, partial and zero expectations without adding defaults',async()=>{
 for(const data of [{target_kcal:2200},{adherence:null},{adherence:{workouts_per_week:3,checkins_per_week:0,nutrition_days_per_week:null}},{adherence:{workouts_per_week:0,checkins_per_week:0,nutrition_days_per_week:0}}]){
  const {services,calls}=setup({role:'coach',results:[{data:{id:10}}]});
  await services.saveRecord('targets',{valid_from:'2026-09-09',data});
  const stored=calls[0].ops.find(op=>op[0]==='insert')[1];
  assert.deepEqual(stored.data,data);assert.equal(stored.valid_from,'2026-09-09');assert.equal(stored.set_by,userId);
 }
});
// De bulklezer van het coachdashboard: dezelfde poortwachter als de per-klant-lezer,
// en paginatie die geen rijen mag overslaan of dubbel opleveren.
const anderId='33333333-3333-4333-8333-333333333333';
test('de bulklezer eist de coachrol en een geldige klantenlijst voordat er iets wordt opgevraagd',async()=>{
 for(const options of [{session:false},{}]){
  const {services,calls}=setup(options);
  await assert.rejects(()=>services.listClientRecords('daily_logs',{userIds:[userId]}));
  assert.equal(calls.length,0);
 }
 for(const userIds of [undefined,'niet-een-lijst',[userId,''],[userId,{}],[userId,null]]){
  const {services,calls}=setup({role:'coach'});
  await assert.rejects(()=>services.listClientRecords('daily_logs',{userIds}),{code:'VALIDATION'});
  assert.equal(calls.length,0);
 }
 const leeg=setup({role:'coach'});
 assert.deepEqual(await leeg.services.listClientRecords('daily_logs',{userIds:[]}),[]);
 assert.equal(leeg.calls.length,0);
 const onbekend=setup({role:'coach'});
 await assert.rejects(()=>onbekend.services.listClientRecords('profiles',{userIds:[userId]}),{code:'VALIDATION'});
 assert.equal(onbekend.calls.length,0);
});
test('de bulklezer filtert op de klantenlijst, ontdubbelt ids en houdt de datumgrenzen aan',async()=>{
 const {services,calls}=setup({role:'coach',results:[{data:[],error:null}]});
 await services.listClientRecords('weekly_summaries',{userIds:[userId,anderId,userId],from:'2024-12-30',to:'2025-01-05'});
 assert.equal(calls.length,1);
 const filter=calls[0].ops.find(op=>op[0]==='in');
 assert.deepEqual(filter,['in','user_id',[userId,anderId]]);
 assert.equal(calls[0].ops.some(op=>op[0]==='eq'&&op[1]==='user_id'),false);
 assert.deepEqual(calls[0].ops.filter(op=>['gte','lte'].includes(op[0])),[['gte','week','2025-W01'],['lte','week','2025-W01']]);
 // Dezelfde sortering als de per-klant-lezer: daar zijn de database-indexen op gebouwd.
 assert.deepEqual(calls[0].ops.filter(op=>op[0]==='order'),[['order','week',{ascending:false}],['order','id',{ascending:false}]]);
 assert.deepEqual(calls[0].ops.find(op=>op[0]==='range'),['range',0,499]);
});
test('de bulklezer haalt alle paginas op en weigert een pagina groter dan gevraagd',async()=>{
 const eerste=Array.from({length:500},(_,i)=>({id:i+1,user_id:userId}));
 const {services,calls}=setup({role:'coach',results:[{data:eerste,error:null},{data:[{id:501,user_id:anderId}],error:null}]});
 const rows=await services.listClientRecords('daily_logs',{userIds:[userId,anderId]});
 assert.equal(rows.length,501);
 assert.equal(calls.length,2);
 assert.deepEqual(calls[0].ops.find(op=>op[0]==='range'),['range',0,499]);
 assert.deepEqual(calls[1].ops.find(op=>op[0]==='range'),['range',500,999]);
 const teveel=setup({role:'coach',results:[{data:Array.from({length:501},(_,i)=>({id:i+1})),error:null}]});
 await assert.rejects(()=>teveel.services.listClientRecords('daily_logs',{userIds:[userId]}),{code:'SERVICE_ERROR'});
});
test('Kompas-toegang komt in een query en leidt enabled af zoals de database dat doet',async()=>{
 const straks=new Date(Date.now()+86400000).toISOString(),eerder=new Date(Date.now()-86400000).toISOString();
 const rijen=[
  {user_id:userId,mode:'kompas',grant_status:'active',current_period_end:null},
  {user_id:anderId,mode:'kompas',grant_status:'cancelled',current_period_end:straks},
 ];
 const {services,calls}=setup({role:'coach',results:[{data:rijen,error:null}]});
 const staat=await services.listKompasAccess([userId,anderId,'44444444-4444-4444-8444-444444444444']);
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].ops.find(op=>op[0]==='in'),['in','user_id',[userId,anderId,'44444444-4444-4444-8444-444444444444']]);
 assert.equal(staat.get(userId).enabled,true);
 assert.equal(staat.get(anderId).enabled,true); // opgezegd maar nog binnen de periode
 // Een klant zonder rij is de normale toestand: begeleiding, geen toegang.
 assert.deepEqual(staat.get('44444444-4444-4444-8444-444444444444'),{mode:'begeleiding',enabled:false,grant_status:'none'});
 for(const [rij,verwacht] of [
  [{mode:'kompas',grant_status:'cancelled',current_period_end:eerder},false],
  [{mode:'kompas',grant_status:'none',current_period_end:null},false],
  [{mode:'begeleiding',grant_status:'active',current_period_end:null},false],
  [{mode:'kompas',grant_status:'cancelled',current_period_end:null},false],
 ]){
  const enkel=setup({role:'coach',results:[{data:[{user_id:userId,...rij}],error:null}]});
  assert.equal((await enkel.services.listKompasAccess([userId])).get(userId).enabled,verwacht,JSON.stringify(rij));
 }
 const klant=setup();
 await assert.rejects(()=>klant.services.listKompasAccess([userId]),{code:'FORBIDDEN'});
 assert.equal(klant.calls.length,0);
});
test('een lange klantenlijst wordt in groepen opgevraagd zodat de URL niet stil afbreekt',async()=>{
 assert.deepEqual(idGroepen([]),[]);
 assert.deepEqual(idGroepen(['a','b','c'],2),[['a','b'],['c']]);
 assert.equal(idGroepen(Array.from({length:250},(_,i)=>`id-${i}`)).length,3);
 const veel=Array.from({length:250},(_,i)=>`33333333-3333-4333-8333-${String(i).padStart(12,'0')}`);
 const {services,calls}=setup({role:'coach',results:Array.from({length:3},(_,groep)=>({data:[{id:groep+1,user_id:veel[groep*100]}],error:null}))});
 const rows=await services.listClientRecords('daily_logs',{userIds:veel});
 assert.equal(calls.length,3);
 for(const call of calls)assert.ok(call.ops.find(op=>op[0]==='in')[2].length<=100);
 assert.equal(calls.flatMap(call=>call.ops.find(op=>op[0]==='in')[2]).length,250);
 assert.equal(rows.length,3);
});
test('de trainingsfrequentie komt uit het actieve programma, zonder de hele jsonb op te halen',async()=>{
 const rijen=[
  {user_id:userId,id:9,status:'concept',per_week:'6'},
  {user_id:userId,id:8,status:'actief',per_week:'4'},
  {user_id:anderId,id:7,status:'vorig',per_week:'5'},
  {user_id:anderId,id:6,status:'afgerond',per_week:'2'},
 ];
 const {services,calls}=setup({role:'coach',results:[{data:rijen,error:null}]});
 const tempo=await services.listClientProgramRates([userId,anderId,'44444444-4444-4444-8444-444444444444']);
 assert.equal(calls.length,1);
 // Alleen de twee velden die we nodig hebben; de oefeningen blijven op de server.
 const kolommen=calls[0].ops.find(op=>op[0]==='select')[1];
 assert.equal(kolommen,'user_id,id,status:data->>status,per_week:data->>workouts_per_week');
 assert.equal(kolommen.includes('*'),false);
 // Een actief programma verdringt een nieuwere conceptversie.
 assert.equal(tempo.get(userId),4);
 // Zonder actief programma telt de nieuwste versie.
 assert.equal(tempo.get(anderId),5);
 // Een klant zonder programma staat er niet in; de score valt dan terug op de ondergrens.
 assert.equal(tempo.has('44444444-4444-4444-8444-444444444444'),false);
 for(const rommel of [{per_week:'0'},{per_week:'-1'},{per_week:'2.5'},{per_week:null},{per_week:'veel'}]){
  const enkel=setup({role:'coach',results:[{data:[{user_id:userId,id:1,status:'actief',...rommel}],error:null}]});
  assert.equal((await enkel.services.listClientProgramRates([userId])).has(userId),false,JSON.stringify(rommel));
 }
 const klant=setup();
 await assert.rejects(()=>klant.services.listClientProgramRates([userId]),{code:'FORBIDDEN'});
 assert.equal(klant.calls.length,0);
 const stuk=setup({role:'coach'});
 await assert.rejects(()=>stuk.services.listClientProgramRates(['']),{code:'VALIDATION'});
 assert.equal(stuk.calls.length,0);
});
test('een schrijfactie zonder bekende klant gooit het bewaarde coachoverzicht weg, een leesactie niet',async()=>{
 // Echte Storage legt items bloot als eigen eigenschappen; de methodes staan op het
 // prototype. Zo hoort de nabootsing er ook uit te zien, anders test je niets.
 const maakOpslag=()=>{
  const opslag={'mdk2-coach-roster-cache-abc':'{}','mdk2-coach-roster-view':'grid','anders':'blijft'};
  Object.defineProperties(opslag,{
   removeItem:{value(sleutel){delete this[sleutel];}},
   setItem:{value(sleutel,waarde){this[sleutel]=waarde;}},
   getItem:{value(sleutel){return this[sleutel]??null;}},
  });
  return opslag;
 };
 const bouw=(opslag,uitkomst)=>createServices({client:{auth:{},from(){const q={then(r){return Promise.resolve({data:uitkomst,error:null}).then(r);}};
   for(const m of ['select','eq','neq','insert','upsert','order','limit','range','maybeSingle','single'])q[m]=()=>q;return q;}},
  getSession:async()=>({user:{id:userId},role:'coach',aal:'aal2'}),storages:[opslag]});
 const schrijf=maakOpslag();
 assert.deepEqual(Object.keys(schrijf),['mdk2-coach-roster-cache-abc','mdk2-coach-roster-view','anders']);
 await bouw(schrijf,{id:1}).saveRecord('daily_logs',{log_date:'2026-09-09',data:{type:'daglog'}});
 assert.equal('mdk2-coach-roster-cache-abc' in schrijf,false,'het bewaarde overzicht is weg');
 assert.equal(schrijf['mdk2-coach-roster-view'],'grid','andere voorkeuren blijven staan');
 assert.equal(schrijf['anders'],'blijft');
 const lees=maakOpslag();
 await bouw(lees,[]).listClients();
 assert.equal('mdk2-coach-roster-cache-abc' in lees,true,'lezen raakt het bewaarde overzicht niet');
});
test('een schrijfactie bij een klant markeert alleen die klant; feedback laat het overzicht met rust',async()=>{
 // De klacht die dit oplost: bij elke opgeslagen feedback haalde het dashboard alle klanten
 // opnieuw op, terwijl het de feedbacktabel niet eens leest.
 const klantA='22222222-2222-4222-8222-222222222222',klantB='33333333-3333-4333-8333-333333333333';
 const maakOpslag=()=>{
  const opslag={'mdk2-coach-roster-cache-abc':'{}'};
  Object.defineProperties(opslag,{
   removeItem:{value(sleutel){delete this[sleutel];}},
   setItem:{value(sleutel,waarde){this[sleutel]=waarde;}},
   getItem:{value(sleutel){return this[sleutel]??null;}},
  });
  return opslag;
 };
 const bouw=opslag=>createServices({client:{auth:{},from(){const q={then(r){return Promise.resolve({data:{id:1},error:null}).then(r);}};
   for(const m of ['select','eq','neq','insert','upsert','order','limit','range','maybeSingle','single'])q[m]=()=>q;return q;}},
  getSession:async()=>({user:{id:userId},role:'coach',aal:'aal2'}),storages:[opslag]});

 const opslag=maakOpslag(),diensten=bouw(opslag);
 await diensten.saveFeedback(klantA,{log_date:'2026-09-09',text:'Goed bezig deze week.'});
 assert.equal(opslag['mdk2-coach-roster-cache-abc'],'{}','feedback laat het overzicht staan');
 assert.equal('mdk2-coach-roster-vuil-abc' in opslag,false,'feedback markeert ook niets');
 await diensten.saveRecord('coach_notes',{user_id:klantA,log_date:'2026-09-09',data:{text:'interne notitie'}});
 assert.equal(opslag['mdk2-coach-roster-cache-abc'],'{}','een interne notitie evenmin');

 // Wel score-relevant: het overzicht blijft staan, maar deze ene klant moet opnieuw gerekend.
 await diensten.saveRecord('daily_logs',{user_id:klantA,log_date:'2026-09-09',data:{type:'daglog'}});
 assert.equal(opslag['mdk2-coach-roster-cache-abc'],'{}','het overzicht wordt niet meer weggegooid');
 assert.deepEqual(JSON.parse(opslag['mdk2-coach-roster-vuil-abc']),[klantA]);
 await diensten.saveRecord('daily_logs',{user_id:klantA,log_date:'2026-09-10',data:{type:'daglog'}});
 assert.deepEqual(JSON.parse(opslag['mdk2-coach-roster-vuil-abc']),[klantA],'dezelfde klant komt er niet twee keer in');
 await diensten.saveProgram(klantB,{program_id:'p1',program_name:'Basis',status:'actief',workouts:[{workout_id:'w1',workout_name:'Full body',exercises:[{exercise_id:'squat',exercise_name:'Squat',sets:3,reps_target:'8'}]}]});
 assert.deepEqual(JSON.parse(opslag['mdk2-coach-roster-vuil-abc']),[klantA,klantB]);

 // Weten we niet welke klant het betreft, dan blijft weggooien het eerlijke antwoord, en dan
 // mag er geen oude markering achterblijven die naar een verdwenen overzicht wijst.
 await diensten.saveRecord('daily_logs',{log_date:'2026-09-11',data:{type:'daglog'}});
 assert.equal('mdk2-coach-roster-cache-abc' in opslag,false,'het overzicht is weg');
 assert.equal('mdk2-coach-roster-vuil-abc' in opslag,false,'de markering ook');
});
test('wat de app zelf in de databank schrijft, wacht niet eeuwig: na de grens is er geen verbinding',async()=>{
 const {stil,goed,mis}=binnenTijd({stil:()=>new Promise(()=>{}),goed:async(a,b)=>a+b,mis:async()=>{throw new AppError('Kies een datum.','VALIDATION');}},20);
 await assert.rejects(()=>stil(),{message:'De verbinding met de database is mislukt. Probeer opnieuw.',code:'SERVICE_ERROR'});
 assert.equal(await goed(2,3),5);await assert.rejects(()=>mis(),{message:'Kies een datum.',code:'VALIDATION'});
});
