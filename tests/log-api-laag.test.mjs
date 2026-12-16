import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {controleerLog,LogFout,LOG_TABELLEN} from '../assets/services/log-regels.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {createLogApi} from '../assets/services/log-api.js';
import {createServices} from '../assets/services/core.js';
import {createOutbox} from '../assets/services/outbox.js';

// De schrijfweg voor logs via de server (10/12/2026): de regels, de serverfunctie en de koppeling in de datalaag.
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333',aanvraag='22222222-2222-4222-8222-222222222222';
const weigert=(tabel,data,opties)=>assert.throws(()=>controleerLog(tabel,data,opties),LogFout);
const set=(extra={})=>({exercise_id:'squat',exercise_name:'Squat',set_num:1,reps:8,weight_kg:100,rpe:null,notes:'',...extra});
const item=(extra={})=>({name:'Havermout',grams:60,kcal:220,eiwit:8,kh:36,vet:4,vezels:6,source:'catalog',...extra});

// --- de regels ------------------------------------------------------------------------------------
test('regels: gewone logs van elke soort gaan erdoor, ook met velden die de regels niet kennen',()=>{
 controleerLog('daily_logs',{type:'daglog',datum:'2026-12-10',gewicht:'76,5',stappen:'8500',slaapScore:'85',water:'2.5',energie:'7',notities:'Goed geslapen.',cyclus:'',bristol:'Type 4'});
 controleerLog('daily_logs',{gewicht:null,energie:7,_migration:{bron:'v1'}});
 controleerLog('body_metrics',{type:'tanita',datum:'2026-12-10',weight:81.4,fat_pct:18.2,bmr:1890},{logDate:'2026-12-10',vandaag:'2026-12-10'});
 controleerLog('body_metrics',{weight:81.4,biceps_mm:4,som_mm:38,bron:'huidplooi'},{logDate:'2026-12-11',vandaag:'2026-12-10'});
 controleerLog('workout_logs',{datum:'2026-12-10',program_id:'p',workout_id:'w',workout_name:'Onderlichaam',sets:[set(),set({set_num:2,rpe:8.5}),{exercise_id:'lopen',exercise_name:'Lopen',set_num:1,duration_min:32,distance_km:null,rpe:null}],logged_by:'coach'});
 controleerLog('workout_logs',{sets:[set({reps:0}),set({reps:null})],_import:{bron:'virtuagym'}});
 controleerLog('nutrition_logs',{datum:'2026-12-10',maaltijd:'ontbijt',name:'Havermout',items:[item(),item({grams:null,sourceId:null,geschat:['vezels']})],remember:false,photoUrl:null});
});
test('regels: onzin in een bekend veld wordt geweigerd, met het veld erbij',()=>{
 for(const data of [{gewicht:'765'},{gewicht:'zwaar'},{stappen:'-1'},{slaapScore:896742},{water:'2500'},{energie:'11'},{rhr:'5'},{notities:'x'.repeat(2001)}])weigert('daily_logs',data);
 for(const data of [{weight:400.1},{weight:'81'},{fat_pct:0},{bmr:99999},{som_mm:-1}])weigert('body_metrics',data,{logDate:'2026-12-10',vandaag:'2026-12-10'});
 weigert('body_metrics',{weight:80},{logDate:'2026-12-12',vandaag:'2026-12-10'});
 for(const sets of [[set({weight_kg:100000})],[set({reps:2.5})],[set({reps:1001})],[set({rpe:11})],[set({reps:'8'})],[set({duration_min:1441})],[set({distance_km:-1})],[set({notes:'x'.repeat(2001)})],['set'],Array.from({length:301},()=>set())])weigert('workout_logs',{sets});
 weigert('workout_logs',{workout_name:'Zonder sets'});
 for(const items of [[item({kcal:20001})],[item({grams:-1})],[item({eiwit:'8'})],[item({name:'x'.repeat(301)})],[null],Array.from({length:61},()=>item())])weigert('nutrition_logs',{items});
 weigert('nutrition_logs',{name:'Zonder ingrediënten'});
 try{controleerLog('workout_logs',{sets:[set(),set({weight_kg:100000})]});assert.fail('moest weigeren');}
 catch(fout){assert.equal(fout.code,'VALIDATION');assert.equal(fout.veld,'kg');assert.equal(fout.message,'Set 2, gewicht: gebruik een getal tussen 0 en 1500.');}
});
test('regels: algemene grenzen gelden ook voor onbekende velden',()=>{
 weigert('daily_logs',{vrij:'x'.repeat(5001)});
 weigert('daily_logs',{vrij:Number.POSITIVE_INFINITY});
 weigert('daily_logs',{vrij:1e10});
 weigert('daily_logs',{a:{b:{c:{d:{e:{f:{g:1}}}}}}});
 weigert('daily_logs',{lijst:Array.from({length:301},(_,i)=>i)});
 weigert('daily_logs',Object.fromEntries(Array.from({length:201},(_,i)=>[`k${i}`,1])));
 weigert('workout_logs',{sets:[],ballast:Array.from({length:20},()=>'x'.repeat(4000))});
 weigert('targets',{target_kcal:2000});
 for(const geen of [null,[],'tekst',new Date()])weigert('daily_logs',geen);
 assert.deepEqual([...LOG_TABELLEN].sort(),['body_metrics','daily_logs','nutrition_logs','workout_logs']);
});

