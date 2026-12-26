// Gewone maten naast gram (22/12/2026, nr. 25): data/voeding-maten.json, gemaakt door scripts/maak-voeding-maten.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MATEN,WOORDEN,alsTekst,leesMaten,maakMaten} from '../scripts/maak-voeding-maten.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),json=pad=>JSON.parse(lees(pad));
const items=json('data/voedingsmiddelen.json').items,opNaam=new Map(items.map(i=>[i.name,i])),tekst=lees('data/voeding-maten.json'),maten=JSON.parse(tekst);
const eerste=naam=>{const m=maten.producten[naam]?.[0];return m&&[m.nl,m.g];};

test('het bestand is bij: na een wijziging in de voedingslijst draai je scripts/maak-voeding-maten.mjs opnieuw',()=>{
 assert.ok(alsTekst(maakMaten(items))===tekst,'data/voeding-maten.json is verouderd: node scripts/maak-voeding-maten.mjs');
});

test('de vorm is die van het contract, en elke naam staat in de voedingslijst',()=>{
 assert.deepEqual(Object.keys(maten),['versie','producten']);assert.equal(maten.versie,1);
 assert.ok(Object.keys(maten.producten).length>=250);
 assert.ok(Buffer.byteLength(tekst)<200*1024,'klein genoeg om op een telefoon te bewaren');
 for(const [naam,lijst] of Object.entries(maten.producten)){
  assert.ok(opNaam.has(naam),naam);
  assert.ok(lijst.length>=1&&lijst.length<=3,naam);
  for(const m of lijst){
   assert.deepEqual(Object.keys(m),['nl','nl_meer','en','en_meer','g'],naam);
   for(const k of ['nl','nl_meer','en','en_meer'])assert.match(m[k],/^[a-z][a-z' ]*$/,`${naam}: ${m[k]}`);
   assert.ok(Number.isFinite(m.g)&&m.g>0&&m.g<=1500,`${naam}: ${m.g}`);
  }
  assert.equal(new Set(lijst.map(m=>m.nl)).size,lijst.length,`${naam}: geen twee keer hetzelfde woord`);
 }
});

test('de gewichten: een lepel, een glas en een kop zijn overal even groot als bij "Beschrijf het"',()=>{
 const regels=lees('lib/server/ai-model.mjs');
 for(const deel of ['een kop koffie 150 ml','een glas 200 ml','een eetlepel 15 g','een theelepel 5 g'])assert.ok(regels.includes(deel),`${deel}: pas ook scripts/maak-voeding-maten.mjs aan`);
 // Een glas, eetlepel of koffielepel met een ander gewicht komt uit de lijst zelf (een glas wijn van 150 ml, een lepel
 // pindakaas van 20 g), of het product is veel lichter of zwaarder dan water.
 const anders={
  eetlepel:{5:['Kokosrasp'],10:null,20:['Pindakaas']},
  koffielepel:{7:['Pindakaas']},
  kop:{},
 };
 const vast={eetlepel:15,koffielepel:5,kop:150};
 for(const [naam,lijst] of Object.entries(maten.producten))for(const m of lijst){
  if(m.nl==='glas')assert.ok(m.g===200||m.g===opNaam.get(naam).portie.grams,`${naam}: glas ${m.g}`);
  if(m.nl in vast&&m.g!==vast[m.nl]){
   assert.ok(Object.hasOwn(anders[m.nl],m.g),`${naam}: ${m.nl} ${m.g}`);
   if(anders[m.nl][m.g])assert.ok(anders[m.nl][m.g].includes(naam),`${naam}: ${m.nl} ${m.g}`);
  }
 }
});

test('geen rare maat: een koffielepel blijft onder 50 kcal, een eetlepel onder 140, een stuk onder 1.200',()=>{
 const top={koffielepel:50,eetlepel:140,plakje:110,sneetje:200,glas:360,stuk:1200,blokje:70,handvol:230,koekje:200};
 for(const [naam,lijst] of Object.entries(maten.producten))for(const m of lijst){
  const {portie,macros}=opNaam.get(naam),kcal=macros.kcal*m.g/portie.grams;
  if(top[m.nl])assert.ok(kcal<=top[m.nl],`${naam}: 1 ${m.nl} is ${Math.round(kcal)} kcal`);
 }
});

test('de producten van elke dag hebben een maat (een voorstel: wijzigt Max een gewicht, dan wijzigt het hier mee)',()=>{
 const verwacht={
  'Volkoren brood (sneetje)':['sneetje',30],'Wit brood (sneetje)':['sneetje',30],'Pistolet':['stuk',60],'Beschuit':['stuk',10],
  'Kipfilet gerookt (vleeswaren, plak)':['plakje',20],'Beenhem (vleeswaren, schel)':['plakje',25],'Gouda jong':['plakje',25],'Ardense ham (plak)':['plakje',25],
  'Ei gekookt (1)':['stuk',60],'Banaan':['stuk',120],'Appel':['stuk',150],'Tomaat':['stuk',100],'Avocado':['stuk',140],'Aardappel gekookt':['stuk',70],
  'Skyr natuur':['potje',150],'Kwark magere':['potje',150],'Melk halfvol':['glas',200],'Water':['glas',200],'Koffie zwart':['mok',250],
  'Amandelen':['handvol',30],'Pindakaas':['eetlepel',20],'Olijfolie':['koffielepel',5],'Boter':['koffielepel',5],'Mayonaise':['eetlepel',15],'Honing':['eetlepel',15],
  'Cola zero / Monster Zero':['blikje',330],'Bier pils (33cl)':['flesje',330],'Rode wijn (glas)':['glas',150],'Whey protein (1 schep)':['schep',30],
  'Eiwitreep gemiddeld':['reep',60],'Groentesoep':['kom',250],'Spaghetti bolognese (thuis, 1 bord)':['bord',580],
 };
 for(const [naam,m] of Object.entries(verwacht))assert.deepEqual(eerste(naam),m,naam);
 assert.deepEqual(maten.producten.Pindakaas.map(m=>m.nl),['eetlepel','koffielepel']);
 // De schets van het blad eten: 4 sneetjes volkoren brood is 280 kcal, 4 plakjes kipfilet 88, 1 banaan 105, 1 tomaat 18.
 const kcal=(naam,aantal)=>Math.round(opNaam.get(naam).macros.kcal*aantal*eerste(naam)[1]/opNaam.get(naam).portie.grams);
 assert.deepEqual([kcal('Volkoren brood (sneetje)',4),kcal('Kipfilet gerookt (vleeswaren, plak)',4),kcal('Banaan',1),kcal('Tomaat',1)],[280,88,105,18]);
});

test('wat je weegt, blijft in gram',()=>{
 for(const naam of ['Kipfilet gegrild','Steak (rund)','Witte rijst, droog gewogen','Pasta, gekookt','Broccoli','Tonijn in water'])assert.ok(opNaam.has(naam)&&!Object.hasOwn(maten.producten,naam),naam);
});

test('de tabel: elke maat heeft haar woorden, en een fout wordt gemeld',()=>{
 assert.deepEqual(leesMaten('eetlepel, koffielepel 5'),[['eetlepel',null],['koffielepel',5]]);
 assert.deepEqual(leesMaten('groot glas, stuk 0.5'),[['groot glas',null],['stuk',0.5]]);
 const gebruikt=new Set(MATEN.flatMap(([m])=>leesMaten(m).map(([w])=>w)));
 assert.deepEqual(Object.keys(WOORDEN).filter(w=>!gebruikt.has(w)),[],'geen woord te veel');
 const klein=[{name:'A',portie:{grams:30}}];
 assert.deepEqual(maakMaten(klein,[['stuk','A']]).producten.A[0].g,30);
 assert.throws(()=>maakMaten(klein,[['stuk','A | B'],['stuk 5','A'],['emmer','A']]),/"B" staat niet[\s\S]*"A" staat er twee keer/);
 assert.throws(()=>maakMaten(klein,[['emmer','A']]),/onbekende maat "emmer"/);
});
