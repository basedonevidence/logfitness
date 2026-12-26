import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {leesPad,schrijfPad,compactPad,padGrenzen} from '../scripts/svg-pad.mjs';
import {maakTekening,leesPadUitSvg,nieuweOefening,werkOefenlijstBij,spierenVan,lijstNotitie,isEigen,inUitbreiding,BRON,BEELDEN,VLAK,SPIERGROEP,MATERIAAL,CARDIO} from '../scripts/sync-oefenbeelden.mjs';
import {SPIEREN} from '../assets/features/client/spieren-model.js';
import {geldigeTekening,laadTekening,tekeningSvg,tekeningUrl,toonTekening,bronvermeldingHtml,isEigenFiguur,TEKENING_BRON} from '../assets/features/client/oefenbeeld.js';
import {catalog,programSchema} from '../lib/server/ai-model.mjs';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const json=pad=>JSON.parse(lees(pad));
const punten=seg=>seg.flatMap(s=>s.p?(s.c==='A'?s.p.slice(5):s.p):[]);

// --- padgegevens compacter schrijven ---------------------------------------------
test('een pad wordt relatief en met één decimaal teruggeschreven, zonder de vorm te veranderen',()=>{
 assert.equal(compactPad('M10 10 L20 10 H30 V20 Z'),'M10 10l10 0 10 0 0 10z');
 assert.equal(compactPad('M0 0c1.04 0 2.04.04 3 1s1 2 1 3 -1.5 2-3 2z m10 10 5 5 -5 5'),'M0 0c1 0 2 0 3 1 1 1 1 2 1 3 0 1-1.5 2-3 2zM10 10l5 5-5 5');
 // Absoluut en relatief geven dezelfde punten; na M volgen impliciete lijnen.
 assert.deepEqual(leesPad('M5 5 15 5 15 15'),leesPad('m5 5l10 0 0 10'));
 assert.deepEqual(leesPad('M0 0 H10 V10 h-10 v-10'),[{c:'M',p:[0,0]},{c:'L',p:[10,0]},{c:'L',p:[10,10]},{c:'L',p:[0,10]},{c:'L',p:[0,0]}]);
 // S en T spiegelen het vorige controlepunt; zonder voorganger is het controlepunt het huidige punt.
 assert.deepEqual(leesPad('M0 0C0 10 10 10 10 0S20 -10 20 0'),[{c:'M',p:[0,0]},{c:'C',p:[0,10,10,10,10,0]},{c:'C',p:[10,-10,20,-10,20,0]}]);
 assert.deepEqual(leesPad('M0 0S5 5 10 0'),[{c:'M',p:[0,0]},{c:'C',p:[0,0,5,5,10,0]}]);
 assert.deepEqual(leesPad('M0 0Q5 5 10 0T20 0'),[{c:'M',p:[0,0]},{c:'Q',p:[5,5,10,0]},{c:'Q',p:[15,-5,20,0]}]);
 // Een boog: de twee vlaggen mogen aan elkaar en aan het volgende getal geschreven staan.
 assert.deepEqual(leesPad('M0 0a5 5 0 0110 0'),[{c:'M',p:[0,0]},{c:'A',p:[5,5,0,0,1,10,0]}]);
 assert.equal(compactPad('M0 0a5 5 0 0110 0q5 5 10 0'),'M0 0a5 5 0 0 1 10 0q5 5 10 0');
 // Getallen zonder scheiding: .5.5 zijn twee getallen, 1e1 is tien.
 assert.deepEqual(leesPad('M.5.5l1e1-2'),[{c:'M',p:[0.5,0.5]},{c:'L',p:[10.5,-1.5]}]);
 assert.equal(compactPad('M0.25 -0.04l-0.5 0.5'),'M.3 0l-.5 .5');
 for(const fout of ['L1 1x','M1','M0 0a5 5 0 2 1 1 1','M0 0zL','1 2 3'])assert.throws(()=>leesPad(fout),fout);
 assert.deepEqual(leesPad(''),[]);
});

