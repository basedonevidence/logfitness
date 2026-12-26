import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KAARTEN,PERIODE_DAGEN,periodeTekst,maandCijfers,kaartGegevens,bestandsnaam} from '../assets/features/client/deelkaart-model.js';
import {totaalVolume} from '../assets/services/training-rekenen.js';
import {FORMAAT,KLEUR,tekenDeelkaart,deelKaart,bewaarKaart} from '../assets/features/client/deelkaart.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const VANDAAG='2026-11-11';
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const log=(terug,sets)=>({log_date:dag(terug),data:{datum:dag(terug),sets:sets.map(([exercise_id,exercise_name,weight_kg,reps],i)=>({exercise_id,exercise_name,set_num:i+1,reps,weight_kg}))}});
const bench=(kg,reps)=>['ex_001','Bench Press',kg,reps],squat=(kg,reps)=>['ex_025','Back Squat',kg,reps],push=reps=>['ex_005','Push-up',0,reps];
const RIJEN=[
 log(2,[bench(82.5,7),bench(82.5,6),squat(100,5),push(14)]),
 log(9,[bench(80,8),bench(80,8),squat(100,5),push(12)]),
 log(16,[bench(80,8),squat(100,5)]),
 log(29,[bench(77.5,8)]),
 log(30,[bench(60,5)]),                        // net buiten de dertig dagen: telt niet mee voor de maand, wel als voorgeschiedenis
 log(-1,[bench(300,1)]),                       // morgen
 log(5,[bench(80,0),['','',50,5]]),            // geen geldige sets met een naam: de set zonder naam telt wel mee
];
const LIJST=[{id:'ex_001',name_nl:'Bench Press',spieren:['borst'],hulpspieren:['triceps','schouders']},{id:'ex_025',name_nl:'Back Squat',spieren:['quadriceps'],hulpspieren:['billen']},{id:'ex_005',name_nl:'Push-up',spieren:['borst'],hulpspieren:['triceps']}];

test('de maand in cijfers: trainingen, sets, getild gewicht en de drie meest getrainde oefeningen',()=>{
 assert.equal(PERIODE_DAGEN,30);
 const maand=maandCijfers(RIJEN,VANDAAG);
 assert.equal(maand.van,dag(29));assert.equal(maand.tot,VANDAAG);
 // Vijf dagen met minstens één geldige set (2, 5, 9, 16 en 29 dagen geleden); 12 sets.
 assert.equal(maand.trainingen,5);assert.equal(maand.sets,12);
 // 82,5×7 + 82,5×6 + 100×5 + 0 + 80×8×2 + 100×5 + 0 + 80×8 + 100×5 + 77,5×8 + 50×5
 assert.equal(maand.volume,Math.round(577.5+495+500+1280+500+640+500+620+250));
 assert.deepEqual(maand.top,[{naam:'Bench Press',sets:6},{naam:'Back Squat',sets:3},{naam:'Push-up',sets:2}]);
 // Elke training telt afgerond, zoals op de pagina Training: 2 keer 82,5 × 5 is 413 en 413, dus 826 en niet 825.
 const half=[log(1,[bench(82.5,5)]),log(3,[bench(82.5,5)])];assert.equal(maandCijfers(half,VANDAAG).volume,826);assert.equal(maandCijfers(half,VANDAAG).volume,totaalVolume(half));
 assert.deepEqual(maandCijfers([],VANDAAG),{van:dag(29),tot:VANDAAG,trainingen:0,sets:0,volume:0,top:[]});
 assert.equal(maandCijfers(RIJEN,VANDAAG,{dagen:7}).trainingen,2);
 assert.equal(periodeTekst('2026-10-13','2026-11-11'),'13 oktober tot 11 november 2026');
});

