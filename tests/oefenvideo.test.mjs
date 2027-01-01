// De eigen oefenvideo's met uitleg achter de knop "Uitleg": de bestanden in data/exercise-video/
// (scripts/maak-oefenvideos.mjs) en hoe de app ze toont (assets/features/client/oefenvideo.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync,statSync,openSync,readSync,closeSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {maakIndex,koppelOpNaam,appTekst,VIDEO_MAP} from '../scripts/maak-oefenvideos.mjs';
import {geldigeIndex,videoVoor,videoHtml,uitlegHtml,toonOefenvideo,toonKleineVideo,kleineVideoHtml,laadIndex,vergeetIndex,vergeetEngels,INDEX_URL,TEKST_EN_URL,korteVideoUrl,uitlegVideoUrl,schermVorm,volgScherm,HOOG_SCHERM} from '../assets/features/client/oefenvideo.js';
import {gebruikTaal} from '../assets/ui/taal.js';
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
  // Sinds 26/12/2026 staat elke uitlegvideo er in twee vormen: breed (uitleg/) en hoog voor een telefoon rechtop (uitleg-hoog/).
  assert.equal(v.hoog===true,v.uitleg===true,`${video}: een uitlegvideo heeft ook een hoge versie`);
  assert.equal(existsSync(join(VIDEO_MAP,'uitleg-hoog',`${video}.mp4`)),v.hoog===true,`${video}: hoge versie alleen als de index dat zegt`);
  if(v.tekst)assert.ok(v.tekst.naam||v.tekst.intro||v.tekst.cues?.length,`${video}: tekst niet leeg`);
  if(v.van)assert.equal(index.oefeningen[v.van],video,`${video}: gemaakt voor ${v.van}, dus die toont haar`);
 }
 // Geen bestanden die de index niet kent.
 for(const f of readdirSync(VIDEO_MAP).filter(f=>f.endsWith('.mp4')))assert.ok(index.videos[f.slice(0,-4)],`${f} staat in de index`);
 const uitlegMap=join(VIDEO_MAP,'uitleg');
 if(existsSync(uitlegMap))for(const f of readdirSync(uitlegMap))assert.equal(index.videos[f.slice(0,-4)]?.uitleg,true,`uitleg/${f} staat in de index`);
 for(const f of readdirSync(join(VIDEO_MAP,'uitleg-hoog')))assert.equal(index.videos[f.slice(0,-4)]?.hoog,true,`uitleg-hoog/${f} staat in de index`);
});

test('de video\'s blijven licht genoeg voor een telefoon',()=>{
 let som=0;
 for(const video of Object.keys(index.videos)){
  const kort=statSync(join(VIDEO_MAP,`${video}.mp4`)).size;
  assert.ok(kort<250*1024,`${video}.mp4 is ${Math.round(kort/1024)} kB`);
  som+=kort;
  if(index.videos[video].uitleg){const u=statSync(join(VIDEO_MAP,'uitleg',`${video}.mp4`)).size;assert.ok(u<1.5*1048576,`uitleg/${video}.mp4 is ${Math.round(u/1024)} kB`);som+=u;}
  if(index.videos[video].hoog){const u=statSync(join(VIDEO_MAP,'uitleg-hoog',`${video}.mp4`)).size;assert.ok(u<1.5*1048576,`uitleg-hoog/${video}.mp4 is ${Math.round(u/1024)} kB`);som+=u;}
 }
 // Samen (16/12/2026: 101,5 MB; 17/12 met 439 uitlegvideo's 114 MB; 26/12 met 521 uitlegvideo's in twee vormen 237 MB; 27/12 met
 // 592 269 MB, deel 3 met 707 321 MB; 28/12, deel 4 met 772 351 MB). De app haalt een video pas op wanneer iemand op Uitleg tikt; dit bewaakt de omvang van de publicatie: een
 // oefening met uitleg in twee vormen weegt ongeveer 0,45 MB, en Vercel neemt hoogstens 1 GB per publicatie aan, de hele app samen.
 assert.ok(som<400*1048576,`samen ${(som/1048576).toFixed(1)} MB`);
});