test('afronden stapelt geen fouten op: na duizenden kleine stapjes klopt het eindpunt nog',()=>{
 let d='M0 0';for(let i=0;i<2000;i++)d+='l.04 .03';
 const eind=leesPad(compactPad(d)).at(-1).p;
 assert.ok(Math.abs(eind[0]-80)<=0.05&&Math.abs(eind[1]-60)<=0.05,String(eind));
 // Heen en terug: elk punt hoogstens een halve tiende van zijn plaats.
 const bron='M214.415 103.373c-7.529 3.397-10.334 12.38-8.666 27.754 1.281 11.811 2.803 14.533 8.615 15.405s5.275 1.441 6.59 2.434l2.392 1.804q-3.365 1.74-5.1 2.2t-4.2 1.1a3.2 3.2 0 01-2.1 4.4z';
 const a=punten(leesPad(bron)),b=punten(leesPad(compactPad(bron)));
 assert.equal(a.length,b.length);a.forEach((v,k)=>assert.ok(Math.abs(v-b[k])<=0.0501,`punt ${k}: ${v} tegenover ${b[k]}`));
 assert.equal(compactPad(compactPad(bron)),compactPad(bron),'een tweede keer verandert niets');
 assert.deepEqual(padGrenzen(leesPad('M10 20L30 5A4 4 0 0 1 50 60')),{minX:10,minY:5,maxX:50,maxY:60});
 assert.deepEqual(padGrenzen(leesPad('M10 20L30 5a4 4 0 0 1 50 60')),{minX:10,minY:5,maxX:80,maxY:65},'een relatieve boog eindigt vanaf het huidige punt');
 assert.equal(schrijfPad(leesPad('M1.26 1.24l1 1'),2),'M1.26 1.24l1 1');
});

// --- van Workout Guide naar de oefenlijst ---------------------------------------
const ITEM=extra=>({id:'exercise-x',slug:'x',name:'X Raise',exerciseType:'weight_reps',equipment:'Dumbbell',primaryMuscle:'Shoulders',secondaryMuscles:['Core','Cardio','Core','Upper Back'],isStretch:false,frames:[],...extra});
test('een tekening krijgt een vierkant kader rond beide poses, binnen het tekenvlak',()=>{
 const t=maakTekening(['M100 200L300 200L300 260z','M120 180L280 180L280 300z']);
 assert.deepEqual(t.f,['M100 200l200 0 0 60z','M120 180l160 0 0 120z']);
 const [x,y,zijde]=t.vb;
 assert.ok(x<=100&&y<=180&&x+zijde>=300&&y+zijde>=300,'beide poses passen erin');
 assert.ok(zijde<VLAK&&zijde>=200&&x>=0&&y>=0&&x+zijde<=VLAK&&y+zijde<=VLAK);
 assert.ok(Math.abs((x+zijde/2)-200)<=1&&Math.abs((y+zijde/2)-240)<=1,'gecentreerd op de tekening');
 // Een tekening over het hele vlak houdt het hele vlak.
 assert.deepEqual(maakTekening(['M0 0L512 512z']).vb,[0,0,512]);
 assert.equal(leesPadUitSvg('<svg viewBox="0 0 512 512"><path fill="#fff" fill-rule="evenodd" d="M1 2l3 4z"/></svg>'),'M1 2l3 4z');
 assert.throws(()=>leesPadUitSvg('<svg><path d="M0 0"/><path d="M1 1"/></svg>'),/precies één pad/);
 assert.deepEqual(BEELDEN,[1,3]);
});

