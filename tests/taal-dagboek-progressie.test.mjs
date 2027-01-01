import {DOEL_LABEL} from '../assets/features/client/doelen-kaart.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,locale} from '../assets/ui/taal.js';
import {lees,sleutelsUitScript,sleutelsUitPagina,controleerDeel,controleerVertalingen} from './helpers/taal-sleutels.mjs';
import dagboek from '../assets/i18n/en-dagboek.js';
import progressie from '../assets/i18n/en-progressie.js';
import basis from '../assets/i18n/en.js';
import {SOORT_LABEL,STATUS_LABEL,nl,setTekst,recordTekst,recordZin} from '../assets/features/client/records-model.js';
import {SPIEREN,spierSets,kaartSvg,setsTekst,setsGetal} from '../assets/features/client/spieren-model.js';
import {KAARTEN,periodeTekst,kaartGegevens,bestandsnaam} from '../assets/features/client/deelkaart-model.js';
import {tekenDeelkaart} from '../assets/features/client/deelkaart.js';
import {coachBlokHtml,laatsteFeedback} from '../assets/features/client/coach-blok.js';
import {formatDate} from '../assets/ui/shell.js';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {readFileSync} from 'node:fs';
import {COACH_VRAAG,EXTRA_VRAGEN,GROEPEN,STANDEN,VASTE_VRAGEN,toonOud} from '../assets/features/client/dagboek-kaart-model.js';
import {VELDEN as METING_VELDEN} from '../assets/features/client/metingen-model.js';

// Taalkeuze Nederlands/Engels, fase 2, deel A (18/11/2026): het dagboek en de pagina Progressie (records, spieren,
// deelkaarten, het blok van de coach). Sinds 22/12/2026 is het Dagboek één kaart per dag, met de teksten in
// dagboek-kaart-model.js; de weeklog is een korte pagina geworden. Wat de coach schrijft en wat de klant zelf schreef,
// wordt niet vertaald, en wat bewaard wordt blijft in beide talen Nederlands.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};

const DAGBOEK_SCRIPTS=['assets/features/client/journal.js','assets/features/client/dagboek-kaart-model.js','assets/features/client/dagboek-blad.js','assets/features/client/dagboek-advies.js','assets/features/client/metingen-blad.js'];
const DAGBOEK_PAGINAS=['app/dagboek.html','app/daglog.html','app/weeklog.html','app/metingen.html'];
// Sinds 22/12/2026 (werklijst nr. 16) is Progressie een hoofdscherm met een pagina per onderwerp, elk in een eigen bestand.
const PROGRESSIE_SCRIPTS=['progress','progressie-tekst','progressie-hoofd','progressie-onder','progressie-kalender','progressie-gewicht','progressie-kracht','progressie-spieren','progressie-training','progressie-voeding','progressie-doelen','progressie-delen','progressie-paneel','progressie-bron','records-model','deelkaart','deelkaart-model','coach-blok','doelen-kaart'].map(naam=>`assets/features/client/${naam}.js`);

