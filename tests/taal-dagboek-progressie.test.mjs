import {DOEL_LABEL} from '../assets/features/client/doelen-kaart.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,locale} from '../assets/ui/taal.js';
import {lees,sleutelsUitScript,sleutelsUitPagina,controleerDeel,controleerVertalingen} from './helpers/taal-sleutels.mjs';
import dagboek from '../assets/i18n/en-dagboek.js';
import progressie from '../assets/i18n/en-progressie.js';
import basis from '../assets/i18n/en.js';
import {SOORT_LABEL,STATUS_LABEL,nl,setTekst,recordTekst} from '../assets/features/client/records-model.js';
import {SPIEREN,spierSets,kaartSvg,setsTekst,setsGetal} from '../assets/features/client/spieren-model.js';
import {KAARTEN,periodeTekst,kaartGegevens,bestandsnaam} from '../assets/features/client/deelkaart-model.js';
import {tekenDeelkaart} from '../assets/features/client/deelkaart.js';
import {coachBlokHtml,laatsteFeedback} from '../assets/features/client/coach-blok.js';
import {formatDate} from '../assets/ui/shell.js';
import {isLaadtekst} from '../assets/ui/vloei.js';

// Taalkeuze Nederlands/Engels, fase 2, deel A (18/11/2026): het dagboek (dagboek, dagelijkse check-in, weeklog) en
// de pagina Progressie (records, spieren, deelkaarten, het blok van de coach). De harde eis blijft: met Nederlands
// verandert er niets. Wat de coach schrijft en wat de klant zelf schreef, wordt niet vertaald.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};

const DAGBOEK_SCRIPTS=['assets/features/client/journal.js'];
const DAGBOEK_PAGINAS=['app/dagboek.html','app/daglog.html','app/weeklog.html'];
const PROGRESSIE_SCRIPTS=['assets/features/client/progress.js','assets/features/client/records-model.js','assets/features/client/deelkaart.js','assets/features/client/deelkaart-model.js','assets/features/client/coach-blok.js','assets/features/client/doelen-kaart.js'];

// --- Tekst die via een variabele door t() gaat: uit haar bron gehaald ------------------------------------------
// Het dagboek: de titels van de groepen en de namen van de velden (GROUPS in journal.js).
function groepenUitDagboek(){
 const bron=lees('assets/features/client/journal.js'),blok=bron.match(/const GROUPS=\[\n([\s\S]*?)\n\];\n/)[1];
 const titels=[...blok.matchAll(/^ \['([^']+)',\[\[/gm)].map(m=>m[1]),velden=[...blok.matchAll(/\['[A-Za-z]+','([^']+)'\]/g)].map(m=>m[1]);
 assert.equal(titels.length,5,'vijf groepen');assert.equal(velden.length,27,'zevenentwintig velden');
 // Ze gaan door t() waar ze getoond worden.
 assert.match(bron,/<h3>\$\{t\(title\)\}<\/h3>/);assert.match(bron,/<dt>\$\{e\(t\(label\)\)\}<\/dt>/);
 return [...titels,...velden];
}
// De vaste keuzes van de check-in: de knoppen van een keuzegroep en de regels van de keuzelijst. Het dagboek toont
// de bewaarde waarde (data-waarde of value) door t(); die moet dus letterlijk de tekst van de knop zijn.
function keuzesUitCheckin(){
 const pagina=lees('app/daglog.html'),uit=[];
 const knoppen=[...pagina.matchAll(/<button type="button" data-waarde="([^"]*)" data-t>([^<]*)<\/button>/g)],regels=[...pagina.matchAll(/<option value="([^"]+)" data-t>([^<]*)<\/option>/g)];
 assert.equal(knoppen.length,21,'de knoppen van training, inslapen, doorslapen, wakker en morning wood');assert.equal(regels.length,7,'de zeven Bristol-types');
 for(const [,waarde,tekst] of [...knoppen,...regels]){assert.equal(tekst,waarde,'de bewaarde waarde is de Nederlandse tekst van de keuze');uit.push(waarde);}
 return uit;
}
// Progressie: de soorten records, het verloop, de spieren, de deelkaarten en de keuzes bij de spierkaart.
function dynamischProgressie(){
 const bron=lees('assets/features/client/progress.js');
 const keuzes=[...bron.matchAll(/keuze\('(?:periode|lichaam|gewichtperiode|voedingperiode)',[^,]+,'([^']+)'/g)].map(m=>m[1]);
 assert.deepEqual(keuzes,['7 dagen','30 dagen','Man','Vrouw','30 dagen','90 dagen','14 dagen','30 dagen']);
 // De namen van de velden in het formulier van de doelen (11/12/2026): een lijst die pas bij het tonen door t() gaat.
 const doelVelden=[...bron.match(/const DOEL_VELD_LABEL=\{([^}]+)\};/)[1].matchAll(/:'([^']+)'/g)].map(m=>m[1]);
 assert.equal(doelVelden.length,6);assert.match(bron,/\$\{e\(t\(DOEL_VELD_LABEL\[d\.sleutel\]\)\)\}/);
 // De knoppen die een lange lijst openklappen en de twee cijfers van de lichaamssamenstelling (24/11/2026).
 const meer=[...bron.matchAll(/meerKnop\('[a-z]+','([^']+)',/g)].map(m=>m[1]),delen=[...bron.matchAll(/samenstelling\([a-z]+,'([^']+)','[^']+'\)/g)].map(m=>m[1]);
 assert.deepEqual(meer,['Alle {n} spieren tonen','Alle {n} records tonen','Alle {n} metingen tonen','Alle {n} trainingen tonen']);
 assert.deepEqual(delen,['Vetpercentage','Spiermassa']);
 assert.match(bron,/data-meer="\$\{lijst\}">\$\{t\(tekst,\{n\}\)\}<\/button>`;/,'de tekst van zo een knop gaat door t()');
 assert.match(bron,/<span>\$\{t\(label\)\}<\/span>/,'de naam van een cijfer gaat door t()');
 assert.match(bron,/data-\$\{soort\}="\$\{waarde\}">\$\{t\(label\)\}<\/button>`;/,'het label van een keuze gaat door t()');
 return [...Object.values(SOORT_LABEL),...Object.values(STATUS_LABEL),...Object.values(SPIEREN),...Object.values(KAARTEN),...keuzes,...meer,...delen,...doelVelden,...Object.values(DOEL_LABEL)];
}

test('volledigheid dagboek: elke tekst van het dagboek, de check-in en de weeklog staat in en-dagboek.js, en daar staat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-dagboek.js',woordenboek:dagboek,scripts:DAGBOEK_SCRIPTS,paginas:DAGBOEK_PAGINAS,dynamisch:[...groepenUitDagboek(),...keuzesUitCheckin()],minimum:200});
 assert.equal(Object.keys(dagboek).length,gebruikt.size);
 // Elk script en elke pagina draagt zelf tekst bij; het menu en de balk horen bij de schil (en.js).
 assert.ok(sleutelsUitScript(lees('assets/features/client/journal.js')).length>=18);
 for(const [pad,minimum] of [['app/dagboek.html',12],['app/daglog.html',92],['app/weeklog.html',55]])assert.ok(sleutelsUitPagina(lees(pad)).length>=minimum,`${pad}: ${sleutelsUitPagina(lees(pad)).length} sleutels in de vaste tekst`);
});

