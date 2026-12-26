#!/usr/bin/env node
// Maakt het kleine beeld naast elke oefening (nr. 35 van de werklijst, beslist door Max op 22/12/2026), uit de eigen
// video's in data/exercise-video/. Eén beeld per video, in data/oefening-beeld/<video>.jpg: vierkant, 160 px, zwarte lijn
// op wit zoals de video zelf (keuze van Max, 16/12/2026).
//
//   node scripts/maak-oefening-beeld.mjs [--opnieuw] [--plaat <map>] [<video> …]
//
//   zonder naam    elke video uit de index waarvan het beeld nog ontbreekt; met --opnieuw allemaal
//   --plaat <map>  maakt ook overzichtsplaten (contactvellen met de naam erbij) om na te kijken; die map hoort buiten de repo
//
// Welk beeld: het beeld dat het meest verschilt van het eerste, op het moment dat de beweging even stilstaat (onderaan de
// squat, armen zijwaarts omhoog). Rond de figuur wordt strak uitgesneden, zodat je de beweging ook op 48 px herkent; de
// grondlijn telt daarbij niet mee. Nagekeken op platen van alle video's. Waar een ander moment duidelijker is, of waar een
// muur, een paal of een bal ver weg de figuur klein maakt, staat het in scripts/oefening-beeld-keuze.json: per video de
// seconde en, als het nodig is, het vak [links, boven, zijde] in punten van de video (480 × 480).
// Een heel dunne tekening krijgt eerst dikkere lijnen, anders verbleekt ze op klein formaat.
// Beelden die niet meer in de index staan, worden gewist. Nodig: ffmpeg (in PATH of via FFMPEG=<pad>).
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,rmSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
export const VIDEO_MAP=join(ROOT,'data','exercise-video');
export const BEELD_MAP=join(ROOT,'data','oefening-beeld');
export const KEUZE_PAD=join(ROOT,'scripts','oefening-beeld-keuze.json');
const FFMPEG=process.env.FFMPEG||'ffmpeg';
export const MAAT=160,VIDEO=480,FPS=12,KWALITEIT=82;
const BLOK=8,KLEIN=VIDEO/BLOK,TEGELIJK=6;

// Een beeld verkleind tot 60 × 60 blokjes: genoeg om beelden te vergelijken, en ongevoelig voor ruis in de lijnen.
export function verklein(pix){
 const uit=new Float32Array(KLEIN*KLEIN);
 for(let y=0;y<VIDEO;y++)for(let x=0;x<VIDEO;x++)uit[((y/BLOK)|0)*KLEIN+((x/BLOK)|0)]+=255-pix[y*VIDEO+x];
 for(let i=0;i<uit.length;i++)uit[i]/=BLOK*BLOK;
 return uit;
}
export function verschil(a,b){let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length;}

// Het nummer van het beeld waarin de beweging het best te zien is: ver van de beginstand, en zo stil mogelijk.
export function kiesBeeld(klein){
 if(klein.length<3)return 0;
 const ver=klein.map(k=>verschil(klein[0],k)),top=Math.max(...ver);
 let beste=0,laagste=Infinity;
 for(let i=1;i<klein.length-1;i++){
  if(ver[i]<top*0.93)continue;
  const tempo=verschil(klein[i-1],klein[i+1]);
  if(tempo<laagste-1e-6){laagste=tempo;beste=i;}
 }
 return beste;
}

// Het vierkant rond de figuur. De grondlijn loopt vaak veel verder dan de figuur en zou ze klein maken: die telt in de
// breedte niet mee.
export function uitsnede(pix,rand=0.06){
 const inkt=(x,y)=>pix[y*VIDEO+x]<170;
 let onder=-1;
 const langste=new Int32Array(VIDEO);
 for(let y=0;y<VIDEO;y++){
  let loop=0,gat=0,best=0;
  for(let x=0;x<VIDEO;x++){
   if(inkt(x,y)){loop+=gat+1;gat=0;onder=y;if(loop>best)best=loop;}
   else if(loop&&++gat>2){loop=0;gat=0;}
  }
  langste[y]=best;
 }
 if(onder<0)return {x:0,y:0,zijde:VIDEO};
 // De laagste lange streep, dicht bij de onderkant: de grond.
 let grond=-1;
 for(let y=onder;y>onder-VIDEO*0.07&&y>=0;y--)if(langste[y]>=VIDEO*0.3){grond=y;break;}
 let x0=VIDEO,x1=-1,y0=VIDEO,y1=-1;
 for(let y=0;y<VIDEO;y++){
  const opGrond=grond>=0&&Math.abs(y-grond)<=4;
  for(let x=0;x<VIDEO;x++)if(inkt(x,y)){
   if(y<y0)y0=y;if(y>y1)y1=y;
   if(!opGrond){if(x<x0)x0=x;if(x>x1)x1=x;}
  }
 }
 if(x1<0){x0=0;x1=VIDEO-1;}
 const zijde=Math.ceil(Math.max(x1-x0+1,y1-y0+1)*(1+2*rand));
 return {x:Math.round((x0+x1)/2-zijde/2),y:Math.round((y0+y1)/2-zijde/2),zijde};
}

