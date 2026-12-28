import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {volgTraining} from '../assets/features/client/training-volgen.js';

// Dezelfde training staat op meer plaatsen open (27/12/2026): in een tweede venster, in de chat, of op een pagina die de browser
// in zijn geheugen hield en met Terug terugkomt. Elke plaats had haar eigen kopie en schreef die bij elke tik helemaal terug: een
// oud scherm wiste zo de sets die intussen elders ingevuld waren.
const SLEUTEL='mdk2-wo-klant-p-w-2026-12-27',BENCH='0_ex_001',LAT='1_ex_002';
function maakToestel(){
 const kast=new Map(),vensters=[],stand={vol:false,geenOpslag:false};
 const sets=()=>JSON.parse(kast.get(SLEUTEL)??'{}').sets??{};
 // Een venster van de browser. Schrijft een ander venster, dan krijgt dit een teken ('storage'), tenzij de browser het
 // stillegde: dan komt er pas een teken als de klant terugkeert.
 function venster(){
  const doc=Object.assign(new EventTarget(),{visibilityState:'visible'}),win=new EventTarget(),dit={stil:false,
   storage:()=>{if(!dit.stil)win.dispatchEvent(new Event('storage'));},
   weg(){doc.visibilityState='hidden';doc.dispatchEvent(new Event('visibilitychange'));},
   terug(){doc.visibilityState='visible';doc.dispatchEvent(new Event('visibilitychange'));},
   uitGeheugen(){doc.visibilityState='visible';win.dispatchEvent(new Event('pageshow'));},
   geenTeken(){doc.visibilityState='visible';}};
  const opslag={getItem:k=>kast.get(k)??null,setItem(k,v){
   if(stand.vol)throw new Error('QuotaExceededError');
   const anders=kast.get(k)!==v;kast.set(k,v);
   if(anders)for(const ander of vensters)if(ander!==dit)ander.storage();
  }};
  vensters.push(dit);
  // Een plaats in dat venster: wat ze zich herinnert, en hoe vaak ze opnieuw getekend is.
  dit.plaats=(leeft)=>{
   const p={getekend:0};
   const lees=()=>{p.staat=p.volger.lees();};
   p.volger=volgTraining(SLEUTEL,()=>{lees();p.getekend++;},{opslag:()=>{if(stand.geenOpslag)throw new Error('SecurityError');return opslag;},doc,venster:win,...(leeft&&{leeft})});
   lees();
   p.vul=(oefening,reps)=>{(p.staat.sets[oefening]??=[]).push({reps:String(reps)});return p.volger.schrijf(p.staat);};
   p.toont=oefening=>(p.staat.sets[oefening]??[]).map(set=>Number(set.reps));
   return p;
  };
  return dit;
 }
 return {kast,stand,venster,staat:oefening=>(sets()[oefening]??[]).map(set=>Number(set.reps))};
}

for(const [hoe,keerTerug] of [['met Terug, uit het geheugen van de browser',v=>v.uitGeheugen()],['in een venster dat weer in beeld komt',v=>v.terug()]])
test(`een oud scherm neemt eerst over wat er intussen elders ingevuld is: ${hoe}`,()=>{
 const toestel=maakToestel(),eerste=toestel.venster(),oud=eerste.plaats();
 oud.vul(BENCH,8);
 eerste.weg();eerste.stil=true;
 const nieuw=toestel.venster().plaats();
 nieuw.vul(BENCH,7);nieuw.vul(LAT,10);
 keerTerug(eerste);
 assert.deepEqual([oud.toont(BENCH),oud.toont(LAT)],[[8,7],[10]]);
 assert.equal(oud.vul(BENCH,6),true);
 assert.deepEqual([toestel.staat(BENCH),toestel.staat(LAT)],[[8,7,6],[10]]);
 assert.equal(oud.getekend,1);
});

test('twee vensters naast elkaar: het ene volgt het andere',()=>{
 const toestel=maakToestel(),links=toestel.venster().plaats(),rechts=toestel.venster().plaats();
 links.vul(BENCH,8);rechts.vul(LAT,10);links.vul(BENCH,7);
 assert.deepEqual([toestel.staat(BENCH),toestel.staat(LAT)],[[8,7],[10]]);
 assert.deepEqual([links.getekend,rechts.getekend],[1,2],'en niemand tekent opnieuw om wat hij zelf schreef');
});

