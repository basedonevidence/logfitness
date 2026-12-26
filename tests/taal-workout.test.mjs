import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,meervoud} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-workout.js';
import basis from '../assets/i18n/en.js';
import {controleerDeel,controleerVertalingen,lees} from './helpers/taal-sleutels.mjs';
import {escapeHtml as e} from '../assets/ui/shell.js';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {kaartSvg,setsTekst} from '../assets/features/client/spieren-model.js';
import {spierenVanWorkout,klaarHtml,recordsVanWorkout,KLAAR_RIJEN,KLAAR_RECORDS} from '../assets/features/client/workout-klaar.js';
import {bijeen} from '../assets/features/client/set-regels.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import {cardioTekst,cardioDoel} from '../assets/features/client/training-helpers.js';
import {bronvermeldingHtml,TEKENING_BRON} from '../assets/features/client/oefenbeeld.js';

// Taalkeuze Nederlands/Engels: de pagina Training, de training zelf, de vraag bij het afronden en het blad na een
// training. Sinds 22/12/2026 zijn die schermen herschreven (werklijst nrs. 1, 5, 9, 18, 23, 35 en 36) en gaat elke tekst
// door t(). Wat de coach schreef en wat uit de databank komt (de naam van een schema, een training en een oefening, de
// tip van de coach) wordt niet vertaald.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const SCRIPTS=['assets/features/client/workout-klaar.js','assets/features/client/workout-validation.js','assets/features/client/oefenbeeld.js','assets/features/client/oefenvideo.js',
 'assets/features/client/set-regels.js','assets/features/client/set-vraag.js','assets/features/client/volgende-training.js'];
const PAGINAS=['app/workout.html','app/programma.html'];
const workoutPagina=lees('app/workout.html'),programmaPagina=lees('app/programma.html');