// --- Tekst die via een variabele door t() gaat: uit haar bron gehaald ------------------------------------------
// Eerdere dagen: de titels van de groepen en de namen van de velden (KAART en GROUPS in journal.js).
function groepenUitDagboek(){
 const bron=lees('assets/features/client/journal.js'),blok=bron.match(/const GROUPS=\[\n([\s\S]*?)\n\];\n/)[1],kaart=bron.match(/const KAART=(\[\[.*\]\]);/)[1];
 const namen=tekst=>[...tekst.matchAll(/\['[A-Za-z]+','([^']+)'\]/g)].map(m=>m[1]),titels=[...blok.matchAll(/^ \['([^']+)',\[\[/gm)].map(m=>m[1]),velden=[...namen(kaart),...namen(blok)];
 assert.equal(titels.length,6,'zes groepen');assert.equal(velden.length,26,'zesentwintig velden, en daarnaast wat je zelf schreef');
 // Ze gaan door t() waar ze getoond worden.
 assert.match(bron,/<h3>\$\{t\(title\)\}<\/h3>/);assert.match(bron,/<dt>\$\{e\(t\(label\)\)\}<\/dt>/);
 return [...titels,...velden];
}
// Het Dagboek: de vijf standen, de groepen en al wat een vraag aan tekst draagt, uit dagboek-kaart-model.js.
function tekstenUitKaart(){
 const vragen=[...VASTE_VRAGEN,COACH_VRAAG,...EXTRA_VRAGEN],uit=[...STANDEN.map(stand=>stand.naam),...GROEPEN];
 for(const vraag of vragen){
  uit.push(...['naam','rij','vraag','uitleg'].map(deel=>vraag[deel]));
  for(const veld of vraag.velden)uit.push(...['kop','uitleg','label','voorbeeld','eenheid','fout','laag','hoog'].map(deel=>veld[deel]),...(veld.keuzes||[]));
 }
 return uit.filter(Boolean);
}
// Een meting: de naam van elk veld, het woord op de weegschaal zelf, het voorbeeld en wat er staat als het niet klopt.
const tekstenUitMeting=()=>METING_VELDEN.flatMap(veld=>[veld.naam,veld.kort,veld.op,veld.voorbeeld,veld.fout,veld.eenheid==='%'?'':veld.eenheid]).filter(Boolean);
// Progressie: de soorten records, het verloop, de spieren, de deelkaarten, de soorten doelen en de velden van hun formulier.
function dynamischProgressie(){
 const doelen=lees('assets/features/client/progressie-doelen.js'),kracht=lees('assets/features/client/progressie-kracht.js');
 // De namen van de velden in het formulier van de doelen (11/12/2026): een lijst die pas bij het tonen door t() gaat.
 const doelVelden=[...doelen.match(/const DOEL_VELD_LABEL=\{([^}]+)\};/)[1].matchAll(/:'([^']+)'/g)].map(m=>m[1]);
 assert.equal(doelVelden.length,6);assert.match(doelen,/\$\{e\(t\(DOEL_VELD_LABEL\[d\.sleutel\]\)\)\}/);
 // De groep die de server aan een oefening geeft, leest hetzelfde als het verloop in haar venster.
 assert.match(kracht,/const GROEP_TEKST=\{vooruit:STATUS_LABEL\.sterker,gelijk:STATUS_LABEL\.plateau,minder:STATUS_LABEL\.terugval\};/);
 assert.match(kracht,/rechts:GROEP_TEKST\[o\.groep\]\?t\(GROEP_TEKST\[o\.groep\]\):''/);
 return [...Object.values(SOORT_LABEL),...Object.values(STATUS_LABEL),...Object.values(SPIEREN),...Object.values(KAARTEN),...doelVelden,...Object.values(DOEL_LABEL)];
}

test('volledigheid dagboek: elke tekst van de kaart, de bladen, Eerdere dagen, Weekreflectie en een meting staat in en-dagboek.js, en daar staat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-dagboek.js',woordenboek:dagboek,scripts:DAGBOEK_SCRIPTS,paginas:DAGBOEK_PAGINAS,dynamisch:[...groepenUitDagboek(),...tekstenUitKaart(),...tekstenUitMeting()],minimum:220});
 assert.equal(Object.keys(dagboek).length,gebruikt.size);
 // Elk script en elke pagina draagt zelf tekst bij; het menu en de balk horen bij de schil (en.js).
 for(const [pad,minimum] of [['journal.js',12],['pagina-daglog.js',16],['dagboek-blad.js',12],['dagboek-kaart-model.js',12],['dagboek-advies.js',9]])assert.ok(sleutelsUitScript(lees(`assets/features/client/${pad}`)).length>=minimum,`${pad}: ${sleutelsUitScript(lees(`assets/features/client/${pad}`)).length} sleutels`);
 for(const [pad,minimum] of [['app/dagboek.html',10],['app/daglog.html',9],['app/weeklog.html',4],['app/metingen.html',12]])assert.ok(sleutelsUitPagina(lees(pad)).length>=minimum,`${pad}: ${sleutelsUitPagina(lees(pad)).length} sleutels in de vaste tekst`);
});