test('volledigheid Progressie: elke tekst van de pagina, de records, de spieren, de deelkaarten en het coachblok staat in en-progressie.js',()=>{
 const gebruikt=controleerDeel({naam:'en-progressie.js',woordenboek:progressie,scripts:PROGRESSIE_SCRIPTS,dynamisch:dynamischProgressie(),minimum:80});
 assert.equal(Object.keys(progressie).length,gebruikt.size);
 // spieren-model.js maakt zelf geen vaste tekst: de namen van de spieren gaan er via een variabele door t().
 const spieren=lees('assets/features/client/spieren-model.js');
 assert.deepEqual(sleutelsUitScript(spieren),[]);assert.match(spieren,/<title>\$\{t\(SPIEREN\[spier\]\)\}<\/title>/);
 // progressie.html draagt geen data-t (tests/taal.test.mjs houdt dat zo): progress.js vertaalt de vaste tekst van
 // de pagina. Die tekst moet letterlijk in de pagina staan, anders vertaalt het script iets dat er niet meer is.
 const pagina=lees('app/progressie.html'),script=lees('assets/features/client/progress.js');
 assert.doesNotMatch(pagina,/\sdata-t[\s>=-]/);
 assert.ok(pagina.includes('<title>Progressie — MDK</title>'));
 assert.ok(pagina.includes('<header class="page-heading"><p class="eyebrow">Jouw ontwikkeling</p><h1>Elke stap telt.</h1></header>'));
 assert.ok(pagina.includes('<div id="content" aria-live="polite"><p class="stil">Progressie laden…</p></div>'));
 assert.match(script,/\nif\(taal\(\)!=='nl'\)\{\n const zet=.*\n document\.title=t\('Progressie — MDK'\);\n zet\('\.page-heading \.eyebrow',t\('Jouw ontwikkeling'\)\);zet\('\.page-heading h1',t\('Elke stap telt\.'\)\);zet\('#content>\.stil',t\('Progressie laden…'\)\);\n for\(const el of \[document\.querySelector\('main'\),venster\]\)if\(el\)el\.lang=taal\(\);\n document\.documentElement\.lang=taal\(\);\n\}\n/);
});