// Meer dan H.264 Main op niveau 3.1 belooft Android niet voor elk toestel. Profiel en niveau staan vooraan in het bestand.
test('elke telefoon kan de video\'s afspelen: H.264 Main, hoogstens niveau 3.1',()=>{
 const kop=Buffer.alloc(4096);
 for(const map of ['','uitleg','uitleg-hoog'])for(const f of readdirSync(join(VIDEO_MAP,map)).filter(f=>f.endsWith('.mp4'))){
  const bestand=openSync(join(VIDEO_MAP,map,f));readSync(bestand,kop,0,kop.length,0);closeSync(bestand);
  const i=kop.indexOf('avcC');assert.ok(i>0,`${join(map,f)}: geen H.264`);
  assert.ok(kop[i+5]<=77&&kop[i+7]<=31,`${join(map,f)}: profiel ${kop[i+5]}, niveau ${kop[i+7]}`);
 }
});

// Wens Max 26/12/2026: breed op een computer, hoog op een telefoon.
test('een telefoon rechtop krijgt de hoge uitlegvideo, elk ander scherm de brede',()=>{
 assert.equal(uitlegVideoUrl('mdk-a'),'/data/exercise-video/uitleg/mdk-a.mp4');
 assert.equal(uitlegVideoUrl('mdk-a','hoog'),'/data/exercise-video/uitleg-hoog/mdk-a.mp4');
 const vraag=[];assert.equal(schermVorm(q=>{vraag.push(q);return {matches:true};}),'hoog');assert.deepEqual(vraag,[HOOG_SCHERM]);
 assert.equal(schermVorm(()=>({matches:false})),'breed');assert.equal(schermVorm(null),'breed','zonder matchMedia: breed');
 const v={video:'mdk-a',uitleg:true,hoog:true};
 const hoog=videoHtml(v,{vorm:'hoog'});assert.match(hoog,/class="oefenvideo oefenvideo--uitleg oefenvideo--hoog" src="\/data\/exercise-video\/uitleg-hoog\/mdk-a\.mp4" controls playsinline/);
 const breed=videoHtml(v,{vorm:'breed'});assert.match(breed,/class="oefenvideo oefenvideo--uitleg" src="\/data\/exercise-video\/uitleg\/mdk-a\.mp4" controls/);
 assert.match(videoHtml({...v,hoog:false},{vorm:'hoog'}),/uitleg\/mdk-a\.mp4/,'is er geen hoge versie, dan de brede');
 const d={oefeningen:{ex_001:'mdk-a',ex_002:'mdk-b',ex_003:'mdk-c'},videos:{'mdk-a':{uitleg:true,hoog:true},'mdk-b':{uitleg:true},'mdk-c':{uitleg:false,hoog:true}}};
 assert.deepEqual(['ex_001','ex_002','ex_003'].map(id=>videoVoor({versie:1,...d},id).hoog),[true,false,false]);
});

// Een video die doet wat de HTML-standaard zegt: een nieuw adres zet ze stil op 0 tot het bestand geladen is.
function nepVideo({tijd=0,speelt=false}={}){
 const klassen=new Set(['oefenvideo--hoog']),luister={};let adres=uitlegVideoUrl('mdk-a','hoog');
 const v={isConnected:true,open:true,currentTime:tijd,paused:!speelt,ended:false,
  get src(){return adres;},set src(nieuw){adres=nieuw;v.currentTime=0;v.paused=true;},
  getClientRects:()=>v.open?[{}]:[],classList:{contains:k=>klassen.has(k),toggle:(k,aan)=>aan?klassen.add(k):klassen.delete(k)},
  addEventListener:(n,f)=>{(luister[n]??=[]).push(f);},meld:n=>{for(const f of luister[n]||[])f();},play(){v.paused=false;return Promise.resolve();}};
 return v;
}
const even=()=>new Promise(k=>setImmediate(k));
function nepScherm(){
 const volgers=new Set();
 return {matches:true,volgers,addEventListener:(_,f)=>volgers.add(f),removeEventListener:(_,f)=>volgers.delete(f),
  async draai(rechtop){this.matches=rechtop;for(const f of [...volgers])f();await even();}};
}
const volg=(v,scherm,meer={})=>volgScherm(v,'mdk-a',{media:()=>scherm,schermvullend:()=>false,haal:async()=>({ok:true}),...meer});
const BREED=uitlegVideoUrl('mdk-a'),HOOG=uitlegVideoUrl('mdk-a','hoog');