// De uitsnede zelf; wat buiten de video valt, is wit.
export function snijUit(pix,{x,y,zijde}){
 const uit=Buffer.alloc(zijde*zijde,255);
 for(let r=0;r<zijde;r++){
  const vy=y+r;if(vy<0||vy>=VIDEO)continue;
  for(let k=0;k<zijde;k++){const vx=x+k;if(vx>=0&&vx<VIDEO)uit[r*zijde+k]=pix[vy*VIDEO+vx];}
 }
 return uit;
}

// Hoe zwart de lijnen in een klein beeld nog zijn: het deel van de inkt dat echt donker is. Een dunne lijn wordt bij het
// verkleinen lichtgrijs (0,1), een gewone lijn blijft zwart (0,4 en meer).
export const DUN=0.3;
export function lijnkracht(klein){let donker=0,inkt=0;for(const p of klein){if(p<110)donker++;if(p<=235)inkt++;}return inkt?donker/inkt:0;}
// Elke lijn aan alle kanten één punt dikker.
export function dikker(pix,zijde){
 const uit=Buffer.from(pix);
 for(let y=0;y<zijde;y++)for(let x=0;x<zijde;x++){
  const i=y*zijde+x;let m=pix[i];
  if(x>0&&pix[i-1]<m)m=pix[i-1];if(x<zijde-1&&pix[i+1]<m)m=pix[i+1];
  if(y>0&&pix[i-zijde]<m)m=pix[i-zijde];if(y<zijde-1&&pix[i+zijde]<m)m=pix[i+zijde];
  uit[i]=m;
 }
 return uit;
}

function beelden(video){
 return new Promise((klaar,fout)=>{
  const p=spawn(FFMPEG,['-nostdin','-v','error','-i',video,'-map','0:v:0','-vf',`fps=${FPS},scale=${VIDEO}:${VIDEO},format=gray`,'-f','rawvideo','-'],{stdio:['ignore','pipe','pipe']});
  const stukken=[];let klacht='';
  p.stdout.on('data',d=>stukken.push(d));p.stderr.on('data',d=>{klacht+=d;});
  p.on('error',fout);
  p.on('close',code=>{
   if(code!==0)return fout(new Error(`${video}: ${klacht}`));
   const alles=Buffer.concat(stukken),per=VIDEO*VIDEO,uit=[];
   for(let b=0;b+per<=alles.length;b+=per)uit.push(alles.subarray(b,b+per));
   uit.length?klaar(uit):fout(new Error(`${video}: geen beelden`));
  });
 });
}

export async function maakBeeld(sharp,video,keuze={}){
 const reeks=await beelden(join(VIDEO_MAP,`${video}.mp4`));
 const nummer=Number.isFinite(keuze.seconde)?Math.min(reeks.length-1,Math.max(0,Math.round(keuze.seconde*FPS))):kiesBeeld(reeks.map(verklein));
 const vak=keuze.vak?{x:keuze.vak[0],y:keuze.vak[1],zijde:keuze.vak[2]}:uitsnede(reeks[nummer]);
 // Lijnen iets donkerder en de achtergrond helemaal wit: leesbaar op klein formaat, en een kleiner bestand.
 const maak=stuk=>sharp(stuk,{raw:{width:vak.zijde,height:vak.zijde,channels:1}}).resize(MAAT,MAAT,{kernel:'lanczos3'}).linear(1.45,-1.45*255+262).toColourspace('b-w');
 let stuk=snijUit(reeks[nummer],vak),keren=0;
 // Een dunne tekening zou op een klein scherm verbleken: dan worden de lijnen eerst dikker, hoogstens twee keer.
 while(keren<2&&lijnkracht(await maak(stuk).raw().toBuffer())<DUN){stuk=dikker(stuk,vak.zijde);keren++;}
 return {jpg:await maak(stuk).jpeg({quality:KWALITEIT,mozjpeg:true}).toBuffer(),nummer,seconde:nummer/FPS,aantal:reeks.length,vak,keren};
}