test('de woordenboeken: gewone tekst, zelfde plaatshouders en opmaak, geen emoji en geen gedachtestreepjes, Brits Engels',()=>{
 const ontsnap=tekst=>tekst.replace(/\\(['"\\])/g,'$1');
 for(const [naam,boek] of [['en-dagboek.js',dagboek],['en-progressie.js',progressie]]){
  controleerVertalingen(naam,boek);
  // Geen sleutel staat er twee keer (een object slikt dat stil in).
  const sleutels=[...lees(`assets/i18n/${naam}`).matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>ontsnap(m[2]));
  assert.equal(sleutels.length,Object.keys(boek).length,`${naam}: een sleutel staat dubbel of de regels zijn anders opgemaakt`);
  assert.equal(new Set(sleutels).size,sleutels.length,naam);
  for(const [nlTekst,en] of Object.entries(boek)){
   assert.equal(en,en.trim(),nlTekst);
   assert.doesNotMatch(en,/\b(?:program|programs|recognize|recognizes|recognized|color|favorite|canceled|center|liter|liters)\b/i,en);
   // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
   assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nlTekst),`slotteken: ${nlTekst}`);
   // Wat ook in het woordenboek van fase 1 staat, heeft dezelfde vertaling.
   if(Object.prototype.hasOwnProperty.call(basis,nlTekst))assert.equal(en,basis[nlTekst],`${naam}: "${nlTekst}" staat ook in en.js`);
  }
 }
 // Wat in beide delen staat, is hetzelfde vertaald.
 const gedeeld=Object.keys(dagboek).filter(sleutel=>Object.prototype.hasOwnProperty.call(progressie,sleutel));
 assert.deepEqual(gedeeld.sort(),['Buik','Gewicht','Gewicht (kg)','Opnieuw proberen','Spiermassa (kg)','Stappen','Training']);
 for(const sleutel of gedeeld)assert.equal(dagboek[sleutel],progressie[sleutel],sleutel);
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const [boek,nlTekst] of [[dagboek,'Je dagboek laden…'],[dagboek,'Laden…'],[progressie,'Progressie laden…']]){assert.match(boek[nlTekst],/[Ll]oading…$/);assert.equal(isLaadtekst({textContent:boek[nlTekst]}),true,boek[nlTekst]);assert.equal(isLaadtekst({textContent:nlTekst}),true,nlTekst);}
 // De aanwijzing "optioneel" bij een inklapbaar blok houdt haar opmaak.
 const blokken=Object.keys(dagboek).filter(sleutel=>sleutel.includes('<span'));
 assert.equal(blokken.length,8);
 for(const sleutel of blokken){assert.match(sleutel,/ <span class="optional-hint">· optioneel<\/span>$/);assert.match(dagboek[sleutel],/ <span class="optional-hint">· optional<\/span>$/);}
});

// --- Nederlands exact zoals het was, Engels na de keuze ---------------------------------------------------------
// De oude regels, letterlijk overgenomen uit de code van voor de taalkeuze.
const oud={
 nl:n=>Number(n).toLocaleString('nl-BE',{maximumFractionDigits:2}),
 setTekst:({kg,reps})=>kg>0?`${oud.nl(kg)} kg × ${reps}`:`${reps} herhalingen`,
 recordTekst(soort,record){
  if(soort==='gewicht')return oud.setTekst({kg:record.kg,reps:record.reps});
  if(soort==='e1rm')return `${oud.nl(record.waarde)} kg`;
  if(soort==='volume')return `${oud.nl(Math.round(record.waarde))} kg`;
  return `${record.waarde} herhalingen`;
 },
 setsTekst:sets=>`${String(sets).replace('.',',')} ${sets===1?'set':'sets'}`,
 kort:iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',timeZone:'Europe/Brussels'}),
};
const GETALLEN=[0,0.5,1,1.5,2,7.5,12,82.5,99.99,100,999.5,1000,1234.5,5363,12345.678,1500000];

