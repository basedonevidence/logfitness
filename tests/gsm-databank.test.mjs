import test from 'node:test';
import assert from 'node:assert/strict';
import {today} from '../assets/services/core.js';
import {filtersUit,kiesKolommen,maakDatabank,schoneMaaltijd,TABELLEN} from '../gsm/dienst/databank.js';
import {geheugenOpslag,indexedOpslag} from '../gsm/dienst/opslag.js';
import {TOESTEL} from '../gsm/config.js';
import {maakToestel} from './helpers/gsm-toestel.mjs';

const maaltijd=()=>({maaltijd:'lunch',items:[{name:'Havermout',grams:80,kcal:300,eiwit:10,kh:50,vet:6}]});
const schema=(extra={})=>({program_id:crypto.randomUUID(),program_name:'Testschema',status:'actief',source:'kompas',request_id:crypto.randomUUID(),workouts:[{workout_id:'a',workout_name:'Dag 1',exercises:[{exercise_id:'x',exercise_name:'Testoefening',sets:3,reps_target:'8-12'}]}],...extra});

test('wie begint, kan meten, eten, trainen en een schema bewaren, zonder één verzoek naar buiten',async t=>{
 const buiten=t.mock.method(globalThis,'fetch',async()=>{throw new Error('er ging een verzoek naar buiten');});
 const leeg=await maakToestel({voornaam:null});
 assert.equal(await leeg.sessie(),null,'zonder begin is er geen sessie');
 const {data:d,logApi,wie,sessie,client}=await maakToestel(),dag=today();
 const s=await sessie();assert.equal(s.role,'client');assert.equal(s.profile.voornaam,'Testklant');

 await d.saveRecord('body_metrics',{user_id:wie.id,log_date:dag,data:{type:'tanita',weight:80.5}});
 await d.saveRecord('body_metrics',{user_id:wie.id,log_date:dag,data:{type:'tanita',weight:80.1}});
 const metingen=await d.listAllRecords('body_metrics',{userId:wie.id});
 assert.equal(metingen.length,1,'één meting per dag');assert.equal(metingen[0].data.weight,80.1);

 const eten={user_id:wie.id,log_date:dag,request_id:crypto.randomUUID(),data:maaltijd()};
 const eerste=await d.saveRecord('nutrition_logs',eten),weer=await d.saveRecord('nutrition_logs',eten);
 assert.equal(eerste.id,weer.id,'dezelfde aanvraag twee keer geeft één rij');
 assert.equal((await logApi.lees('voeding-dag',{datum:dag})).rijen.length,1);
 assert.equal((await client.from('personal_meals').select('id,data').eq('user_id',wie.id)).data.length,1,'de maaltijd staat bij Mijn maaltijden');

 const nieuw=schema(),bewaard=await d.saveKompasProgram(nieuw),dubbel=await d.saveKompasProgram(nieuw);
 assert.equal(bewaard.id,dubbel.id);assert.equal(bewaard.data.authored_by,'client');
 await d.saveKompasTargets({target_kcal:2200,target_eiwit_g:160});
 assert.equal((await d.getTargets(wie.id)).data.target_kcal,2200);
 await d.saveRecord('workout_logs',{user_id:wie.id,log_date:dag,request_id:crypto.randomUUID(),data:{program_id:nieuw.program_id,workout_id:'a',workout_name:'Dag 1',sets:[{exercise_id:'x',exercise_name:'Testoefening',set_num:1,reps:10,weight_kg:40}]}});
 assert.ok(await logApi.lees('training-stand',{vandaag:dag}));
 assert.equal((await d.getKompasAccess(wie.id)).enabled,true,'op je eigen toestel mag je altijd een schema maken');

 assert.equal((await d.deleteRecord('nutrition_logs',eerste.id,{userId:wie.id})).id,eerste.id);
 assert.equal((await d.listAllRecords('nutrition_logs',{userId:wie.id})).length,0);
 await assert.rejects(d.saveRecord('nutrition_logs',{user_id:wie.id,log_date:'2026-13-40',request_id:crypto.randomUUID(),data:maaltijd()}),'de controles van de server gelden ook hier');
 assert.equal(buiten.mock.callCount(),0);
});