test('een oefening van Workout Guide krijgt de woorden van de oefenlijst van Loggen 2',()=>{
 assert.deepEqual(nieuweOefening(ITEM(),'ex_200'),{id:'ex_200',name_nl:'X Raise',name_en:'X Raise',spiergroep:'schouders',secundair:['core','bovenrug'],equipment:'dumbbells',art:'x',spieren:['schouders'],hulpspieren:['buik','bovenrug'],source:BRON});
 // De spieren voor de spierkaart: hoofdspieren voluit, hulpspieren zonder dubbels en zonder de hoofdspieren.
 assert.deepEqual(spierenVan(ITEM({primaryMuscle:'Chest',secondaryMuscles:['Triceps','Shoulders','Chest']})),{spieren:['borst'],hulpspieren:['triceps','schouders']});
 assert.deepEqual(spierenVan(ITEM({primaryMuscle:'Back',secondaryMuscles:['Biceps','Upper Back']})),{spieren:['lats','bovenrug'],hulpspieren:['biceps']});
 assert.deepEqual(spierenVan(ITEM({primaryMuscle:'Posterior Chain',secondaryMuscles:['Glutes','Forearms']})),{spieren:['hamstrings','billen'],hulpspieren:['onderrug','onderarmen']});
 assert.deepEqual(spierenVan(ITEM({primaryMuscle:'Legs',secondaryMuscles:['Cardio']})),{spieren:['quadriceps'],hulpspieren:['hamstrings','billen']});
 // Twee verfijningen: een shrug is trapezius, en draaien of zijwaarts buigen zijn de schuine buikspieren.
 assert.deepEqual(spierenVan(ITEM({slug:'dumbbell-shrug',primaryMuscle:'Upper Back',secondaryMuscles:['Forearms']})),{spieren:['trapezius'],hulpspieren:['bovenrug','onderarmen']});
 assert.deepEqual(spierenVan(ITEM({slug:'face-pull',primaryMuscle:'Upper Back',secondaryMuscles:['Rear Delts']})),{spieren:['bovenrug'],hulpspieren:['trapezius','schouders']});
 assert.deepEqual(spierenVan(ITEM({slug:'russian-twist',primaryMuscle:'Core',secondaryMuscles:[]})),{spieren:['schuine-buik'],hulpspieren:['buik']});
 assert.deepEqual(spierenVan(ITEM({slug:'plank',primaryMuscle:'Core',secondaryMuscles:['Shoulders']})),{spieren:['buik'],hulpspieren:['schouders']});
 // Rekken kleurt geen spier, en cardio ook niet.
 assert.deepEqual(spierenVan(ITEM({isStretch:true,primaryMuscle:'Hamstrings'})),{spieren:[],hulpspieren:[]});
 assert.deepEqual(spierenVan(ITEM({equipment:'Cardio',primaryMuscle:'Legs',secondaryMuscles:['Glutes','Cardio']})),{spieren:[],hulpspieren:[]});
 assert.throws(()=>spierenVan(ITEM({primaryMuscle:'Brein'})),/onbekende spier/);assert.throws(()=>spierenVan(ITEM({secondaryMuscles:['Brein']})),/onbekende hulpspier/);
 assert.equal(nieuweOefening(ITEM({isStretch:true,primaryMuscle:'Chest'}),'ex_201').spiergroep,'mobiliteit');
 assert.equal(nieuweOefening(ITEM({primaryMuscle:'Posterior Chain'}),'ex_202',{'Posterior Chain':'benen'}).spiergroep,'benen');
 assert.throws(()=>nieuweOefening(ITEM({primaryMuscle:'Brein'}),'ex_203'),/onbekende spier/);
 assert.throws(()=>nieuweOefening(ITEM({equipment:'Trampoline'}),'ex_204'),/onbekend materiaal/);
 // Cardio: de naam zoals de klant ze leest, wat hij ervoor nodig heeft, en het merkteken dat de set minuten en
 // kilometers krijgt in plaats van herhalingen en kilo's.
 assert.deepEqual(nieuweOefening(ITEM({slug:'rowing',name:'Rowing',equipment:'Cardio',primaryMuscle:'Back',secondaryMuscles:['Legs','Cardio']}),'ex_205'),{id:'ex_205',name_nl:'Roeien',name_en:'Rowing',spiergroep:'cardio',secundair:['benen'],equipment:'roeitoestel',art:'rowing',spieren:[],hulpspieren:[],cardio:true,source:BRON});
 assert.equal(nieuweOefening(ITEM({slug:'running',name:'Running',equipment:'Cardio',primaryMuscle:'Legs',secondaryMuscles:['Cardio']}),'ex_206').equipment,'bodyweight','lopen vraagt geen materiaal: de lijst noemt dat bodyweight, zoals bij elke oefening zonder materiaal');
 assert.throws(()=>nieuweOefening(ITEM({slug:'trampoline',equipment:'Cardio'}),'ex_207'),/cardio-oefening zonder naam/);
 assert.equal(Object.keys(CARDIO).length,13);
});