// --- de serverfunctie -------------------------------------------------------------------------------
// Een nagebootste databank: onthoudt elke aanroep en geeft de antwoorden in volgorde terug.
function nepDatabank({rol='client',gebruiker=ik,antwoorden=[]}={}){
 const aanroepen=[];
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:gebruiker}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const aanroep={naam,stappen:[]};aanroepen.push(aanroep);
   const q={then(ok,fout){const antwoord=naam==='profiles'?{data:rol?{id:gebruiker,role:rol}:null,error:null}:(antwoorden.shift()??{data:null,error:null});return Promise.resolve(antwoord).then(ok,fout);}};
   for(const m of ['select','eq','insert','upsert','update','delete','single','maybeSingle'])q[m]=(...args)=>{aanroep.stappen.push([m,...args]);return q;};
   return q;
  },
 };
 return {aanroepen,userClientForToken:()=>client};
}
async function vraag(handler,pad,body,{token='goed',methode='POST',ruw=null}={}){
 const tekst=ruw??JSON.stringify(body??{});
 const req=Readable.from([Buffer.from(tekst)]);
 Object.assign(req,{method:methode,url:pad,headers:{'content-length':String(Buffer.byteLength(tekst)),...(token?{authorization:`Bearer ${token}`}:{})}});
 return new Promise(klaar=>{const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(status){this.status=status;},end(inhoud){klaar({status:this.status,body:JSON.parse(inhoud),kop:this.kop});}};handler(req,res);});
}
const schrijf=(aanroepen,naam)=>aanroepen.filter(a=>a.naam===naam);

