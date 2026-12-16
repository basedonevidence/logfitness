// De eigen oefenvideo's met uitleg achter "Uitvoering": de bestanden in data/exercise-video/
// (scripts/maak-oefenvideos.mjs) en hoe de app ze toont (assets/features/client/oefenvideo.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {maakIndex,appTekst,VIDEO_MAP} from '../scripts/maak-oefenvideos.mjs';
import {geldigeIndex,videoVoor,videoHtml,uitlegHtml,toonOefenvideo,laadIndex,vergeetIndex,INDEX_URL,korteVideoUrl,uitlegVideoUrl} from '../assets/features/client/oefenvideo.js';
import {canCacheRequest} from '../assets/ui/pwa-policy.js';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
const oefeningen=new Map(JSON.parse(readFileSync(join(ROOT,'data','exercises.json'),'utf8')).exercises.map(o=>[o.id,o]));
const index=JSON.parse(readFileSync(join(VIDEO_MAP,'index.json'),'utf8'));

test('de index klopt met de oefenlijst en elk bestand bestaat',()=>{
 assert.ok(geldigeIndex(index));
 assert.ok(Object.keys(index.oefeningen).length>0);
 for(const [id,video] of Object.entries(index.oefeningen)){
  assert.ok(oefeningen.has(id),`${id} staat in data/exercises.json`);
  // De knop "Uitvoering" staat er alleen bij een oefening met een tekening (art).
  assert.ok(oefeningen.get(id).art,`${id} heeft een tekening, dus een knop Uitvoering`);
  assert.ok(index.videos[video],`${id}: video ${video} staat in de index`);
 }
 const gebruikt=new Set(Object.values(index.oefeningen));
 for(const [video,v] of Object.entries(index.videos)){
  assert.ok(gebruikt.has(video),`${video} hoort bij minstens één oefening`);
  assert.ok(existsSync(join(VIDEO_MAP,`${video}.mp4`)),`${video}.mp4 bestaat`);
  assert.equal(existsSync(join(VIDEO_MAP,'uitleg',`${video}.mp4`)),v.uitleg===true,`${video}: uitlegvideo alleen als de index dat zegt`);
  if(v.tekst)assert.ok(v.tekst.naam||v.tekst.intro||v.tekst.cues?.length,`${video}: tekst niet leeg`);
 }
 // Geen bestanden die de index niet kent.
 for(const f of readdirSync(VIDEO_MAP).filter(f=>f.endsWith('.mp4')))assert.ok(index.videos[f.slice(0,-4)],`${f} staat in de index`);
 const uitlegMap=join(VIDEO_MAP,'uitleg');
 if(existsSync(uitlegMap))for(const f of readdirSync(uitlegMap))assert.equal(index.videos[f.slice(0,-4)]?.uitleg,true,`uitleg/${f} staat in de index`);
});

test('de video\'s blijven licht genoeg voor een telefoon',()=>{
 let som=0;
 for(const video of Object.keys(index.videos)){
  const kort=statSync(join(VIDEO_MAP,`${video}.mp4`)).size;
  assert.ok(kort<250*1024,`${video}.mp4 is ${Math.round(kort/1024)} kB`);
  som+=kort;
  if(index.videos[video].uitleg){const u=statSync(join(VIDEO_MAP,'uitleg',`${video}.mp4`)).size;assert.ok(u<1.5*1048576,`uitleg/${video}.mp4 is ${Math.round(u/1024)} kB`);som+=u;}
 }
 // Samen: de 547 video's, ook die van de oefeningen uit de open oefenlijst (16/12/2026: 101,5 MB; 17/12 met 439 uitlegvideo's 114 MB, grens 130 MB). De app haalt een
 // video pas op wanneer iemand op Uitvoering tikt; dit bewaakt de omvang van de publicatie.
 assert.ok(som<130*1048576,`samen ${(som/1048576).toFixed(1)} MB`);
});