test('de oefenlijst: tekening erbij, beelden van derden eruit, nieuwe oefeningen met een vast id',()=>{
 const oud=[
  {id:'ex_001',name_nl:'Bench Press',spiergroep:'borst',image_url:'/data/exercise-images/ex_001.jpg',image_source:'https://elders.example',demo_url:'https://video.example'},
  {id:'ex_002',name_nl:'Bench Press (Smal)',spiergroep:'borst',image_url:'/data/exercise-images/ex_002.jpg',needs_media:true,image_note:'Toegevoegd uit eigen video.'},
  {id:'ex_020',name_nl:'Deadlift',spiergroep:'benen'},
  {id:'ex_003',name_nl:'Svend Press',spiergroep:'borst',needs_media:true,image_note:'Toegevoegd uit eigen video.'},
 ];
 const manifest=[ITEM({slug:'bench-press',name:'Bench Press',primaryMuscle:'Chest',equipment:'Barbell'}),ITEM({slug:'deadlift',name:'Deadlift',primaryMuscle:'Posterior Chain',equipment:'Barbell'}),ITEM({slug:'sumo',name:'Sumo Deadlift',primaryMuscle:'Posterior Chain',equipment:'Barbell'}),ITEM({slug:'running',name:'Running',equipment:'Cardio',primaryMuscle:'Legs'}),ITEM({slug:'t-bar',name:'T-Bar Row',primaryMuscle:'Back',equipment:'Machine'}),ITEM({slug:'x'})];
 const koppeling={zelfde:{ex_001:'bench-press',ex_020:'deadlift'},variant:{ex_002:['bench-press','Basisbeweging getoond; neem een smalle greep.']},geen:['ex_003'],spieren:{ex_003:[['borst'],['schouders']]},gedekt:['t-bar']};
 const nieuw=werkOefenlijstBij(oud,manifest,koppeling);
 assert.deepEqual(nieuw.slice(0,4),[
  {id:'ex_001',name_nl:'Bench Press',spiergroep:'borst',art:'bench-press',spieren:['borst'],hulpspieren:['buik','bovenrug']},
  {id:'ex_002',name_nl:'Bench Press (Smal)',spiergroep:'borst',art:'bench-press',spieren:['borst'],hulpspieren:['buik','bovenrug'],image_note:'Basisbeweging getoond; neem een smalle greep.'},
  {id:'ex_020',name_nl:'Deadlift',spiergroep:'benen',art:'deadlift',spieren:['hamstrings','billen'],hulpspieren:['onderrug','buik','bovenrug']},
  {id:'ex_003',name_nl:'Svend Press',spiergroep:'borst',spieren:['borst'],hulpspieren:['schouders'],needs_media:true},
 ],'tekening en spieren erbij; beeldpad, bron, link naar een video elders en de interne notitie weg; zonder tekening blijft de oefening onafgewerkt en komen de spieren uit de koppeling');
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,spieren:{}}),/geen spieren voor ex_003/);
 // Een oefening kan ook de tekening dragen van een oefening van Workout Guide die daarnaast blijft bestaan
 // ('tekening'), of een eigen bewerking ('eigen'). Ze is dan niet meer onafgewerkt, en haar spieren komen uit
 // de koppeling.
 const geleend=werkOefenlijstBij(oud,manifest,{...koppeling,geen:[],tekening:{ex_003:'sumo'}});
 assert.deepEqual(geleend[3],{id:'ex_003',name_nl:'Svend Press',spiergroep:'borst',art:'sumo',spieren:['borst'],hulpspieren:['schouders']});
 assert.ok(geleend.some(o=>o.source===BRON&&o.art==='sumo'),'de oefening van Workout Guide blijft in de lijst');
 const bewerkt=werkOefenlijstBij(oud,manifest,{...koppeling,geen:[],eigen:{ex_003:'svend-press'}},{'svend-press':{naam:'Svend Press'}});
 assert.deepEqual(bewerkt[3],{id:'ex_003',name_nl:'Svend Press',spiergroep:'borst',art:'svend-press',spieren:['borst'],hulpspieren:['schouders']});
 assert.deepEqual(werkOefenlijstBij(bewerkt,manifest,{...koppeling,geen:[],eigen:{ex_003:'svend-press'}},{'svend-press':{}}),bewerkt,'een tweede keer verandert niets');
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,geen:[],tekening:{ex_003:'bestaat-niet'}}),/ex_003: tekening bestaat-niet bestaat niet in Workout Guide/);
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,geen:[],eigen:{ex_003:'svend-press'}}),/ex_003: eigen tekening svend-press bestaat niet/);
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,geen:[],tekening:{ex_003:'sumo'},spieren:{}}),/geen spieren voor ex_003/);
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,tekening:{ex_003:'sumo'}}),/twee keer in de koppeling: ex_003/);
 // Nieuw: alleen wat nog niet gedekt is, cardio inbegrepen, genummerd na het hoogste id in de volgorde van Workout Guide.
 assert.deepEqual(nieuw.slice(4).map(o=>[o.id,o.art,o.spiergroep]),[['ex_021','sumo','benen'],['ex_022','running','cardio'],['ex_023','x','schouders']]);
 assert.ok(nieuw.slice(4).every(o=>o.source===BRON));
 assert.deepEqual(nieuw.filter(o=>o.cardio).map(o=>o.name_nl),['Lopen']);
 // Een tweede keer geeft exact hetzelfde: de id's blijven staan, ook als Workout Guide er later een oefening tussen zet.
 assert.deepEqual(werkOefenlijstBij(nieuw,manifest,koppeling),nieuw);
 const later=werkOefenlijstBij(nieuw,[ITEM({slug:'nieuwkomer',name:'Nieuwkomer'}),...manifest],koppeling);
 assert.deepEqual(later.slice(4).map(o=>[o.id,o.art]),[['ex_021','sumo'],['ex_022','running'],['ex_023','x'],['ex_024','nieuwkomer']],'wat er later bijkomt, staat achteraan');
 // Een oefening uit een andere bron blijft staan zoals ze is, achteraan, en vraagt geen koppeling; een nieuwe
 // oefening van Workout Guide krijgt een nummer boven het hoogste van de hele lijst.
 const vreemd={id:'ex_500',name_nl:'Zercher Squats',spiergroep:'benen',source:'elders'};
 const metVreemd=werkOefenlijstBij([...nieuw,vreemd],[...manifest,ITEM({slug:'laatkomer',name:'Laatkomer'})],koppeling);
 assert.deepEqual(metVreemd.at(-1),vreemd);assert.equal(metVreemd.find(o=>o.art==='laatkomer').id,'ex_501');
 assert.equal(isEigen(vreemd),false);assert.equal(isEigen(oud[0]),true);
 assert.match(lijstNotitie(metVreemd),/^Oefenlijst van Loggen 2\. 4 eigen oefeningen .*4 uit Workout Guide, 1 uit elders\./);
 // Elke eigen oefening moet in de koppeling staan, en de koppeling mag geen spoken bevatten.
 assert.throws(()=>werkOefenlijstBij([...oud,{id:'ex_009',name_nl:'Vergeten'}],manifest,koppeling),/geen koppeling voor ex_009/);
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,geen:['ex_003','ex_777']}),/niet bestaat: ex_777/);
 assert.throws(()=>werkOefenlijstBij(oud,manifest,{...koppeling,zelfde:{ex_001:'bestaat-niet',ex_020:'deadlift'}}),/bestaat niet in Workout Guide/);
});

