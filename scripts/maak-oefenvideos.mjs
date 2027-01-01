#!/usr/bin/env node
// Maakt de oefenvideo's met uitleg voor achter de knop "Uitvoering" (wens Maxime, 14/12/2026), in data/exercise-video/:
//   <video>.mp4          de korte video van de beweging: zwarte lijn op wit (keuze Max 16/12), vierkant rond de figuur, 480 px,
//                        12 beelden per seconde, zonder geluid (de app speelt hem in een lus)
//   uitleg/<video>.mp4   de gemonteerde uitlegvideo, waar die er is en goed is (zwart op wit zoals gemonteerd), breed
//   uitleg-hoog/…        dezelfde uitlegvideo, hoog voor een telefoon rechtop (720x1280)
//   index.json           per oefening-id de video, en per video de tekst die de app eronder toont
// De video's zijn eigen werk: met Grok gemaakt en door Maxime nagekeken.
//
//   node scripts/maak-oefenvideos.mjs --lijst <app-lijst.json> --tekst <copy.json> --ruw <map ruwe video's> \
//        [--uitleg <map gemonteerde uitlegvideo's>] [--klaar <map>] [--opnieuw] [--meet <video> …]
//
//   --lijst    de nagekeken video's: { <video>: { tekst, uitlegvideo, oefeningen: [ex_…], van: ex_… } }; alleen die gaan mee.
//              van = de oefening waarvoor de video gemaakt is (mag ontbreken); de andere lenen haar
//   --tekst    de uitlegtekst per video: naam, intro, spieren, hulpspieren, materiaal, cues[].tekst, fouten
//   --ruw      map met <video>.mp4 (de ruwe Grok-video, zwarte lijn op wit)
//   --uitleg   map met <video>.mp4 (de gemonteerde uitlegvideo); zonder deze optie geen uitlegvideo's
//   --klaar    map met breed/<video>.mp4 en hoog/<video>.mp4, al op maat gemaakt: die worden gekopieerd, niet omgezet
//   --opnieuw  ook video's die al bestaan opnieuw omzetten (anders alleen wat ontbreekt)
//   --meet     alleen deze uitlegvideo's omzetten naar een tijdelijke map en de grootte tonen, niets schrijven
//
// Een id uit de open oefenlijst (vanaf ex_10001) die de app al onder een ander nummer heeft, wordt dat nummer
// (zelfde in scripts/open-oefenlijst-in-app.json); de andere staan met hetzelfde nummer in data/exercises.json.
// Alleen oefeningen die in data/exercises.json staan, komen in de index; de andere worden gemeld en overgeslagen.
// Een video zonder één zo'n oefening wordt niet omgezet. Video's die niet meer in de lijst staan, worden gewist.
// Nodig: ffmpeg (in PATH of via FFMPEG=<pad>).
import {readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,readdirSync,statSync,rmSync,mkdtempSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
export const VIDEO_MAP=join(ROOT,'data','exercise-video');
const FFMPEG=process.env.FFMPEG||'ffmpeg';
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Instellingen van de uitlegvideo: gemeten op 14/12 (grotendeels stilstaande beelden, dus klein te krijgen).
export const UITLEG={breedte:960,hoogte:540,fps:12,crf:34};

const korteTekst=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
const lijstTekst=(v,max)=>(Array.isArray(v)?v:[]).map(x=>korteTekst(typeof x==='string'?x:x?.tekst,max)).filter(Boolean);

// De tekst zoals de app hem toont: alleen de velden die op het scherm komen.
export function appTekst(c){
 if(!c)return null;
 const uit={naam:korteTekst(c.naam,120),intro:korteTekst(c.intro,600),spieren:lijstTekst(c.spieren,60),
  hulpspieren:lijstTekst(c.hulpspieren,60),materiaal:korteTekst(c.materiaal,160),cues:lijstTekst(c.cues,160),fouten:lijstTekst(c.fouten,200)};
 for(const k of Object.keys(uit))if(Array.isArray(uit[k])?!uit[k].length:!uit[k])delete uit[k];
 return Object.keys(uit).length?uit:null;
}

// De index: per oefening-id de video, per video of er een uitlegvideo is, of die ook hoog bestaat, voor welke oefening ze gemaakt
// is en de tekst. Zuiver: geen bestanden.
// los: de video's waar geen oefening uit de lijst (meer) bij hoort; koppelOpNaam kan ze nog nodig hebben.
export function maakIndex({lijst,teksten,bestaandeIds,metUitleg,hoog=new Set(),vertaling={}}){
 const oefeningen={},videos={},los={},overgeslagen=[];
 for(const [video,info] of Object.entries(lijst).sort(([a],[b])=>a.localeCompare(b))){
  if(!SLUG.test(video))throw new Error(`ongeldige videonaam: ${video}`);
  const ids=[...new Set((info.oefeningen||[]).map(id=>Object.hasOwn(vertaling,id)?vertaling[id]:id))].filter(id=>{const ok=bestaandeIds.has(id);if(!ok)overgeslagen.push({video,id});return ok;});
  const v={uitleg:Boolean(metUitleg&&info.uitlegvideo)};
  if(v.uitleg&&hoog.has(video))v.hoog=true;
  // Bij de oefeningen die de video lenen, toont de Android-app wat er anders is; bij de oefening zelf niet.
  const van=Object.hasOwn(vertaling,info.van)?vertaling[info.van]:info.van;
  if(van&&ids.includes(van))v.van=van;
  const tekst=info.tekst?appTekst(teksten[video]):null;
  if(tekst)v.tekst=tekst;
  (ids.length?videos:los)[video]=v;
  for(const id of ids){
   if(oefeningen[id]&&oefeningen[id]!==video)throw new Error(`${id} staat bij twee video's: ${oefeningen[id]} en ${video}`);
   oefeningen[id]=video;
  }
 }
 return {index:{versie:1,oefeningen,videos},overgeslagen,los};
}

// De oefeningen van Workout Guide zonder video (nr. 32, 22/12/2026): draagt er een video exact hun naam, dan hoort die
// erbij. Die drie niet: de video doet ze met een elastiek of met dumbbells, de oefening in de app is op een toestel.
const ANDER_MATERIAAL=new Set(['ex_169','ex_173','ex_184']);
// Dat geldt ook voor een losse video: haar oefening uit de lijst kreeg intussen een eigen video, maar deze heeft ze nog nodig.
const naamSleutel=naam=>String(naam||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function koppelOpNaam(index,oefeningen,los={}){
 const opNaam=new Map(Object.entries({...los,...index.videos}).filter(([,v])=>v.tekst?.naam).map(([video,v])=>[naamSleutel(v.tekst.naam),video])),erbij=[];
 for(const o of oefeningen){
  if(o.source!=='workout-guide'||Object.hasOwn(index.oefeningen,o.id)||ANDER_MATERIAAL.has(o.id))continue;
  const video=opNaam.get(naamSleutel(o.name_nl));
  if(video){index.videos[video]??=los[video];index.oefeningen[o.id]=video;erbij.push(o.id);}
 }
 index.videos=Object.fromEntries(Object.entries(index.videos).sort(([a],[b])=>a.localeCompare(b)));
 return erbij;
}

function ffmpeg(args){
 const r=spawnSync(FFMPEG,['-nostdin','-hide_banner',...args],{maxBuffer:256*1024*1024});
 if(r.error)throw r.error;
 return r;
}

// Waar beweegt de figuur: de rand rond alles wat in de hele video donker is (4 beelden per seconde).
function kader(video){
 const r=ffmpeg(['-i',video,'-map','0:v:0','-vf','fps=4,format=gray','-f','rawvideo','-']);
 const m=/Video: .*?, (\d{2,5})x(\d{2,5})/.exec(r.stderr.toString());
 if(r.status!==0||!m)throw new Error(`${video}: kan de video niet lezen`);
 const W=+m[1],H=+m[2],pix=r.stdout,beeld=W*H;
 let x0=W,y0=H,x1=-1,y1=-1;
 for(let b=0;b+beeld<=pix.length;b+=beeld)for(let y=0;y<H;y++){const rij=b+y*W;for(let x=0;x<W;x++)if(pix[rij+x]<150){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
 if(x1<0)throw new Error(`${video}: geen figuur gevonden`);
 x1++;y1++;
 const zijde=Math.min(Math.max(x1-x0,y1-y0)+24,Math.max(W,H)),cx=Math.floor((x0+x1)/2),cy=Math.floor((y0+y1)/2);
 return {W,H,zijde,px:Math.floor(zijde/2)-cx,py:Math.floor(zijde/2)-cy};
}

// De korte video: vierkant rond de figuur (wat buiten het beeld valt, wordt wit bijgevuld), dan omgekeerd.
export function maakKort(bron,doel){
 const {W,H,zijde,px,py}=kader(bron);
 const filt=`pad=${W+2*zijde}:${H+2*zijde}:${zijde}:${zijde}:white,crop=${zijde}:${zijde}:${zijde-px}:${zijde-py},scale=480:480,fps=12,format=gray,format=yuv420p`;
 const r=ffmpeg(['-v','error','-y','-i',bron,'-map','0:v:0','-an','-sn','-dn','-map_metadata','-1','-vf',filt,'-c:v','libx264','-profile:v','main','-crf','30','-preset','slow','-movflags','+faststart',doel]);
 if(r.status!==0)throw new Error(`${bron}: ${r.stderr}`);
}

export function maakUitleg(bron,doel,{breedte,hoogte,fps,crf}=UITLEG){
 const r=ffmpeg(['-v','error','-y','-i',bron,'-map','0:v:0','-an','-sn','-dn','-map_metadata','-1','-vf',`scale=${breedte}:${hoogte}:flags=lanczos,fps=${fps},format=yuv420p`,
  '-c:v','libx264','-profile:v','main','-crf',String(crf),'-preset','slow','-tune','stillimage','-movflags','+faststart',doel]);
 if(r.status!==0)throw new Error(`${bron}: ${r.stderr}`);
}

function opties(argv){
 const o={meet:[]};
 for(let i=0;i<argv.length;i++){
  const a=argv[i];
  if(a==='--opnieuw')o.opnieuw=true;
  else if(a==='--meet'){while(argv[i+1]&&!argv[i+1].startsWith('--'))o.meet.push(argv[++i]);}
  else if(['--lijst','--tekst','--ruw','--uitleg','--klaar'].includes(a))o[a.slice(2)]=argv[++i];
  else throw new Error(`onbekende optie: ${a}`);
 }
 return o;
}

const kB=b=>Math.round(b/1024);

function main(){
 const o=opties(process.argv.slice(2));
 if(o.meet.length){
  if(!o.uitleg)throw new Error('--meet heeft --uitleg nodig');
  const tmp=mkdtempSync(join(tmpdir(),'oefenvideo-meet-'));
  try{
   let som=0;
   for(const v of o.meet){const doel=join(tmp,`${v}.mp4`);maakUitleg(join(o.uitleg,`${v}.mp4`),doel);const g=statSync(doel).size;som+=g;console.log(`${v}: ${kB(statSync(join(o.uitleg,`${v}.mp4`)).size)} kB -> ${kB(g)} kB`);}
   console.log(`gemiddeld ${kB(som/o.meet.length)} kB`);
  }finally{rmSync(tmp,{recursive:true,force:true});}
  return;
 }
 if(!o.lijst||!o.tekst||!o.ruw)throw new Error('gebruik: --lijst <app-lijst.json> --tekst <copy.json> --ruw <map> [--uitleg <map>] [--klaar <map>]');
 const lijst=JSON.parse(readFileSync(o.lijst,'utf8')),teksten=JSON.parse(readFileSync(o.tekst,'utf8'));
 const appOefeningen=JSON.parse(readFileSync(join(ROOT,'data','exercises.json'),'utf8')).exercises,bestaandeIds=new Set(appOefeningen.map(x=>x.id));
 const vertaling=JSON.parse(readFileSync(join(ROOT,'scripts','open-oefenlijst-in-app.json'),'utf8')).zelfde;
 // De hoge versies die er al staan, plus die uit --klaar.
 const BREED=join(VIDEO_MAP,'uitleg'),HOOG=join(VIDEO_MAP,'uitleg-hoog');
 for(const map of [BREED,HOOG])mkdirSync(map,{recursive:true});
 const klaar=(vorm,v)=>o.klaar?join(o.klaar,vorm,`${v}.mp4`):null,namenIn=map=>existsSync(map)?readdirSync(map).filter(f=>f.endsWith('.mp4')).map(f=>f.slice(0,-4)):[];
 const hoog=new Set([...namenIn(HOOG),...(o.klaar?namenIn(join(o.klaar,'hoog')):[])]);
 const {index,overgeslagen,los}=maakIndex({lijst,teksten,bestaandeIds,metUitleg:Boolean(o.uitleg||o.klaar),hoog,vertaling});
 koppelOpNaam(index,appOefeningen,los);
 const namen=Object.keys(index.videos);
 let n=0;
 for(const v of namen){
  const kort=join(VIDEO_MAP,`${v}.mp4`);
  if(o.opnieuw||!existsSync(kort)){maakKort(join(o.ruw,`${v}.mp4`),kort);n++;}
  if(index.videos[v].uitleg){
   const uitleg=join(BREED,`${v}.mp4`),af=klaar('breed',v);
   if(o.opnieuw||!existsSync(uitleg)){if(af&&existsSync(af))copyFileSync(af,uitleg);else maakUitleg(join(o.uitleg,`${v}.mp4`),uitleg);n++;}
  }
  if(index.videos[v].hoog){
   const doel=join(HOOG,`${v}.mp4`),af=klaar('hoog',v);
   if(af&&existsSync(af)&&(o.opnieuw||!existsSync(doel))){copyFileSync(af,doel);n++;}
  }
  process.stdout.write(`\r${namen.indexOf(v)+1}/${namen.length}`);
 }
 // Wat niet meer in de lijst staat, gaat weg: de map bevat alleen wat de index kent.
 for(const f of readdirSync(VIDEO_MAP))if(f.endsWith('.mp4')&&!index.videos[f.slice(0,-4)])rmSync(join(VIDEO_MAP,f));
 for(const f of readdirSync(BREED))if(f.endsWith('.mp4')&&!index.videos[f.slice(0,-4)]?.uitleg)rmSync(join(BREED,f));
 for(const f of readdirSync(HOOG))if(f.endsWith('.mp4')&&!index.videos[f.slice(0,-4)]?.hoog)rmSync(join(HOOG,f));
 writeFileSync(join(VIDEO_MAP,'index.json'),JSON.stringify(index)+'\n');
 let som=0;const tel=d=>{for(const f of readdirSync(d)){const p=join(d,f),s=statSync(p);if(s.isDirectory())tel(p);else som+=s.size;}};tel(VIDEO_MAP);
 console.log(`\n${n} video's omgezet. ${namen.length} video's voor ${Object.keys(index.oefeningen).length} oefeningen, ${namen.filter(v=>index.videos[v].uitleg).length} met uitlegvideo, ${namen.filter(v=>index.videos[v].hoog).length} ook hoog; samen ${(som/1048576).toFixed(1)} MB.`);
 if(overgeslagen.length){
  const zonder=[...new Set(overgeslagen.map(x=>x.video))].filter(v=>!index.videos[v]);
  console.log(`${overgeslagen.length} oefening-id's staan niet in data/exercises.json en zijn overgeslagen (bv. ${overgeslagen.slice(0,3).map(x=>x.id).join(', ')}); ${zonder.length} video's hebben daardoor geen oefening in de app.`);
 }
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main();