test('de index slaat oefeningen over die niet in de app bestaan',()=>{
 const lijst={'mdk-a':{tekst:true,uitlegvideo:true,oefeningen:['ex_001','ex_99999']},'mdk-b':{tekst:false,uitlegvideo:false,oefeningen:['ex_99998']}};
 const teksten={'mdk-a':{naam:'A',intro:'Uitleg',spieren:['borst'],hulpspieren:[],materiaal:'',cues:[{tekst:'Eén',fase:'start'}],fouten:['Fout']}};
 const {index:i,overgeslagen}=maakIndex({lijst,teksten,bestaandeIds:new Set(['ex_001']),metUitleg:true});
 assert.deepEqual(i.oefeningen,{ex_001:'mdk-a'});
 assert.deepEqual(Object.keys(i.videos),['mdk-a']);
 assert.equal(i.videos['mdk-a'].uitleg,true);
 assert.deepEqual(i.videos['mdk-a'].tekst,{naam:'A',intro:'Uitleg',spieren:['borst'],cues:['Eén'],fouten:['Fout']});
 assert.deepEqual(overgeslagen.map(x=>x.id),['ex_99999','ex_99998']);
 // Zonder map met uitlegvideo's: nergens een uitlegvideo.
 assert.equal(maakIndex({lijst,teksten,bestaandeIds:new Set(['ex_001']),metUitleg:false}).index.videos['mdk-a'].uitleg,false);
 assert.equal(appTekst(null),null);
});