test('zolang een venster niet in beeld is, verandert er niets op',()=>{
 const toestel=maakToestel(),eerste=toestel.venster(),oud=eerste.plaats(),nieuw=toestel.venster().plaats();
 eerste.weg();nieuw.vul(BENCH,8);nieuw.vul(BENCH,7);
 assert.equal(oud.getekend,0);
 eerste.terug();assert.equal(oud.getekend,1);
 eerste.weg();eerste.terug();eerste.uitGeheugen();assert.equal(oud.getekend,1,'er kwam niets bij');
});

test('kreeg een oud scherm geen teken, dan schrijft het nog altijd niet over iets nieuwers heen',()=>{
 const toestel=maakToestel(),eerste=toestel.venster(),oud=eerste.plaats();
 oud.vul(BENCH,8);eerste.stil=true;
 toestel.venster().plaats().vul(LAT,10);
 assert.equal(oud.vul(BENCH,7),false);
 assert.deepEqual([toestel.staat(BENCH),toestel.staat(LAT)],[[8],[10]]);
 assert.equal(oud.getekend,1);assert.deepEqual([oud.toont(BENCH),oud.toont(LAT)],[[8],[10]],'het toont nu wat er staat');
 assert.equal(oud.vul(BENCH,7),true);assert.deepEqual(toestel.staat(BENCH),[8,7]);
});

test('twee kaarten van dezelfde training in één gesprek volgen elkaar',()=>{
 const toestel=maakToestel(),chat=toestel.venster(),boven=chat.plaats(),onder=chat.plaats();
 onder.vul(BENCH,8);
 assert.deepEqual([boven.toont(BENCH),boven.getekend,onder.getekend],[[8],1,0]);
 boven.vul(BENCH,7);assert.deepEqual(toestel.staat(BENCH),[8,7]);
});

test('een kaart die niet meer op de pagina staat, volgt niets meer',()=>{
 const toestel=maakToestel(),chat=toestel.venster();let erbij=true,gevraagd=0;
 const weg=chat.plaats(()=>{gevraagd++;return erbij;}),blijft=chat.plaats();
 blijft.vul(BENCH,8);assert.equal(weg.getekend,1);
 erbij=false;blijft.vul(BENCH,7);const toen=gevraagd;blijft.vul(BENCH,6);chat.weg();chat.terug();chat.uitGeheugen();
 assert.equal(weg.getekend,1);assert.equal(gevraagd,toen,'en ze luistert ook niet meer');
});

test('een plaats kan ook zelf kijken, bijvoorbeeld voor het afronden: kreeg ze geen teken, dan neemt ze het nieuwste nu over',()=>{
 const toestel=maakToestel(),venster=toestel.venster(),kaart=venster.plaats();
 kaart.vul(BENCH,8);venster.stil=true;toestel.venster().plaats().vul(LAT,10);
 assert.deepEqual([kaart.toont(LAT),kaart.getekend],[[],0]);
 assert.equal(kaart.volger.kijk(),true);assert.deepEqual([kaart.toont(LAT),kaart.getekend],[[10],1]);
 assert.equal(kaart.volger.kijk(),false,'één keer');
});

test('past een set niet meer op het toestel, dan blijft ze op het scherm staan',()=>{
 const toestel=maakToestel(),venster=toestel.venster(),p=venster.plaats();
 p.vul(BENCH,8);toestel.stand.vol=true;
 assert.equal(p.vul(BENCH,7),false);
 venster.weg();venster.terug();venster.uitGeheugen();
 assert.deepEqual(p.toont(BENCH),[8,7]);assert.equal(p.getekend,0);
 toestel.stand.vol=false;
 assert.equal(p.vul(BENCH,6),true);assert.deepEqual(toestel.staat(BENCH),[8,7,6]);
});

test('is de training van het toestel gewist, of is er geen opslag, dan blijft staan wat er in beeld staat',()=>{
 const toestel=maakToestel(),venster=toestel.venster(),p=venster.plaats();
 p.vul(BENCH,8);toestel.kast.clear();
 venster.uitGeheugen();assert.deepEqual(p.toont(BENCH),[8]);
 assert.equal(p.vul(BENCH,7),true);assert.deepEqual(toestel.staat(BENCH),[8,7]);
 const dicht=maakToestel();dicht.stand.geenOpslag=true;
 const hier=dicht.venster(),q=hier.plaats();
 assert.equal(q.vul(BENCH,8),false);hier.uitGeheugen();assert.deepEqual(q.toont(BENCH),[8]);
});