// --- de echte bestanden ----------------------------------------------------------
// De oefeningen uit openGym (zonder tekening) hebben hun eigen test: tests/oefeningen-opengym.test.mjs.
// Zonder de uitbreiding van de open oefenlijst die achteraan staat (vanaf ex_10001, scripts/maak-open-oefenlijst.mjs).
const lijst=json('data/exercises.json'),alle=lijst.exercises.filter(o=>!inUitbreiding(o)),oefeningen=alle.filter(o=>o.source!=='opengym'),koppeling=json('scripts/oefenbeelden-koppeling.json'),eigenTekeningen=json('scripts/eigen-oefenbeelden.json').tekeningen;
const eigen=oefeningen.filter(isEigen),toegevoegd=oefeningen.filter(o=>o.source===BRON);
const artBestanden=readdirSync(new URL('../data/exercise-art',import.meta.url)).filter(n=>n.endsWith('.json')&&n!=='bronnen.json').map(n=>n.slice(0,-5)).sort();



// --- de tekening in de app -------------------------------------------------------
test('alleen een echte tekening wordt getoond: kader, één tot drie paden, niets dan padtekens',()=>{
 const goed={vb:[10,20,300],f:['M1 2l3 4z','M5 6c1 1 2 2 3 3q1 1 2 2a1 1 0 0 1 2 2z']};
 assert.equal(geldigeTekening(goed),true);
 for(const fout of [null,{},{vb:[0,0],f:['M1 1']},{vb:[0,0,0],f:['M1 1']},{vb:[0,0,600],f:['M1 1']},{vb:[-1,0,10],f:['M1 1']},{vb:[0,0,10],f:[]},{vb:[0,0,10],f:['M1 1','M1 1','M1 1','M1 1']},{vb:[0,0,10],f:[5]},{vb:[0,0,10],f:['l1 1']},{vb:[0,0,10],f:['M1 1"/><script>alert(1)</script>']},{vb:[0,0,10],f:['M1 1 L2 2']},{vb:['0',0,10],f:['M1 1']}])assert.equal(geldigeTekening(fout),false,JSON.stringify(fout));
 assert.equal(tekeningSvg(goed),'<svg class="oefenbeeld-svg" viewBox="10 20 300 300" aria-hidden="true" focusable="false"><path class="oefenbeeld-pose oefenbeeld-pose--1" fill-rule="evenodd" d="M1 2l3 4z"/><path class="oefenbeeld-pose oefenbeeld-pose--2" fill-rule="evenodd" d="M5 6c1 1 2 2 3 3q1 1 2 2a1 1 0 0 1 2 2z"/></svg>');
 assert.equal(tekeningSvg({vb:[0,0,512],f:['M1 1z','M2 2z','M3 3z']}).match(/<path /g).length,2,'hoogstens twee poses');
 assert.equal(tekeningUrl('bench-press'),'/data/exercise-art/bench-press.json');
});