// --- Volledigheid ---------------------------------------------------------------------------------------------
// Tekst die via een variabele door t() gaat, wordt hier uit haar bron gehaald: verandert de Nederlandse tekst,
// dan faalt deze test tot het woordenboek volgt.
function dynamischeSleutels(){
 const uit=[];
 // De namen van de vensters van de workoutpagina (aria-label van elk blad).
 const vensters=[...workoutPagina.match(/const modalLabels = \{([^}]*)\};/)[1].matchAll(/'modal-[a-z]+': '([^']+)'/g)].map(m=>m[1]);
 assert.equal(vensters.length,5);assert.match(workoutPagina,/setAttribute\('aria-label',t\(modalLabels\[id\]\)\)/);assert.match(workoutPagina,/setAttribute\('aria-label',t\(modalLabels\[modal\.id\]\)\)/);
 uit.push(...vensters);
 // De labels van de invulvakken van een set.
 const labels=[...workoutPagina.match(/const SET_LABELS = \{ (.*) \};\n/)[1].matchAll(/[a-z]+: '([^']+)'/g)].map(m=>m[1]);
 assert.equal(labels.length,5);assert.match(workoutPagina,/t\(SET_LABELS\[veld\.dataset\.veld\], \{ n: i \+ 1 \}\)/);
 uit.push(...labels);
 // De twee eigen meldingen van de trainingspagina: in het Nederlands gegooid, bij het tonen vertaald.
 const meldingen=[...workoutPagina.matchAll(/throw new Error\('([^']*niet gevonden[^']*)'\)/g)].map(m=>m[1]);
 assert.equal(meldingen.length,2);assert.match(workoutPagina,/if \(\/niet gevonden\/\.test\(err\.message\)\) inhoud\.innerHTML = `<p class="training-leeg">\$\{escapeHtml\(t\(err\.message\)\)\}<\/p>/);
 uit.push(...meldingen);
 // De spiergroepen uit de oefenlijst: bij een oefening waarvan de spieren niet bekend zijn, en in de zoeker. De spieren
 // zelf ("Quadriceps") staan in het woordenboek van Progressie.
 const groepen=new Set();
 for(const oefening of JSON.parse(lees('data/exercises.json')).exercises)if(oefening.spiergroep)groepen.add(oefening.spiergroep);
 assert.ok(groepen.size>=11,`slechts ${groepen.size} spiergroepen gevonden`);
 assert.ok(lees('assets/features/client/set-regels.js').includes("namen.push(t(oefening.spiergroep))"));
 uit.push(...groepen);
 return uit;
}

test('volledigheid: elke tekst van Training, de training, de vraag en het blad staat in het woordenboek, en het woordenboek bevat niets ongebruikts',()=>{
 const dynamisch=dynamischeSleutels();
 const gebruikt=controleerDeel({naam:'en-workout.js',woordenboek,scripts:SCRIPTS,paginas:PAGINAS,dynamisch,minimum:120});
 assert.equal(Object.keys(woordenboek).length,gebruikt.size);
 // Elk bestand draagt zelf sleutels bij (controleerDeel kijkt alleen wie een sleutel het laatst noemde).
 for(const pad of [...SCRIPTS,...PAGINAS])assert.ok([...lees(pad).matchAll(/\bt\(\s*['"]/g)].length>=1,pad);
});

test('het woordenboek: gewone tekst, zelfde plaatshouders en opmaak, Brits Engels, geen emoji en geen gedachtestreepjes',()=>{
 controleerVertalingen('en-workout.js',woordenboek);
 const bron=lees('assets/i18n/en-workout.js');
 // Geen sleutel staat er twee keer (een object slikt dat stil in).
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>m[2].replace(/\\(['"\\])/g,'$1'));
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 assert.equal(new Set(sleutels).size,sleutels.length);
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(en,en.trim(),nl);
  assert.doesNotMatch(en,/\b(?:program|programs|kilometers?|meters?|stabilizers?|recognize|color|favorite|canceled|center)\b/i,en);
  // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
  assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nl),`slotteken: ${nl}`);
  // Een hoofdletter vooraan blijft een hoofdletter, een kleine letter een kleine (de spiergroepen staan klein).
  if(/^[a-zà-ÿ]/.test(nl))assert.match(en,/^[a-z]/,nl);
  if(/^[A-Z]/.test(nl))assert.match(en,/^[A-Z]/,nl);
 }
 // Wat ook in het woordenboek van fase 1 staat, heeft dezelfde vertaling.
 const gedeeld=Object.keys(woordenboek).filter(nl=>Object.prototype.hasOwnProperty.call(basis,nl));
 assert.deepEqual(gedeeld.sort(),['Bewaren','Jouw MDK’tje','Man','Meer','Nieuw record','Training','Vrouw','gisteren','vandaag']);
 for(const nl of gedeeld)assert.equal(woordenboek[nl],basis[nl],nl);
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const nl of ['Training laden…','Je programma’s laden…']){assert.match(woordenboek[nl],/loading…$/);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true);assert.equal(isLaadtekst({textContent:nl}),true);}
});

// --- Het blad na een workout ----------------------------------------------------------------------------------
const OEFENINGEN=[
 {id:'ex_001',name_nl:'Bench Press (Barbell)',spieren:['borst'],hulpspieren:['triceps','schouders']},
 {id:'ex_005',name_nl:'Push-up',spieren:['borst'],hulpspieren:['triceps']},
 {id:'ex_025',name_nl:'Back Squat',spieren:['quadriceps','billen'],hulpspieren:['hamstrings','onderrug']},
];
const set=(id,reps,gewicht=50)=>({exercise_id:id,exercise_name:OEFENINGEN.find(o=>o.id===id)?.name_nl||id,set_num:1,reps,weight_kg:gewicht});
const op=(id,datum,sets,naam='Bovenlichaam')=>({id,log_date:datum,data:{datum,workout_name:naam,sets}});
const kaart=JSON.parse(lees('data/spierkaart/man.json'));
// Het blad zoals het hoort, letterlijk uitgeschreven zonder taalkeuze: de Nederlandse uitvoer moet er teken voor teken
// gelijk aan zijn. Sinds 1/12/2026 staat de knop in een voet die onderaan het blad blijft staan (klaar-voet). Sinds
// 22/12/2026 heet het "Training" en staat een record er in een gewone zin (werklijst nr. 5).
function klaarHtmlVerwacht({naam,kaart,getraind,meeste,niveaus,records=[],oefeningen=0}){
 const rijen=getraind.slice(0,KLAAR_RIJEN).map(spier=>`<div class="klaar-rij"><span class="klaar-spier">${e(spier.label)}</span><span class="spier-balk" aria-hidden="true"><i style="width:${Math.max(4,Math.round(100*spier.sets/meeste))}%"></i></span><span class="spier-sets">${e(setsTekst(spier.sets))}</span></div>`).join('');
 const toon=records.slice(0,KLAAR_RECORDS),meer=records.length-toon.length;
 const recordBlok=toon.length?`<section class="klaar-records" aria-label="${records.length===1?'Nieuw record':'Nieuwe records'}"><span class="klaar-confetti" aria-hidden="true">${'<i></i>'.repeat(14)}</span><p class="klaar-records-kop">${records.length===1?'Nieuw record':`${records.length} nieuwe records`}</p>${toon.map(record=>`<div class="klaar-record"><strong>${e(record.naam)}</strong>${record.regels.map(regel=>`<span class="klaar-record-regel" data-soort="${e(regel.soort)}">${e(bijeen(regel.tekst))}</span>`).join('')}</div>`).join('')}${meer>0?`<p class="klaar-records-meer">en nog ${meer} ${meer===1?'oefening':'oefeningen'} met een record</p>`:''}</section>`:'';
 return `<p class="eyebrow">Training afgerond</p><h2 class="titel" id="klaar-titel">${e(naam||'Training')}</h2>${oefeningen>0?`
  <p class="klaar-aantal">${oefeningen} ${oefeningen===1?'oefening':'oefeningen'} gedaan</p>`:''}${kaart?`
  <div class="spierkaart">${kaartSvg(kaart.kanten.voor,niveaus,'Voorkant van het lichaam')}${kaartSvg(kaart.kanten.achter,niveaus,'Achterkant van het lichaam')}</div>`:''}${recordBlok}
  <div class="klaar-rijen">${rijen}</div>
  <div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Klaar</button></div>`;
}
const regel=(soort,tekst)=>({soort,tekst});
const recordLijst=n=>Array.from({length:n},(_,i)=>({sleutel:`o${i}`,naam:i?`Oefening ${i}`:'Volume <b>',regels:[regel('gewicht','Zwaarste set: 65 kg × 8. Je vorige record was 62,5 kg.'),...(i%2?[regel('volume','Meeste volume: 1.430 kg. Je vorige record was 960 kg.')]:[]),...(i===2?[regel('reps','Meeste herhalingen: 14. Je vorige record was 10.')]:[])]}));
const stand=spierenVanWorkout(op(7,'2026-11-16',[set('ex_001',8),set('ex_001',8),set('ex_005',12),set('ex_025',5)]),OEFENINGEN);
const GEVALLEN=[
 {naam:'Bovenlichaam <b>',kaart,...stand},
 {naam:'',kaart,...stand,oefeningen:1},
 {naam:'Klaar',kaart,...stand,records:recordLijst(1),oefeningen:3},
 {naam:'Workout',kaart:null,...stand,records:recordLijst(2),oefeningen:2},
 {naam:'x',kaart,...stand,records:recordLijst(KLAAR_RECORDS+1),oefeningen:12},
 {naam:'x',kaart,...stand,records:recordLijst(KLAAR_RECORDS+3)},
];

test('het blad na een training: in het Nederlands teken voor teken zoals het hoort',()=>{
 assert.equal(taal(),'nl');
 for(const [i,geval] of GEVALLEN.entries())assert.equal(klaarHtml(geval)===klaarHtmlVerwacht(geval),true,`geval ${i}`);
 // Een record staat er in een gewone zin, met wat het ervoor was.
 const records=recordsVanWorkout([op(1,'2026-11-02',[set('ex_001',8,60)])],op(2,'2026-11-16',[set('ex_001',8,65),set('ex_001',8,65)]));
 assert.deepEqual(records.map(r=>r.regels.map(x=>[x.soort,x.tekst])),[[['gewicht','Zwaarste set: 65 kg × 8. Je vorige record was 60 kg.'],['volume','Meeste volume: 1.040 kg. Je vorige record was 480 kg.']]]);
});

test('het blad na een training in het Engels: de vaste tekst is vertaald, de naam van de training en van een oefening niet',async()=>{
 const nl=GEVALLEN.map(klaarHtml);
 await inEngels(()=>{
  const blad=klaarHtml(GEVALLEN[2]);
  // De training heet "Klaar" en de oefening "Volume <b>": woorden die ook in het woordenboek staan, maar ze zijn van de coach.
  assert.match(blad,/^<p class="eyebrow">Workout finished<\/p><h2 class="titel" id="klaar-titel">Klaar<\/h2>\n  <p class="klaar-aantal">3 exercises done<\/p>/);
  assert.match(blad,/aria-label="Front of the body"/);assert.match(blad,/aria-label="Back of the body"/);
  assert.match(blad,/<section class="klaar-records" aria-label="New record"><span class="klaar-confetti" aria-hidden="true">(?:<i><\/i>){14}<\/span><p class="klaar-records-kop">New record<\/p><div class="klaar-record"><strong>Volume &lt;b&gt;<\/strong>/);
  assert.match(blad,/<div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Done<\/button><\/div>$/);
  assert.match(klaarHtml(GEVALLEN[1]),/id="klaar-titel">Training<\/h2>\n  <p class="klaar-aantal">1 exercise done<\/p>/);
  assert.match(klaarHtml(GEVALLEN[3]),/aria-label="New records">.*<p class="klaar-records-kop">2 new records<\/p>/s);
  assert.match(klaarHtml(GEVALLEN[4]),/<p class="klaar-records-meer">and 1 more exercise with a record<\/p>/);
  assert.match(klaarHtml(GEVALLEN[5]),/<p class="klaar-records-kop">9 new records<\/p>.*<p class="klaar-records-meer">and 3 more exercises with a record<\/p>/s);
  // Geen Nederlandse vaste tekst meer op het blad. (De namen van de spieren en "x sets" horen bij Progressie.)
  for(const geval of GEVALLEN)assert.doesNotMatch(klaarHtml(geval).replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<span class="klaar-spier">[^<]*<\/span>/g,''),/afgerond|gedaan|Nieuw|nieuwe|en nog|oefening(?:en)? met|van het lichaam|>Klaar<\/button>/);
  // Alleen tekst wisselt: de opbouw, de klassen en de cijfers blijven dezelfde.
  const kaal=html=>html.replace(/>[^<>]+</g,'><').replace(/aria-label="[^"]*"/g,'aria-label');
  for(const [i,geval] of GEVALLEN.entries())assert.equal(kaal(klaarHtml(geval)),kaal(nl[i]),`geval ${i}`);
  // De records staan er in een Engelse zin; de sleutel, de naam van de oefening en de soort blijven.
  const records=recordsVanWorkout([op(1,'2026-11-02',[set('ex_001',8,60)]),op(3,'2026-11-02',[{exercise_id:'ex_005',exercise_name:'Push-up',set_num:1,reps:10,weight_kg:null}])],op(2,'2026-11-16',[set('ex_001',8,65),set('ex_001',8,65),{exercise_id:'ex_005',exercise_name:'Push-up',set_num:1,reps:14,weight_kg:null}]));
  assert.deepEqual(records.map(r=>[r.naam,r.regels.map(x=>[x.soort,x.tekst])]),[['Bench Press (Barbell)',[['gewicht','Heaviest set: 65 kg × 8. Your previous record was 60 kg.'],['volume','Most volume: 1,040 kg. Your previous record was 480 kg.']]],['Push-up',[['reps','Most reps: 14. Your previous record was 10.']]]]);
 });
 assert.deepEqual(GEVALLEN.map(klaarHtml),nl,'terug in het Nederlands');
});

// --- Meldingen bij een set, cardio en de bronvermelding --------------------------------------------------------
const fout=werk=>{try{werk();}catch(error){return [error.field,error.message];}return null;};
const FOUTE_SETS=[
 ()=>validateWorkoutSet({reps:'',kg:20,rpe:8}),()=>validateWorkoutSet({reps:8,kg:'20kg',rpe:8}),()=>validateWorkoutSet({reps:1.5,kg:20,rpe:8}),
 ()=>validateWorkoutSet({reps:8,kg:1501,rpe:8}),()=>validateWorkoutSet({reps:8,kg:20,rpe:11}),
 ()=>validateCardioSet({min:'',km:''}),()=>validateCardioSet({min:'0',km:''}),()=>validateCardioSet({min:20,km:1001}),()=>validateCardioSet({min:'x',km:''}),
];
// Sinds 22/12/2026 zegt elke melding wat er in het vak hoort, met een voorbeeld (werklijst nr. 5).
test('de meldingen bij een set zeggen wat je moet typen, in beide talen; de waarden zelf blijven dezelfde',async()=>{
 const REPS='Typ de herhalingen als een heel getal, bijvoorbeeld 10.',KG='Typ het gewicht in kg, bijvoorbeeld 42,5.',MIN='Typ het aantal minuten, bijvoorbeeld 20.';
 assert.deepEqual(FOUTE_SETS.map(fout),[
  ['reps',REPS],['kg',KG],['reps',REPS],['kg',KG],['rpe','Typ hoe zwaar het was, van 1 tot 10.'],
  ['min',MIN],['min',MIN],['km','Typ de afstand in km, bijvoorbeeld 4,2.'],['min',MIN],
 ]);
 await inEngels(()=>{
  const REPS='Type the reps as a whole number, for example 10.',KG='Type the weight in kg, for example 42.5.',MIN='Type the number of minutes, for example 20.';
  assert.deepEqual(FOUTE_SETS.map(fout),[
   ['reps',REPS],['kg',KG],['reps',REPS],['kg',KG],['rpe','Type how hard it was, from 1 to 10.'],
   ['min',MIN],['min',MIN],['km','Type the distance in km, for example 4.2.'],['min',MIN],
  ]);
  // Wat bewaard wordt, hangt niet van de taal af: een komma blijft een geldig decimaalteken.
  assert.deepEqual(validateWorkoutSet({reps:12,kg:'12,5',rpe:'8,5'}),{reps:12,weight_kg:12.5,rpe:8.5});
  assert.deepEqual(validateCardioSet({min:'25',km:'4,2',rpe:''}),{duration_min:25,distance_km:4.2,rpe:null});
 });
});

test('cardio en de bronvermelding: getallen in nl-BE of en-GB, de zin van de vermelding in de gekozen taal',async()=>{
 const sets=[{duration_min:25,distance_km:4.2},{duration_min:25},{duration_min:1250.5,distance_km:'12,25'},{duration_min:0}];
 assert.deepEqual(sets.map(cardioTekst),['25 min · 4,2 km','25 min','1.250,5 min · 12,25 km','0 min']);
 assert.deepEqual([cardioDoel(1,'20'),cardioDoel(4,'5 min'),cardioDoel(1,'')],['20 min','4 × 5 min','?']);
 const koppeling=(adres,tekst)=>`<a href="${adres}" target="_blank" rel="noopener">${tekst}</a>`;
 // Letterlijk de zin van voor de taalkeuze.
 const voorheen=`Illustratie: ${TEKENING_BRON.maker} (<a href="${TEKENING_BRON.werkUrl}" target="_blank" rel="noopener">${TEKENING_BRON.werk}</a>), naar <a href="${TEKENING_BRON.naarUrl}" target="_blank" rel="noopener">${TEKENING_BRON.naar}</a>. Aangepast voor deze app. <a href="${TEKENING_BRON.licentieUrl}" target="_blank" rel="noopener">${TEKENING_BRON.licentie}</a>`;
 assert.equal(bronvermeldingHtml('squat'),voorheen);
 assert.equal(voorheen,'Illustratie: Bryl Lim (<a href="https://github.com/bryllim/workout-guide" target="_blank" rel="noopener">Workout Guide</a>), naar <a href="https://github.com/everkinetic/data" target="_blank" rel="noopener">Everkinetic</a>. Aangepast voor deze app. <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.nl" target="_blank" rel="noopener">CC BY-SA 4.0</a>');
 await inEngels(()=>{
  assert.deepEqual(sets.map(cardioTekst),['25 min · 4.2 km','25 min','1,250.5 min · 12.25 km','0 min']);
  assert.deepEqual([cardioDoel(1,'20'),cardioDoel(4,'5 min')],['20 min','4 × 5 min'],'het doel van de coach blijft zoals het geschreven is');
  assert.equal(bronvermeldingHtml('squat'),`Illustration: Bryl Lim (${koppeling(TEKENING_BRON.werkUrl,'Workout Guide')}), after ${koppeling(TEKENING_BRON.naarUrl,'Everkinetic')}. Adapted for this app. ${koppeling('https://creativecommons.org/licenses/by-sa/4.0/deed.en','CC BY-SA 4.0')}`);
  assert.equal(bronvermeldingHtml('mdk-clean'),'','een eigen figuur blijft zonder vermelding');
 });
 assert.equal(bronvermeldingHtml('squat'),voorheen);
});

// --- De pagina's zelf -----------------------------------------------------------------------------------------
test('de trainingspagina: elke tekst gaat door de taalkeuze, wat de coach schreef niet',()=>{
 assert.match(workoutPagina,/import \{ t, meervoud, vertaalPagina \} from '\/assets\/ui\/taal\.js';/);
 assert.match(workoutPagina,/await mountShell\(\{active:'training'\}\);\n(?:\/\/[^\n]*\n)+vertaalPagina\(document\);\n/);
 assert.match(workoutPagina,/<html lang="nl">/);
 // De vaste tekst van de pagina.
 for(const stuk of ['<title data-t>Training · MDK Loggen</title>','href="/app/programma.html" data-t>Training</a>','<h1 id="titel" data-t>Training</h1>','data-t>Training laden…</p>'])assert.ok(workoutPagina.includes(stuk),stuk);
 // De kruisjes krijgen hun label uit het script. Het oefenblad heeft er geen: daar staat de knop Overzicht.
 assert.equal(workoutPagina.match(/<button class="modal-sluit" data-sluit aria-label="Sluiten">×<\/button>/g).length,4);
 assert.match(workoutPagina,/for \(const kruisje of document\.querySelectorAll\('\.modal-sluit'\)\) kruisje\.setAttribute\('aria-label', t\('Sluiten'\)\);/);
 // Eén set krijgt in beide talen het enkelvoud, ook op de knop onderaan (wens uit werklijst nr. 5).
 for(const [een,meer] of [['Training opgeslagen: 1 set.','Training opgeslagen: {n} sets.'],['Training bijgewerkt: 1 set.','Training bijgewerkt: {n} sets.'],['Training afronden (1 set)','Training afronden ({n} sets)'],['Wijzigingen bewaren (1 set)','Wijzigingen bewaren ({n} sets)']]){
  assert.ok(workoutPagina.includes(`'${een}', '${meer}')`),een);
  assert.deepEqual([1,3].map(n=>meervoud(n,een,meer)),[een,meer.replace('{n}','3')]);
 }
 // De getallen en de datums volgen de taal; nergens staat een vaste locale.
 for(const pad of ['app/workout.html','app/programma.html',...SCRIPTS,'assets/features/client/training-helpers.js'])assert.doesNotMatch(lees(pad),/nl-BE|en-GB/,pad);
 // Wat de coach schreef of wat uit de databank komt, gaat nooit door t(): de naam van een oefening, een training of een
 // schema, de tip en de focus van de coach, het materiaal en de notitie bij een tekening.
 for(const bron of [workoutPagina,programmaPagina])assert.doesNotMatch(bron,/\bt\(\s*(?:escapeHtml\(|e\()?[A-Za-z.?]*(?:name_nl|name_en|original_name|workout_name|workout_focus|program_name|notes|equipment|image_note|rpe_range)\b/);
 // De notitie "[Gewisseld van: …]" gaat mee naar de databank en naar de coach: die blijft Nederlands.
 assert.ok(lees('assets/features/client/mdktje-actie.js').includes('gewisseld=wissel?`[Gewisseld van: ${wissel.original_name}]`:\'\''));
 // De eenheden in de kop van de sets zijn in beide talen dezelfde. RPE staat er niet meer: dat heet "Hoe zwaar".
 assert.ok(workoutPagina.includes("${cardio ? 'Km' : 'Kg'}"));assert.doesNotMatch(workoutPagina,/>RPE<|t\('RPE/);
});

test('de pagina Training: vertaald vanuit het script, zonder vertaalattributen in de opmaak; één training krijgt haar enkelvoud',async()=>{
 assert.doesNotMatch(programmaPagina,/\sdata-t[\s>=-]/);
 assert.match(programmaPagina,/<html lang="nl">/);assert.match(programmaPagina,/<title>Training · MDK Loggen<\/title>/);
 assert.match(programmaPagina,/import \{ t, taal, meervoud \} from '\/assets\/ui\/taal\.js';\n\nawait mountShell\(\{active:'training'\}\);/);
 // De vaste tekst van de pagina: alleen bij Engels aangeraakt, en elke Nederlandse tekst staat nog in de opmaak.
 const blok=programmaPagina.match(/if \(taal\(\) !== 'nl'\) \{\n([\s\S]*?)\n\}\n/)[1];
 assert.deepEqual([...blok.matchAll(/t\((['"])((?:(?!\1).)*)\1\)/g)].map(m=>m[2]),['Training · MDK Loggen','Training','Je programma’s laden…']);
 assert.match(blok,/document\.documentElement\.lang = taal\(\);/);
 // Een tabblad heeft geen terugknop (22/12/2026); in een programma en bij Alle programma's staat er wel een.
 assert.match(programmaPagina,/<a id="terug" class="terug" href="\/app\/programma\.html" hidden><\/a>/);
 for(const stuk of ['<h1 id="titel">Training</h1>','<p class="training-onder">Je programma’s laden…</p>'])assert.ok(programmaPagina.includes(stuk),stuk);
 assert.deepEqual([0,1,4].map(n=>meervoud(n,'1 training','{n} trainingen')),['0 trainingen','1 training','4 trainingen']);
 await inEngels(()=>{
  assert.deepEqual([1,4].map(n=>meervoud(n,'1 training','{n} trainingen')),['1 workout','4 workouts']);
  assert.equal(t('Alle programma’s'),'All programmes');assert.equal(t('Je programma’s laden…'),'Your programmes are loading…');
  assert.equal(meervoud(1,'{n} oefening gedaan','{n} oefeningen gedaan'),'1 exercise done');
 });
 // De cijfers van een Kompas-lid staan op Progressie: hier blijft één rij, met de bouwer en het advies (nr. 26).
 assert.match(programmaPagina,/<a class="training-rij" href="\/app\/progressie\.html\?deel=training&van=training">/);
 assert.doesNotMatch(programmaPagina,/mountDataPanel/);assert.match(programmaPagina,/wireAdvice\(\{ section: 'training', userId,/);
});

test('de records voor het beginscherm en de spiergroepen: Engels na de keuze, onbekende waarden blijven staan',async()=>{
 // Het beginscherm krijgt per oefening de eerste zin van het blad.
 assert.match(workoutPagina,/recordsVanWorkout\(eerder, saved\)\.slice\(0, 3\)\.map\(\(\{ naam, regels \}\) => \(\{ naam, tekst: bijeen\(regels\[0\]\.tekst\) \}\)\);/);
 await inEngels(()=>{
  assert.deepEqual(['borst','benen','nek','cardio'].map(groep=>t(groep)),['chest','legs','neck','cardio']);
  // Een spiergroep die een coach zelf bedacht, of een lege, blijft wat ze is.
  assert.equal(t('grijpkracht'),'grijpkracht');assert.equal(t(''),'');assert.equal(t(undefined),undefined);
 });
 // Zoeken in het wisselvenster vindt de spiergroep in beide talen (in het Nederlands is de extra regel dezelfde).
 assert.match(workoutPagina,/zoekOefeningen\([A-Za-z]+, [A-Za-z]+, \{ vertaal: t \}\)/);
});
