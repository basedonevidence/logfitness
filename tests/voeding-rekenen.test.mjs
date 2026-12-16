import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {getal,somVan,somVanRijen,afgerond,doelenVan,dagStand,perMaaltijd,dagOverzicht,per100Van,portieVan,portieGram} from '../assets/services/voeding-rekenen.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {nutritionTargets} from '../assets/features/client/training-helpers.js';
import {kcalVan,standVanDeDag} from '../assets/features/client/today-model.js';
import {nutritionTotals} from '../assets/features/client/data-panel-model.js';

// De rekenregels van voeding (10/12/2026, API-laag fase 2): één bestand, waarmee de web-app en de server rekenen.
const item=(extra={})=>({name:'Havermout',grams:60,kcal:220,eiwit:8,kh:36,vet:4,vezels:6,...extra});
const rij=(maaltijd,items,extra={})=>({id:1,log_date:'2026-12-10',data:{datum:'2026-12-10',maaltijd,items},...extra});
const dag=[rij('ontbijt',[item()]),rij('lunch',[item({name:'Kip',kcal:330.4,eiwit:62.25,kh:0,vet:7.2,vezels:0}),item({name:'Rijst',kcal:'195,5',eiwit:'4.1',kh:43,vet:0.4,vezels:null})]),rij('avondeten',[item({name:'Noten',kcal:180,eiwit:5,kh:4,vet:16,vezels:2})]),{id:9,log_date:'2026-12-10',data:{maaltijd:'snack'}}];
const doelen={target_kcal:2000,target_eiwit_g:'150',target_kh:200,target_vet_g:70,target_vezels_g:8};

