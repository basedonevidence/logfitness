// data/oefening-extra.json (22/12/2026, nrs. 1, 23 en 36): getypte namen, oefeningen met eigen gewicht en "Lijkt hierop".
// Het bestand komt uit scripts/maak-oefening-extra.mjs en scripts/oefening-families.mjs; de drie apps lezen het zo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {teKiezen,videoNaam} from '../assets/features/oefening-met-video.js';
import {alsTekst,maakExtra,normNaam,verdeelGroepen,gelijkVoor,toestel,film,volId,LEENDE} from '../scripts/maak-oefening-extra.mjs';
import {FAMILIES,EIGEN} from '../scripts/oefening-families.mjs';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),json=pad=>JSON.parse(lees(pad));
const lijst=json('data/exercises.json').exercises,index=json('data/exercise-video/index.json'),tekst=lees('data/oefening-extra.json'),extra=JSON.parse(tekst);
const opId=new Map(lijst.map(o=>[o.id,o])),kiesbaar=teKiezen(lijst,index),naam=id=>opId.get(id).name_en;
const verdeling=verdeelGroepen(lijst,index);

test('het bestand is bij: na een nieuwe oefening of video draai je scripts/maak-oefening-extra.mjs opnieuw',()=>{
 assert.deepEqual(verdeling.fouten,[],'elke kiesbare oefening hoort bij precies één groep in scripts/oefening-families.mjs');
 assert.ok(alsTekst(maakExtra(lijst,index))===tekst,'data/oefening-extra.json is verouderd: node scripts/maak-oefening-extra.mjs');
});

test('de vorm is die van het contract',()=>{
 assert.deepEqual(Object.keys(extra),['versie','namen','lichaamsgewicht','gelijk']);
 assert.equal(extra.versie,1);
 assert.ok(Array.isArray(extra.lichaamsgewicht));
 assert.ok(Buffer.byteLength(tekst)<200*1024,'klein genoeg om op een telefoon te bewaren');
});

test('namen: genormaliseerd, en elke naam wijst naar een oefening met video',()=>{
 assert.equal(normNaam('  Triceps   Pushdown (Rope) '),'triceps pushdown (rope)');
 assert.deepEqual(extra.namen,{
  'chestpress machine':'ex_110','shrug (dumbbell)':'ex_111','triceps pushdown (rope)':'ex_158',
  'incline dumbbell press (neutral grip)':'ex_048','seated leg extension':'ex_029',
 });
 for(const [getypt,id] of Object.entries(extra.namen)){
  assert.equal(getypt,normNaam(getypt));
  assert.ok(videoNaam(index,id),`${getypt} heeft een video`);
 }
 assert.equal(naam('ex_110'),'Machine Chest Press');assert.equal(naam('ex_029'),'Machine Leg Extension');
 // Bij deze twee kiest Max nog: geen gok in het bestand.
 for(const twijfel of ['chest supported row','bench press supine - plateloaded'])assert.ok(!Object.hasOwn(extra.namen,twijfel),twijfel);
});

test('lijkt hierop: drie tot vijf andere oefeningen met een video, voor elke kiesbare oefening',()=>{
 // De groepen zijn gemaakt voor een grotere lijst; in de open oefenlijst krijgt wie in geen groep past geen "Lijkt hierop".
 const teKies=new Set(kiesbaar.map(o=>o.id));
 for(const id of Object.keys(extra.gelijk))assert.ok(teKies.has(id),`${id} is te kiezen`);
 assert.ok(Object.keys(extra.gelijk).length>=1500,'bijna elke kiesbare oefening heeft er');
 for(const [id,ids] of Object.entries(extra.gelijk)){
  assert.ok(ids.length>=3&&ids.length<=5,`${naam(id)}: ${ids.length}`);
  assert.equal(new Set(ids).size,ids.length,`${naam(id)}: geen twee keer dezelfde`);
  assert.ok(!ids.includes(id),`${naam(id)}: niet zichzelf`);
  assert.equal(new Set([id,...ids].map(i=>normNaam(naam(i)))).size,ids.length+1,`${naam(id)}: geen twee keer dezelfde naam`);
  for(const ander of ids){
   assert.ok(videoNaam(index,ander),`${naam(id)} → ${ander} heeft een video`);
   assert.equal(Boolean(opId.get(ander).cardio),Boolean(opId.get(id).cardio),`${naam(id)} → ${naam(ander)}: conditie en kracht door elkaar`);
  }
 }
});

test('lijkt hierop: niet dezelfde oefening onder een andere naam, en eerst een ander toestel',()=>{
 for(const [id,ids] of Object.entries(extra.gelijk)){
  if(verdeling.groep.get(id).gedeeld||EIGEN[Number(id.slice(3))])continue;
  const o=opId.get(id),zelfde=ids.map(i=>toestel(opId.get(i),index)===toestel(o,index));
  ids.forEach((ander,i)=>assert.ok(!(zelfde[i]&&film(opId.get(ander),index)===film(o,index)),`${naam(id)} → ${naam(ander)}`));
  assert.deepEqual(zelfde,[...zelfde].sort((a,b)=>a-b),`${naam(id)}: wat met hetzelfde toestel is, staat achteraan`);
 }
});