test('voorkeuren en kenmerken blijven bij de gebruiker van het toestel',async()=>{
 const {client,wie}=await maakToestel();
 await client.auth.updateUser({data:{taal:'en'}});
 const {data:{user}}=await client.auth.getUser();assert.equal(user.user_metadata.taal,'en');assert.equal(user.user_metadata.voornaam,'Testklant');
 assert.equal((await client.from('klant_kenmerken').select('geslacht').eq('user_id',wie.id).maybeSingle()).data,null);
 const rij={user_id:wie.id,geslacht:'vrouw',geboortejaar:1995,beroep:'Testberoep'};
 await client.from('klant_kenmerken').upsert(rij,{onConflict:'user_id'});
 const {data}=await client.from('klant_kenmerken').upsert({...rij,beroep:null},{onConflict:'user_id'}).select('geboortejaar,beroep').single();
 assert.deepEqual(data,{geboortejaar:1995,beroep:null});
});

test('schrijven kan enkel voor jezelf en enkel waar de app dat ook mag',async()=>{
 const {client,wie}=await maakToestel(),dag=today();
 assert.equal((await client.from('daily_logs').insert({user_id:crypto.randomUUID(),log_date:dag,data:{}})).error.code,'42501');
 assert.equal((await client.from('daily_logs').insert({user_id:wie.id,log_date:dag,data:'tekst'})).error.code,'23514');
 assert.equal((await client.from('nutrition_logs').insert({user_id:wie.id,log_date:dag,data:maaltijd()})).error.code,'23502','zonder nummer van de aanvraag');
 for(const naam of Object.keys(TABELLEN).filter(naam=>TABELLEN[naam].alleenLezen))assert.equal((await client.from(naam).insert({user_id:wie.id,data:{}})).error.code,'42501',naam);
 for(const naam of Object.keys(TABELLEN).filter(naam=>!TABELLEN[naam].wissen))assert.equal((await client.from(naam).delete().eq('user_id',wie.id)).error.code,'42501',naam);
 assert.equal((await client.from('programs').insert({user_id:wie.id,data:{...schema(),source:'coach'}})).error.message,'KOMPAS_SOURCE_REQUIRED');
 assert.equal((await client.from('programs').insert({user_id:wie.id,data:{...schema(),status:'iets'}})).error.message,'VALIDATION');
});

test('wat de databank niet kent, geeft een duidelijke fout en nooit een verkeerd antwoord',async()=>{
 const {client,databank}=await maakToestel();
 assert.equal((await client.from('bestaat_niet').select('*')).error.code,'PGRST205');
 assert.equal((await client.rpc('bestaat_niet')).error.code,'PGRST202');
 for(const naam of ['constructor','iets']){assert.equal((await client.from(naam).select('*')).error.code,'PGRST205');assert.equal((await client.rpc(naam)).error.code,'PGRST202');}
 assert.equal((await client.from('daily_logs').select('*').like('data','x')).error.code,'PGRST100');
 assert.equal((await client.from('daily_logs').select('*').single()).error.code,'PGRST116');
 await assert.rejects(databank.tabel({methode:'PUT',naam:'daily_logs',vraag:new URLSearchParams(),body:{}}),{status:405});
 const leeg=maakDatabank({opslag:geheugenOpslag()});
 await assert.rejects(leeg.tabel({methode:'POST',naam:'daily_logs',vraag:new URLSearchParams(),body:{data:{}}}),{status:401});
});