test('getal: getallen en tekst met punt of komma; al de rest is geen getal',()=>{
 assert.equal(getal('76,5'),76.5);assert.equal(getal('2.5'),2.5);assert.equal(getal(0),0);
 for(const niets of [null,undefined,'','veel',true,NaN,Infinity,{}])assert.equal(getal(niets),null);
});
test('som: telt elk item mee, ook tekst met een komma; een leeg of ontbrekend veld telt als 0',()=>{
 const som=somVanRijen(dag);
 assert.deepEqual(afgerond(som),{kcal:926,eiwit:79.4,kh:83,vet:27.6,vezels:8});
 assert.deepEqual(somVan(null),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
 assert.deepEqual(somVanRijen([{data:{items:'geen lijst'}},null]),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
});
test('doelen: alleen een getal boven 0 is een doel; oude en nieuwe veldnamen',()=>{
 assert.deepEqual(doelenVan(doelen),{kcal:2000,eiwit:150,kh:200,vet:70,vezels:8});
 assert.deepEqual(doelenVan({target_kcal:0,target_eiwit:'-5',target_kh_g:'',target_vet:'veel'}),{kcal:null,eiwit:null,kh:null,vet:null,vezels:null});
 assert.deepEqual(doelenVan(null),{kcal:null,eiwit:null,kh:null,vet:null,vezels:null});
 assert.deepEqual(doelenVan({target_eiwit_g:140,target_eiwit:120}).eiwit,140);
});
test('stand: onder het doel, erover, en zonder doel',()=>{
 const stand=dagStand(somVanRijen(dag),doelenVan(doelen));
 assert.deepEqual(stand.kcal,{gegeten:926,doel:2000,rest:1074,deel:925.9/2000,toon:'accent'});
 assert.deepEqual(stand.eiwit,{gegeten:79.4,doel:150,procent:53,toon:'accent'});
 assert.deepEqual(stand.vezels,{gegeten:8,doel:8,procent:100,toon:'groen'});
 const over=dagStand({kcal:2300.6,eiwit:150,kh:260,vet:70.1,vezels:3},doelenVan(doelen));
 assert.deepEqual(over.kcal,{gegeten:2301,doel:2000,rest:-301,deel:1,toon:'over'});
 assert.equal(over.eiwit.toon,'accent');assert.equal(over.kh.toon,'over');assert.equal(over.kh.procent,100);assert.equal(over.vet.toon,'over');assert.equal(over.vezels.toon,'accent');
 const zonder=dagStand(somVanRijen(dag),doelenVan(null));
 assert.deepEqual(zonder.kcal,{gegeten:926,doel:null,rest:null,deel:0,toon:'neutraal'});
 assert.deepEqual(zonder.vet,{gegeten:27.6,doel:null,procent:0,toon:'neutraal'});
 assert.equal(dagStand(null,null).kcal.gegeten,0);
});
test('per maaltijd: vaste volgorde, een onbekende maaltijd telt als snack, een lege maaltijd staat erbij',()=>{
 assert.deepEqual(perMaaltijd(dag),[
  {maaltijd:'ontbijt',aantal:1,totaal:{kcal:220,eiwit:8,kh:36,vet:4,vezels:6}},
  {maaltijd:'lunch',aantal:2,totaal:{kcal:526,eiwit:66.4,kh:43,vet:7.6,vezels:0}},
  {maaltijd:'diner',aantal:0,totaal:{kcal:0,eiwit:0,kh:0,vet:0,vezels:0}},
  {maaltijd:'snack',aantal:1,totaal:{kcal:180,eiwit:5,kh:4,vet:16,vezels:2}},
 ]);
});
test('porties: per 100 uit de standaardportie of van het merk zelf; gewicht tussen 1 en 2000',()=>{
 const per100=per100Van({portie:{grams:60},macros:{kcal:220,eiwit:8,kh:36,vet:4,vezels:6}});
 assert.deepEqual(portieVan(per100,90),{grams:90,kcal:330,eiwit:12,vet:6,kh:54,vezels:9});
 assert.deepEqual(portieVan(per100,60),{grams:60,kcal:220,eiwit:8,vet:4,kh:36,vezels:6});
 assert.deepEqual(per100Van({per100:{kcal:52,eiwit:0.3,kh:14,vet:0.2}}),{kcal:52,eiwit:0.3,kh:14,vet:0.2,vezels:0});
 assert.equal(per100Van({macros:{kcal:89}}).kcal,89);
 assert.equal(portieGram(0),1);assert.equal(portieGram(5000),2000);assert.equal(portieGram('12,6'),13);assert.equal(portieGram('x'),1);assert.equal(portieGram(NaN),1);
});
test('de andere plaatsen in de app geven hetzelfde getal als de regels',()=>{
 assert.deepEqual(nutritionTargets(doelen),doelenVan(doelen));
 assert.equal(kcalVan(dag),afgerond(somVanRijen(dag)).kcal);
 assert.deepEqual(nutritionTotals(dag),afgerond(somVanRijen(dag)));
 const stand=standVanDeDag({nutrition:dag,targets:{data:doelen}},'2026-12-10');
 assert.equal(stand.kcal,926);assert.equal(stand.doelKcal,2000);
 assert.equal(standVanDeDag({nutrition:dag,targets:{data:{target_kcal:'0'}}},'2026-12-10').doelKcal,null);
});

// --- de serveractie voeding-dag ---------------------------------------------------------------------
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333';
function nepDatabank({rijen=dag,doel={data:doelen},fout=null}={}){
 const aanroepen=[];
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:ik}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const aanroep={naam,stappen:[]};aanroepen.push(aanroep);
   const q={then(ok,nok){return Promise.resolve(fout?{data:null,error:fout}:{data:naam==='targets'?(doel?[doel]:[]):rijen,error:null}).then(ok,nok);}};
   for(const m of ['select','eq','lte','order','limit'])q[m]=(...args)=>{aanroep.stappen.push([m,...args]);return q;};
   return q;
  },
 };
 return {aanroepen,userClientForToken:()=>client};
}
function vraag(handler,pad,{token='goed',methode='GET'}={}){
 const req=Readable.from([]);
 Object.assign(req,{method:methode,url:pad,headers:token?{authorization:`Bearer ${token}`}:{}});
 return new Promise(klaar=>{const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(status){this.status=status;},end(inhoud){klaar({status:this.status,body:JSON.parse(inhoud),kop:this.kop});}};handler(req,res);});
}
test('server: voeding-dag geeft de dag uitgerekend terug, gelijk aan wat de web-app zelf rekent',async()=>{
 const db=nepDatabank(),handler=createLogHandler({userClientForToken:db.userClientForToken,now:()=>Date.parse('2026-12-10T12:00:00Z')});
 const antwoord=await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10');
 assert.equal(antwoord.status,200);
 const {rijen,datum,user_id,...gerekend}=antwoord.body.data;
 assert.deepEqual(gerekend,JSON.parse(JSON.stringify(dagOverzicht(dag,doelen))));
 assert.equal(datum,'2026-12-10');assert.equal(user_id,ik);assert.equal(rijen.length,dag.length);
 const [voeding,doel]=db.aanroepen;
 assert.deepEqual(voeding.stappen.filter(s=>s[0]==='eq'),[['eq','user_id',ik],['eq','log_date','2026-12-10']]);
 assert.deepEqual(doel.stappen.find(s=>s[0]==='lte'),['lte','valid_from','2026-12-10']);
});
test('server: voeding-dag voor een klant vraagt de rijen van die klant; de databank beslist wat leesbaar is',async()=>{
 const db=nepDatabank({rijen:[],doel:null}),handler=createLogHandler({userClientForToken:db.userClientForToken});
 const antwoord=await vraag(handler,`/api/v2/log/voeding-dag?datum=2026-12-09&user_id=${klant}`);
 assert.equal(antwoord.status,200);
 assert.equal(antwoord.body.data.user_id,klant);
 assert.deepEqual(antwoord.body.data.totaal,{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
 assert.equal(antwoord.body.data.doelen.kcal,null);assert.equal(antwoord.body.data.stand.kcal.toon,'neutraal');
 assert.deepEqual(db.aanroepen[0].stappen[1],['eq','user_id',klant]);
});
test('server: voeding-dag weigert zonder aanmelding, met een foute datum of klant, en met POST',async()=>{
 const db=nepDatabank(),handler=createLogHandler({userClientForToken:db.userClientForToken});
 assert.equal((await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10',{token:null})).status,401);
 assert.equal((await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10',{token:'fout'})).status,401);
 const datum=await vraag(handler,'/api/v2/log/voeding-dag?datum=gisteren');
 assert.equal(datum.status,400);assert.equal(datum.body.error.veld,'datum');
 assert.equal((await vraag(handler,'/api/v2/log/voeding-dag')).status,400);
 assert.equal((await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10&user_id=iemand')).status,400);
 const post=await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10',{methode:'POST'});
 assert.equal(post.status,405);assert.equal(post.kop.Allow,'GET');
 assert.equal(db.aanroepen.length,0);
});
test('server: een fout van de databank bij voeding-dag geeft een leesfout, geen halve dag',async()=>{
 const db=nepDatabank({fout:{code:'XX000',message:'stuk'}}),handler=createLogHandler({userClientForToken:db.userClientForToken});
 const antwoord=await vraag(handler,'/api/v2/log/voeding-dag?datum=2026-12-10');
 assert.equal(antwoord.status,502);assert.equal(antwoord.body.error.message,'Gegevens ophalen is mislukt. Probeer opnieuw.');
});
