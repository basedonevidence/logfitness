// Het Dagboek bewaart per tik, ook zonder verbinding (22/12/2026, nummer 14): per dag één plaats in de wachtrij.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createOutbox} from '../assets/services/outbox.js';
import {AppError} from '../assets/services/core.js';
import {wisNaVerlopenSessie,isAppSleutel} from '../assets/services/opslag-wissen.js';
import {verstuurWachtende,wachtenden} from '../assets/features/client/wachtrij.js';
import {maakDagboekbewaarder,wachtSleutelVoorDagboek,wachtendePerDag,isGeweigerd} from '../assets/features/client/dagboek-wachtrij.js';

const U='11111111-1111-4111-8111-111111111111',DAG='2026-12-22';
const opslag=()=>Object.create({getItem(k){return Object.prototype.hasOwnProperty.call(this,k)?this[k]:null;},setItem(k,v){this[k]=String(v);},removeItem(k){delete this[k];}});
let teller=0;const uuid=()=>`00000000-0000-4000-8000-${String(++teller).padStart(12,'0')}`;
// Een server die per dag enkel de velden zet die hij krijgt. stand: aan, weg (geen verbinding), storing of een weigering.
function server(){
 const s={stand:'aan',dagen:{},verzoeken:[],tijdens:null,
  async saveDagboek(datum,velden){
   s.verzoeken.push([datum,{...velden}]);
   if(s.tijdens){const doe=s.tijdens;s.tijdens=null;await doe();}
   if(s.stand==='weg'||s.stand==='storing')throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.','SERVICE_ERROR');
   if(typeof s.stand==='object'){const fout=new AppError(s.stand.bericht,'VALIDATION');if(s.stand.veld in velden||!s.stand.veld){if(s.stand.veld)fout.field=s.stand.veld;throw fout;}}
   const dag=s.dagen[datum]||={};for(const [veld,waarde] of Object.entries(velden))if(waarde===null)delete dag[veld];else dag[veld]=waarde;
   return {id:1,log_date:datum,data:{...dag}};
  }};
 return s;
}
function opzet(){
 const local=opslag(),srv=server(),standen=[];
 const queue=createOutbox({storage:local,saveRecord:async()=>{throw new Error('hier niet');},saveDagboek:srv.saveDagboek,randomUUID:uuid});
 const bewaarder=maakDagboekbewaarder({queue,userId:U,geenVerbinding:async()=>srv.stand==='weg',bijStand:stand=>standen.push(stand)});
 return {local,srv,queue,bewaarder,standen};
}

test('met verbinding: één tik gaat meteen weg, en alleen dat veld',async()=>{
 const {srv,queue,bewaarder,standen,local}=opzet();srv.dagen[DAG]={slaap:'7u10'};
 const klaar=bewaarder.bewaar(DAG,{energie:'8'});
 assert.deepEqual(wachtendePerDag(queue,U),{[DAG]:{energie:'8'}},'de tik staat op het toestel nog voor de server antwoordt');
 assert.equal(await klaar,true);
 assert.deepEqual(srv.verzoeken,[[DAG,{energie:'8'}]]);assert.deepEqual(srv.dagen[DAG],{slaap:'7u10',energie:'8'});
 assert.deepEqual(Object.keys(local),[],'er blijft niets achter');
 assert.deepEqual(standen.map(s=>[s.datum,s.velden,s.soort]),[[DAG,{energie:'8'},'bewaard']]);
});

test('zonder verbinding: per dag samengevoegd tot één verzoek, en het laatste antwoord telt',async()=>{
 const {srv,queue,bewaarder,standen}=opzet();srv.stand='weg';
 assert.equal(await bewaarder.bewaar(DAG,{energie:'6'}),false);
 await bewaarder.bewaar(DAG,{gewicht:'81.3'});await bewaarder.bewaar(DAG,{energie:'8',notities:null});
 await bewaarder.bewaar('2026-12-21',{energie:'4'});
 assert.deepEqual(bewaarder.wachtend(),{[DAG]:{energie:'8',gewicht:'81.3',notities:null},'2026-12-21':{energie:'4'}});
 assert.equal(wachtenden(queue,U).length,2,'twee dagen, twee registraties');
 assert.ok(standen.every(s=>s.soort==='toestel'));
 srv.stand='aan';srv.verzoeken.length=0;
 assert.equal(await bewaarder.verstuurAlles(),true);
 assert.deepEqual(srv.verzoeken,[[DAG,{energie:'8',gewicht:'81.3',notities:null}],['2026-12-21',{energie:'4'}]]);
 assert.deepEqual(bewaarder.wachtend(),{});
});

test('het beginscherm en Meer nemen een wachtende dag mee, zonder iets extra',async()=>{
 const {srv,queue,bewaarder}=opzet();srv.stand='weg';await bewaarder.bewaar(DAG,{energie:'8'});
 let uit=await verstuurWachtende(queue,U);assert.deepEqual([uit.klaar.length,uit.open.length],[0,1]);
 srv.stand='aan';uit=await verstuurWachtende(queue,U);
 assert.deepEqual([uit.klaar.length,uit.open.length],[1,0]);assert.deepEqual(srv.dagen[DAG],{energie:'8'});
 assert.equal(uit.klaar[0].table,'daily_logs');assert.deepEqual(queue.pending(U),[]);
});

