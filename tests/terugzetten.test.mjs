import test from 'node:test';
import assert from 'node:assert/strict';
import {createOutbox} from '../assets/services/outbox.js';
import {AppError} from '../assets/services/core.js';
import {haalWeg,haalAllesWeg,naMislukt,plaatsInWachtrij,opnieuwMetItem} from '../assets/features/client/terugzetten.js';

const U='11111111-1111-4111-8111-111111111111',DAG='2026-12-22';
const opslag=()=>Object.create({getItem(k){return Object.prototype.hasOwnProperty.call(this,k)?this[k]:null;},setItem(k,v){this[k]=String(v);},removeItem(k){delete this[k];}});
const geenNet=()=>new AppError('De verbinding met de database is mislukt. Probeer opnieuw.','SERVICE_ERROR');
// Een kleine namaakserver: rijen met een nummer en een aanvraagnummer; `net` zegt of er verbinding is, `kwijt` dat een rij wel
// aankomt maar het antwoord niet.
function opzet(){
 const server={net:true,kwijt:false,rijen:[],verwijderd:[],wacht:null,volgnummer:1};
 const saveRecord=async(tabel,rij)=>{
  if(server.wacht)await server.wacht;
  if(!server.net)throw geenNet();
  const er=server.rijen.find(r=>r.request_id===rij.request_id);if(er)return er;
  const nieuw={...rij,id:`rij-${server.volgnummer++}`};server.rijen.push(nieuw);if(server.kwijt)throw geenNet();return nieuw;
 };
 const outbox=createOutbox({storage:opslag(),saveRecord});
 const verwijder=async id=>{if(!server.net)throw geenNet();const n=server.rijen.length;server.rijen=server.rijen.filter(r=>r.id!==id);if(server.rijen.length===n)throw new AppError('Verwijderen niet bevestigd.','WRITE_UNCONFIRMED');server.verwijderd.push(id);};
 const zoekRij=async({aanvraag,dag})=>{if(!server.net)throw geenNet();return server.rijen.find(r=>r.request_id===aanvraag&&r.log_date===dag)||null;};
 const hulp={outbox,userId:U,verwijder,zoekRij};
 const voegToe=async(sleutel,naam)=>{
  const rij={user_id:U,log_date:DAG,data:{items:[{name:naam}]}};let id=null;
  try{const bewaard=await outbox.submit('nutrition_logs',rij,sleutel);id=bewaard.id;outbox.acknowledge(U,outbox.key(U,sleutel));return {sleutel,aanvraag:bewaard.request_id,id,dag:DAG};}
  catch{const entry=outbox.pending(U).find(e=>e.key===outbox.key(U,sleutel));return {sleutel,aanvraag:entry.row.request_id,id:null,dag:DAG};}
 };
 return {server,outbox,hulp,voegToe};
}