test('wat er op elke kaart staat, en geen kaart als er niets te tonen is',()=>{
 assert.deepEqual(KAARTEN,{maand:'Mijn maand',records:'Records',spieren:'Spieren'});
 const invoer={rijen:RIJEN,catalogus:LIJST,vandaag:VANDAAG};
 const maand=kaartGegevens('maand',invoer);
 assert.equal(maand.soort,'maand');assert.equal(maand.titel,'Mijn maand');assert.equal(maand.periode,'13 oktober tot 11 november 2026','de datums voluit, zonder streepje (22/12/2026)');
 assert.deepEqual(maand.cijfers,[['5','trainingen'],['12','sets'],['5.363','kg getild']]);
 assert.deepEqual(maand.top.map(o=>o.naam),['Bench Press','Back Squat','Push-up']);
 // Records van de maand: bench (zwaarste set) en push-up (meeste herhalingen); squat bleef gelijk.
 assert.equal(maand.records,2);
 const records=kaartGegevens('records',invoer);
 assert.equal(records.titel,'Nieuwe records');
 assert.equal(records.records.length,2);
 assert.deepEqual(records.records.map(r=>[r.naam,r.waarde,r.label]),[['Bench Press','82,5 kg × 7','Zwaarste set'],['Push-up','14 herhalingen','Meeste herhalingen']]);
 assert.equal(records.records[0].datum,'9 november');
 // Spieren: het niveau per spier over dertig dagen en de vier meest getrainde.
 const spieren=kaartGegevens('spieren',invoer);
 assert.equal(spieren.titel,'Mijn spieren');
 assert.deepEqual(spieren.top.map(s=>[s.naam,s.sets]),[['Borst',8],['Triceps',4],['Quadriceps',3],['Schouders',3]]);
 assert.equal(spieren.niveaus.borst,1);assert.equal(spieren.niveaus.kuiten,0);assert.equal(Object.keys(spieren.niveaus).length,16);
 // Enkelvoud.
 assert.deepEqual(kaartGegevens('maand',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}).cijfers,[['1','training'],['1','set'],['250','kg getild']]);
 // Niets te tonen: geen trainingen, geen records, geen oefenlijst, of een onbekende kaart.
 assert.equal(kaartGegevens('maand',{rijen:[],vandaag:VANDAAG}),null);
 assert.equal(kaartGegevens('maand',{rijen:[log(40,[bench(50,5)])],vandaag:VANDAAG}),null,'alleen trainingen van langer geleden');
 assert.equal(kaartGegevens('records',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}),null,'de eerste sessie is geen record');
 assert.equal(kaartGegevens('spieren',{rijen:RIJEN,catalogus:null,vandaag:VANDAAG}),null);
 assert.equal(kaartGegevens('spieren',{rijen:RIJEN,catalogus:[],vandaag:VANDAAG}),null,'geen enkele oefening herkend');
 assert.equal(kaartGegevens('iets',invoer),null);
 // Hoogstens vier records op de kaart.
 const veel=[1,8].flatMap(terug=>[log(terug,['a','b','c','d','e','f'].map((id,i)=>[`ex_${id}`,`Oefening ${id}`,terug===1?60+i:50+i,5]))]);
 assert.equal(kaartGegevens('records',{rijen:veel,vandaag:VANDAAG}).records.length,4);
 assert.equal(bestandsnaam('maand','2026-11-11'),'mdk-mijn-maand-2026-11-11.png');assert.equal(bestandsnaam('spieren','2026-11-11'),'mdk-spieren-2026-11-11.png');
});

// Een nagebootst canvas dat onthoudt wat waar komt en hoe groot. Een teken is 12 breed.
function tekenOp(gegevens){
 const gezet=[],ctx=new Proxy({measureText:tekst=>({width:String(tekst).length*12}),fillText(tekst,x,y){gezet.push({tekst,x,y,maat:Number(/([\d.]+)px/.exec(this.font)[1]),kant:this.textAlign,kleur:this.fillStyle});}},{get:(doel,naam)=>naam in doel?doel[naam]:()=>{},set:(doel,naam,waarde)=>{doel[naam]=waarde;return true;}});
 tekenDeelkaart({getContext:()=>ctx},gegevens);return gezet;
}
// Op 23/12/2026 stonden vier records zo dicht op elkaar dat elk cijfer bij de volgende oefening leek te horen. Nu hoort het
// zichtbaar bij de naam erboven; de maten zijn die van de iPhone-app.
test('records op de deelkaart: elk cijfer staat dichter bij zijn eigen oefening dan bij de volgende',()=>{
 const kaart=aantal=>tekenOp({soort:'records',titel:'Nieuwe records',periode:'',records:Array.from({length:aantal},(_,i)=>({naam:`Oefening ${i+1}`,waarde:`${60+i} kg × 5`,label:'Zwaarste set',datum:'9 november'}))});
 const plaatsen=(aantal,begin)=>kaart(aantal).filter(r=>r.tekst.startsWith(begin)).map(r=>[r.y,r.maat]);
 assert.deepEqual(plaatsen(4,'Oefening'),[[572,44],[738,44],[904,44],[1070,44]]);
 assert.deepEqual(plaatsen(4,'6').slice(0,4),[[654,82],[820,82],[986,82],[1152,82]]);
 assert.deepEqual(plaatsen(4,'Zwaarste set, 9 november'),[[648,28],[814,28],[980,28],[1146,28]]);
 assert.deepEqual(plaatsen(3,'Oefening'),[[585,44],[775,44],[965,44]]);assert.deepEqual(plaatsen(3,'6').slice(0,3),[[681,96],[871,96],[1061,96]]);
 for(const aantal of [1,2,3,4]){
  const alles=kaart(aantal),namen=alles.filter(r=>r.tekst.startsWith('Oefening')),cijfers=alles.filter(r=>r.kleur===KLEUR.accent&&r.maat>50);
  assert.equal(namen.length,aantal);assert.equal(cijfers.length,aantal);
  // Tussen een cijfer en de naam erna zit minstens veertig: de letters van die naam zijn 44 hoog en staan op hun regel.
  for(let i=1;i<aantal;i++)assert.ok(namen[i].y-44-cijfers[i-1].y>=40,`${aantal} records, regel ${i}`);
  assert.ok(cijfers.at(-1).y<=FORMAAT.hoogte-128-40,'het laatste cijfer blijft boven de streep onderaan');
 }
});