test('filteren, sorteren en bladeren zoals Supabase het doet',async()=>{
 const {client,wie}=await maakToestel();
 const dagen=['2026-12-01','2026-12-02','2026-12-03','2026-12-04'],energie=['laag',null,'goed','goed'];
 for(const [i,log_date] of dagen.entries())await client.from('daily_logs').insert({user_id:wie.id,log_date,data:{energie:energie[i],slaap:{uren:6+i}}});
 const datums=async vraag=>{const {data,error}=await vraag;assert.equal(error,null);return data.map(rij=>rij.log_date.slice(-1)).join('');};
 const tabel=()=>client.from('daily_logs').select('log_date');
 assert.equal(await datums(tabel().order('log_date',{ascending:false})),'4321');
 assert.equal(await datums(tabel().gte('log_date',dagen[1]).lt('log_date',dagen[3]).order('log_date')),'23');
 assert.equal(await datums(tabel().order('log_date').range(1,2)),'23');
 assert.equal(await datums(tabel().in('log_date',[dagen[0],dagen[3]]).order('log_date')),'14');
 assert.equal(await datums(tabel().eq('data->>energie','goed').order('log_date')),'34');
 assert.equal(await datums(tabel().is('data->>energie',null)),'2');
 // Zoals Postgres: leeg voldoet ook niet aan "niet gelijk aan", en staat achteraan bij oplopend.
 assert.equal(await datums(tabel().neq('data->>energie','goed')),'1');
 assert.equal(await datums(tabel().not('data->>energie','eq','goed')),'1');
 assert.equal(await datums(tabel().not('data->>energie','is',null).order('log_date')),'134');
 assert.equal(await datums(tabel().order('data->>energie').order('log_date')),'3412');
 const {data}=await client.from('daily_logs').select('dag:log_date,data->slaap->uren').eq('log_date',dagen[2]).single();
 assert.deepEqual(data,{dag:dagen[2],uren:8});
 assert.deepEqual(kiesKolommen({__sleutel:'x',id:1,data:{a:{b:2}}},'id,data->a->>b'),{id:1,b:'2'});
 assert.equal(filtersUit(new URLSearchParams('select=*&order=id&limit=1&offset=2')).length,0);
});

test('een maaltijd onthouden: dezelfde maaltijd één keer, een rare maaltijd niet',async()=>{
 const {client,wie}=await maakToestel(),log=data=>client.from('nutrition_logs').insert({user_id:wie.id,log_date:today(),request_id:crypto.randomUUID(),data});
 await log(maaltijd());await log(maaltijd());await log({...maaltijd(),items:[{name:'Rijst',grams:100,kcal:130}]});
 await log({...maaltijd(),items:[{name:'Niet onthouden',kcal:1}],remember:false});
 assert.deepEqual((await client.from('personal_meals').select('data').order('created_at')).data.map(rij=>rij.data.name).sort(),['Havermout','Rijst']);
 assert.equal(schoneMaaltijd({items:[]}),null);assert.equal(schoneMaaltijd({items:[{name:'  '}]}),null);assert.equal(schoneMaaltijd({items:Array(31).fill({name:'x'})}),null);
 assert.equal(schoneMaaltijd({items:[{name:'x',kcal:'100'}]}).items[0].kcal,null,'enkel echte getallen');
 assert.equal((await client.rpc('save_personal_meal',{p_data:{items:[]}})).error.message,'Invalid meal items');
});