// Willekeurige stappen op vier plaatsen in drie vensters. Wie invult, zit in een venster dat in beeld is; een venster dat stilligt,
// krijgt pas een teken als de klant terugkomt, en soms helemaal geen. Dan gaat op elke plaats hoogstens de eerste tik verloren.
test('wat ingevuld is, staat er altijd nog, waar en in welke volgorde de klant ook verdergaat',()=>{
 let zaad=7;const kans=n=>((zaad=(Math.imul(zaad,1103515245)+12345)>>>0)>>>16)%n,geteld=new Map(),tel=wat=>geteld.set(wat,(geteld.get(wat)??0)+1);
 for(let ronde=0;ronde<300;ronde++){
  const toestel=maakToestel(),vensters=[1,2,3].map(()=>toestel.venster()),plaatsen=vensters.map(v=>[v.plaats()]);plaatsen[2].push(vensters[2].plaats());
  const gedaan=[],gemist=new Set();let nu=0;   // gemist: de plaatsen die geen teken kregen sinds de klant er terug is
  for(let stap=0;stap<25;stap++){
   if(kans(3)===0){
    vensters[nu].weg();vensters[nu].stil=true;nu=kans(3);vensters[nu].stil=false;
    const hoe=['geenTeken','terug','uitGeheugen','terug','uitGeheugen'][kans(5)];vensters[nu][hoe]();tel(hoe);
    for(const plaats of plaatsen[nu])gemist[hoe==='geenTeken'?'add':'delete'](plaats);
    continue;
   }
   const plaats=plaatsen[nu][kans(plaatsen[nu].length)],oefening=[BENCH,LAT][kans(2)],reps=ronde*100+stap,gelukt=plaats.vul(oefening,reps);
   if(gelukt)gedaan.push([oefening,reps]);else assert.ok(gemist.has(plaats),`ronde ${ronde}, stap ${stap}: een tik ging verloren terwijl het scherm een teken kreeg`);
   gemist.delete(plaats);tel(oefening);tel(`plaats ${nu}.${plaatsen[nu].indexOf(plaats)}`);
   for(const naam of [BENCH,LAT]){
    const verwacht=gedaan.filter(([o])=>o===naam).map(([,r])=>r);
    assert.deepEqual(toestel.staat(naam),verwacht,`ronde ${ronde}, stap ${stap}`);
    assert.deepEqual(plaats.toont(naam),verwacht,`ronde ${ronde}, stap ${stap}: het scherm toont iets anders`);
   }
  }
 }
 for(const wat of ['geenTeken','terug','uitGeheugen',BENCH,LAT,'plaats 0.0','plaats 1.0','plaats 2.0','plaats 2.1'])assert.ok(geteld.get(wat)>200,`${wat} kwam maar ${geteld.get(wat)??0} keer voor`);
});

// --- de trainingspagina (trainingspagina.test.mjs) en de kaart in de chat (mdktje-training.test.mjs) -------------------------
const lees=naam=>readFileSync(new URL(`../assets/features/client/${naam}`,import.meta.url),'utf8');
test('de trainingspagina en de chat schrijven een training enkel nog langs deze weg, en een oefening openen schrijft niets',()=>{
 const pagina=lees('pagina-workout.js'),chat=lees('mdktje-training.js');
 for(const [naam,bron] of Object.entries({pagina,chat}))assert.ok(!/(?:localStorage|opslag\(\)\??)\.setItem/.test(bron),`${naam}: schrijft rechtstreeks naar de opslag`);
 assert.ok(pagina.includes('function bewaarState() { toestel.schrijf(state); }'),'pagina: bewaarState() schrijft niet meer met toestel.schrijf');
 assert.ok(chat.includes('const schrijf=()=>toestel.schrijf(staat);'),'chat: schrijf() schrijft niet meer met toestel.schrijf');
 const openen=/function openOefening\([\s\S]*?\n  body\.innerHTML/.exec(pagina)?.[0];assert.ok(openen,'pagina: het begin van openOefening staat er niet meer zoals deze test het zoekt');
 assert.equal(/bewaarState|gewijzigd\(|toestel\.|volg\(/.exec(openen)?.[0],undefined,'pagina: een oefening openen schrijft iets naar het toestel');
});
