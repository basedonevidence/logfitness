// Eigen bewerkingen van oefentekeningen (12/11/2026). Maxime: "de verborgen oefeningen mogen ook zichtbaar zijn
// voor de klant, als er een animatie ontbreekt maak dan zelf 1". Twee tekeningen bestonden nergens: de Svend Press
// en de Sit-up (Ab-mat). Ze zijn afgeleid van een tekening van Workout Guide (CC BY-SA 4.0): het beeld wordt
// bewerkt en dan opnieuw overgetrokken tot een pad. Hier staat dat het overtrekken klopt, dat de recepten nog
// passen op hun basis, en dat de twee bestanden in de repo zijn wat de recepten maken.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {omtrekken,oppervlak,dunLus,trekOver,alsSegmenten} from '../scripts/trek-over.mjs';
import {schrijfPad,leesPad,padGrenzen} from '../scripts/svg-pad.mjs';
import {RECEPTEN,vingerafdruk,maakEigenTekening,deelpaden,SVEND_VERSCHUIVING} from '../scripts/maak-eigen-oefenbeelden.mjs';
import {geldigeTekening} from '../assets/features/client/oefenbeeld.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const sharp=createRequire(import.meta.url)('sharp');
// Een beeld van breedte bij hoogte; inkt(x, y) zegt per beeldpunt hoeveel inkt er ligt (0 tot 255).
const beeld=(breedte,hoogte,inkt)=>{const data=new Uint8Array(breedte*hoogte);for(let y=0;y<hoogte;y++)for(let x=0;x<breedte;x++)data[y*breedte+x]=inkt(x,y);return {data,breedte,hoogte};};

test('overtrekken: een blok wordt één gesloten omtrek op de rand van zijn beeldpunten',()=>{
 // Beeldpunten 2 tot 5 (x) en 1 tot 3 (y) zijn inkt: de omtrek loopt halverwege naar de buren, dus van 2 tot 6 en van 1 tot 4.
 const b=beeld(9,6,(x,y)=>x>=2&&x<=5&&y>=1&&y<=3?255:0);
 const lussen=omtrekken(b.data,b.breedte,b.hoogte);
 assert.equal(lussen.length,1);
 const xs=lussen[0].map(p=>p[0]),ys=lussen[0].map(p=>p[1]);
 assert.ok(Math.abs(Math.min(...xs)-2)<0.01&&Math.abs(Math.max(...xs)-6)<0.01,`x van ${Math.min(...xs)} tot ${Math.max(...xs)}`);
 assert.ok(Math.abs(Math.min(...ys)-1)<0.01&&Math.abs(Math.max(...ys)-4)<0.01,`y van ${Math.min(...ys)} tot ${Math.max(...ys)}`);
 // De hoeken zijn afgesneden (elk een halve driehoek van een half beeldpunt): 4 x 3 min 4 x 1/8.
 assert.ok(Math.abs(Math.abs(oppervlak(lussen[0]))-11.5)<0.05,String(oppervlak(lussen[0])));
 // Een zachte rand (grijswaarde) legt de omtrek tussen de beeldpunten in: beeldpunt 2 is voor driekwart inkt
 // (191 van 255), dus de rand ligt ongeveer een kwart in dat beeldpunt en niet op de grens ervan.
 const zacht=beeld(8,5,(x,y)=>y>=1&&y<=3?(x===2?191:x>=3&&x<=5?255:0):0);
 const links=Math.min(...omtrekken(zacht.data,zacht.breedte,zacht.hoogte)[0].map(p=>p[0]));
 assert.ok(links>2.1&&links<2.3,`linkerrand op ${links}`);
});