test('een back-up maken, alles wissen en terugzetten',async()=>{
 const {client,databank,post,wie}=await maakToestel();
 await client.from('body_metrics').insert({user_id:wie.id,log_date:'2026-12-01',data:{weight:81.2}});
 const kopie=JSON.parse(JSON.stringify((await post('/api/v2/account/export')).data));
 assert.equal(kopie.soort,'logfit-toestel');
 assert.deepEqual(await post('/api/v2/account/verwijder',{bevestig:'VERWIJDER'}),{status:200,ok:true,data:{verwijderd:true}});
 assert.equal(await databank.gebruiker(),null);
 const {profiles,...zonderProfiel}=kopie.tabellen,metRij=rij=>({...kopie,tabellen:{...kopie.tabellen,daily_logs:[rij]}});assert.equal(profiles[0].id,wie.id);
 for(const kapot of [null,{},{soort:'iets'},{...kopie,versie:2},{...kopie,meta:{}},{...kopie,tabellen:{}},{...kopie,tabellen:zonderProfiel},{...kopie,tabellen:{...kopie.tabellen,onbekend:[]}},metRij('x'),metRij({data:{}}),metRij({__sleutel:null}),metRij({__sleutel:''}),metRij({__sleutel:{}})])
  await assert.rejects(databank.terugzetten(kapot),{code:'BACKUP'},JSON.stringify(kapot)?.slice(0,80));
 assert.equal(await databank.gebruiker(),null,'een kapotte back-up verandert niets');
 assert.equal((await databank.terugzetten(kopie)).id,wie.id);
 const {data}=await client.from('body_metrics').select('data');assert.equal(data[0].data.weight,81.2);
 // De teller loopt verder, zodat een nieuwe rij nooit een oude overschrijft.
 await client.from('body_metrics').insert({user_id:wie.id,log_date:'2026-12-02',data:{weight:80}});
 assert.equal((await client.from('body_metrics').select('id')).data.length,2);
});

test('een link of formulier op een andere site kan niets lezen, wissen, vervangen of toevoegen',async()=>{
 const {client,databank,server,post,wie}=await maakToestel();
 await client.from('body_metrics').insert({user_id:wie.id,log_date:'2026-12-01',data:{weight:81.2}});
 const kopie=JSON.parse(JSON.stringify((await post('/api/v2/account/export')).data));
 // Zo komt een bezoek van buitenaf bij de service worker aan: de browser geeft er `mode: 'navigate'` bij.
 const bezoek=(pad,body)=>server.antwoord({url:`https://jij.github.io${pad}`,mode:'navigate',method:body?'POST':'GET',headers:new Headers({'content-type':'text/plain'}),text:async()=>JSON.stringify(body),blob:async()=>new Blob(['x'])});
 for(const [pad,body] of [['/api/v2/account/verwijder'],['/api/v2/account/verwijder',{bevestig:'VERWIJDER'}],['/api/v2/account/export'],['/toestel/sessie'],['/toestel/terugzetten',{...kopie,meta:{gebruiker:{id:'iemand-anders'}}}],['/toestel/rest/v1/body_metrics',{user_id:wie.id,log_date:'2026-12-02',data:{weight:1}}]]){
  const antwoord=await bezoek(pad,body);assert.equal(antwoord.status,404,pad);assert.deepEqual(Object.keys(await antwoord.json()),['message'],pad);
 }
 assert.deepEqual(JSON.parse(JSON.stringify((await post('/api/v2/account/export')).data.tabellen)),kopie.tabellen);assert.equal((await databank.gebruiker()).id,wie.id);
});

test('wissen vraagt het woord, en terugzetten kan enkel op een leeg toestel',async()=>{
 const {databank,server,post,wie}=await maakToestel(),kopie=JSON.parse(JSON.stringify((await post('/api/v2/account/export')).data));
 for(const body of [undefined,{bevestig:'ja'}])assert.equal((await post('/api/v2/account/verwijder',body)).error.code,'ACCOUNT_BEVESTIG');
 assert.equal((await server.fetch('https://toestel.invalid/api/v2/account/verwijder?bevestig=VERWIJDER')).status,400,'niet met een gewone GET');
 const ander={...kopie,meta:{gebruiker:{id:'iemand-anders'}},tabellen:{profiles:[{id:'iemand-anders',__sleutel:'iemand-anders'}]}};
 await assert.rejects(databank.terugzetten(ander),{code:'NIET_LEEG'});
 assert.equal((await databank.gebruiker()).id,wie.id);
});