// Zes tegelijk: rond een minuut voor alle video's.
export async function verdeel(lijst,werk,tegelijk=TEGELIJK){
 let i=0;
 await Promise.all(Array.from({length:Math.min(tegelijk,lijst.length)},async()=>{while(i<lijst.length){const n=i++;await werk(lijst[n],n);}}));
}

const PLAAT_KOL=12,PLAAT_RIJ=8,NAAMHOOGTE=30;
async function maakPlaten(sharp,map,namen){
 mkdirSync(map,{recursive:true});
 const per=PLAAT_KOL*PLAAT_RIJ,ontsnap=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
 for(let p=0;p*per<namen.length;p++){
  const deel=namen.slice(p*per,(p+1)*per),lagen=[];
  let svg='';
  deel.forEach((naam,i)=>{
   const x=(i%PLAAT_KOL)*(MAAT+8),y=((i/PLAAT_KOL)|0)*(MAAT+NAAMHOOGTE+8);
   lagen.push({input:join(BEELD_MAP,`${naam}.jpg`),left:x+4,top:y+4});
   const kort=naam.replace(/^mdk-/,''),regels=[kort.slice(0,26),kort.slice(26,52)].filter(Boolean);
   svg+=regels.map((t,r)=>`<text x="${x+4}" y="${y+MAAT+17+r*13}" font-family="Helvetica" font-size="12" fill="#fff">${ontsnap(t)}</text>`).join('');
  });
  const w=PLAAT_KOL*(MAAT+8),h=PLAAT_RIJ*(MAAT+NAAMHOOGTE+8);
  lagen.push({input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`),left:0,top:0});
  await sharp({create:{width:w,height:h,channels:3,background:'#141414'}}).composite(lagen).jpeg({quality:85}).toFile(join(map,`plaat-${String(p+1).padStart(2,'0')}.jpg`));
 }
}

async function main(){
 const {default:sharp}=await import('sharp');
 const argv=process.argv.slice(2),namen=[];
 let opnieuw=false,plaat=null;
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--opnieuw')opnieuw=true;
  else if(argv[i]==='--plaat')plaat=argv[++i];
  else if(argv[i].startsWith('--'))throw new Error(`onbekende optie: ${argv[i]}`);
  else namen.push(argv[i]);
 }
 const videos=Object.keys(JSON.parse(readFileSync(join(VIDEO_MAP,'index.json'),'utf8')).videos),bekend=new Set(videos);
 for(const n of namen)if(!bekend.has(n))throw new Error(`geen video met deze naam: ${n}`);
 const keuzes=JSON.parse(readFileSync(KEUZE_PAD,'utf8')).keuze;
 for(const n of Object.keys(keuzes))if(!bekend.has(n))throw new Error(`oefening-beeld-keuze.json: geen video met deze naam: ${n}`);
 mkdirSync(BEELD_MAP,{recursive:true});
 for(const f of readdirSync(BEELD_MAP))if(!bekend.has(f.replace(/\.jpg$/,'')))rmSync(join(BEELD_MAP,f));
 const lijst=namen.length?namen:videos.filter(v=>opnieuw||!existsSync(join(BEELD_MAP,`${v}.jpg`)));
 await verdeel(lijst,async v=>{const {jpg}=await maakBeeld(sharp,v,keuzes[v]);writeFileSync(join(BEELD_MAP,`${v}.jpg`),jpg);});
 const groottes=videos.map(v=>statSync(join(BEELD_MAP,`${v}.jpg`)).size),som=groottes.reduce((a,b)=>a+b,0);
 console.log(`${lijst.length} beelden gemaakt; ${videos.length} samen ${(som/1048576).toFixed(2)} MB, gemiddeld ${(som/videos.length/1024).toFixed(1)} kB, grootste ${(Math.max(...groottes)/1024).toFixed(1)} kB.`);
 if(plaat)await maakPlaten(sharp,plaat,videos);
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await main();