test('draait de telefoon, dan wisselt de vorm en speelt de video verder waar ze was',async()=>{
 const scherm=nepScherm(),v=nepVideo({tijd:12.5,speelt:true}),gevraagd=[];
 volg(v,scherm,{haal:async(adres,{method})=>{gevraagd.push(`${method} ${adres}`);return {ok:true};}});
 await scherm.draai(false);assert.deepEqual(gevraagd,[`HEAD ${BREED}`]);assert.equal(v.src,BREED);assert.ok(!v.classList.contains('oefenvideo--hoog'));
 v.meld('loadedmetadata');assert.equal(v.currentTime,12.5,'verder waar ze was');assert.equal(v.paused,false,'ze speelde, dus ze speelt verder');
 // Stond ze stil, dan blijft ze stil; dezelfde vorm nog eens melden verandert niets.
 v.paused=true;v.currentTime=20;await scherm.draai(true);assert.equal(v.src,HOOG);v.meld('loadedmetadata');assert.equal(v.currentTime,20);assert.equal(v.paused,true);
 await scherm.draai(true);assert.equal(gevraagd.length,2);assert.equal(v.currentTime,20);
 // Is de andere vorm iets korter, dan staat ze op het laatste beeld en niet weer vooraan.
 v.currentTime=42;await scherm.draai(false);v.duration=38;v.meld('loadedmetadata');assert.equal(v.currentTime,37.9);
});

test('kantelt de telefoon nog eens voor de andere vorm er is, dan raakt de plaats niet kwijt',async()=>{
 const scherm=nepScherm(),v=nepVideo({tijd:12.5,speelt:true});volg(v,scherm);
 await scherm.draai(false);assert.equal(v.currentTime,0,'de brede is nog aan het laden');
 await scherm.draai(true);assert.equal(v.src,HOOG);v.meld('loadedmetadata');assert.equal(v.currentTime,12.5);assert.equal(v.paused,false);
 // Terug voor er een antwoord is: de video blijft gewoon doorspelen.
 const wacht=[],w=nepVideo({tijd:7,speelt:true}),ander=nepScherm();volg(w,ander,{haal:()=>new Promise(klaar=>wacht.push(klaar))});
 await ander.draai(false);await ander.draai(true);wacht[0]({ok:true});await even();assert.equal(w.src,HOOG);assert.equal(w.currentTime,7);assert.equal(w.paused,false);
});

test('zonder verbinding blijft bij het kantelen staan wat er staat',async()=>{
 for(const haal of [async()=>{throw new TypeError('geen verbinding');},async()=>({ok:false})]){
  const scherm=nepScherm(),v=nepVideo({tijd:12.5,speelt:true});volg(v,scherm,{haal});
  await scherm.draai(false);assert.equal(v.src,HOOG);assert.ok(v.classList.contains('oefenvideo--hoog'));assert.equal(v.currentTime,12.5);assert.equal(v.paused,false);
 }
});