test('records: getallen en sets in het Nederlands exact zoals ze waren, in het Engels met punt en "reps"; de constanten blijven Nederlands',async()=>{
 assert.equal(taal(),'nl');
 for(const n of GETALLEN){
  assert.equal(nl(n),oud.nl(n),`nl(${n})`);
  for(const reps of [1,2,8,12]){assert.equal(setTekst({kg:n,reps}),oud.setTekst({kg:n,reps}));assert.equal(recordTekst('gewicht',{kg:n,reps}),oud.recordTekst('gewicht',{kg:n,reps}));}
  for(const soort of ['e1rm','volume','reps'])assert.equal(recordTekst(soort,{waarde:n}),oud.recordTekst(soort,{waarde:n}),`${soort} ${n}`);
 }
 assert.equal(nl(1234.5),'1.234,5');assert.equal(setTekst({kg:82.5,reps:7}),'82,5 kg × 7');assert.equal(setTekst({kg:0,reps:14}),'14 herhalingen');
 // Het Nederlands kende hier geen enkelvoud; dat blijft zo.
 assert.equal(setTekst({kg:0,reps:1}),'1 herhalingen');assert.equal(recordTekst('reps',{waarde:1}),'1 herhalingen');
 assert.deepEqual({...SOORT_LABEL},{gewicht:'Zwaarste set',e1rm:'Geschatte 1RM',volume:'Meeste volume',reps:'Meeste herhalingen'});
 assert.deepEqual({...STATUS_LABEL},{sterker:'Sterker',plateau:'Plateau',terugval:'Terugval'});
 await inEngels(()=>{
  assert.equal(nl(1234.5),'1,234.5');assert.equal(nl(82.5),'82.5');assert.equal(nl(12345.678),'12,345.68');
  assert.equal(setTekst({kg:82.5,reps:7}),'82.5 kg × 7');
  assert.equal(setTekst({kg:0,reps:14}),'14 reps');assert.equal(setTekst({kg:0,reps:1}),'1 rep');
  assert.equal(recordTekst('gewicht',{kg:1250,reps:3}),'1,250 kg × 3');
  assert.equal(recordTekst('e1rm',{waarde:96.25}),'96.25 kg');assert.equal(recordTekst('volume',{waarde:5362.5}),'5,363 kg');
  assert.equal(recordTekst('reps',{waarde:14}),'14 reps');assert.equal(recordTekst('reps',{waarde:1}),'1 rep');
  // De constanten zelf wisselen niet van taal; wie ze toont, haalt ze door t().
  assert.equal(SOORT_LABEL.gewicht,'Zwaarste set');assert.equal(STATUS_LABEL.sterker,'Sterker');
  assert.deepEqual(Object.values(SOORT_LABEL).map(label=>t(label)),['Heaviest set','Estimated 1RM','Most volume','Most reps']);
  assert.deepEqual(Object.values(STATUS_LABEL).map(label=>t(label)),['Stronger','Plateau','Decline']);
 });
 assert.equal(setTekst({kg:0,reps:1}),'1 herhalingen','terug in het Nederlands');
 const progress=lees('assets/features/client/progress.js');
 assert.match(progress,/\$\{t\(STATUS_LABEL\[verloop\.status\]\)\}/);assert.match(progress,/\$\{e\(t\(SOORT_LABEL\[r\.soort\]\)\)\} · \$\{e\(recordTekst\(r\.soort,r\)\)\} · \$\{formatDate\(r\.datum\)\}/);
 assert.match(progress,/meervoud\(o\.aantal,'\{n\} sessie','\{n\} sessies'\)/);
});