test('een tekening wordt één keer opgehaald; een mislukte poging mag opnieuw, en een vreemde naam gaat het net niet op',async()=>{
 const goed={vb:[0,0,512],f:['M1 2l3 4z','M5 6l1 1z']},verzoeken=[];
 const net=antwoorden=>async url=>{verzoeken.push(url);const a=antwoorden.shift();if(a instanceof Error)throw a;return {ok:a!==404,json:async()=>a};};
 // Mislukt (storing, 404, ongeldig): geen tekening, en de volgende keer wordt opnieuw gevraagd.
 const wankel=net([new Error('offline'),404,{vb:[0,0,512],f:['<svg>']},goed]);
 for(let i=0;i<3;i++)assert.equal(await laadTekening('test-wankel',wankel),null);
 assert.deepEqual(await laadTekening('test-wankel',wankel),goed);
 assert.deepEqual(await laadTekening('test-wankel',wankel),goed);
 assert.deepEqual(verzoeken,Array(4).fill('/data/exercise-art/test-wankel.json'),'na het succes geen nieuw verzoek');
 // Tegelijk gevraagd: één verzoek.
 verzoeken.length=0;const traag=net([goed]);
 assert.deepEqual(await Promise.all([laadTekening('test-tegelijk',traag),laadTekening('test-tegelijk',traag)]),[goed,goed]);assert.equal(verzoeken.length,1);
 verzoeken.length=0;
 for(const vreemd of ['','../geheim','a/b','Bench','a b','a.json',null,undefined])assert.equal(await laadTekening(vreemd,net([goed])),null,String(vreemd));
 assert.equal(verzoeken.length,0);
 // In de pagina: alleen als het element er nog staat.
 const element={isConnected:true,innerHTML:''};
 assert.equal(await toonTekening(element,'test-wankel'),true);assert.equal(element.innerHTML,tekeningSvg(goed));
 const weg={isConnected:false,innerHTML:''};assert.equal(await toonTekening(weg,'test-wankel'),false);assert.equal(weg.innerHTML,'');
 assert.equal(await toonTekening(element,'bestaat-niet',{fetchImpl:net([404])}),false);
});