test('een id uit de open oefenlijst die de app al onder een ander nummer heeft, krijgt de video op dat nummer',()=>{
 const vertaling={ex_10005:'ex_1658',ex_10007:'ex_001'},bestaandeIds=new Set(['ex_001','ex_10006','ex_1658']);
 const lijst={'mdk-a':{tekst:false,uitlegvideo:false,oefeningen:['ex_10005','ex_10006','ex_1658']},'mdk-b':{tekst:false,uitlegvideo:false,oefeningen:['ex_10008']}};
 const {index:i,overgeslagen}=maakIndex({lijst,teksten:{},bestaandeIds,metUitleg:false,vertaling});
 assert.deepEqual(i.oefeningen,{ex_1658:'mdk-a',ex_10006:'mdk-a'},'ex_10005 en ex_1658 zijn dezelfde oefening: één keer');
 assert.deepEqual(Object.keys(i.videos),['mdk-a']);
 assert.deepEqual(overgeslagen,[{video:'mdk-b',id:'ex_10008'}]);
 // Twee video's die via de vertaling bij dezelfde oefening uitkomen: dat moet iemand beslissen.
 assert.throws(()=>maakIndex({lijst:{'mdk-a':{oefeningen:['ex_001']},'mdk-b':{oefeningen:['ex_10007']}},teksten:{},bestaandeIds,metUitleg:false,vertaling}),/ex_001 staat bij twee video's/);
});

function nepElement(){return {isConnected:true,innerHTML:''};}
const nepFetch=d=>async url=>{assert.equal(url,INDEX_URL);return {ok:true,json:async()=>d};};
const proefIndex={versie:1,oefeningen:{ex_001:'mdk-a',ex_002:'mdk-b',ex_003:'../kwaad'},videos:{'mdk-a':{uitleg:true,tekst:{naam:'Andere naam',intro:'<b>vet</b>',spieren:['borst'],hulpspieren:['triceps'],materiaal:'bank',cues:['Stap een','Stap twee'],fouten:['Fout een']}},'mdk-b':{uitleg:false}}};

test('uitlegvideo, korte video of niets, volgens de index',async()=>{
 vergeetIndex();
 const a=nepElement();
 assert.equal(await toonOefenvideo(a,'ex_001',{titel:'Bench',fetchImpl:nepFetch(proefIndex)}),'uitlegvideo');
 assert.match(a.innerHTML,new RegExp(`src="${uitlegVideoUrl('mdk-a')}" controls`));
 assert.doesNotMatch(a.innerHTML,/ loop/);
 assert.match(a.innerHTML,/<ol class="oefenuitleg-stappen"><li>Stap een<\/li><li>Stap twee<\/li><\/ol>/);
 assert.match(a.innerHTML,/<li>Fout een<\/li>/);
 assert.match(a.innerHTML,/&lt;b&gt;vet&lt;\/b&gt;/,'tekst wordt ontsnapt');
 assert.match(a.innerHTML,/Andere naam/);
 const b=nepElement();
 assert.equal(await toonOefenvideo(b,'ex_002',{titel:'Squat'}),'video','de index wordt maar één keer opgehaald');
 assert.match(b.innerHTML,new RegExp(`src="${korteVideoUrl('mdk-b')}" muted loop playsinline autoplay`));
 assert.doesNotMatch(b.innerHTML,/oefenuitleg/);
 const c=nepElement();
 assert.equal(await toonOefenvideo(c,'ex_004'),false,'geen video: alles blijft zoals het was');
 assert.equal(await toonOefenvideo(c,'ex_003'),false,'geen vreemde paden');
 assert.equal(await toonOefenvideo(c,'constructor'),false);
 assert.equal(c.innerHTML,'');
 vergeetIndex();
});

test('laadt de index niet, dan geen video en een volgende keer opnieuw proberen',async()=>{
 vergeetIndex();
 let keer=0;
 const stuk=async()=>{keer++;return {ok:false};};
 assert.equal(await toonOefenvideo(nepElement(),'ex_001',{fetchImpl:stuk}),false);
 assert.equal(await laadIndex(stuk),null);
 assert.equal(keer,2);
 vergeetIndex();
});

test('dezelfde naam als de titel komt er niet twee keer',()=>{
 assert.doesNotMatch(uitlegHtml({naam:'Bench Press',intro:'x'},'bench press'),/oefenuitleg-naam/);
 assert.equal(uitlegHtml(null),'');
 assert.equal(videoVoor(proefIndex,'ex_002').uitleg,false);
 assert.match(videoHtml({video:'mdk-b',uitleg:false},{rustig:false}),/autoplay preload="auto" aria-hidden="true"/);
 // Minder beweging: niet vanzelf starten, wel de bediening.
 const rustig=videoHtml({video:'mdk-b',uitleg:false},{rustig:true});
 assert.doesNotMatch(rustig,/autoplay/);assert.match(rustig,/ controls/);
});

test('de video\'s blijven buiten de werker, de index niet',()=>{
 const o='https://app.voorbeeld';
 const vraag=pad=>({url:o+pad,method:'GET',headers:new Headers()});
 assert.equal(canCacheRequest(vraag('/data/exercise-video/mdk-a.mp4'),o),false);
 assert.equal(canCacheRequest(vraag('/data/exercise-video/uitleg/mdk-a.mp4'),o),false);
 assert.equal(canCacheRequest(vraag('/data/exercise-video/index.json'),o),true);
 assert.equal(canCacheRequest(vraag('/data/exercise-anim/squat.json'),o),true);
});

test('het kleine beeld op het oefenblad toont de eigen video, anders blijft de animatie',async()=>{
 const {toonKleineVideo,vergeetIndex}=await import('../assets/features/client/oefenvideo.js');
 const d={oefeningen:{ex_016:'mdk-wg-lat-pulldown'},videos:{'mdk-wg-lat-pulldown':{uitleg:true}}};
 const fetchImpl=async()=>({ok:true,json:async()=>d});
 const el={isConnected:true,innerHTML:'',classList:{toegevoegd:[],add(c){this.toegevoegd.push(c);}}};
 vergeetIndex();
 assert.equal(await toonKleineVideo(el,'ex_016',{fetchImpl,rustig:false}),true);
 assert.match(el.innerHTML,/<video class="oefenvideo oefenvideo--klein" src="\/data\/exercise-video\/mdk-wg-lat-pulldown\.mp4#t=0\.1" muted loop playsinline autoplay/);
 assert.deepEqual(el.classList.toegevoegd,['oefenbeeld--video']);
 const leeg={isConnected:true,innerHTML:'oud',classList:{add(){}}};
 assert.equal(await toonKleineVideo(leeg,'ex_999',{fetchImpl}),false);
 assert.equal(leeg.innerHTML,'oud');
 assert.equal(await toonKleineVideo(leeg,'ex_016',{fetchImpl,rustig:true}),true);
 assert.doesNotMatch(leeg.innerHTML,/autoplay/);
 vergeetIndex();
});