test('volledigheid Progressie: elke tekst van de pagina, de records, de spieren, de deelkaarten en het coachblok staat in en-progressie.js',()=>{
 const gebruikt=controleerDeel({naam:'en-progressie.js',woordenboek:progressie,scripts:PROGRESSIE_SCRIPTS,dynamisch:dynamischProgressie(),minimum:80});
 assert.equal(Object.keys(progressie).length,gebruikt.size);
 // spieren-model.js maakt zelf geen vaste tekst: de namen van de spieren gaan er via een variabele door t().
 const spieren=lees('assets/features/client/spieren-model.js');
 assert.deepEqual(sleutelsUitScript(spieren),[]);assert.match(spieren,/<title>\$\{t\(SPIEREN\[spier\]\)\}<\/title>/);
 // progressie.html draagt geen data-t (tests/taal.test.mjs houdt dat zo): progress.js zet de titel, de terugknop en de
 // vaste tekst van de pagina. De Nederlandse tekst staat in de pagina zelf, zodat ze er meteen staat.
 const pagina=lees('app/progressie.html'),script=lees('assets/features/client/progress.js');
 assert.doesNotMatch(pagina,/\sdata-t[\s>=-]/);
 assert.ok(pagina.includes('<title>Progressie | MDK</title>'));
 assert.ok(pagina.includes('<header class="page-heading prog-kop"><a class="terug" href="/app/progressie.html" hidden>Progressie</a><div class="prog-titel"><h1 tabindex="-1">Progressie</h1><button type="button" class="prog-deel" aria-label="Delen" hidden>'));
 assert.ok(pagina.includes('<div id="content"><p class="stil">Progressie laden…</p></div>'));
 assert.match(script,/\nif\(taal\(\)!=='nl'\)\{\n deelKnop\.setAttribute\('aria-label',t\('Delen'\)\);\n const laden=root\.querySelector\(':scope>\.stil'\);if\(laden\)laden\.textContent=t\('Progressie laden…'\);\n for\(const el of \[document\.querySelector\('main'\),dialoog\]\)if\(el\)el\.lang=taal\(\);\n document\.documentElement\.lang=taal\(\);\n\}\n/);
 // Elk deel heeft zijn eigen naam, en die komt in de kop, op de terugknop en in de titel van het tabblad.
 assert.match(script,/ titel\.textContent=naam;.*\n.*\n document\.title=`\$\{naam\} \| MDK`;/);assert.match(script,/terug\.textContent=schermVan\(ouder\)\[1\];/);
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
 for(const sleutel of ['Gewicht','Opnieuw proberen','Spiermassa','Stappen','Training'])assert.ok(gedeeld.includes(sleutel),sleutel);
 for(const sleutel of gedeeld)assert.equal(dagboek[sleutel],progressie[sleutel],sleutel);
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const [boek,nlTekst] of [[dagboek,'Je dagboek laden…'],[progressie,'Progressie laden…']]){assert.match(boek[nlTekst],/[Ll]oading…$/);assert.equal(isLaadtekst({textContent:boek[nlTekst]}),true,boek[nlTekst]);assert.equal(isLaadtekst({textContent:nlTekst}),true,nlTekst);}
});

