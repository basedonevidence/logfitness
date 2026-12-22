import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,meervoud} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-workout.js';
import basis from '../assets/i18n/en.js';
import {controleerDeel,controleerVertalingen,lees} from './helpers/taal-sleutels.mjs';
import {escapeHtml as e} from '../assets/ui/shell.js';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {kaartSvg,setsTekst} from '../assets/features/client/spieren-model.js';
import {SOORT_LABEL} from '../assets/features/client/records-model.js';
import {spierenVanWorkout,klaarHtml,recordsVanWorkout,KLAAR_RIJEN,KLAAR_RECORDS,PR_LABEL} from '../assets/features/client/workout-klaar.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import {cardioTekst,cardioDoel} from '../assets/features/client/training-helpers.js';
import {bronvermeldingHtml,TEKENING_BRON} from '../assets/features/client/oefenbeeld.js';

// Taalkeuze Nederlands/Engels, fase 2 deel B (18/11/2026): de workoutpagina, het programma en het blad na een
// afgeronde workout. De harde eis blijft: met Nederlands verandert er niets. Wat de coach schreef en wat uit de
// databank komt (de naam van een schema, een workout en een oefening, de notitie van de coach) wordt niet vertaald.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const SCRIPTS=['assets/features/client/workout-klaar.js','assets/features/client/workout-validation.js','assets/features/client/oefenbeeld.js','assets/features/client/oefenvideo.js'];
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
 // De twee eigen meldingen van de workoutpagina: in het Nederlands gegooid, bij het tonen vertaald.
 const meldingen=[...workoutPagina.matchAll(/throw new Error\('([^']*niet gevonden[^']*)'\)/g)].map(m=>m[1]);
 assert.equal(meldingen.length,2);assert.match(workoutPagina,/if \(eigenMelding\) eigenMelding\.textContent = t\(err\.message\);/);
 uit.push(...meldingen);
 // De soorten records: op het blad (PR_LABEL) en in de regel die naar het beginscherm gaat (SOORT_LABEL).
 assert.match(lees('assets/features/client/workout-klaar.js'),/label:t\(PR_LABEL\[v\.soort\]\)/);
 assert.match(workoutPagina,/tekst: `\$\{t\(SOORT_LABEL\[record\.soort\]\)\} · \$\{recordTekst\(record\.soort, record\)\}` \}/);
 uit.push(...Object.values(PR_LABEL),...Object.values(SOORT_LABEL));
 // De spiergroepen en hulpspieren uit de oefenlijst, en de groep van een oefening die de lijst niet kent.
 const groepen=new Set();
 for(const oefening of JSON.parse(lees('data/exercises.json')).exercises){
  if(oefening.spiergroep)groepen.add(oefening.spiergroep);
  for(const spier of oefening.secundair||[])if(spier)groepen.add(spier);
 }
 assert.ok(groepen.size>=30,`slechts ${groepen.size} spiergroepen gevonden`);
 assert.ok(workoutPagina.includes("spiergroep: slot.spiergroep || 'overig',"));groepen.add('overig');
 for(const stuk of ["escapeHtml(t(ex.spiergroep || ''))","ex.secundair.map((spier) => escapeHtml(t(spier)))","escapeHtml(t(e.spiergroep))"])assert.ok(workoutPagina.includes(stuk),stuk);
 uit.push(...groepen);
 return uit;
}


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
 assert.deepEqual(gedeeld.sort(),['Log opnieuw in.','Man','Nieuw record','Vrouw','Workout']);
 for(const nl of gedeeld)assert.equal(woordenboek[nl],basis[nl],nl);
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const nl of ['Workout laden…',"Programma's laden…"]){assert.match(woordenboek[nl],/loading…$/);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true);assert.equal(isLaadtekst({textContent:nl}),true);}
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
// Het blad zoals het voor de taalkeuze geschreven was (commit 73eea12), letterlijk overgenomen: de Nederlandse
// uitvoer van nu moet er teken voor teken gelijk aan zijn. Sinds 1/12/2026 staat de knop in een voet die onderaan
// het blad blijft staan (klaar-voet); die ene regel is hier mee aangepast.
function klaarHtmlVoorheen({naam,kaart,getraind,meeste,niveaus,records=[],oefeningen=0}){
 const rijen=getraind.slice(0,KLAAR_RIJEN).map(spier=>`<div class="klaar-rij"><span class="klaar-spier">${e(spier.label)}</span><span class="spier-balk" aria-hidden="true"><i style="width:${Math.max(4,Math.round(100*spier.sets/meeste))}%"></i></span><span class="spier-sets">${e(setsTekst(spier.sets))}</span></div>`).join('');
 const toon=records.slice(0,KLAAR_RECORDS),meer=records.length-toon.length;
 const recordBlok=toon.length?`<section class="klaar-records" aria-label="${records.length===1?'Nieuw record':'Nieuwe records'}"><span class="klaar-confetti" aria-hidden="true">${'<i></i>'.repeat(14)}</span><p class="klaar-records-kop">${records.length===1?'Nieuw record':`${records.length} nieuwe records`}</p>${toon.map(record=>`<div class="klaar-record"><strong>${e(record.naam)}</strong>${record.regels.map(regel=>`<span class="klaar-record-regel" data-soort="${e(regel.soort)}"><b>${e(regel.label)}</b> ${e(regel.tekst)} <small>was ${e(regel.was)}</small></span>`).join('')}</div>`).join('')}${meer>0?`<p class="klaar-records-meer">en nog ${meer} ${meer===1?'oefening':'oefeningen'} met een record</p>`:''}</section>`:'';
 return `<p class="eyebrow">Workout afgerond</p><h2 class="titel" id="klaar-titel">${e(naam||'Workout')}</h2>${oefeningen>0?`
  <p class="klaar-aantal">${oefeningen} ${oefeningen===1?'oefening':'oefeningen'} gedaan</p>`:''}${kaart?`
  <div class="spierkaart">${kaartSvg(kaart.kanten.voor,niveaus,'Voorkant van het lichaam')}${kaartSvg(kaart.kanten.achter,niveaus,'Achterkant van het lichaam')}</div>`:''}${recordBlok}
  <div class="klaar-rijen">${rijen}</div>
  <div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Klaar</button></div>`;
}
const regel=(soort,label,tekst,was)=>({soort,label,tekst,was});
const recordLijst=n=>Array.from({length:n},(_,i)=>({sleutel:`o${i}`,naam:i?`Oefening ${i}`:'Volume <b>',regels:[regel('gewicht','Gewicht','65 kg × 8','62,5 kg'),...(i%2?[regel('volume','Volume','1.430 kg','960 kg')]:[]),...(i===2?[regel('reps','Herhalingen','14 herhalingen','10')]:[])]}));
const stand=spierenVanWorkout(op(7,'2026-11-16',[set('ex_001',8),set('ex_001',8),set('ex_005',12),set('ex_025',5)]),OEFENINGEN);
const GEVALLEN=[
 {naam:'Bovenlichaam <b>',kaart,...stand},
 {naam:'',kaart,...stand,oefeningen:1},
 {naam:'Klaar',kaart,...stand,records:recordLijst(1),oefeningen:3},
 {naam:'Workout',kaart:null,...stand,records:recordLijst(2),oefeningen:2},
 {naam:'x',kaart,...stand,records:recordLijst(KLAAR_RECORDS+1),oefeningen:12},
 {naam:'x',kaart,...stand,records:recordLijst(KLAAR_RECORDS+3)},
];