test('lijkt hierop: bij de oefeningen uit een gewoon schema staat wat een coach zou zeggen',()=>{
 const verwacht={
  25:'28 123 41',1:'3 110 155',3:'1 110',2:'46 120',5:'3 110 54',4:'49 38',7:'6 121',8:'74 122',9:'40 77',16:'14 60',14:'16 373',
  17:'19 10339',19:'17 10339',18:'148 10340',20:'57 1026',21:'857 805',31:'10599 10604',27:'42 32',32:'27 42',28:'119 25',29:'10550 119',
  44:'137 842',137:'44 842',33:'836 443',22:'23 85',23:'22 85',24:'86',158:'3709 646',12:'90 10450',13:'91',39:'159 157',34:'100 98',36:'160 352',116:'10614',117:'376',
 };
 for(const [van,naar] of Object.entries(verwacht))for(const n of naar.split(' '))if(opId.has(volId(van))&&opId.has(volId(n))&&extra.gelijk[volId(van)])assert.ok(extra.gelijk[volId(van)].includes(volId(n)),`${naam(volId(van))} → ${naam(volId(n))}`);
});

test('de keuze: dezelfde oefening onder een andere naam valt weg, en een fout in de groepen wordt gemeld',()=>{
 const o=(id,equipment,video)=>[{id,name_en:id,equipment},video];
 const paren=[o('ex_001','barbell','mdk-a'),o('ex_002','dumbbells','mdk-b'),o('ex_003','barbell','mdk-a'),o('ex_004','cable machine','mdk-c'),o('ex_005','barbell','mdk-d')];
 const klein=paren.map(p=>p[0]),ix={oefeningen:Object.fromEntries(paren.map(([p,v])=>[p.id,v])),videos:{'mdk-a':{},'mdk-b':{},'mdk-c':{},'mdk-d':{}}};
 const v=verdeelGroepen(klein,ix,[{naam:'a',kies:'1 2 3 4 5',video:'a b c d'}]);
 assert.deepEqual(v.fouten,[]);
 // ex_003 is ex_001 onder een andere naam (zelfde toestel, zelfde video); ex_005 heeft hetzelfde toestel en staat achteraan.
 assert.deepEqual(gelijkVoor(klein[0],{...v,index:ix,eigen:{}}),['ex_002','ex_004','ex_005']);
 const fout=verdeelGroepen(klein,ix,[{naam:'a',kies:'1 9',video:'a weg'},{naam:'b',kies:'2',video:'a b',ook:'4'},{naam:'c',kies:'2',video:'',ook:'4'}]);
 assert.equal(fout.fouten.length,3,fout.fouten.join('\n'));
 // Wat een groep noemt en hier niet bestaat, of wat bij geen groep hoort, is geen fout: die oefening krijgt gewoon geen lijst.
 assert.equal(fout.ontbreekt.length,2,fout.ontbreekt.join('\n'));
});

test('eigen gewicht: enkel oefeningen waar geen gewicht bij hoort',()=>{
 const eigen=new Set(extra.lichaamsgewicht),ids=new Set(kiesbaar.map(o=>o.id));
 assert.equal(eigen.size,extra.lichaamsgewicht.length);
 for(const id of eigen){
  assert.ok(ids.has(id),`${id} is te kiezen`);
  const o=opId.get(id);
  assert.ok(!o.cardio,`${o.name_en}: conditie heeft minuten, geen kg`);
  assert.doesNotMatch(o.name_en,/^(Weighted|Barbell|Dumbbell|Kettlebell|Cable|Smith|Machine)\b/,o.name_en);
  assert.doesNotMatch(o.equipment,/dumbbell|kettlebell|cable|smith|plate|landmine|trap bar|medicine/,o.name_en);
 }
 for(const n of [5,14,15,34,39,45,54,100,107,125,141,146,157,160,163,256])if(ids.has(volId(n)))assert.ok(eigen.has(volId(n)),naam(volId(n)));
 for(const n of [1,8,25,27,32,37,41,43,159,166,171,177])assert.ok(!eigen.has(volId(n)),volId(n));
});

test('de groepen: geen twee met dezelfde naam, en een eigen lijst is er een van een kiesbare oefening',()=>{
 assert.equal(new Set(FAMILIES.map(f=>f.naam)).size,FAMILIES.length);
 for(const [van,lijstje] of Object.entries(EIGEN)){
  if(!opId.has(volId(van)))continue;
  assert.ok(verdeling.groep.has(volId(van)),van);
  if(extra.gelijk[volId(van)])assert.deepEqual(extra.gelijk[volId(van)],lijstje.split(' ').map(volId).filter(id=>opId.has(id)).slice(0,5));
 }
});

// Sinds 26/12/2026 krijgt elke oefening haar eigen video. Haar groep blijft die van de video die ze eerst leende.
test('een eigen video hoort bij dezelfde beweging als de video die de oefening eerst leende',()=>{
 for(const [eigen,geleend] of Object.entries(LEENDE)){
  assert.ok(Object.hasOwn(index.videos,eigen),`${eigen} staat in de index`);
  assert.ok(!Object.hasOwn(LEENDE,geleend),`${geleend}: niet twee stappen na elkaar`);
 }
 const trx=opId.get('ex_10501');
 assert.equal(videoNaam(index,trx.id),'mdk-trx-pistol-squat');
 assert.equal(film(trx,index),'mdk-wg-assisted-pistol-squat');
 assert.equal(verdeling.groep.get(trx.id).naam,'squat op één been');
});