test('de trainingspagina: Uitleg opent een groot venster met de video, anders de animatie, anders de tekening met haar bronvermelding',()=>{
 const pagina=lees('app/workout.html'),stijl=lees('assets/features/client/training.css');
 assert.match(pagina,/import \{ bronvermeldingHtml \} from '\/assets\/features\/client\/oefenbeeld\.js';/);
 assert.match(pagina,/import \{ toonAnimatie \} from '\/assets\/features\/client\/oefenanimatie\.js';/);
 // Sinds 22/12/2026 staat er één knop Uitleg naast de naam, in plaats van een bewegend beeld en een tweede knop eronder.
 // Alleen een oefening van een coach zonder video of tekening houdt haar eigen demolink. Sinds 23/12/2026 staat onder het
 // woord een venster waarin de beweging al speelt.
 assert.match(pagina,/if \(beeldAdres\(videoIndex, ex\.id\) \|\| ex\.art\) return `<button type="button" class="oefenblad-uitleg" id="knop-oefenbeeld" aria-label="\$\{naam\}">\$\{kop\}<span class="oefenblad-venster" aria-hidden="true"><\/span><\/button>`;/);
 assert.match(pagina,/return ex\.demo_url \? `<a class="oefenblad-uitleg" href="\$\{escapeHtml\(ex\.demo_url\)\}" target="_blank" rel="noopener"/);
 // Eerst de eigen video; is die er niet, dan de animatie; lukt er niets, dan staat dat er.
 assert.match(pagina,/toonOefenvideo\(plek, ex\.id, \{ titel: ex\.name_nl \}\)\.then\(\(getoond\) => \{ if \(!getoond && plek\.isConnected\) toonBeeld\(\); \}\);/);
 assert.match(pagina,/getoond = await toonAnimatie\(groot, ex\.art\);\n    if \(!groot\.isConnected\) return;\n    if \(!getoond\) plek\.innerHTML = `<p class="leeg">\$\{t\('De uitleg laadt niet\. Kijk je verbinding na en probeer opnieuw\.'\)\}<\/p>`;/);
 assert.match(pagina,/<div class="modal-achtergrond" id="modal-oefenbeeld" aria-hidden="true">\n\s+<div class="modal">\n\s+<button class="modal-sluit" data-sluit aria-label="Sluiten">×<\/button>\n\s+<div id="oefenbeeld-body"><\/div>/);
 assert.match(pagina,/'modal-oefenbeeld': 'Uitleg bij deze oefening'/);
 // De vermelding van Workout Guide staat bij haar tekeningen, niet bij een eigen figuur.
 assert.match(pagina,/else if \(getoond === 'tekening' && bronvermeldingHtml\(ex\.art\)\) plek\.insertAdjacentHTML/);
 assert.match(pagina,/\$\{ex\.image_note \? `<p class="oefenbeeld-notitie">\$\{escapeHtml\(ex\.image_note\)\}<\/p>` : ''\}/,'de notitie bij een variant staat onder het beeld');
 // De beweging valt weg bij minder beweging: dan blijft de beginpose staan.
 assert.match(pagina,/<link rel="stylesheet" href="\/assets\/features\/client\/training\.css">/);
 assert.match(stijl,/\.oefenbeeld-pose--2 \{ opacity: 0; \}\n@media \(prefers-reduced-motion: no-preference\) \{\n  \.oefenbeeld-pose--1 \{ animation: oefenbeeld-een 2\.6s ease-in-out infinite; \}\n  \.oefenbeeld-pose--2 \{ animation: oefenbeeld-twee 2\.6s ease-in-out infinite; \}/);
 assert.equal(bronvermeldingHtml('mdk-clean'),'');assert.equal(isEigenFiguur('mdk-clean'),true);assert.equal(isEigenFiguur('clean'),false);assert.equal(isEigenFiguur(undefined),false);
 assert.equal(bronvermeldingHtml('squat'),bronvermeldingHtml());
 const vermelding=bronvermeldingHtml('svend-press');
 for(const stuk of [TEKENING_BRON.maker,`href="${TEKENING_BRON.werkUrl}"`,`href="${TEKENING_BRON.naarUrl}"`,`href="${TEKENING_BRON.licentieUrl}"`,'CC BY-SA 4.0','Aangepast voor deze app.'])assert.ok(vermelding.includes(stuk),stuk);
 assert.equal(vermelding.match(/target="_blank" rel="noopener"/g).length,3);
});

test('de AI kiest nog altijd uit de 163 eigen oefeningen',()=>{
 assert.equal(catalog.length,163);assert.ok(catalog.every(item=>item.source!==BRON));
 assert.deepEqual(catalog.map(item=>item.id),eigen.map(item=>item.id));
 const ids=programSchema.properties.workouts.items.properties.exercises.items.properties.exercise_id.enum;
 assert.equal(ids.length,163);assert.equal(ids.includes('ex_165'),false);
 assert.ok(existsSync(new URL('../data/exercise-art/bench-press.json',import.meta.url)));
});