test('is het venster dicht, dan start er niets en volgt de video het scherm niet meer',async()=>{
 const scherm=nepScherm(),v=nepVideo({tijd:12.5,speelt:true});let gevraagd=0;volg(v,scherm,{haal:async()=>{gevraagd++;return {ok:true};}});
 await scherm.draai(false);v.open=false;v.meld('loadedmetadata');assert.equal(v.paused,true,'gesloten terwijl ze laadde: ze blijft stil');
 await scherm.draai(true);assert.equal(gevraagd,1);assert.equal(v.src,BREED);assert.equal(scherm.volgers.size,0);
 // Een volgende uitleg laat de vorige los, ook als die geen hoge versie heeft.
 const eerste=nepScherm();volg(nepVideo(),eerste);assert.equal(eerste.volgers.size,1);volgScherm(null,'mdk-b');assert.equal(eerste.volgers.size,0);
});

test('schermvullend blijft de vorm staan; bij het sluiten klopt ze weer met het scherm',async()=>{
 const scherm=nepScherm(),v=nepVideo({tijd:3});let vol=true;volg(v,scherm,{schermvullend:()=>vol});
 await scherm.draai(false);assert.equal(v.src,HOOG);
 vol=false;v.meld('webkitendfullscreen');await even();assert.equal(v.src,BREED);v.meld('loadedmetadata');assert.equal(v.currentTime,3);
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

// De Android-app toont de noot bij een oefening ("neem de stang breed vast") enkel als ze een video leent.
test('de index zegt voor welke oefening een video gemaakt is, op het nummer van de app',()=>{
 const lijst={'mdk-a':{uitlegvideo:true,oefeningen:['ex_001','ex_002'],van:'ex_002'},'mdk-b':{uitlegvideo:true,oefeningen:['ex_10003'],van:'ex_10003'},
  'mdk-c':{uitlegvideo:true,oefeningen:['ex_004']},'mdk-d':{uitlegvideo:true,oefeningen:['ex_005'],van:'ex_001'}};
 const {index:i}=maakIndex({lijst,teksten:{},bestaandeIds:new Set(['ex_001','ex_002','ex_003','ex_004','ex_005']),metUitleg:true,vertaling:{ex_10003:'ex_003'}});
 assert.deepEqual(Object.values(i.videos).map(v=>v.van),['ex_002','ex_003',undefined,undefined]);
 // Elke video die een geleende verving, is voor een oefening gemaakt.
 for(const video of Object.keys(JSON.parse(readFileSync(join(ROOT,'scripts','oefening-leende.json'),'utf8'))))assert.ok(index.videos[video]?.van,`${video}: van`);
});

test('de hoge versie staat enkel in de index bij een uitlegvideo die er een heeft',()=>{
 const lijst={'mdk-a':{uitlegvideo:true,oefeningen:['ex_001']},'mdk-b':{uitlegvideo:true,oefeningen:['ex_002']},'mdk-c':{uitlegvideo:false,oefeningen:['ex_003']}};
 const {index:i}=maakIndex({lijst,teksten:{},bestaandeIds:new Set(['ex_001','ex_002','ex_003']),metUitleg:true,hoog:new Set(['mdk-a','mdk-c'])});
 assert.deepEqual(i.videos,{'mdk-a':{uitleg:true,hoog:true},'mdk-b':{uitleg:true},'mdk-c':{uitleg:false}});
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
 assert.equal(canCacheRequest(vraag('/data/exercise-video/uitleg-hoog/mdk-a.mp4'),o),false);
 assert.equal(canCacheRequest(vraag('/data/exercise-video/index.json'),o),true);
 assert.equal(canCacheRequest(vraag('/data/exercise-anim/squat.json'),o),true);
});

// Sinds 22/12/2026 (nr. 24): wie Engels koos, krijgt de uitleg in het Engels, uit een eigen bestand dat alleen dan geladen wordt.
test('de uitleg in het Engels komt uit een eigen bestand; ontbreekt ze, dan blijft de Nederlandse tekst staan',async()=>{
 const engels={versie:1,videos:{'mdk-a':{naam:'Bench',intro:'Lie down on the bench.',spieren:['chest'],cues:['Step one'],fouten:['Mistake one']}}};
 const gehaald=[];let tekstLukt=true;
 const net=async url=>{gehaald.push(url);return url===INDEX_URL?{ok:true,json:async()=>proefIndex}:{ok:tekstLukt,json:async()=>engels};};
 const toon=async id=>{const el=nepElement();assert.equal(await toonOefenvideo(el,id,{titel:'Bench',fetchImpl:net}),'uitlegvideo');return el.innerHTML;};
 vergeetIndex();vergeetEngels();
 assert.match(await toon('ex_001'),/<li>Stap een<\/li>/);
 assert.deepEqual(gehaald,[INDEX_URL],'in het Nederlands wordt het Engelse bestand niet geladen');
 await gebruikTaal('en');
 try{
  const html=await toon('ex_001');
  assert.match(html,/Lie down on the bench\./);assert.match(html,/<p class="lbl">How to do it<\/p><ol class="oefenuitleg-stappen"><li>Step one<\/li><\/ol>/);assert.doesNotMatch(html,/Stap een/);
  await toon('ex_001');
  assert.deepEqual(gehaald,[INDEX_URL,TEKST_EN_URL],'één keer opgehaald');
  // Geen verbinding, of een video die er niet in staat: de Nederlandse tekst, en een volgende keer opnieuw proberen.
  vergeetEngels();tekstLukt=false;
  assert.match(await toon('ex_001'),/<li>Stap een<\/li>/);
  tekstLukt=true;assert.match(await toon('ex_001'),/<li>Step one<\/li>/);
  vergeetEngels();engels.videos={};assert.match(await toon('ex_001'),/<li>Stap een<\/li>/);
 }finally{await gebruikTaal('nl');vergeetIndex();vergeetEngels();}
 // De echte bestanden: elke video met een Nederlandse tekst en een Engelse heeft in beide talen dezelfde opbouw.
 const echt=JSON.parse(readFileSync(join(VIDEO_MAP,'tekst-en.json'),'utf8')).videos;
 assert.ok(Object.keys(echt).length>100);
 for(const [naam,tekst] of Object.entries(echt)){const nl=index.videos[naam]?.tekst;if(!nl)continue;assert.equal(tekst.cues?.length??0,nl.cues?.length??0,`${naam}: evenveel stappen`);assert.equal(tekst.fouten?.length??0,nl.fouten?.length??0,`${naam}: evenveel punten om op te letten`);}
});

test('een oefening van Workout Guide zonder video krijgt de video met exact haar naam',()=>{
 const i={oefeningen:{ex_9:'mdk-wrist-curl'},videos:{'mdk-wrist-curl':{uitleg:false,tekst:{naam:'Wrist Curl'}},'mdk-assisted-dip':{uitleg:false,tekst:{naam:'Assisted Dip'}},'mdk-zonder':{uitleg:false}}};
 const lijst=[{id:'ex_9',name_nl:'Wrist Curl',source:'workout-guide'},{id:'ex_1',name_nl:'wrist-curl',source:'workout-guide'},{id:'ex_2',name_nl:'Wrist Curl',source:'opengym'},{id:'ex_3',name_nl:'Wrist Curl (Cable)',source:'workout-guide'},{id:'ex_173',name_nl:'Assisted Dip',source:'workout-guide'}];
 assert.deepEqual(koppelOpNaam(i,lijst),['ex_1']);
 assert.deepEqual(i.oefeningen,{ex_9:'mdk-wrist-curl',ex_1:'mdk-wrist-curl'});
});
// 26/12/2026: elke oefening krijgt haar eigen video. De video die ze eerst leende, blijft staan zolang een oefening van
// Workout Guide met exact die naam ze nog nodig heeft; anders gaat ze weg.
test('kreeg een oefening een eigen video, dan blijft de geleende staan voor de Workout Guide-oefening met haar naam',()=>{
 const lijst={'mdk-b-eigen':{tekst:true,uitlegvideo:true,oefeningen:['ex_1']},'mdk-a-geleend':{tekst:true,uitlegvideo:true,oefeningen:[]},'mdk-c-over':{tekst:true,uitlegvideo:true,oefeningen:[]}};
 const teksten={'mdk-b-eigen':{naam:'Pistol Squat (TRX)'},'mdk-a-geleend':{naam:'Assisted Pistol Squat'},'mdk-c-over':{naam:'Pistol Squat (TRX)'}};
 const app=[{id:'ex_1',name_nl:'Pistol Squat (TRX)',source:'mdk'},{id:'ex_2',name_nl:'Assisted Pistol Squat',source:'workout-guide'},{id:'ex_3',name_nl:'Pistol Squat (TRX)',source:'workout-guide'}];
 const {index:i,los}=maakIndex({lijst,teksten,bestaandeIds:new Set(app.map(o=>o.id)),metUitleg:true,hoog:new Set(Object.keys(lijst))});
 assert.deepEqual(Object.keys(i.videos),['mdk-b-eigen']);
 assert.deepEqual(koppelOpNaam(i,app,los),['ex_2','ex_3']);
 assert.deepEqual(i.oefeningen,{ex_1:'mdk-b-eigen',ex_2:'mdk-a-geleend',ex_3:'mdk-b-eigen'},'een video met een eigen oefening gaat voor een losse met dezelfde naam');
 assert.deepEqual(Object.keys(i.videos),['mdk-a-geleend','mdk-b-eigen'],'op volgorde, en zonder de video die niemand nog gebruikt');
 assert.equal(i.videos['mdk-a-geleend'].hoog,true);
});
test('in de index staat geen gelijknamige oefening van Workout Guide meer zonder video',()=>{
 assert.deepEqual(koppelOpNaam(structuredClone(index),[...oefeningen.values()]),[]);
 assert.equal([...oefeningen.values()].filter(o=>o.source==='workout-guide'&&!index.oefeningen[o.id]).length,0);
});

test('het vakje op het oefenblad: de korte video speelt vanzelf, in een lus en zonder geluid, met haar eerste beeld als poster',async()=>{
 vergeetIndex();
 const html=kleineVideoHtml('mdk-a',{poster:'/data/oefening-beeld/mdk-a.jpg',rustig:false});
 for(const stuk of ['src="/data/exercise-video/mdk-a.mp4"','poster="/data/oefening-beeld/mdk-a.jpg"',' autoplay ',' muted ',' loop ',' playsinline ','aria-hidden="true"','tabindex="-1"'])assert.ok(html.includes(stuk),stuk);
 assert.doesNotMatch(html,/controls/);
 // Vraagt het toestel om minder beweging, dan staat enkel het beeld er en komt de video niet binnen.
 const stil=kleineVideoHtml('mdk-a',{poster:'/p.jpg',rustig:true});assert.doesNotMatch(stil,/autoplay/);assert.match(stil,/preload="none"/);assert.match(stil,/poster="\/p\.jpg"/);
 assert.doesNotMatch(kleineVideoHtml('mdk-a',{rustig:true}),/poster/);
 // Een oefening met een uitlegvideo speelt hier ook de korte; zonder video blijft het element leeg (dan volgt de tekening).
 const element=nepElement();assert.equal(await toonKleineVideo(element,'ex_001',{fetchImpl:nepFetch(proefIndex),rustig:false}),true);assert.match(element.innerHTML,/exercise-video\/mdk-a\.mp4/);assert.doesNotMatch(element.innerHTML,/uitleg/);
 const leeg=nepElement();for(const id of ['ex_999','',null,undefined,'ex_003'])assert.equal(await toonKleineVideo(leeg,id,{fetchImpl:nepFetch(proefIndex)}),false);assert.equal(leeg.innerHTML,'');
 assert.equal(await toonKleineVideo({isConnected:false,innerHTML:''},'ex_001',{fetchImpl:nepFetch(proefIndex)}),false);
 vergeetIndex();
});