test('delen gaat via het deelmenu als het toestel dat kan; anders, of na een fout, wordt de kaart bewaard',async()=>{
 const canvas={toBlob:klaar=>klaar(new Blob(['png'],{type:'image/png'}))};
 const maakDoc=()=>{const links=[];return {links,createElement:()=>{const link={geklikt:0,click(){this.geklikt++;},remove(){this.weg=true;}};links.push(link);return link;},body:{append(){}}};};
 // Het toestel kan delen: het bestand gaat naar het deelmenu, er wordt niets bewaard.
 let gedeeld=null,doc=maakDoc();
 assert.equal(await deelKaart(canvas,'mdk-test.png',{nav:{canShare:d=>d.files.length===1,share:async d=>{gedeeld=d.files[0];}},doc}),'gedeeld');
 assert.equal(gedeeld.name,'mdk-test.png');assert.equal(gedeeld.type,'image/png');assert.equal(gedeeld.size,3);assert.equal(doc.links.length,0);
 // De klant sluit het deelmenu: niets bewaren.
 doc=maakDoc();
 assert.equal(await deelKaart(canvas,'mdk-test.png',{nav:{canShare:()=>true,share:async()=>{throw Object.assign(new Error('gesloten'),{name:'AbortError'});}},doc}),'geannuleerd');
 assert.equal(doc.links.length,0);
 // Het delen mislukt om een andere reden, of het toestel kan geen bestanden delen: bewaren.
 for(const nav of [{canShare:()=>true,share:async()=>{throw new Error('mislukt');}},{canShare:()=>false},{}]){
  doc=maakDoc();
  assert.equal(await deelKaart(canvas,'mdk-test.png',{nav,doc}),'bewaard');
  assert.equal(doc.links.length,1);assert.equal(doc.links[0].download,'mdk-test.png');assert.match(doc.links[0].href,/^blob:/);assert.equal(doc.links[0].geklikt,1);assert.equal(doc.links[0].weg,true);
 }
 doc=maakDoc();bewaarKaart(new Blob(['x']),'kaart.png',doc);assert.equal(doc.links[0].download,'kaart.png');
 await assert.rejects(deelKaart({toBlob:klaar=>klaar(null)},'x.png',{nav:{},doc:maakDoc()}),/kon niet gemaakt worden/);
});

test('de kaart draagt de stijl van de klant-app, en het logo is de afbeelding',()=>{
 assert.deepEqual(FORMAAT,{breedte:1080,hoogte:1350});
 assert.equal(KLEUR.achtergrond,'#0f0f0f');assert.equal(KLEUR.accent,'#f9d441');
 const code=lees('assets/features/client/deelkaart.js');
 assert.match(code,/const LOGO='\/assets\/icons\/logo-mdk\.png';/);
 assert.match(code,/if\(logo\)\{const hoogte=92,w=hoogte\*logo\.naturalWidth\/logo\.naturalHeight;ctx\.drawImage\(logo,x,70,w,hoogte\);/);
 assert.doesNotMatch(code,/fillText\('MDK/,'het logo staat er nooit als tekst');
 assert.match(code,/'Bebas Neue'/);assert.match(code,/'Hanken Grotesk'/);
 // Op Progressie zit delen sinds 22/12/2026 achter een klein pictogram bovenaan (werklijst nr. 16), en sinds 23/12/2026 ook
 // achter de kleine kaarten onderaan: alleen kaarten waar iets op te zetten valt, en "Delen" alleen als het toestel dat kan.
 const pagina=lees('assets/features/client/progressie-delen.js');
 assert.match(pagina,/gegevens=new Map\(Object\.keys\(KAARTEN\)\.map\(soort=>\[soort,kaartGegevens\(soort,invoer\)\]\)\.filter\(\(\[,inhoud\]\)=>inhoud\)\);/);
 assert.match(lees('app/progressie.html'),/<button type="button" class="prog-deel" aria-label="Delen" hidden>/);
 assert.match(pagina,/\$\{kanDelen\?rondeKnop\('deel-knop',t\('Delen'\),DELEN\):''\}\$\{rondeKnop\('bewaar-knop',t\('Bewaren'\),BEWAREN\)\}/);
 // De kleine kaarten zijn dezelfde tekening met dezelfde cijfers, verkleind.
 assert.match(pagina,/tekenDeelkaart\(groot,inhoud,\{logo,kaart:tekening\}\);/);assert.match(pagina,/ctx\.drawImage\(groot,0,0,canvas\.width,canvas\.height\);/);
});