const LIJST=[{id:'ex_001',name_nl:'Bench Press',spieren:['borst'],hulpspieren:['triceps','schouders']},{id:'ex_025',name_nl:'Back Squat',spieren:['quadriceps'],hulpspieren:['billen']},{id:'ex_005',name_nl:'Push-up',spieren:['borst'],hulpspieren:['triceps']}];
const VANDAAG='2026-11-11';
const dag=terug=>{const d=new Date(`${VANDAAG}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const log=(terug,sets)=>({log_date:dag(terug),data:{datum:dag(terug),sets:sets.map(([exercise_id,exercise_name,weight_kg,reps],i)=>({exercise_id,exercise_name,set_num:i+1,reps,weight_kg}))}});
const bench=(kg,reps)=>['ex_001','Bench Press',kg,reps],squat=(kg,reps)=>['ex_025','Back Squat',kg,reps],push=reps=>['ex_005','Push-up',0,reps];
const RIJEN=[log(2,[bench(82.5,7),bench(82.5,6),squat(100,5),push(14)]),log(9,[bench(80,8),bench(80,8),squat(100,5),push(12)]),log(16,[bench(80,8),squat(100,5)]),log(29,[bench(77.5,8)])];
const KANT={vb:[0,0,10,20],omtrek:'M0 0l1 1z',spieren:{borst:'M1 1l1 1z',kuiten:'M2 2l1 1z'}};

test('spieren: het aantal sets en de tekening in het Nederlands exact zoals ze waren; in het Engels krijgt de tekening Engelse spiernamen',async()=>{
 for(const n of [...GETALLEN,3.5,10.5])assert.equal(setsTekst(n),oud.setsTekst(n),`setsTekst(${n})`);
 assert.equal(setsTekst(7.5),'7,5 sets');assert.equal(setsTekst(1),'1 set');assert.equal(setsGetal(7.5),'7,5');
 const svg=kaartSvg(KANT,{borst:2},'Voorkant van het lichaam');
 assert.equal(svg,'<svg class="spierkaart-svg" viewBox="0 0 10 20" role="img" aria-label="Voorkant van het lichaam"><path class="spier-omtrek" d="M0 0l1 1z"/><path class="spier spier--2" data-spier="borst" d="M1 1l1 1z"><title>Borst</title></path><path class="spier spier--0" data-spier="kuiten" d="M2 2l1 1z"><title>Kuiten</title></path></svg>');
 assert.equal(Object.keys(SPIEREN).length,16);assert.equal(SPIEREN.borst,'Borst');assert.equal(SPIEREN['schuine-buik'],'Schuine buikspieren');
 const stand=spierSets(RIJEN,LIJST,{vanaf:dag(29),tot:VANDAAG});
 await inEngels(()=>{
  assert.equal(setsTekst(7.5),'7.5 sets');assert.equal(setsTekst(1),'1 set');assert.equal(setsTekst(12),'12 sets');assert.equal(setsGetal(1200),'1,200');
  assert.equal(kaartSvg(KANT,{borst:2},t('Voorkant van het lichaam')),svg.replace('Voorkant van het lichaam','Front of the body').replace('<title>Borst</title>','<title>Chest</title>').replace('<title>Kuiten</title>','<title>Calves</title>'));
  // Het model blijft Nederlands (de coach-kant en andere lezers rekenen daarop); de pagina toont t(label).
  assert.deepEqual(spierSets(RIJEN,LIJST,{vanaf:dag(29),tot:VANDAAG}),stand);
  assert.equal(SPIEREN.borst,'Borst');
  assert.deepEqual(Object.values(SPIEREN).map(naam=>t(naam)),['Chest','Shoulders','Biceps','Triceps','Forearms','Abs','Obliques','Lats','Upper back','Trapezius','Lower back','Glutes','Quadriceps','Hamstrings','Adductors','Calves']);
 });
 assert.equal(stand.spieren[0].label,'Borst');
 const progress=lees('assets/features/client/progress.js');
 assert.match(progress,/<span class="row-title">\$\{e\(t\(s\.label\)\)\}<\/span>/);
 // De naam van een oefening komt uit de oefenlijst of uit de log en gaat nergens door t().
 assert.match(progress,/<th scope="row">\$\{e\(o\.naam\)\}<\/th>/);assert.match(progress,/<span class="row-title">\$\{e\(o\.naam\)\}<\/span>/);assert.match(progress,/<span class="row-title">\$\{e\(r\.naam\)\}<\/span>/);
 assert.doesNotMatch(progress,/t\([a-z]\.naam\)|t\(r\.data/);
 assert.match(progress,/\$\{e\(r\.data\?\.workout_name\|\|r\.data\?\.training\|\|t\('Training'\)\)\}/,'alleen de terugval voor een workout zonder naam is vaste tekst');
});

// Een nagebootst canvas: onthoudt alleen de tekst die erop gezet wordt.
function nepCanvas(){
 const teksten=[];
 const ctx=new Proxy({measureText:tekst=>({width:String(tekst).length*10}),fillText:tekst=>{teksten.push(String(tekst));}},{get:(doel,naam)=>naam in doel?doel[naam]:()=>{},set:(doel,naam,waarde)=>{doel[naam]=waarde;return true;}});
 return {teksten,getContext:()=>ctx};
}
test('deelkaarten: in het Nederlands exact zoals ze waren; in het Engels Engelse titels, eenheden en datums, met dezelfde bestandsnaam',async()=>{
 const invoer={rijen:RIJEN,catalogus:LIJST,vandaag:VANDAAG};
 assert.equal(periodeTekst('2026-10-13','2026-11-11'),`${oud.kort('2026-10-13')} – ${oud.kort('2026-11-11')} 2026`);
 const maand=kaartGegevens('maand',invoer),records=kaartGegevens('records',invoer),spieren=kaartGegevens('spieren',invoer);
 assert.equal(maand.titel,'Mijn maand');assert.deepEqual(maand.cijfers,[['4','trainingen'],['11','sets'],[(5113).toLocaleString('nl-BE'),'kg getild']]);assert.equal(maand.cijfers[2][0],'5.113');
 assert.deepEqual(kaartGegevens('maand',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}).cijfers,[['1','training'],['1','set'],['250','kg getild']]);
 assert.equal(records.titel,'Nieuwe records');
 assert.deepEqual(records.records,[{naam:'Bench Press',waarde:'82,5 kg × 7',label:'Zwaarste set',datum:oud.kort(dag(2))},{naam:'Push-up',waarde:'14 herhalingen',label:'Meeste herhalingen',datum:oud.kort(dag(2))}]);
 assert.equal(spieren.titel,'Mijn spieren');assert.deepEqual(spieren.top.map(s=>[s.naam,s.sets]),[['Borst',8],['Triceps',4],['Quadriceps',3],['Schouders',3]]);
 // Wat er op het canvas komt.
 const tekenNl=gegevens=>{const canvas=nepCanvas();tekenDeelkaart(canvas,gegevens);return canvas.teksten;};
 assert.deepEqual(tekenNl(maand),['PERSONAL','COACHING','MIJN MAAND',maand.periode,'4','trainingen','11','sets','5.113','kg getild','MEEST GETRAIND','6 sets','Bench Press','3 sets','Back Squat','2 sets','Push-up','2 NIEUWE RECORDS','Kleine stappen. Blijvend resultaat.']);
 assert.ok(tekenNl({...maand,records:1}).includes('1 NIEUW RECORD'));
 assert.deepEqual(tekenNl({...spieren,top:[{naam:'Borst',sets:7.5},{naam:'Triceps',sets:1}]}).slice(4),['7,5 sets','Borst','1 sets','Triceps','Kleine stappen. Blijvend resultaat.']);
 assert.deepEqual({...KAARTEN},{maand:'Mijn maand',records:'Records',spieren:'Spieren'});
 await inEngels(()=>{
  assert.equal(periodeTekst('2026-10-13','2026-11-11'),'13 Oct – 11 Nov 2026');
  const maandEn=kaartGegevens('maand',invoer),recordsEn=kaartGegevens('records',invoer),spierenEn=kaartGegevens('spieren',invoer);
  assert.equal(maandEn.titel,'My month');assert.deepEqual(maandEn.cijfers,[['4','workouts'],['11','sets'],['5,113','kg lifted']]);
  assert.deepEqual(kaartGegevens('maand',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}).cijfers,[['1','workout'],['1','set'],['250','kg lifted']]);
  // De naam van een oefening blijft wat ze is.
  assert.deepEqual(maandEn.top,maand.top);
  assert.equal(recordsEn.titel,'New records');
  assert.deepEqual(recordsEn.records,[{naam:'Bench Press',waarde:'82.5 kg × 7',label:'Heaviest set',datum:'9 Nov'},{naam:'Push-up',waarde:'14 reps',label:'Most reps',datum:'9 Nov'}]);
  assert.equal(spierenEn.titel,'My muscles');assert.deepEqual(spierenEn.top.map(s=>[s.naam,s.sets]),[['Chest',8],['Triceps',4],['Quadriceps',3],['Shoulders',3]]);
  assert.deepEqual(spierenEn.niveaus,spieren.niveaus);
  const canvas=nepCanvas();tekenDeelkaart(canvas,maandEn);
  assert.deepEqual(canvas.teksten,['PERSONAL','COACHING','MY MONTH','13 Oct – 11 Nov 2026','4','workouts','11','sets','5,113','kg lifted','MOST TRAINED','6 sets','Bench Press','3 sets','Back Squat','2 sets','Push-up','2 NEW RECORDS','Small steps. Lasting results.']);
  const een=nepCanvas();tekenDeelkaart(een,{...maandEn,records:1});assert.ok(een.teksten.includes('1 NEW RECORD'));
  const half=nepCanvas();tekenDeelkaart(half,{...spierenEn,top:[{naam:'Chest',sets:7.5}]});assert.ok(half.teksten.includes('7.5 sets'));
  // De knoppen op de pagina en de naam van het bestand: KAARTEN blijft Nederlands, de knop toont t().
  assert.deepEqual({...KAARTEN},{maand:'Mijn maand',records:'Records',spieren:'Spieren'});
  assert.deepEqual(Object.values(KAARTEN).map(naam=>t(naam)),['My month','Records','Muscles']);
  assert.equal(bestandsnaam('maand','2026-11-11'),'mdk-mijn-maand-2026-11-11.png');
 });
 assert.equal(kaartGegevens('maand',invoer).titel,'Mijn maand');
 const progress=lees('assets/features/client/progress.js');
 assert.match(progress,/data-deelkaart="\$\{soort\}">\$\{e\(t\(KAARTEN\[soort\]\)\)\}<\/button>/);
 // De twee knoppen van het venster staan letterlijk in de opmaak (tests/deelkaart.test.mjs) en worden erna vertaald.
 assert.match(progress,/if\(taal\(\)!=='nl'\)for\(const \[id,tekst\] of \[\['deel-knop',t\('Delen'\)\],\['bewaar-knop',t\('Bewaren'\)\]\]\)\{const knop=document\.getElementById\(id\);if\(knop\)knop\.textContent=tekst;\}/);
});

test('het blok van de coach: Nederlands exact zoals het was; in het Engels alleen de vaste tekst, nooit wat de coach schreef',async()=>{
 // De coach gebruikt woorden die ook in het woordenboek staan: ze blijven staan.
 const feedback={status:'published',log_date:'2026-11-18',data:{text:'Sterker',actions:'Voeding'}};
 const nlBlok=coachBlokHtml(feedback),nlLeeg=coachBlokHtml(null,{leeg:true});
 assert.equal(nlBlok,`<section class="home-coach" aria-label="Van je coach"><div class="home-coach-kop"><p class="eyebrow">Van je coach · ${formatDate('2026-11-18')}</p><a class="action-link" href="/app/feedback.html">Alle feedback</a></div><p class="home-coach-tekst" id="home-coach-tekst">Sterker</p><p class="coach-action"><strong>Jouw volgende stap</strong><span class="coach-action-tekst" id="home-coach-actie">Voeding</span></p><button type="button" class="home-coach-meer" id="home-coach-meer" aria-expanded="false" aria-controls="home-coach-tekst home-coach-actie" hidden>Lees verder</button></section>`);
 assert.match(nlBlok,/Van je coach · 18 nov\.? 2026/);
 assert.equal(nlLeeg,'<section class="home-coach home-coach--leeg" aria-label="Van je coach"><p class="eyebrow">Van je coach</p><p>Je coach kijkt met je mee. Nieuwe feedback verschijnt hier zodra die gedeeld is.</p></section>');
 assert.equal(coachBlokHtml(null),'');
 assert.equal(coachBlokHtml({status:'published',log_date:'2026-11-18',data:{algemeen:'Goed bezig'}}),nlBlok.replace('>Sterker<','>Goed bezig<').replace(/<p class="coach-action">.*?<\/p>/,''));
 await inEngels(()=>{
  assert.equal(coachBlokHtml(feedback),nlBlok.replaceAll('Van je coach','From your coach').replace(formatDateNl('2026-11-18'),'18 Nov 2026').replace('Alle feedback','All feedback').replace('Jouw volgende stap','Your next step').replace('Lees verder','Read more'));
  assert.match(coachBlokHtml(feedback),/id="home-coach-tekst">Sterker<\/p>.*id="home-coach-actie">Voeding<\/span>/,'de feedback en de volgende stap blijven zoals de coach ze schreef');
  assert.equal(coachBlokHtml(null,{leeg:true}),'<section class="home-coach home-coach--leeg" aria-label="From your coach"><p class="eyebrow">From your coach</p><p>Your coach is following along with you. New feedback appears here as soon as it is shared.</p></section>');
  assert.equal(coachBlokHtml(null),'');
 });
 assert.equal(coachBlokHtml(feedback),nlBlok);
 assert.equal(laatsteFeedback([{status:'draft',log_date:'2026-11-18'},{status:'published',log_date:'2026-11-10',id:1},{status:'published',log_date:'2026-11-12',id:2}]).id,2);
 assert.match(lees('assets/features/client/coach-blok.js'),/meer\.textContent=open\?t\('Minder'\):t\('Lees verder'\);/);
});
function formatDateNl(iso){return new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Brussels'});}

test('het dagboek en de check-in: wat bewaard wordt blijft Nederlands, en alleen vaste tekst en vaste keuzes worden vertaald',async()=>{
 const journal=lees('assets/features/client/journal.js'),daglog=lees('app/daglog.html'),weeklog=lees('app/weeklog.html'),dagboekPagina=lees('app/dagboek.html');
 // De pagina's vertalen hun vaste tekst na de schil; html[lang] staat in de HTML zelf nog altijd op nl.
 assert.match(journal,/\nawait mountShell\(\{active:'vandaag'\}\);\n\/\/[^\n]*\nvertaalPagina\(document\);\n/);
 for(const pagina of [daglog,weeklog]){assert.match(pagina,/\n    await mountShell\(\{active:'vandaag'\}\);\n(?:    \/\/[^\n]*\n)+    vertaalPagina\(document\);\n/);assert.match(pagina,/import \{ t, taal,(?: locale,)? vertaalPagina \} from '\/assets\/ui\/taal\.js';/);}
 for(const pagina of [dagboekPagina,daglog,weeklog])assert.match(pagina,/<html lang="nl">/);
 // De check-in bewaart de Nederlandse keuze: data-waarde en de waarden van de keuzelijst zijn niet aangeraakt.
 assert.deepEqual([...daglog.matchAll(/ data-waarde="([^"]*)"/g)].map(m=>m[1]),['Ja, krachttraining','Ja, cardio','Ja, andere sport','Nee, rustdag','Nee, geen tijd of energie','Minder dan 15 minuten','15 tot 30 minuten','Meer dan 30 minuten','Uren wakker gelegen','Niet wakker geworden','1x kort wakker','Meermaals wakker','Lang wakker gelegen','Energiek zonder alarm','Energiek met alarm','Suf','Meerdere alarms en koffie nodig','Ja','Nee','Soms','NVT']);
 assert.deepEqual([...daglog.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]),['','Type 1 - harde keuteltjes','Type 2 - knobbelige worst','Type 3 - worst met barsten','Type 4 - gladde slang (ideaal)','Type 5 - zachte stukjes','Type 6 - pluizig','Type 7 - waterig']);
 assert.deepEqual([...weeklog.matchAll(/ data-waarde="([^"]*)"/g)].map(m=>m[1]),['Ja, voor en achteraf','Ja, alleen voorkant','Nee']);
 assert.match(daglog,/\$\('training-details-blok'\)\.classList\.toggle\('zichtbaar', \$\('training'\)\.value\.startsWith\('Ja'\)\);/,'het detailveld hangt af van de bewaarde (Nederlandse) waarde');
 // De datum in de meldingen volgt de taal; in het Nederlands is dat nl-BE, zoals het was.
 assert.match(daglog,/const NL = new Intl\.DateTimeFormat\(locale\(\), \{ weekday: 'long', day: 'numeric', month: 'long' \}\);/);
 assert.equal(locale(),'nl-BE');
 assert.doesNotMatch(daglog+weeklog+journal+lees('assets/features/client/progress.js'),/'nl-BE'/,'geen vaste locale meer in deze schermen');
 // De naam van een groep knoppen voor een schermlezer: in het Nederlands het veld zelf, zoals altijd.
 assert.match(daglog,/const groepNaam = \(groep\) => taal\(\) === 'nl' \? groep\.dataset\.doel : \(groep\.previousElementSibling\?\.textContent \|\| groep\.dataset\.doel\)\.trim\(\);/);
 assert.match(daglog,/groep\.setAttribute\('aria-label',taal\(\) === 'nl' \? groep\.dataset\.doel\.replaceAll\('-',' '\) : groepNaam\(groep\)\);/);
 assert.equal(t('{naam}: {n} van 10',{naam:'energie',n:7}),'energie: 7 van 10');
 // Elke groep knoppen staat net onder haar label: daar haalt het Engels de naam.
 for(const [pagina,kenmerk,aantal] of [[daglog,'data-doel',10],[weeklog,'data-naam',2]]){
  const groepen=[...pagina.matchAll(new RegExp(`<label[^>]*>[^<]+</label>\\s*<div class="(?:schaal|keuze)" ${kenmerk}="[a-z-]+">`,'g'))];
  assert.equal(groepen.length,aantal);assert.equal([...pagina.matchAll(new RegExp(` ${kenmerk}="[a-z-]+"`,'g'))].length,aantal);
 }
 // Het dagboek: alleen de velden met vaste keuzes gaan door t(); al de rest blijft wat de klant schreef.
 assert.match(journal,/const KEUZEVELDEN=new Set\(\['training','inslapen','doorslapen','wakker','bristol','morningWood'\]\);/);
 assert.match(journal,/<dd>\$\{e\(KEUZEVELDEN\.has\(key\)\?t\(readable\(data\[key\]\)\):readable\(data\[key\]\)\)\}<\/dd>/);
 assert.match(journal,/<dd>\$\{present\(data\[key\]\)\?e\(readable\(data\[key\]\)\)\+unit:t\('Niet ingevuld'\)\}<\/dd>/,'de cijfers bovenaan blijven zoals ze bewaard zijn');
 assert.match(journal,/<p class="journal-note">\$\{e\(readable\(data\.notities\)\)\}<\/p>/,'de notitie van de klant wordt niet vertaald');
 await inEngels(()=>{
  assert.equal(t('{naam}: {n} van 10',{naam:'Energy',n:7}),'Energy: 7 out of 10');
  for(const [waarde,en] of [['Ja, krachttraining','Yes, strength training'],['Nee, rustdag','No, rest day'],['Suf','Groggy'],['Type 4 - gladde slang (ideaal)','Type 4 - smooth snake (ideal)'],['NVT','N/A']])assert.equal(t(waarde),en);
  // Een waarde die geen bekende keuze is (een oude of ingevoerde tekst), blijft staan.
  assert.equal(t('Ja, yoga met de buren'),'Ja, yoga met de buren');
  assert.equal(t('Pagina {pagina} · {n} dag',{pagina:1,n:1}),'Page 1 · 1 day');assert.equal(t('Pagina {pagina} · {n} dagen',{pagina:2,n:50}),'Page 2 · 50 days');
  assert.equal(formatDate('2026-11-18'),'18 Nov 2026');
 });
 assert.equal(t('Pagina {pagina} · {n} dagen',{pagina:2,n:50}),'Pagina 2 · 50 dagen');
 // De invoer blijft minstens 16 px: de pagina's zetten zelf geen kleinere letter op een invoerveld.
 for(const pagina of [daglog,weeklog,dagboekPagina])assert.doesNotMatch(pagina,/(?:input|textarea|select)[^{}]*\{[^}]*font-size:\s*(?:0?\.\d+rem|1[0-5]px)/);
});