// --- Nederlands exact zoals het was, Engels na de keuze ---------------------------------------------------------
// De oude regels, letterlijk overgenomen uit de code van voor de taalkeuze. Sinds 22/12/2026 (werklijst nr. 5) kent ook het
// Nederlands "1 herhaling", en staan de datums op een deelkaart voluit.
const oud={
 nl:n=>Number(n).toLocaleString('nl-BE',{maximumFractionDigits:2}),
 setTekst:({kg,reps})=>kg>0?`${oud.nl(kg)} kg × ${reps}`:`${reps} ${reps===1?'herhaling':'herhalingen'}`,
 recordTekst(soort,record){
  if(soort==='gewicht')return oud.setTekst({kg:record.kg,reps:record.reps});
  if(soort==='e1rm')return `${oud.nl(record.waarde)} kg`;
  if(soort==='volume')return `${oud.nl(Math.round(record.waarde))} kg`;
  return `${record.waarde} ${record.waarde===1?'herhaling':'herhalingen'}`;
 },
 setsTekst:sets=>`${String(sets).replace('.',',')} ${sets===1?'set':'sets'}`,
 dag:iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'long',timeZone:'Europe/Brussels'}),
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
 assert.equal(setTekst({kg:0,reps:1}),'1 herhaling');assert.equal(recordTekst('reps',{waarde:1}),'1 herhaling');
 assert.deepEqual({...SOORT_LABEL},{gewicht:'Zwaarste set',e1rm:'Geschat maximum',volume:'Meeste volume',reps:'Meeste herhalingen'});
 assert.deepEqual({...STATUS_LABEL},{sterker:'Gaat vooruit',plateau:'Blijft gelijk',terugval:'Iets minder'});
 await inEngels(()=>{
  assert.equal(nl(1234.5),'1,234.5');assert.equal(nl(82.5),'82.5');assert.equal(nl(12345.678),'12,345.68');
  assert.equal(setTekst({kg:82.5,reps:7}),'82.5 kg × 7');
  assert.equal(setTekst({kg:0,reps:14}),'14 reps');assert.equal(setTekst({kg:0,reps:1}),'1 rep');
  assert.equal(recordTekst('gewicht',{kg:1250,reps:3}),'1,250 kg × 3');
  assert.equal(recordTekst('e1rm',{waarde:96.25}),'96.25 kg');assert.equal(recordTekst('volume',{waarde:5362.5}),'5,363 kg');
  assert.equal(recordTekst('reps',{waarde:14}),'14 reps');assert.equal(recordTekst('reps',{waarde:1}),'1 rep');
  // De constanten zelf wisselen niet van taal; wie ze toont, haalt ze door t().
  assert.equal(SOORT_LABEL.gewicht,'Zwaarste set');assert.equal(STATUS_LABEL.sterker,'Gaat vooruit');
  assert.deepEqual(Object.values(SOORT_LABEL).map(label=>t(label)),['Heaviest set','Estimated max','Most volume','Most reps']);
  // Dezelfde drie woorden als de server in zijn Engelse zinnen gebruikt (progressie-kaart.js).
  assert.deepEqual(Object.values(STATUS_LABEL).map(label=>t(label)),['Improving','Holding steady','Slightly down']);
  assert.equal(recordZin({soort:'gewicht',waarde:87.5,kg:87.5,reps:8,ervoor:{waarde:85,kg:85,reps:8}}),'87.5 kg, 8 times. Your previous record was 85 kg.');
  assert.equal(recordZin({soort:'reps',waarde:1,ervoor:null}),'Once.');
 });
 assert.equal(setTekst({kg:0,reps:1}),'1 herhaling','terug in het Nederlands');
 const kracht=lees('assets/features/client/progressie-kracht.js');
 assert.match(kracht,/<b>\$\{e\(t\(STATUS_LABEL\[v\.status\]\)\)\}<\/b>/);assert.match(kracht,/<th scope="row">\$\{e\(t\(SOORT_LABEL\[soort\]\)\)\}<\/th>/);
 assert.match(kracht,/<span class="prog-record-zin">\$\{e\(recordZin\(r\)\)\}<\/span>/,'een record is een gewone zin');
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
 const kracht=lees('assets/features/client/progressie-kracht.js'),figuur=lees('assets/features/client/progressie-spieren.js');
 assert.match(figuur,/<span class="prog-rij-tekst"><b>\$\{e\(t\(s\.label\)\)\}<\/b><\/span>/);
 // De naam van een oefening komt uit de oefenlijst of uit de log en gaat nergens door t().
 assert.match(figuur,/<th scope="row">\$\{e\(o\.naam\)\}<\/th>/);assert.match(kracht,/titel:o\.naam,onder:o\.tekst,/);assert.match(kracht,/<b>\$\{e\(r\.naam\)\}<\/b>/);
 assert.doesNotMatch(kracht+figuur,/\bt\([a-z]\.naam|\bt\(r\.data|\bt\(trainingNaam/);
 assert.match(kracht,/titel:trainingNaam\(training\)\|\|t\('Training'\)/,'alleen de terugval voor een training zonder naam is vaste tekst');assert.match(kracht,/titel:r\.naam\|\|t\('Training'\)/);
});

// Een nagebootst canvas: onthoudt alleen de tekst die erop gezet wordt.
function nepCanvas(){
 const teksten=[];
 const ctx=new Proxy({measureText:tekst=>({width:String(tekst).length*10}),fillText:tekst=>{teksten.push(String(tekst));}},{get:(doel,naam)=>naam in doel?doel[naam]:()=>{},set:(doel,naam,waarde)=>{doel[naam]=waarde;return true;}});
 return {teksten,getContext:()=>ctx};
}
test('deelkaarten: in het Nederlands exact zoals ze waren; in het Engels Engelse titels, eenheden en datums, met dezelfde bestandsnaam',async()=>{
 const invoer={rijen:RIJEN,catalogus:LIJST,vandaag:VANDAAG};
 assert.equal(periodeTekst('2026-10-13','2026-11-11'),`${oud.dag('2026-10-13')} tot ${oud.dag('2026-11-11')} 2026`);assert.equal(periodeTekst('2026-10-13','2026-11-11'),'13 oktober tot 11 november 2026');
 const maand=kaartGegevens('maand',invoer),records=kaartGegevens('records',invoer),spieren=kaartGegevens('spieren',invoer);
 assert.equal(maand.titel,'Mijn maand');assert.deepEqual(maand.cijfers,[['4','trainingen'],['11','sets'],[(5113).toLocaleString('nl-BE'),'kg getild']]);assert.equal(maand.cijfers[2][0],'5.113');
 assert.deepEqual(kaartGegevens('maand',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}).cijfers,[['1','training'],['1','set'],['250','kg getild']]);
 assert.equal(records.titel,'Nieuwe records');
 assert.deepEqual(records.records,[{naam:'Bench Press',waarde:'82,5 kg × 7',label:'Zwaarste set',datum:oud.dag(dag(2))},{naam:'Push-up',waarde:'14 herhalingen',label:'Meeste herhalingen',datum:oud.dag(dag(2))}]);
 assert.equal(spieren.titel,'Mijn spieren');assert.deepEqual(spieren.top.map(s=>[s.naam,s.sets]),[['Borst',8],['Triceps',4],['Quadriceps',3],['Schouders',3]]);
 // Wat er op het canvas komt.
 const tekenNl=gegevens=>{const canvas=nepCanvas();tekenDeelkaart(canvas,gegevens);return canvas.teksten;};
 assert.deepEqual(tekenNl(maand),['PERSONAL','COACHING','MIJN MAAND',maand.periode,'4','trainingen','11','sets','5.113','kg getild','MEEST GETRAIND','6 sets','Bench Press','3 sets','Back Squat','2 sets','Push-up','2 NIEUWE RECORDS','Kleine stappen. Blijvend resultaat.']);
 assert.ok(tekenNl({...maand,records:1}).includes('1 NIEUW RECORD'));
 assert.deepEqual(tekenNl({...spieren,top:[{naam:'Borst',sets:7.5},{naam:'Triceps',sets:1}]}).slice(4),['7,5 sets','Borst','1 set','Triceps','Kleine stappen. Blijvend resultaat.']);
 assert.deepEqual({...KAARTEN},{maand:'Mijn maand',records:'Records',spieren:'Spieren'});
 await inEngels(()=>{
  assert.equal(periodeTekst('2026-10-13','2026-11-11'),'13 October to 11 November 2026');
  const maandEn=kaartGegevens('maand',invoer),recordsEn=kaartGegevens('records',invoer),spierenEn=kaartGegevens('spieren',invoer);
  assert.equal(maandEn.titel,'My month');assert.deepEqual(maandEn.cijfers,[['4','workouts'],['11','sets'],['5,113','kg lifted']]);
  assert.deepEqual(kaartGegevens('maand',{rijen:[log(1,[bench(50,5)])],vandaag:VANDAAG}).cijfers,[['1','workout'],['1','set'],['250','kg lifted']]);
  // De naam van een oefening blijft wat ze is.
  assert.deepEqual(maandEn.top,maand.top);
  assert.equal(recordsEn.titel,'New records');
  assert.deepEqual(recordsEn.records,[{naam:'Bench Press',waarde:'82.5 kg × 7',label:'Heaviest set',datum:'9 November'},{naam:'Push-up',waarde:'14 reps',label:'Most reps',datum:'9 November'}]);
  assert.equal(spierenEn.titel,'My muscles');assert.deepEqual(spierenEn.top.map(s=>[s.naam,s.sets]),[['Chest',8],['Triceps',4],['Quadriceps',3],['Shoulders',3]]);
  assert.deepEqual(spierenEn.niveaus,spieren.niveaus);
  const canvas=nepCanvas();tekenDeelkaart(canvas,maandEn);
  assert.deepEqual(canvas.teksten,['PERSONAL','COACHING','MY MONTH','13 October to 11 November 2026','4','workouts','11','sets','5,113','kg lifted','MOST TRAINED','6 sets','Bench Press','3 sets','Back Squat','2 sets','Push-up','2 NEW RECORDS','Small steps. Lasting results.']);
  const een=nepCanvas();tekenDeelkaart(een,{...maandEn,records:1});assert.ok(een.teksten.includes('1 NEW RECORD'));
  const half=nepCanvas();tekenDeelkaart(half,{...spierenEn,top:[{naam:'Chest',sets:7.5}]});assert.ok(half.teksten.includes('7.5 sets'));
  // De knoppen op de pagina en de naam van het bestand: KAARTEN blijft Nederlands, de knop toont t().
  assert.deepEqual({...KAARTEN},{maand:'Mijn maand',records:'Records',spieren:'Spieren'});
  assert.deepEqual(Object.values(KAARTEN).map(naam=>t(naam)),['My month','Records','Muscles']);
  assert.equal(bestandsnaam('maand','2026-11-11'),'mdk-mijn-maand-2026-11-11.png');
 });
 assert.equal(kaartGegevens('maand',invoer).titel,'Mijn maand');
 const delen=lees('assets/features/client/progressie-delen.js');
 // De naam van een kaart staat in de taal van de klant: op haar keuze op het blad en onder de kleine kaart.
 assert.match(delen,/keuzes\('deelkaart',t\('Welke kaart'\),\[\.\.\.gegevens\.keys\(\)\]\.map\(naam=>\[naam,t\(KAARTEN\[naam\]\)\]\),gekozen\)/);
 assert.match(delen,/aria-label="\$\{e\(t\('\{kaart\} delen',\{kaart:t\(KAARTEN\[soort\]\)\}\)\)\}"><span>\$\{e\(t\(KAARTEN\[soort\]\)\)\}<\/span><\/button>/);
 for(const knop of ['Delen','Bewaren','Bewaard'])assert.ok(delen.includes(`t('${knop}')`),knop);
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

test('het Dagboek en Eerdere dagen: wat bewaard wordt blijft Nederlands, en alleen vaste tekst en vaste antwoorden worden vertaald',async()=>{
 const journal=lees('assets/features/client/journal.js'),kaart=lees('assets/features/client/pagina-daglog.js'),blad=lees('assets/features/client/dagboek-blad.js'),week=lees('assets/features/client/pagina-weeklog.js');
 // De pagina's vertalen hun vaste tekst na de schil; html[lang] staat in de HTML zelf nog altijd op nl.
 for(const script of [journal,kaart,week])assert.match(script,/\nawait mountShell\(\{active:'vandaag'\}\);\n(?:\/\/[^\n]*\n)*vertaalPagina\(document\);\n/);
 for(const pad of DAGBOEK_PAGINAS){const pagina=readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');assert.match(pagina,/<html lang="nl">/);assert.doesNotMatch(pagina,/maximum-scale|user-scalable/,`${pad}: inzoomen mag`);}
 // Een tik bewaart het antwoord zelf, niet de vertaling die op de knop staat.
 assert.match(blad,/const el=knop\('',schaal\?keuze:toonKeuze\(keuze\)\);el\.dataset\.waarde=keuze;/);assert.match(blad,/bewaar\(\{\[veld\.veld\]:aan\?keuze:null\}\);/);
 assert.equal(locale(),'nl-BE');
 assert.doesNotMatch(journal+kaart+blad+lees('assets/features/client/dagboek-kaart-model.js')+PROGRESSIE_SCRIPTS.map(lees).join('\n'),/'nl-BE'|toLocale(?:Date)?String/,'geen vaste locale in deze schermen');
 // Eerdere dagen toont elk veld door dezelfde regels als de kaart (toonOud); een veld dat we niet kennen, blijft wat het is.
 assert.match(journal,/return stand\?t\(stand\.naam\):toonOud\(key,value\);/);assert.match(journal,/<dd>\$\{e\(readable\(data\[key\]\)\)\}<\/dd>/);
 assert.match(journal,/<p class="journal-note">\$\{e\(readable\(data\.notities\)\)\}<\/p>/,'de notitie van de klant wordt niet vertaald');
 // De weekreflectie is een korte pagina: geen formulier meer, wel een knop naar het Dagboek.
 const weekPagina=lees('app/weeklog.html');
 assert.doesNotMatch(weekPagina,/<form|<input|<textarea/);assert.match(weekPagina,/<a class="dk-knop" href="\/app\/daglog\.html" data-t>Open je Dagboek<\/a>/);
 // Geen letter onder 13 px en geen invoer onder 16 px (nummer 11).
 for(const naam of ['dagboek-kaart.css','journal.css']){
  const css=readFileSync(new URL(`../assets/features/client/${naam}`,import.meta.url),'utf8');
  for(const [,maat] of css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g))assert.ok(Number(maat)>=13,`${naam}: ${maat} px`);
  assert.doesNotMatch(css,/font-size:[\d.]+r?em/);assert.doesNotMatch(css,/(?:input|textarea|select|dk-tekst)[^{},]*\{[^}]*font-size:\s*1[0-5]px/);
 }
 // Nederlands.
 assert.deepEqual([toonOud('gewicht','81.3'),toonOud('slaap','7u10'),toonOud('stappen','9000'),toonOud('helderheid','7'),toonOud('bristol','Type 4 - gladde slang (ideaal)'),toonOud('ontbijt',' Eieren ')],['81,3 kg','7 u 10','9.000','7 op 10','Type 4: gladde slang (ideaal)','Eieren']);
 assert.equal(t('Pagina {pagina} · {n} dagen',{pagina:2,n:50}),'Pagina 2 · 50 dagen');
 await inEngels(()=>{
  assert.equal(t('{naam}: {n} van 10',{naam:'Stress',n:7}),'Stress: 7 out of 10');
  for(const [waarde,en] of [['Ja, krachttraining','Yes, strength training'],['Nee, rustdag','No, rest day'],['Suf','Groggy'],['Type 4 - gladde slang (ideaal)','Type 4 - smooth snake (ideal)']])assert.equal(t(waarde),en);
  assert.deepEqual([toonOud('gewicht','81.3'),toonOud('slaap','7u10'),toonOud('stappen','9000'),toonOud('helderheid','7'),toonOud('training','Ja, krachttraining'),toonOud('bristol','Type 4 - gladde slang (ideaal)')],['81.3 kg','7 h 10','9,000','7 out of 10','Yes, strength training','Type 4: smooth snake (ideal)']);
  // Wat de klant zelf schreef, en een antwoord dat geen vaste keuze is, blijft staan.
  assert.equal(toonOud('ontbijt','Goed'),'Goed');assert.equal(toonOud('honger','Vooral \'s avonds'),'Vooral \'s avonds');assert.equal(toonOud('training','Ja, yoga met de buren'),'Ja, yoga met de buren');
  assert.equal(t('Pagina {pagina} · {n} dag',{pagina:1,n:1}),'Page 1 · 1 day');assert.equal(t('Pagina {pagina} · {n} dagen',{pagina:2,n:50}),'Page 2 · 50 days');
  assert.equal(formatDate('2026-11-18'),'18 Nov 2026');
 });
});