test('server: een daglog en een meting overschrijven de rij van die dag, met de gebruiker uit de sessie',async()=>{
 for(const tabel of ['daily_logs','body_metrics']){
  const data=tabel==='daily_logs'?{gewicht:'76,5'}:{weight:76.5};
  // Een daglog leest eerst wat er al staat, om het merkteken van het toestel te behouden (log-gezondheid.test.mjs).
  const db=nepDatabank({antwoorden:[...(tabel==='daily_logs'?[{data:null,error:null}]:[]),{data:{id:7,user_id:ik,log_date:'2026-12-10',data},error:null}]});
  const res=await vraag(createLogHandler(db),'/api/v2/log/save',{table:tabel,row:{user_id:ik,log_date:'2026-12-10',data,updated_at:'x'}});
  assert.equal(res.status,200);assert.equal(res.body.data.id,7);
  assert.equal(schrijf(db.aanroepen,tabel).length,tabel==='daily_logs'?2:1);
  const aanroep=schrijf(db.aanroepen,tabel).at(-1);
  assert.deepEqual(aanroep.stappen[0],['upsert',{user_id:ik,log_date:'2026-12-10',data},{onConflict:'user_id,log_date'}]);
  assert.equal(db.aanroepen.some(a=>a.naam==='profiles'),false,'voor zichzelf schrijven vraagt geen rol op');
 }
});
test('server: voeding en workout krijgen een aanvraag-id; een herhaling geeft dezelfde rij terug',async()=>{
 const data={sets:[set()]};
 const db=nepDatabank({antwoorden:[{data:null,error:null},{data:{id:9,request_id:aanvraag,data},error:null}]});
 const res=await vraag(createLogHandler(db),'/api/v2/log/save',{table:'workout_logs',row:{log_date:'2026-12-10',request_id:aanvraag,data}});
 assert.equal(res.status,200);assert.equal(res.body.data.id,9);
 const [eerst,lees]=schrijf(db.aanroepen,'workout_logs');
 assert.deepEqual(eerst.stappen[0],['upsert',{user_id:ik,log_date:'2026-12-10',data,request_id:aanvraag},{onConflict:'user_id,request_id',ignoreDuplicates:true}]);
 assert.deepEqual(lees.stappen.filter(s=>s[0]==='eq'),[['eq','user_id',ik],['eq','request_id',aanvraag]]);
 const zonder=nepDatabank();
 assert.equal((await vraag(createLogHandler(zonder),'/api/v2/log/save',{table:'nutrition_logs',row:{log_date:'2026-12-10',data:{items:[item()]}}})).status,400);
 assert.equal(schrijf(zonder.aanroepen,'nutrition_logs').length,0);
});
test('server: een bestaande rij bijwerken gaat op id en op de eigenaar',async()=>{
 const data={items:[item()]};
 const db=nepDatabank({antwoorden:[{data:{id:12,data},error:null}]});
 const res=await vraag(createLogHandler(db),'/api/v2/log/save',{table:'nutrition_logs',row:{id:12,log_date:'2026-12-10',data}});
 assert.equal(res.status,200);
 const [aanroep]=schrijf(db.aanroepen,'nutrition_logs');
 assert.deepEqual(aanroep.stappen.slice(0,3),[['update',{user_id:ik,log_date:'2026-12-10',data}],['eq','id',12],['eq','user_id',ik]]);
 for(const id of [0,-1,'1 or 1=1',1.5,{}])assert.equal((await vraag(createLogHandler(nepDatabank()),'/api/v2/log/save',{table:'nutrition_logs',row:{id,log_date:'2026-12-10',data}})).status,400);
});
test('server: onzin wordt geweigerd voor er iets geschreven wordt, met de melding en het veld',async()=>{
 const db=nepDatabank();
 const res=await vraag(createLogHandler(db),'/api/v2/log/save',{table:'workout_logs',row:{log_date:'2026-12-10',request_id:aanvraag,data:{sets:[set({weight_kg:100000})]}}});
 assert.equal(res.status,400);
 assert.deepEqual(res.body,{ok:false,error:{code:'VALIDATION',message:'Set 1, gewicht: gebruik een getal tussen 0 en 1500.',veld:'kg'}});
 assert.equal(schrijf(db.aanroepen,'workout_logs').length,0);
 for(const [body,status] of [[{table:'targets',row:{log_date:'2026-12-10',data:{}}},400],[{table:'daily_logs',row:{log_date:'2026-02-30',data:{}}},400],[{table:'daily_logs',row:{log_date:'2026-12-10',data:[]}},400],[{table:'daily_logs'},400],[{table:'body_metrics',row:{log_date:'2999-01-01',data:{weight:80}}},400]]){
  const leeg=nepDatabank();assert.equal((await vraag(createLogHandler(leeg),'/api/v2/log/save',body)).status,status);assert.equal(leeg.aanroepen.filter(a=>a.naam!=='profiles').length,0);
 }
});
test('server: zonder geldige aanmelding, met een verkeerde methode of actie komt er niets door',async()=>{
 const db=nepDatabank(),h=createLogHandler(db),body={table:'daily_logs',row:{log_date:'2026-12-10',data:{}}};
 assert.equal((await vraag(h,'/api/v2/log/save',body,{token:null})).status,401);
 assert.equal((await vraag(h,'/api/v2/log/save',body,{token:'fout'})).status,401);
 const get=await vraag(h,'/api/v2/log/save',body,{methode:'GET'});assert.equal(get.status,405);assert.equal(get.kop.Allow,'POST');
 const onbekend=await vraag(h,'/api/v2/log/iets',body);assert.equal(onbekend.status,404);assert.equal(onbekend.body.error.code,'NOT_FOUND');
 assert.equal((await vraag(h,'/api/v2/log/save',null,{ruw:'geen json'})).status,400);
 assert.equal((await vraag(h,'/api/v2/log/save',null,{ruw:JSON.stringify({table:'daily_logs',row:{log_date:'2026-12-10',data:{vrij:'x'.repeat(120000)}}})})).status,413);
 assert.equal(db.aanroepen.length,0);
});
test('server: voor een ander schrijven mag alleen een coach; de databank beslist of het zijn klant is',async()=>{
 const body={table:'workout_logs',row:{user_id:klant,log_date:'2026-12-10',request_id:aanvraag,data:{sets:[set()],logged_by:'coach'}}};
 const alsKlant=nepDatabank({rol:'client'});
 const geweigerd=await vraag(createLogHandler(alsKlant),'/api/v2/log/save',body);
 assert.equal(geweigerd.status,403);assert.equal(schrijf(alsKlant.aanroepen,'workout_logs').length,0);
 const alsCoach=nepDatabank({rol:'coach',antwoorden:[{data:null,error:null},{data:{id:3,user_id:klant},error:null}]});
 assert.equal((await vraag(createLogHandler(alsCoach),'/api/v2/log/save',body)).status,200);
 assert.equal(schrijf(alsCoach.aanroepen,'workout_logs')[0].stappen[0][1].user_id,klant);
 // Niet zijn klant: de databank weigert (42501) en de server geeft dat door als 403.
 const vreemd=nepDatabank({rol:'coach',antwoorden:[{data:null,error:{code:'42501'}}]});
 const res=await vraag(createLogHandler(vreemd),'/api/v2/log/save',body);
 assert.equal(res.status,403);assert.equal(res.body.error.code,'42501');
 assert.equal((await vraag(createLogHandler(nepDatabank({rol:'coach'})),'/api/v2/log/save',{...body,row:{...body.row,user_id:'geen-uuid'}})).status,400);
});
test('server: verwijderen kan alleen bij voeding en moet bevestigd zijn',async()=>{
 const db=nepDatabank({antwoorden:[{data:[{id:5}],error:null}]});
 const res=await vraag(createLogHandler(db),'/api/v2/log/delete',{table:'nutrition_logs',id:5});
 assert.equal(res.status,200);assert.deepEqual(res.body.data,{id:5});
 assert.deepEqual(schrijf(db.aanroepen,'nutrition_logs')[0].stappen.slice(0,3),[['delete'],['eq','id',5],['eq','user_id',ik]]);
 assert.equal((await vraag(createLogHandler(nepDatabank()),'/api/v2/log/delete',{table:'workout_logs',id:5})).status,403);
 assert.equal((await vraag(createLogHandler(nepDatabank({antwoorden:[{data:[],error:null}]})),'/api/v2/log/delete',{table:'nutrition_logs',id:5})).status,409);
});
test('server: een rem per gebruiker',async()=>{
 // Elke bewaring van een daglog is een leesstap en een schrijfstap: vier antwoorden voor twee bewaringen.
 const db=nepDatabank({antwoorden:Array.from({length:4},()=>({data:{id:1},error:null}))});
 const h=createLogHandler({...db,limiet:{perGebruiker:2},now:()=>1765360800000});
 const body={table:'daily_logs',row:{log_date:'2026-12-10',data:{}}};
 assert.deepEqual([(await vraag(h,'/api/v2/log/save',body)).status,(await vraag(h,'/api/v2/log/save',body)).status,(await vraag(h,'/api/v2/log/save',body)).status],[200,200,429]);
});

