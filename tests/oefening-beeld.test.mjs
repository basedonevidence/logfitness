// De kleine beelden naast de oefeningen (22/12/2026, nr. 35): data/oefening-beeld/<video>.jpg, één per video in de index.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import sharp from 'sharp';
import {BEELD_MAP,DUN,KEUZE_PAD,MAAT,VIDEO,dikker,kiesBeeld,lijnkracht,snijUit,uitsnede,verdeel,verklein,verschil} from '../scripts/maak-oefening-beeld.mjs';

const index=JSON.parse(readFileSync(new URL('../data/exercise-video/index.json',import.meta.url),'utf8')),videos=Object.keys(index.videos);

test('elke video in de index heeft een beeld, en er staat niets te veel',()=>{
 assert.deepEqual(readdirSync(BEELD_MAP).filter(f=>!f.startsWith('.')).sort(),videos.map(v=>`${v}.jpg`).sort());
 for(const v of videos)assert.match(v,/^[a-z0-9-]+$/,'de naam staat zo in het adres van het beeld');
});

test('de beelden zijn klein genoeg om mee te publiceren',()=>{
 const groottes=videos.map(v=>[v,statSync(`${BEELD_MAP}/${v}.jpg`).size]);
 for(const [v,g] of groottes)assert.ok(g>800&&g<8*1024,`${v}: ${g} bytes`);
 assert.ok(groottes.reduce((s,[,g])=>s+g,0)<2.5*1024*1024,'samen onder 2,5 MB');
});

test(`elk beeld is vierkant, ${MAAT} px, zwarte lijn op wit en niet leeg`,async()=>{
 const mis=[];
 await verdeel(videos,async v=>{
  const {data,info}=await sharp(`${BEELD_MAP}/${v}.jpg`).greyscale().raw().toBuffer({resolveWithObject:true}),n=info.width*info.height;
  const deel=mag=>data.filter(mag).length/n,donker=deel(p=>p<110),wit=deel(p=>p>235),lijn=lijnkracht(data);
  // Een lijn die lichtgrijs is geworden, zie je op een telefoon niet: vandaar de kracht van de lijn.
  if(info.width!==MAAT||info.height!==MAAT||donker<0.01||donker>0.35||wit<0.45||lijn<DUN-0.06)mis.push(`${v}: ${info.width}x${info.height}, donker ${donker.toFixed(3)}, wit ${wit.toFixed(3)}, lijn ${lijn.toFixed(2)}`);
 },8);
 assert.deepEqual(mis,[]);
});

test('de met de hand gekozen momenten horen bij een bestaande video',()=>{
 const {keuze}=JSON.parse(readFileSync(KEUZE_PAD,'utf8'));
 for(const [v,k] of Object.entries(keuze)){
  assert.ok(Object.hasOwn(index.videos,v),v);
  assert.ok(Number.isFinite(k.seconde)||k.vak,v);
  if(k.seconde!==undefined)assert.ok(k.seconde>=0&&k.seconde<30,v);
  if(k.vak)assert.ok(k.vak.length===3&&k.vak.every(Number.isFinite)&&k.vak[2]>=100&&k.vak[2]<=VIDEO,v);
 }
});

test('het gekozen beeld ligt ver van de beginstand, op een stil moment',()=>{
 const vlak=n=>new Float32Array(4).fill(n);
 assert.equal(kiesBeeld([0,2,6,10,10,10,5,0].map(vlak)),4,'midden in de stilstand, niet tijdens de weg ernaartoe');
 assert.equal(kiesBeeld([vlak(0),vlak(1)]),0);
 assert.equal(verschil(vlak(1),vlak(4)),3);
});

test('een dunne lijn wordt aan alle kanten dikker',()=>{
 const wit=Buffer.alloc(25,255);wit[12]=0;
 assert.deepEqual([...dikker(wit,5)].map((p,i)=>p?null:i).filter(i=>i!==null),[7,11,12,13,17]);
 assert.equal(lijnkracht(Buffer.from([0,200,255,255])),0.5);assert.equal(lijnkracht(Buffer.from([255,255])),0);
});

test('de uitsnede volgt de figuur en niet de grondlijn',()=>{
 const pix=Buffer.alloc(VIDEO*VIDEO,255),zet=(x0,x1,y0,y1)=>{for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)pix[y*VIDEO+x]=0;};
 zet(200,280,100,399);zet(10,470,400,402);
 const v=uitsnede(pix);
 assert.ok(v.zijde>300&&v.zijde<360,`${v.zijde}`);
 assert.ok(v.x>50&&v.x+v.zijde<430,'de lange streep telt in de breedte niet mee');
 assert.equal(snijUit(pix,{x:-10,y:-10,zijde:20}).length,400);
 assert.deepEqual(uitsnede(Buffer.alloc(VIDEO*VIDEO,255)),{x:0,y:0,zijde:VIDEO},'een leeg beeld blijft heel');
 assert.equal(verklein(pix).length,3600);
});