test('overtrekken: een gat is een eigen lus, en twee hoeken die elkaar schuin raken hangen alleen samen als er inkt tussen ligt',()=>{
 const ring=beeld(12,12,(x,y)=>x>=2&&x<=9&&y>=2&&y<=9&&!(x>=5&&x<=6&&y>=5&&y<=6)?255:0);
 const lussen=omtrekken(ring.data,ring.breedte,ring.hoogte).sort((a,b)=>Math.abs(oppervlak(b))-Math.abs(oppervlak(a)));
 assert.equal(lussen.length,2);
 // Het blok van 8 bij 8 en het gat van 2 bij 2, elk met vier afgesneden hoeken van een achtste.
 assert.ok(Math.abs(Math.abs(oppervlak(lussen[0]))-63.5)<0.1,String(oppervlak(lussen[0])));assert.ok(Math.abs(Math.abs(oppervlak(lussen[1]))-3.5)<0.1,String(oppervlak(lussen[1])));
 // De draairichting van een lus doet er niet toe: de app tekent met fill-rule evenodd.
 // Twee losse beeldpunten schuin tegenover elkaar: twee lussen. Met inkt in het midden van het vakje: één.
 const schuin=beeld(4,4,(x,y)=>(x===1&&y===1)||(x===2&&y===2)?255:0);
 assert.equal(omtrekken(schuin.data,4,4).length,2);
 const verbonden=beeld(4,4,(x,y)=>(x===1&&y===1)||(x===2&&y===2)?255:(x===2&&y===1)||(x===1&&y===2)?100:0);
 assert.equal(omtrekken(verbonden.data,4,4).length,1);
 // Niets of alles: geen omtrek, of één rond het hele beeld.
 assert.equal(omtrekken(new Uint8Array(16),4,4).length,0);
 assert.equal(omtrekken(new Uint8Array(16).fill(255),4,4).length,1);
});