// --- de browserkant ---------------------------------------------------------------------------------
const antwoord=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>{if(body===undefined)throw new Error('geen json');return body;}});
test('browser: de aanvraag draagt het token en de rij; fouten van de server komen door met hun code',async()=>{
 const verstuurd=[];
 const api=createLogApi({haalToken:async()=>'tok',fetchImpl:async(adres,opties)=>{verstuurd.push([adres,opties]);return antwoord(200,{ok:true,data:{id:4}});}});
 assert.deepEqual(await api.save('daily_logs',{user_id:ik,log_date:'2026-12-10',data:{}}),{id:4});
 assert.deepEqual(await api.remove('nutrition_logs',5,ik),{id:4});
 assert.equal(verstuurd[0][0],'/api/v2/log/save');assert.equal(verstuurd[0][1].headers.Authorization,'Bearer tok');assert.equal(verstuurd[0][1].credentials,'omit');
 assert.deepEqual(JSON.parse(verstuurd[0][1].body),{table:'daily_logs',row:{user_id:ik,log_date:'2026-12-10',data:{}}});
 assert.deepEqual(JSON.parse(verstuurd[1][1].body),{table:'nutrition_logs',id:5,user_id:ik});
 const fout=createLogApi({haalToken:async()=>'tok',fetchImpl:async()=>antwoord(400,{ok:false,error:{code:'VALIDATION',message:'Set 1, gewicht: gebruik een getal tussen 0 en 1500.',veld:'kg'}})});
 await assert.rejects(()=>fout.save('workout_logs',{}),error=>error.name==='AppError'&&error.code==='VALIDATION'&&error.field==='kg'&&error.message.startsWith('Set 1'));
});
test('browser: geen verbinding, geen token of een onleesbaar antwoord is een verbindingsfout; een ontbrekende route heeft een eigen code',async()=>{
 const geval=async(opties)=>{try{await createLogApi({haalToken:async()=>'tok',...opties}).save('daily_logs',{});return 'gelukt';}catch(error){return error.code;}};
 assert.equal(await geval({fetchImpl:async()=>{throw new TypeError('Failed to fetch');}}),'SERVICE_ERROR');
 assert.equal(await geval({haalToken:async()=>null,fetchImpl:async()=>assert.fail('mag niet vertrekken')}),'SERVICE_ERROR');
 assert.equal(await geval({haalToken:async()=>{throw new Error('opslag');},fetchImpl:async()=>assert.fail('mag niet vertrekken')}),'SERVICE_ERROR');
 assert.equal(await geval({fetchImpl:async()=>antwoord(500,undefined)}),'SERVICE_ERROR');
 assert.equal(await geval({fetchImpl:async()=>antwoord(200,{ok:true})}),'SERVICE_ERROR');
 assert.equal(await geval({fetchImpl:async()=>antwoord(404,undefined)}),'ROUTE_ONTBREEKT');
 assert.equal(await geval({fetchImpl:async()=>antwoord(503,{ok:false,error:{code:'LOG_UIT',message:'x'}})}),'ROUTE_ONTBREEKT');
 assert.equal(await geval({fetchImpl:async()=>antwoord(404,{ok:false,error:{code:'PGRST116',message:'De registratie ontbreekt of je hebt geen toegang.'}})}),'PGRST116');
 assert.equal(await geval({fetchImpl:async()=>antwoord(401,{ok:false,error:{code:'AUTH_REQUIRED',message:'Log opnieuw in.'}})}),'AUTH_REQUIRED');
});