test('wat je tikt terwijl er iets onderweg is, gaat niet verloren',async()=>{
 const {srv,queue,bewaarder,standen}=opzet();
 // Tijdens het versturen van "Goed" komt er een gewicht bij, en verandert "Goed" in "Topfit".
 srv.tijdens=()=>{queue.voegSamen({user_id:U,log_date:DAG,data:{energie:'10',gewicht:'81.3'}},wachtSleutelVoorDagboek(DAG));};
 assert.equal(await bewaarder.bewaar(DAG,{energie:'8',stress:'3'}),true);
 assert.deepEqual(srv.verzoeken,[[DAG,{energie:'8',stress:'3'}],[DAG,{energie:'10',gewicht:'81.3'}]]);
 assert.deepEqual(srv.dagen[DAG],{energie:'10',stress:'3',gewicht:'81.3'});assert.deepEqual(bewaarder.wachtend(),{});
 assert.deepEqual(standen.map(s=>s.soort),['bewaard','bewaard']);
 // Twee keer na elkaar bewaren loopt in dezelfde beurt.
 srv.verzoeken.length=0;await Promise.all([bewaarder.bewaar(DAG,{water:'1.5'}),bewaarder.bewaar(DAG,{honger:'Nee'})]);
 assert.deepEqual(srv.dagen[DAG].water+srv.dagen[DAG].honger,'1.5Nee');assert.deepEqual(bewaarder.wachtend(),{});
});

test('de server weigert een antwoord: dat ene gaat eruit met zijn uitleg, de rest wordt bewaard',async()=>{
 const {srv,bewaarder,standen}=opzet();srv.stand={veld:'gewicht',bericht:'Typ je gewicht in kg, bijvoorbeeld 81,3.'};
 assert.equal(await bewaarder.bewaar(DAG,{energie:'8',gewicht:'999'}),true);
 assert.deepEqual(standen.map(s=>[s.soort,s.velden,s.bericht]),[['geweigerd',{gewicht:'999'},'Typ je gewicht in kg, bijvoorbeeld 81,3.'],['bewaard',{energie:'8'},undefined]]);
 assert.deepEqual(srv.dagen[DAG],{energie:'8'});assert.deepEqual(bewaarder.wachtend(),{});
 // Zegt de server niet welk veld, dan gaat alles van die beurt eruit: anders zou de dag voor altijd wachten.
 srv.stand={bericht:'Ongeldige registratie.'};standen.length=0;assert.equal(await bewaarder.bewaar(DAG,{water:'1',stress:'2'}),true);
 assert.deepEqual(standen.map(s=>s.soort),['geweigerd']);assert.deepEqual(bewaarder.wachtend(),{});
 assert.deepEqual([isGeweigerd({code:'VALIDATION'}),isGeweigerd({code:'SERVICE_ERROR'}),isGeweigerd({code:'AUTH_REQUIRED'}),isGeweigerd(null)],[true,false,false,false]);
});

test('een storing op de server is geen weigering: het antwoord blijft wachten',async()=>{
 const {srv,bewaarder,standen}=opzet();srv.stand='storing';
 assert.equal(await bewaarder.bewaar(DAG,{energie:'8'}),false);
 assert.deepEqual(standen.map(s=>s.soort),['wacht']);assert.deepEqual(bewaarder.wachtend(),{[DAG]:{energie:'8'}});
});

test('de wachtrij zelf: een hele rij van het dagboek mag er niet in, en een beschadigde plaats houdt niets tegen',async()=>{
 const {local,queue,srv,bewaarder}=opzet();
 await assert.rejects(()=>queue.submit('daily_logs',{user_id:U,log_date:DAG,data:{}},'x'),{code:'VALIDATION'});
 for(const fout of [{log_date:DAG,data:{}},{user_id:U,data:{}},{user_id:U,log_date:DAG},{user_id:U,log_date:DAG,data:[]}])assert.throws(()=>queue.voegSamen(fout,'x'),{code:'VALIDATION'});
 local.setItem(queue.key(U,wachtSleutelVoorDagboek(DAG)),'geen-json');
 assert.equal(await bewaarder.bewaar(DAG,{energie:'8'}),true);assert.deepEqual(srv.dagen[DAG],{energie:'8'});
 // Zonder de weg naar de server (een oude pagina) blijft alles staan.
 const los=createOutbox({storage:local,saveRecord:async()=>({id:1}),randomUUID:uuid});
 const sleutel=los.voegSamen({user_id:U,log_date:DAG,data:{energie:'4'}},wachtSleutelVoorDagboek(DAG));
 await assert.rejects(()=>los.retry(U,sleutel),{code:'WRITE_UNCONFIRMED'});assert.equal(los.pending(U).length,1);
 assert.throws(()=>queue.laatVallen('iemand-anders',sleutel,{energie:'4'}),{code:'FORBIDDEN'});
});

test('de opslag is vol of dicht: de pagina krijgt een melding die zegt wat je kunt doen',()=>{
 const dicht=Object.create({getItem(){return null;},setItem(){throw new Error('QuotaExceededError');},removeItem(){}});
 const queue=createOutbox({storage:dicht,saveRecord:async()=>({id:1}),saveDagboek:async()=>({id:1}),randomUUID:uuid});
 const bewaarder=maakDagboekbewaarder({queue,userId:U});
 assert.throws(()=>bewaarder.bewaar(DAG,{energie:'8'}),{code:'STORAGE_ERROR',message:/Maak browseropslag vrij/});
});

test('een verlopen sessie laat een wachtende dag staan, uitloggen wist ze',()=>{
 const local=opslag(),queue=createOutbox({storage:local,saveRecord:async()=>({id:1}),randomUUID:uuid});
 const sleutel=queue.voegSamen({user_id:U,log_date:DAG,data:{energie:'8'}},wachtSleutelVoorDagboek(DAG));
 assert.equal(wisNaVerlopenSessie([local]),0);assert.deepEqual(Object.keys(local),[sleutel]);
 // Uitloggen (core.js signOut) wist elke sleutel van de app: deze ook.
 assert.equal(isAppSleutel(sleutel),true);assert.ok(sleutel.startsWith('mdk2-'));
});