test('het blad na een workout: in het Nederlands teken voor teken zoals het was',()=>{
 assert.equal(taal(),'nl');
 for(const [i,geval] of GEVALLEN.entries())assert.equal(klaarHtml(geval),klaarHtmlVoorheen(geval),`geval ${i}`);
 // De records zelf dragen in het Nederlands de Nederlandse labels.
 const records=recordsVanWorkout([op(1,'2026-11-02',[set('ex_001',8,60)])],op(2,'2026-11-16',[set('ex_001',8,65),set('ex_001',8,65)]));
 assert.deepEqual(records.map(r=>r.regels.map(x=>[x.soort,x.label])),[[['gewicht','Gewicht'],['volume','Volume']]]);
 assert.deepEqual({...PR_LABEL},{gewicht:'Gewicht',volume:'Volume',reps:'Herhalingen'},'de constante blijft Nederlands');
});

test('het blad na een workout in het Engels: de vaste tekst is vertaald, de naam van de workout en van een oefening niet',async()=>{
 const nl=GEVALLEN.map(klaarHtml);
 await inEngels(()=>{
  const blad=klaarHtml(GEVALLEN[2]);
  // De workout heet "Klaar" en de oefening "Volume <b>": woorden die ook in het woordenboek staan, maar ze zijn van de coach.
  assert.match(blad,/^<p class="eyebrow">Workout finished<\/p><h2 class="titel" id="klaar-titel">Klaar<\/h2>\n  <p class="klaar-aantal">3 exercises done<\/p>/);
  assert.match(blad,/aria-label="Front of the body"/);assert.match(blad,/aria-label="Back of the body"/);
  assert.match(blad,/<section class="klaar-records" aria-label="New record"><span class="klaar-confetti" aria-hidden="true">(?:<i><\/i>){14}<\/span><p class="klaar-records-kop">New record<\/p><div class="klaar-record"><strong>Volume &lt;b&gt;<\/strong>/);
  assert.match(blad,/<div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Done<\/button><\/div>$/);
  assert.match(blad,/<small>was 62,5 kg<\/small>/,'de waarde zelf komt van de aanroeper');
  assert.match(klaarHtml(GEVALLEN[1]),/id="klaar-titel">Workout<\/h2>\n  <p class="klaar-aantal">1 exercise done<\/p>/);
  assert.match(klaarHtml(GEVALLEN[3]),/aria-label="New records">.*<p class="klaar-records-kop">2 new records<\/p>/s);
  assert.match(klaarHtml(GEVALLEN[4]),/<p class="klaar-records-meer">and 1 more exercise with a record<\/p>/);
  assert.match(klaarHtml(GEVALLEN[5]),/<p class="klaar-records-kop">9 new records<\/p>.*<p class="klaar-records-meer">and 3 more exercises with a record<\/p>/s);
  // Geen Nederlandse vaste tekst meer op het blad. (De namen van de spieren en "x sets" horen bij Progressie.)
  for(const geval of GEVALLEN)assert.doesNotMatch(klaarHtml(geval).replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<span class="klaar-spier">[^<]*<\/span>/g,''),/afgerond|gedaan|Nieuw|nieuwe|en nog|oefening(?:en)? met|van het lichaam|>Klaar<\/button>/);
  // Alleen tekst wisselt: de opbouw, de klassen en de cijfers blijven dezelfde.
  const kaal=html=>html.replace(/>[^<>]+</g,'><').replace(/aria-label="[^"]*"/g,'aria-label');
  for(const [i,geval] of GEVALLEN.entries())assert.equal(kaal(klaarHtml(geval)),kaal(nl[i]),`geval ${i}`);
  // De records krijgen hun Engelse label; de sleutel, de naam van de oefening en de soort blijven.
  const records=recordsVanWorkout([op(1,'2026-11-02',[set('ex_001',8,60)]),op(3,'2026-11-02',[{exercise_id:'ex_005',exercise_name:'Push-up',set_num:1,reps:10,weight_kg:null}])],op(2,'2026-11-16',[set('ex_001',8,65),set('ex_001',8,65),{exercise_id:'ex_005',exercise_name:'Push-up',set_num:1,reps:14,weight_kg:null}]));
  assert.deepEqual(records.map(r=>[r.naam,r.regels.map(x=>[x.soort,x.label])]),[['Bench Press (Barbell)',[['gewicht','Weight'],['volume','Volume']]],['Push-up',[['reps','Reps']]]]);
  assert.deepEqual({...PR_LABEL},{gewicht:'Gewicht',volume:'Volume',reps:'Herhalingen'});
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
test('de meldingen bij een set: Nederlands zoals het was, Engels na de keuze; de waarden zelf blijven dezelfde',async()=>{
 assert.deepEqual(FOUTE_SETS.map(fout),[
  ['reps','Herhalingen: vul een waarde in.'],['kg','Gewicht: gebruik een geldig positief getal.'],['reps','Herhalingen: gebruik een geheel getal tussen 1 en 1000.'],
  ['kg','Gewicht: gebruik een getal tussen 0 en 1500.'],['rpe','RPE: gebruik een getal tussen 1 en 10.'],
  ['min','Minuten: vul een waarde in.'],['min','Minuten: gebruik een getal tussen 0,1 en 1440.'],['km','Kilometers: gebruik een getal tussen 0 en 1000.'],['min','Minuten: gebruik een geldig positief getal.'],
 ]);
 await inEngels(()=>{
  assert.deepEqual(FOUTE_SETS.map(fout),[
   ['reps','Reps: enter a value.'],['kg','Weight: use a valid positive number.'],['reps','Reps: use a whole number between 1 and 1000.'],
   ['kg','Weight: use a number between 0 and 1500.'],['rpe','RPE: use a number between 1 and 10.'],
   ['min','Minutes: enter a value.'],['min','Minutes: use a number between 0.1 and 1440.'],['km','Kilometres: use a number between 0 and 1000.'],['min','Minutes: use a valid positive number.'],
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
test('de workoutpagina: de Nederlandse opmaak die tests letterlijk lezen staat er nog, en het Engels komt er alleen bij de keuze bij',()=>{
 assert.match(workoutPagina,/import \{ t, taal, meervoud, datum as datumTekst, vertaalPagina \} from '\/assets\/ui\/taal\.js';/);
 assert.match(workoutPagina,/await mountShell\(\{active:'training'\}\);\n(?:    \/\/[^\n]*\n)+    const engels = taal\(\) !== 'nl';\n    vertaalPagina\(document\);\n/);
 assert.match(workoutPagina,/<html lang="nl">/);
 // De vaste tekst van de pagina.
 for(const stuk of ['<title data-t>Workout — MDK Loggen</title>','data-t>← Mijn schema</a>','<h1 id="titel" data-t>Workout</h1>','data-t>Workout laden…</p>','disabled data-t>Log eerst minstens 1 set</button>'])assert.ok(workoutPagina.includes(stuk),stuk);
 // De kruisjes: de opmaak blijft zoals ze was; bij Engels krijgt elk kruisje zijn label uit het script.
 assert.equal(workoutPagina.match(/<button class="modal-sluit" data-sluit aria-label="Sluiten">×<\/button>/g).length,5);
 assert.match(workoutPagina,/if \(engels\) for \(const kruisje of document\.querySelectorAll\('\.modal-sluit'\)\) kruisje\.setAttribute\('aria-label', t\('Sluiten'\)\);/);
 // De labels van een set: de lijst voor het Engels is gelijk aan wat letterlijk in de Nederlandse opmaak staat.
 const labels=Object.fromEntries([...workoutPagina.match(/const SET_LABELS = \{ (.*) \};\n/)[1].matchAll(/([a-z]+): '([^']+)'/g)].map(m=>[m[1],m[2]]));
 assert.deepEqual(Object.keys(labels),['min','km','reps','kg','rpe']);
 for(const [veld,label] of Object.entries(labels)){
  const invoer=workoutPagina.match(new RegExp(`<input [^\\n]*data-veld="${veld}">`))[0];
  assert.ok(invoer.includes(`aria-label="${label.replace('{n}','${i + 1}')}"`),`${veld}: ${invoer}`);
 }
 assert.match(workoutPagina,/\n      if \(engels\) for \(const veld of rij\.querySelectorAll\('input\[data-veld\]'\)\) veld\.setAttribute\('aria-label', t\(SET_LABELS\[veld\.dataset\.veld\], \{ n: i \+ 1 \}\)\);\n/);
 // Wat een test letterlijk leest en dus Nederlands in de opmaak blijft, krijgt bij Engels een regel erna.
 assert.match(workoutPagina,/if \(engels\) beeldKnop\.setAttribute\('aria-label', t\('Uitvoering van \{naam\} groter bekijken', \{ naam: ex\.name_nl \}\)\);/);
 assert.match(workoutPagina,/if \(engels\) body\.querySelector\('\.zoek-blad-kop'\)\.textContent = t\('Kies alternatief'\);/);
 // Na het bewaren: één set krijgt in beide talen het enkelvoud.
 assert.match(workoutPagina,/meldOk\(meervoud\(saved\.data\.sets\.length, 'Workout opgeslagen: 1 set\.', 'Workout opgeslagen: \{n\} sets\.'\)\);\n/);
 assert.deepEqual([1,3].map(n=>meervoud(n,'Workout opgeslagen: 1 set.','Workout opgeslagen: {n} sets.')),['Workout opgeslagen: 1 set.','Workout opgeslagen: 3 sets.']);
 // De knoppen en de melding na het bijwerken: één set krijgt in beide talen het enkelvoud, ook in het Nederlands.
 assert.doesNotMatch(workoutPagina,/\beenSet\b/);
 assert.match(workoutPagina,/knop\.textContent = meervoud\(n, 'Wijzigingen bewaren \(1 set\)', 'Wijzigingen bewaren \(\{n\} sets\)'\);/);
 assert.match(workoutPagina,/if \(allesVoltooid\(\)\) knop\.textContent = meervoud\(n, 'Workout afronden \(1 set\)', 'Workout afronden \(\{n\} sets\)'\);/);
 assert.match(workoutPagina,/else if \(n > 0\) knop\.textContent = meervoud\(n, 'Afronden met 1 set \(niet alles voltooid\)', 'Afronden met \{n\} sets \(niet alles voltooid\)'\);/);
 assert.match(workoutPagina,/meldOk\(meervoud\(saved\.data\.sets\.length, 'Workout bijgewerkt: 1 set\.', 'Workout bijgewerkt: \{n\} sets\.'\)\);/);
 assert.deepEqual([1,2].map(n=>meervoud(n,'Workout afronden (1 set)','Workout afronden ({n} sets)')),['Workout afronden (1 set)','Workout afronden (2 sets)']);
 assert.deepEqual([1,2].map(n=>meervoud(n,'Afronden met 1 set (niet alles voltooid)','Afronden met {n} sets (niet alles voltooid)')),['Afronden met 1 set (niet alles voltooid)','Afronden met 2 sets (niet alles voltooid)']);
 assert.deepEqual([1,4].map(n=>meervoud(n,'Wijzigingen bewaren (1 set)','Wijzigingen bewaren ({n} sets)')),['Wijzigingen bewaren (1 set)','Wijzigingen bewaren (4 sets)']);
 assert.deepEqual([1,3].map(n=>meervoud(n,'Workout bijgewerkt: 1 set.','Workout bijgewerkt: {n} sets.')),['Workout bijgewerkt: 1 set.','Workout bijgewerkt: 3 sets.']);
 // De datum onder de titel en de getallen volgen de taal; nergens staat nog een vaste locale.
 assert.match(workoutPagina,/const vandaagTekst = datumTekst\(new Date\(\), \{ weekday: 'long', day: 'numeric', month: 'long' \}\);/);
 for(const pad of ['app/workout.html','app/programma.html','assets/features/client/training-helpers.js','assets/features/client/workout-klaar.js','assets/features/client/workout-validation.js','assets/features/client/oefenbeeld.js'])assert.doesNotMatch(lees(pad),/nl-BE|en-GB/,pad);
 // Wat de coach schreef of wat uit de databank komt, gaat nooit door t(): de naam van een oefening, een workout
 // of een schema, de notitie en de focus van de coach, het materiaal en de notitie bij een tekening.
 for(const bron of [workoutPagina,programmaPagina])assert.doesNotMatch(bron,/\bt\(\s*(?:escapeHtml\()?[A-Za-z.?]*(?:name_nl|name_en|original_name|workout_name|workout_focus|program_name|notes|equipment|image_note|rpe_range)\b/);
 // De notitie "[Gewisseld van: …]" gaat mee naar de databank en naar de coach: die blijft Nederlands.
 assert.ok(workoutPagina.includes('const wisselNotitie = wissel ? `[Gewisseld van: ${wissel.original_name}]` : \'\';'));
 // De eenheden en vaktermen in de kop van de sets zijn in beide talen dezelfde.
 assert.ok(workoutPagina.includes("${cardio ? 'Min' : 'Reps'}")&&workoutPagina.includes("${cardio ? 'Km' : 'Kg'}"));
});

test('het programma: vertaald vanuit het script, zonder vertaalattributen in de opmaak; één workout krijgt in beide talen haar enkelvoud',async()=>{
 assert.doesNotMatch(programmaPagina,/\sdata-t[\s>=-]/);
 assert.match(programmaPagina,/<html lang="nl">/);assert.match(programmaPagina,/<title>Mijn schema — MDK Loggen<\/title>/);
 assert.match(programmaPagina,/import \{t,taal,meervoud\} from '\/assets\/ui\/taal\.js';\n    await mountShell\(\{active:'training'\}\);/);
 // De vaste tekst van de pagina: alleen bij Engels aangeraakt, en elke Nederlandse tekst staat nog in de opmaak.
 const blok=programmaPagina.match(/const engels=taal\(\)!=='nl';\n    if\(engels\)\{\n([\s\S]*?)\n    \}\n/)[1];
 assert.deepEqual([...blok.matchAll(/t\((['"])((?:(?!\1).)*)\1\)/g)].map(m=>m[2]),['Mijn schema — MDK Loggen','← Portal','Mijn schema',"Programma's laden…"]);
 for(const stuk of ['>← Portal</a>','<h1 id="titel">Mijn schema</h1>',"<p class=\"stil\" style=\"margin-top:16px;\">Programma's laden…</p>"])assert.ok(programmaPagina.includes(stuk),stuk);
 assert.match(blok,/document\.documentElement\.lang=taal\(\);/);
 assert.match(programmaPagina,/const aantalWorkouts=n=>meervoud\(n,'1 workout','\{n\} workouts'\);/);
 assert.deepEqual([0,1,4].map(n=>meervoud(n,'1 workout','{n} workouts')),['0 workouts','1 workout','4 workouts'],'het Nederlands zegt "1 workout"');
 assert.deepEqual([0,1,7].map(n=>t('{n} oef.',{n})),['0 oef.','1 oef.','7 oef.']);
 await inEngels(()=>{
  assert.equal(t('1 workout'),'1 workout');assert.equal(t('{n} workouts',{n:4}),'4 workouts');assert.equal(t('{n} oef.',{n:7}),'7 ex.');
  assert.equal(t('Mijn programma’s'),'My programmes');assert.equal(t("Programma's laden…"),'Programmes are loading…');
  assert.equal(meervoud(1,'{n} oefening gedaan','{n} oefeningen gedaan'),'1 exercise done');
 });
 // Het Kompas-paneel onderaan hoort bij een latere fase en is niet aangeraakt.
 assert.match(programmaPagina,/await mountDataPanel\(\{root:document\.getElementById\('kompas-datapaneel'\),session,section:'training'\}\);/);
});

test('de records voor het beginscherm en de spiergroepen: Engels na de keuze, onbekende waarden blijven staan',async()=>{
 assert.deepEqual(Object.values(SOORT_LABEL).map(label=>t(label)),Object.values(SOORT_LABEL),'in het Nederlands zoals ze bewaard werden');
 await inEngels(()=>{
  assert.deepEqual(Object.values(SOORT_LABEL).map(label=>t(label)),['Heaviest set','Estimated 1RM','Most volume','Most reps']);
  assert.deepEqual(['borst','voorste delts','onderarmen','overig'].map(groep=>t(groep)),['chest','front delts','forearms','other']);
  // Een spiergroep die een coach zelf bedacht, of een lege, blijft wat ze is.
  assert.equal(t('grijpkracht'),'grijpkracht');assert.equal(t(''),'');assert.equal(t(undefined),undefined);
 });
 // Zoeken in het wisselvenster vindt de spiergroep in beide talen (in het Nederlands is de extra regel dezelfde).
 assert.ok(workoutPagina.includes("zoekOefeningen(anderen, query, { vertaal: t })"));
});