// --- de datalaag --------------------------------------------------------------------------------------
function datalaag({logApi,rol='client',antwoorden=[]}={}){
 const aanroepen=[];
 const client={from(naam){const aanroep={naam,stappen:[]};aanroepen.push(aanroep);const q={then(ok,fout){return Promise.resolve(antwoorden.shift()??{data:[],error:null}).then(ok,fout);}};for(const m of ['select','eq','insert','upsert','update','delete','single'])q[m]=(...args)=>{aanroep.stappen.push([m,...args]);return q;};return q;}};
 return {aanroepen,services:createServices({client,getSession:async()=>({user:{id:ik},role:rol}),logApi})};
}
test('datalaag: de vier logsoorten gaan via de server en raken de databank niet rechtstreeks',async()=>{
 const gestuurd=[];
 const logApi={save:async(tabel,rij)=>{gestuurd.push(['save',tabel,rij]);return {id:1,...rij};},remove:async(tabel,id,userId)=>{gestuurd.push(['remove',tabel,id,userId]);return {id};}};
 const {services,aanroepen}=datalaag({logApi});
 await services.saveRecord('daily_logs',{user_id:ik,log_date:'2026-12-10',data:{gewicht:'76,5'},updated_at:'x'});
 await services.saveRecord('body_metrics',{log_date:'2026-12-10',data:{weight:76.5}});
 await services.saveRecord('workout_logs',{log_date:'2026-12-10',request_id:aanvraag,data:{sets:[set()]}});
 await services.saveRecord('nutrition_logs',{id:12,log_date:'2026-12-10',data:{items:[item()]}});
 await services.deleteRecord('nutrition_logs',12);
 assert.equal(aanroepen.length,0);
 assert.deepEqual(gestuurd[0],['save','daily_logs',{user_id:ik,data:{gewicht:'76,5'},log_date:'2026-12-10'}]);
 assert.deepEqual(gestuurd[2],['save','workout_logs',{user_id:ik,data:{sets:[set()]},log_date:'2026-12-10',request_id:aanvraag}]);
 assert.deepEqual(gestuurd[3],['save','nutrition_logs',{id:12,user_id:ik,data:{items:[item()]},log_date:'2026-12-10'}]);
 assert.deepEqual(gestuurd[4],['remove','nutrition_logs',12,ik]);
});
test('datalaag: wat de browser vooraf al weigerde, vertrekt niet; andere tabellen blijven rechtstreeks',async()=>{
 const logApi={save:async()=>assert.fail('mag niet vertrekken'),remove:async()=>assert.fail('mag niet vertrekken')};
 const {services}=datalaag({logApi});
 await assert.rejects(()=>services.saveRecord('daily_logs',{log_date:'2026-02-30',data:{}}),{code:'VALIDATION'});
 await assert.rejects(()=>services.saveRecord('workout_logs',{log_date:'2026-12-10',data:{sets:[]}}),{code:'VALIDATION'});
 await assert.rejects(()=>services.saveRecord('daily_logs',{user_id:klant,log_date:'2026-12-10',data:{}}),{code:'FORBIDDEN'});
 await assert.rejects(()=>services.deleteRecord('workout_logs',1),{code:'FORBIDDEN'});
 const andere=datalaag({logApi,antwoorden:[{data:{id:2},error:null}]});
 await andere.services.saveRecord('consents',{data:{soort:'ai'}});
 assert.equal(andere.aanroepen[0].naam,'consents');
});
test('datalaag: een fout van de server komt door; alleen een ontbrekende route valt terug op de vroegere schrijfweg',async()=>{
 const metFout=code=>({save:async()=>{throw Object.assign(new Error('x'),{code});},remove:async()=>{throw Object.assign(new Error('x'),{code});}});
 const geweigerd=datalaag({logApi:{save:async()=>{const {AppError}=await import('../assets/services/core.js');throw new AppError('Set 1, gewicht: gebruik een getal tussen 0 en 1500.','VALIDATION');}}});
 await assert.rejects(()=>geweigerd.services.saveRecord('workout_logs',{log_date:'2026-12-10',request_id:aanvraag,data:{sets:[set({weight_kg:100000})]}}),{code:'VALIDATION',message:'Set 1, gewicht: gebruik een getal tussen 0 en 1500.'});
 assert.equal(geweigerd.aanroepen.length,0,'geen stille omweg langs de databank');
 const terugval=datalaag({logApi:metFout('ROUTE_ONTBREEKT'),antwoorden:[{data:{id:8},error:null},{data:[{id:5}],error:null}]});
 assert.equal((await terugval.services.saveRecord('daily_logs',{log_date:'2026-12-10',data:{}})).id,8);
 assert.equal((await terugval.services.deleteRecord('nutrition_logs',5)).id,5);
 assert.deepEqual(terugval.aanroepen.map(a=>a.naam),['daily_logs','nutrition_logs']);
});
test('datalaag: de wachtrij zonder verbinding loopt via dezelfde weg en houdt de registratie vast tot ze bevestigd is',async()=>{
 const {AppError}=await import('../assets/services/core.js');
 let verbinding=false;const gestuurd=[];
 const logApi={save:async(tabel,rij)=>{if(!verbinding)throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.','SERVICE_ERROR');gestuurd.push(rij);return {id:21,...rij};}};
 const {services,aanroepen}=datalaag({logApi});
 const opslag=Object.create({getItem(k){return Object.prototype.hasOwnProperty.call(this,k)?this[k]:null;},setItem(k,v){this[k]=String(v);},removeItem(k){delete this[k];}});
 const outbox=createOutbox({storage:opslag,saveRecord:services.saveRecord,randomUUID:()=>aanvraag});
 const rij={user_id:ik,log_date:'2026-12-10',data:{sets:[set()]}};
 await assert.rejects(()=>outbox.submit('workout_logs',rij,'training-1'),{code:'SERVICE_ERROR'});
 assert.equal(outbox.pending(ik).length,1);
 verbinding=true;
 const bewaard=await outbox.retry(ik,outbox.key(ik,'training-1'));
 assert.equal(bewaard.id,21);assert.equal(gestuurd[0].request_id,aanvraag);assert.equal(aanroepen.length,0);
});