test('uitdunnen houdt de vorm binnen de tolerantie en laat hoeken staan',()=>{
 // Een vierkant met honderd punten per zijde: na uitdunnen blijven de vier hoeken over.
 const vierkant=[];
 for(let i=0;i<100;i++)vierkant.push([i,0]);for(let i=0;i<100;i++)vierkant.push([100,i]);for(let i=0;i<100;i++)vierkant.push([100-i,100]);for(let i=0;i<100;i++)vierkant.push([0,100-i]);
 const dun=dunLus(vierkant,0.5);
 assert.equal(dun.length,4);assert.ok(Math.abs(Math.abs(oppervlak(dun))-10000)<1e-6);
 // Een cirkel: elk weggelaten punt ligt dichter dan de tolerantie bij de nieuwe lijn.
 const cirkel=Array.from({length:720},(_,i)=>[50+40*Math.cos(i*Math.PI/360),50+40*Math.sin(i*Math.PI/360)]);
 const rond=dunLus(cirkel,0.2);
 assert.ok(rond.length>20&&rond.length<80,String(rond.length));
 const afstand=([px,py],[ax,ay],[bx,by])=>{const dx=bx-ax,dy=by-ay,t=Math.min(1,Math.max(0,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(px-ax-t*dx,py-ay-t*dy);};
 for(const p of cirkel)assert.ok(Math.min(...rond.map((a,i)=>afstand(p,a,rond[(i+1)%rond.length])))<=0.2+1e-9);
 assert.deepEqual(dunLus([[0,0],[1,0],[1,1]],0.5),[[0,0],[1,0],[1,1]],'een driehoek blijft een driehoek');
});

test('van beeld naar pad: op schaal, zonder spikkels, in een vaste volgorde, en leesbaar voor de app',()=>{
 // Twee blokken op schaal 4, en een spikkel van één beeldpunt die wegvalt.
 const b=beeld(80,40,(x,y)=>(x>=8&&x<32&&y>=8&&y<24)||(x>=48&&x<72&&y>=4&&y<12)||(x===40&&y===30)?255:0);
 const lussen=trekOver({...b,schaal:4,tolerantie:0.05,kleinste:0.5});
 assert.equal(lussen.length,2);
 // Van boven naar onder: het hoge blok rechts eerst.
 assert.ok(lussen[0][0][0]>10&&lussen[1][0][0]<10);
 const pad=schrijfPad(alsSegmenten(lussen),1);
 assert.match(pad,/^M[\d\s.\-Mlz]+$/);assert.equal((pad.match(/M/g)||[]).length,2);assert.equal((pad.match(/z/g)||[]).length,2);
 const grenzen=padGrenzen(leesPad(pad));
 assert.deepEqual([grenzen.minX,grenzen.minY,grenzen.maxX,grenzen.maxY].map(v=>Math.round(v)),[2,1,18,6]);
 assert.ok(geldigeTekening({vb:[0,0,20],f:[pad]}));
 // Twee keer overtrekken geeft exact hetzelfde.
 assert.equal(schrijfPad(alsSegmenten(trekOver({...b,schaal:4,tolerantie:0.05,kleinste:0.5})),1),pad);
});

// --- de twee eigen tekeningen -----------------------------------------------------------------------------------
const beschrijving=JSON.parse(lees('scripts/eigen-oefenbeelden.json')).tekeningen;
// Hoeveel inkt ligt er in een rechthoek van het tekenvlak? De tekening wordt op 2 beeldpunten per eenheid getekend.
async function inktIn(d,[x0,y0,x1,y1]){
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024"><rect width="512" height="512" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`;
 const {data,info}=await sharp(Buffer.from(svg)).flatten({background:'#000'}).greyscale().raw().toBuffer({resolveWithObject:true});
 let n=0;for(let y=Math.round(y0*2);y<Math.round(y1*2);y++)for(let x=Math.round(x0*2);x<Math.round(x1*2);x++)if(data[y*info.width+x]>=128)n++;
 return n;
}

test('elk recept past nog op zijn basistekening',()=>{
 assert.deepEqual(Object.keys(RECEPTEN).sort(),['ab-mat-sit-up','svend-press']);
 for(const [slug,recept] of Object.entries(RECEPTEN)){
  assert.equal(typeof recept.maak,'function',slug);
  assert.match(recept.naam,/\S/);assert.match(recept.wijziging,/^[A-Z].{30,200}\.$/,slug);
  // Verandert de basis (een nieuwe versie van Workout Guide), dan moet het recept nagekeken worden.
  assert.equal(vingerafdruk(lees(`data/exercise-art/${recept.basis}.json`)),recept.vingerafdruk,`${slug}: de basistekening ${recept.basis} is veranderd`);
  assert.deepEqual(beschrijving[slug],{naam:recept.naam,basis:recept.basis,vingerafdruk:recept.vingerafdruk,wijziging:recept.wijziging});
 }
 // De recepten rekenen op vaste deelpaden van de basis: de buitenomtrek eerst.
 const pallof=JSON.parse(lees('data/exercise-art/pallof-press.json')).f.map(deelpaden);
 assert.deepEqual(pallof.map(delen=>delen.length),[138,298]);
 const grens=d=>{const g=padGrenzen(leesPad(d));return [g.minX,g.minY,g.maxX,g.maxY].map(Math.round);};
 assert.deepEqual(grens(pallof[0][0]),[88,12,464,477],'deelpad 0 is de buitenomtrek van figuur en toestel');
 assert.deepEqual(grens(pallof[0][22]),[117,119,239,203],'deelpad 22 is het vlak van arm en vuist');
});

test('de Svend Press: het toestel en de kabel zijn weg, de schijf ligt rond de handen, het figuur is onaangeroerd',async()=>{
 const t=JSON.parse(lees('data/exercise-art/svend-press.json')),basis=JSON.parse(lees('data/exercise-art/pallof-press.json'));
 assert.ok(geldigeTekening(t));assert.equal(t.f.length,2);assert.deepEqual(Object.keys(t),['vb','f']);
 for(const d of t.f)assert.doesNotMatch(d,/\.\d{2}/,'hoogstens één decimaal');
 // Zonder het toestel staat het figuur in het midden: elk vak van de basis ligt in de bewerking zoveel naar rechts.
 const DX=SVEND_VERSCHUIVING,hier=([x0,y0,x1,y1])=>[x0+DX,y0,x1+DX,y1];
 assert.equal(DX,75);
 for(const i of [0,1]){
  // Rechts van het figuur stond het toestel, met de kabel van de elleboog ernaartoe: daar ligt geen inkt meer.
  assert.ok(await inktIn(basis.f[i],[262,0,512,512])>5000,'de basis had daar een toestel');
  assert.equal(await inktIn(t.f[i],hier([262,0,512-DX,512])),0,`pose ${i+1}: het toestel is weg`);
  assert.ok(await inktIn(basis.f[i],[233,178,262,202])>100,'de basis had daar de kabel');
  assert.equal(await inktIn(t.f[i],hier([233,178,262,202])),0,`pose ${i+1}: de kabel is weg`);
  // Benen en hoofd zijn niet bewerkt: daar ligt evenveel inkt als in de basis (op het overtrekken na).
  for(const vak of [[90,300,262,490],[150,30,210,118]]){
   const voor=await inktIn(basis.f[i],vak),na=await inktIn(t.f[i],hier(vak));
   assert.ok(voor>1000&&Math.abs(na-voor)/voor<0.02,`pose ${i+1}, vak ${vak}: ${voor} naar ${na}`);
  }
 }
 // De schijf: links van de vuist, waar in de basis niets lag, ligt nu de rand van de schijf.
 assert.equal(await inktIn(basis.f[0],[100,150,111,222]),0);assert.ok(await inktIn(t.f[0],hier([100,150,111,222]))>300);
 assert.equal(await inktIn(basis.f[1],[54,136,68,210]),0);assert.ok(await inktIn(t.f[1],hier([54,136,68,210]))>250);
 // Het kader omsluit alleen nog het figuur met de schijf, en dat staat er midden in.
 const [x,,zijde]=t.vb,g=t.f.map(d=>padGrenzen(leesPad(d))),midden=(Math.min(...g.map(b=>b.minX))+Math.max(...g.map(b=>b.maxX)))/2;
 assert.ok(zijde<basis.vb[2],`kader ${t.vb}`);
 assert.ok(Math.abs(midden-(x+zijde/2))<4,`het figuur staat ${Math.round(midden-(x+zijde/2))} naast het midden`);
});

test('de Sit-up (Ab-mat): de schijf is weg, de hand vooraan ligt nog op de borst, het matje ligt onder de onderrug',async()=>{
 const t=JSON.parse(lees('data/exercise-art/ab-mat-sit-up.json')),basis=JSON.parse(lees('data/exercise-art/weighted-crunch.json'));
 assert.ok(geldigeTekening(t));assert.equal(t.f.length,2);
 // Waar de naaf van de schijf zat en waar de achterste hand de rand vasthield, ligt geen inkt meer.
 assert.ok(await inktIn(basis.f[0],[304,190,334,220])>150);assert.equal(await inktIn(t.f[0],[304,190,334,220]),0);
 assert.ok(await inktIn(basis.f[0],[268,162,304,230])>800);assert.equal(await inktIn(t.f[0],[268,162,304,230]),0);
 assert.ok(await inktIn(basis.f[1],[330,244,356,270])>150);assert.equal(await inktIn(t.f[1],[330,244,356,270]),0);
 assert.ok(await inktIn(basis.f[1],[305,224,330,258])>500);assert.equal(await inktIn(t.f[1],[305,224,330,258]),0);
 // De vingers van de hand vooraan, de arm en de benen zijn gebleven (op het overtrekken na).
 for(const [i,vak] of [[0,[344,204,356,226]],[0,[380,200,460,300]],[0,[40,230,250,470]],[1,[364,252,392,280]],[1,[40,210,250,470]]]){
  const voor=await inktIn(basis.f[i],vak),na=await inktIn(t.f[i],vak);
  assert.ok(voor>300&&Math.abs(na-voor)/voor<0.04,`pose ${i+1}, vak ${vak}: ${voor} naar ${na}`);
 }
 // Het matje: onder de onderrug lag in de basis niets.
 assert.equal(await inktIn(basis.f[0],[372,362,404,388]),0);assert.ok(await inktIn(t.f[0],[372,362,404,388])>150);
 assert.equal(await inktIn(basis.f[1],[340,382,400,396]),0);assert.ok(await inktIn(t.f[1],[340,382,400,396])>150);
});

test('de bestanden in de repo zijn wat de recepten maken',async()=>{
 // Opnieuw maken en vergelijken als beeld: een andere versie van de beeldbibliotheek mag een haar verschillen.
 for(const slug of Object.keys(RECEPTEN)){
  const bewaard=JSON.parse(lees(`data/exercise-art/${slug}.json`)),nieuw=await maakEigenTekening(slug);
  assert.deepEqual(nieuw.vb,bewaard.vb,slug);
  for(const i of [0,1]){
   const tel=async d=>{const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024"><rect width="512" height="512" fill="#000"/><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`;return (await sharp(Buffer.from(svg)).flatten({background:'#000'}).greyscale().raw().toBuffer());};
   const a=await tel(bewaard.f[i]),b=await tel(nieuw.f[i]);let anders=0,inkt=0;
   for(let k=0;k<a.length;k++){if(a[k]>=128)inkt++;if((a[k]>=128)!==(b[k]>=128))anders++;}
   assert.ok(inkt>20000&&anders/inkt<0.01,`${slug}, pose ${i+1}: ${anders} van ${inkt} beeldpunten anders`);
  }
 }
});