test('de AI kan niet ongemerkt veel kosten: elke aanvraag telt één keer en er is een grens per dag',async()=>{
 let nu=new Date('2026-12-26T10:00:00Z');
 const {client}=await maakToestel({nu:()=>nu});
 const claim=async(p_request_id,p_action='kompas_program',p_fingerprint='a')=>(await client.rpc('claim_ai_request',{p_request_id,p_action,p_fingerprint})).data.state;
 assert.equal(await claim('een'),'claimed');assert.equal(await claim('een'),'pending','dezelfde aanvraag kost niet opnieuw geld');
 assert.equal(await claim('een','kompas_program','b'),'conflict');assert.equal(await claim('een','meal'),'conflict');assert.equal(await claim('twee','onbekend'),'conflict');
 nu=new Date('2026-12-26T10:02:00Z');assert.equal(await claim('een'),'failed','blijft een aanvraag hangen, dan mag ze opnieuw');
 for(const naam of ['b','c','d','e'])assert.equal(await claim(naam),'claimed');
 assert.equal(await claim('f'),'limited');assert.equal(await claim('g','meal'),'claimed','een andere soort heeft haar eigen grens');
 nu=new Date('2026-12-27T10:00:00Z');assert.equal(await claim('f'),'claimed','morgen kan het weer');

 const vraag=async p_boek=>(await client.rpc('mdktje_vraag_teller',{p_per_uur:2,p_per_dag:3,p_boek})).data;
 assert.deepEqual(await vraag(false),{state:'ok',vandaag:0,uur:0});
 await vraag(true);assert.deepEqual(await vraag(true),{state:'ok',vandaag:2,uur:2});
 assert.equal((await vraag(true)).state,'uur');
 nu=new Date('2026-12-27T11:30:00Z');assert.deepEqual(await vraag(true),{state:'ok',vandaag:3,uur:1});
 assert.equal((await vraag(true)).state,'dag');
});

test('valt een handeling halverwege om, dan verandert er niets',async()=>{
 const opslag=geheugenOpslag();
 await opslag.verander([],stand=>stand.zetMeta({gebruiker:{id:'a'}}));
 await assert.rejects(opslag.verander(['daily_logs'],stand=>{stand.zet('daily_logs','1',{id:'1'});stand.zetMeta({gebruiker:null});throw new Error('stop');}),/stop/);
 const {meta,tabellen}=await opslag.alles();
 assert.deepEqual(meta,{gebruiker:{id:'a'}});assert.deepEqual(tabellen.daily_logs??[],[]);
});

test('elk verzoek krijgt een antwoord, ook een dat hier niet bestaat',async()=>{
 const {server,post}=await maakToestel();
 const status=async(pad,opties)=>(await server.fetch(TOESTEL+pad,opties)).status;
 assert.equal(await status('/api/v2/coach/klanten'),503);assert.equal(await status('/iets'),404);assert.equal(await status('/auth/v1/iets'),404);
 assert.equal(await status('/storage/v1/object/nutrition-photos/a/b.jpg'),404);
 assert.equal(await status('/rest/v1/daily_logs',{method:'POST',body:'{kapot'}),500);
 assert.equal((await post('/begin',{voornaam:'Een ander'})).voornaam,'Testklant','een tweede begin maakt geen tweede gebruiker');
});
test('een volle telefoon of een databank die niet opengaat, krijgt een zin in gewone taal',async()=>{
 const straks=werk=>{queueMicrotask(werk);},fout=naam=>new DOMException('Internal error opening backing store',naam);
 const opent={open:()=>{const vraag={error:fout('UnknownError')};straks(()=>vraag.onerror());return vraag;}};
 for(const fabriek of [opent,{open(){throw fout('SecurityError');}}])await assert.rejects(indexedOpslag(fabriek,{}).alles(),{message:'De gegevens op dit toestel antwoorden niet.'});
 const metFout=naam=>({open:()=>{const vraag={result:{transaction:()=>{const tx={error:fout(naam),objectStore:()=>({clear(){},put(){}})};straks(()=>tx.onabort());return tx;}}};straks(()=>vraag.onsuccess());return vraag;}});
 await assert.rejects(indexedOpslag(metFout('QuotaExceededError'),{}).wisAlles(),{message:'Er is geen plaats meer op dit toestel.'});
 await assert.rejects(indexedOpslag(metFout('UnknownError'),{}).wisAlles(),{message:'Bewaren op het toestel is afgebroken.'});
});