test('terugzetten van iets op de server verwijdert precies die rij',async()=>{
 const {server,hulp,voegToe}=opzet();const a=await voegToe('a','Banaan'),b=await voegToe('b','Banaan');
 assert.deepEqual(await haalWeg(b,hulp),{id:b.id,vanToestel:false});
 assert.deepEqual(server.rijen.map(r=>r.id),[a.id]);
});
test('zonder verbinding gaat ze uit de wachtrij en komt ze nooit bij de server',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;
 const a=await voegToe('a','Banaan'),b=await voegToe('b','Kiwi');
 assert.deepEqual(await haalWeg(a,hulp),{id:null,vanToestel:true});
 assert.deepEqual(outbox.pending(U).map(e=>e.row.data.items[0].name),['Kiwi']);
 server.net=true;await outbox.retry(U,outbox.key(U,b.sleutel));
 assert.deepEqual(server.rijen.map(r=>r.data.items[0].name),['Kiwi']);
});
test('intussen verstuurd: de rij op de server wordt gevonden aan haar aanvraagnummer',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;const a=await voegToe('a','Banaan');
 server.net=true;await outbox.retry(U,outbox.key(U,'a'));outbox.acknowledge(U,outbox.key(U,'a'));
 assert.equal(server.rijen.length,1);await haalWeg(a,hulp);assert.equal(server.rijen.length,0);
});
test('net onderweg: wachten op het antwoord en dan de rij verwijderen',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;const a=await voegToe('a','Banaan');
 server.net=true;let verder;server.wacht=new Promise(klaar=>{verder=klaar;});
 const versturen=outbox.retry(U,outbox.key(U,'a'));await Promise.resolve();
 const weg=haalWeg(a,hulp);verder();server.wacht=null;await versturen;
 const uit=await weg;assert.equal(uit.vanToestel,false);assert.ok(uit.id);assert.equal(server.rijen.length,0);assert.deepEqual(outbox.pending(U),[]);
});
test('onderweg maar niet aangekomen: dan gaat ze gewoon uit de wachtrij',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;const a=await voegToe('a','Banaan');
 let verder;server.wacht=new Promise(klaar=>{verder=klaar;});
 const versturen=outbox.retry(U,outbox.key(U,'a')).catch(()=>null);await Promise.resolve();
 const weg=haalWeg(a,hulp);verder();server.wacht=null;await versturen;
 assert.deepEqual(await weg,{id:null,vanToestel:true});assert.deepEqual(outbox.pending(U),[]);
});
test('staat ze er al niet meer, dan is dat geen fout; geen verbinding is dat wel',async()=>{
 const {server,hulp,voegToe}=opzet();const a=await voegToe('a','Banaan');
 server.rijen=[];await haalWeg(a,hulp);
 const b=await voegToe('b','Kiwi');server.net=false;await assert.rejects(()=>haalWeg(b,hulp),fout=>fout.code==='SERVICE_ERROR');
});
// Wat de pagina onthoudt van een poging die mislukte: haar inhoud en waar ze staat.
const poging=(toevoeging,inhoud)=>({inhoud,toevoeging});
test('na een fout iets gewijzigd: kwam de eerste poging toch aan, dan gaat ze van de server, en blijft er niets van over',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.kwijt=true;const a=await voegToe('a','Banaan');server.kwijt=false;
 assert.equal(server.rijen.length,1);assert.equal(outbox.pending(U).length,1);
 const id=server.rijen[0].id;assert.deepEqual(await naMislukt(poging(a,'één banaan'),'twee bananen',hulp),{er:null,weg:id});
 assert.deepEqual(server.rijen,[]);assert.deepEqual(outbox.pending(U),[]);
});
test('na een fout iets gewijzigd: kwam ze nooit aan, dan gaat ze enkel uit de wachtrij',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;const a=await voegToe('a','Banaan');server.net=true;
 assert.deepEqual(await naMislukt(poging(a,'één banaan'),'twee bananen',hulp),{er:null,weg:null});
 assert.deepEqual([server.rijen,server.verwijderd,outbox.pending(U)],[[],[],[]]);
});
test('kan de app niet nakijken of de eerste poging aankwam, dan gaat er niets nieuws weg; later lukt het alsnog',async()=>{
 const {server,hulp,voegToe}=opzet();server.kwijt=true;const a=await voegToe('a','Banaan'),vorige=poging(a,'één banaan');server.kwijt=false;
 server.net=false;await assert.rejects(()=>naMislukt(vorige,'twee bananen',hulp),fout=>fout.code==='SERVICE_ERROR');
 server.net=true;assert.equal((await naMislukt(vorige,'twee bananen',hulp)).weg,'rij-1');assert.deepEqual(server.rijen,[]);
});
test('opnieuw met dezelfde inhoud: wacht ze nog, dan gewoon versturen; verstuurde de wachtrij ze intussen, dan staat ze er al',async()=>{
 const {server,outbox,hulp,voegToe}=opzet();server.net=false;const a=await voegToe('a','Banaan'),vorige=poging(a,'één banaan');server.net=true;
 assert.deepEqual(await naMislukt(vorige,'één banaan',hulp),{er:null,weg:null});assert.equal(outbox.pending(U).length,1);
 await outbox.retry(U,outbox.key(U,'a'));outbox.acknowledge(U,outbox.key(U,'a'));
 const {er,weg}=await naMislukt(vorige,'één banaan',hulp);assert.equal(er.id,'rij-1');assert.equal(weg,null);assert.equal(server.rijen.length,1);
 // Zonder poging die mislukte is er niets na te kijken.
 assert.deepEqual(await naMislukt(null,'één banaan',hulp),{er:null,weg:null});
});
test('meer rijen in één keer: wat niet lukt komt terug, de rest is weg',async()=>{
 const {server,hulp,voegToe}=opzet();const alles=[await voegToe('a','Brood'),await voegToe('b','Kip'),await voegToe('c','Sla')];
 const goed=await haalAllesWeg(alles,hulp);assert.equal(goed.fout,null);assert.equal(goed.weg.length,3);assert.equal(server.rijen.length,0);
 const twee=[await voegToe('d','Brood'),await voegToe('e','Kip')];
 const half=await haalAllesWeg(twee,{...hulp,verwijder:async id=>{if(id===twee[0].id)throw geenNet();await hulp.verwijder(id);}});
 assert.deepEqual(half.open,[twee[0]]);assert.equal(half.weg.length,1);assert.equal(half.fout.code,'SERVICE_ERROR');
});
test('een tweede tik terwijl de eerste nog wacht krijgt een eigen plaats; na een fout blijft het dezelfde',()=>{
 const bezet=new Set(['p']),mislukt=new Set();
 assert.equal(plaatsInWachtrij('q',{bezet:s=>bezet.has(s),mislukt}),'q');
 assert.equal(plaatsInWachtrij('p',{bezet:s=>bezet.has(s),mislukt}),'p-2');
 bezet.add('p-2');assert.equal(plaatsInWachtrij('p',{bezet:s=>bezet.has(s),mislukt}),'p-3');
 mislukt.add('p');assert.equal(plaatsInWachtrij('p',{bezet:s=>bezet.has(s),mislukt}),'p');
});
test('een gewist product komt terug zoals het was: zelfde inhoud, zelfde maaltijd en dag, zonder de foto van toen',()=>{
 const brood={name:'Brood',grams:60,kcal:140},kip={name:'Kip',grams:40,kcal:44};
 // Een rij met één product: precies dezelfde inhoud.
 assert.deepEqual(opnieuwMetItem({log_date:DAG,data:{datum:DAG,maaltijd:'lunch',items:[brood],photoUrl:null,remember:false}},0),{datum:DAG,maaltijd:'lunch',items:[brood],photoUrl:null,remember:false});
 // Eén product uit een maaltijd met een naam: het komt los terug, want de naam hoort bij het geheel.
 const uit=opnieuwMetItem({log_date:DAG,data:{datum:DAG,maaltijd:'diner',name:'Broodje kip',items:[brood,kip],asset_id:'a1',photoPath:'u/x.jpg',photoUrl:'https://x',remember:true}},1);
 assert.deepEqual(uit,{datum:DAG,maaltijd:'diner',items:[kip],photoUrl:null,remember:false});
 // Staat ze nog in de wachtrij, dan gaat dezelfde inhoud er weer in.
 const wachtend={datum:DAG,maaltijd:'snack',items:[kip],photoUrl:null,remember:true,name:'Kip'};
 assert.deepEqual(opnieuwMetItem({log_date:DAG,wacht:true,data:wachtend},0),wachtend);
 assert.equal(opnieuwMetItem({log_date:DAG,data:{items:[brood]}},3),null);
});
