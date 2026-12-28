import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leesTrainingStaat,extraOefeningen,extraSleutel,voegExtraToe,verwijderExtra,extraNotitie,EXTRA_MARKER,trainingRij,volumeTotNu} from '../assets/features/client/mdktje-actie.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import woordenboek from '../assets/i18n/en-workout.js';

// Extra oefeningen (wens Max 2/12/2026): de klant voegt tijdens of op het einde van een workout zelf een oefening uit
// de oefenlijst toe en logt er sets mee. Die oefening gaat mee in dezelfde training; het schema van de coach blijft.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const pagina=lees('assets/features/client/pagina-workout.js');
const workout={workout_id:'w1',workout_name:'Upper A',exercises:[{exercise_id:'ex_001',exercise_name:'Bench Press',sets:2,reps_target:'8'}]};
const opzoek=id=>id==='ex_001'?{id,name_nl:'Bench Press'}:null;
const rijVan=staat=>trainingRij({gebruiker:'u1',datum:'2026-12-02',programId:'p1',workout,staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet});

test('een extra oefening toevoegen: één lege set, een eigen sleutel, en de toestand blijft leesbaar',()=>{
 const staat=leesTrainingStaat(null);
 const extra=voegExtraToe(staat,{id:'ex_050',name_nl:'Biceps Curl'},'a1');
 assert.deepEqual(extra,{id:'a1',exercise:{id:'ex_050',name_nl:'Biceps Curl'}});
 assert.equal(extraSleutel(extra),'x-a1_ex_050');
 assert.deepEqual(staat.sets['x-a1_ex_050'],[{reps:'',kg:'',rpe:'',done:false}]);
 // Na bewaren en opnieuw lezen (een herlading) staat ze er nog.
 const terug=leesTrainingStaat(JSON.stringify(staat));
 assert.deepEqual(extraOefeningen(terug),[extra]);
 // Kapotte rijen vallen weg; een oefening zonder id kan niet.
 assert.deepEqual(leesTrainingStaat(JSON.stringify({extra:[null,{id:'b'},{id:'c',exercise:{}},'x']})).extra,[]);
 assert.deepEqual(leesTrainingStaat(JSON.stringify({extra:{}})).extra,[]);
 assert.throws(()=>voegExtraToe(staat,{name_nl:'Zonder id'},'a2'),/Geen oefening/);
});

test('weghalen raakt alleen die ene oefening: de sets van een andere verschuiven niet',()=>{
 const staat=leesTrainingStaat(null);
 const a=voegExtraToe(staat,{id:'ex_050',name_nl:'Biceps Curl'},'a1');
 const b=voegExtraToe(staat,{id:'ex_060',name_nl:'Triceps Pushdown'},'b2');
 Object.assign(staat.sets[extraSleutel(b)][0],{reps:'12',kg:'20'});staat.notes[extraSleutel(a)]='weg';
 assert.equal(verwijderExtra(staat,'a1'),true);assert.equal(verwijderExtra(staat,'a1'),false);
 assert.deepEqual(extraOefeningen(staat),[b]);
 assert.equal(staat.sets[extraSleutel(a)],undefined);assert.equal(staat.notes[extraSleutel(a)],undefined);
 assert.deepEqual(staat.sets[extraSleutel(b)][0],{reps:'12',kg:'20',rpe:'',done:false});
});

test('de training bevat de extra oefening na die van het schema, met de markering in de notitie',()=>{
 const staat=leesTrainingStaat(null);
 staat.sets['0_ex_001']=[{reps:'8',kg:'60'},{reps:'',kg:''}];
 const curl=voegExtraToe(staat,{id:'ex_050',name_nl:'Biceps Curl'},'a1');
 Object.assign(staat.sets[extraSleutel(curl)][0],{reps:'12',kg:'15'});
 staat.sets[extraSleutel(curl)].push({reps:'10',kg:'15',rpe:'8'},{reps:'',kg:''});
 staat.notes[extraSleutel(curl)]=' laatste set zwaar ';
 const loop=voegExtraToe(staat,{id:'ex_c01',name_nl:'Lopen',cardio:true},'c3');
 Object.assign(staat.sets[extraSleutel(loop)][0],{min:'10',km:'2'});
 // Een lege extra oefening levert niets op.
 voegExtraToe(staat,{id:'ex_070',name_nl:'Plank'},'d4');
 const sets=rijVan(staat).data.sets;
 assert.deepEqual(sets.map(s=>[s.exercise_id,s.set_num]),[['ex_001',1],['ex_050',1],['ex_050',2],['ex_c01',1]]);
 assert.deepEqual(sets[1],{exercise_id:'ex_050',exercise_name:'Biceps Curl',set_num:1,reps:12,weight_kg:15,rpe:null,notes:`${EXTRA_MARKER} laatste set zwaar`,original_exercise_id:'',original_exercise_name:''});
 assert.equal(sets[2].rpe,8);
 assert.deepEqual([sets[3].duration_min,sets[3].distance_km,sets[3].notes],[10,2,EXTRA_MARKER]);
 assert.equal(sets[0].notes,'','een oefening van het schema krijgt geen markering');
 // Het volume telt de extra krachtoefening mee, cardio niet.
 assert.equal(volumeTotNu(workout,staat,opzoek),480+180+150);
 // Een fout getal noemt de oefening en de set.
 staat.sets[extraSleutel(curl)][1].reps='tien';
 assert.throws(()=>rijVan(staat),/^Error: Biceps Curl, set 2: /);
});

test('de notitie van een extra oefening',()=>{
 assert.equal(extraNotitie(''),'[Extra oefening]');assert.equal(extraNotitie(undefined),'[Extra oefening]');
 assert.equal(extraNotitie(' pijn links '),'[Extra oefening] pijn links');
});

test('de workoutpagina: een echte knop onder de oefeningen, kiezen in het zoekvenster, weghalen in het oefenvenster',()=>{
 // De gedeelde toestand en de gedeelde rij voor het logboek: afronden in de chat of op de pagina geeft dezelfde training.
 // Sinds 22/12/2026 maakt de pagina die rij niet meer zelf, maar met trainingRij (mdktje-actie.js), notitie inbegrepen.
 assert.match(pagina,/import \{ trainingSleutel, leesTrainingStaat, raakAan, ontbreekt, voegExtraToe, verwijderExtra, volgSchema, ONBEKEND \} from '\/assets\/features\/client\/training-staat\.js';/);
 assert.match(pagina,/import \{ oefeningenInTraining, slotOefening, trainingRij \} from '\/assets\/features\/client\/mdktje-actie\.js';/);
 assert.match(pagina,/return leesTrainingStaat\(ruw\);/);
 assert.match(pagina,/const logRij = \(enkelAf = false\) => trainingRij\(\{ gebruiker: sessie\.user\.id, datum, programId, workout, staat: state, opzoek,/);
 // De knop: een echte button, alleen zolang de training niet bewaard is.
 assert.match(pagina,/if \(!state\.completedId\) \{\n    const erbij = document\.createElement\('button'\);\n    erbij\.type = 'button'; erbij\.id = 'knop-oefening-erbij'; erbij\.className = 'training-link oefening-erbij';/);
 assert.match(pagina,/erbij\.addEventListener\('click', \(\) => openWissel\(null\)\);/);
 assert.match(pagina,/document\.getElementById\('knop-oefening-erbij'\)\?\.remove\(\);/);
 // Het zoekvenster: zonder uitlegtekst (de regel en "Lijkt hierop" staan er enkel bij het wisselen), met dezelfde
 // zoekfunctie.
 assert.match(pagina,/<h2 class="titel zoek-blad-kop">\$\{huidig \? t\('Wissel oefening'\) : t\('Oefening toevoegen'\)\}<\/h2>/);
 assert.match(pagina,/\$\{huidig \? `<p class="sub zoek-blad-bij">/);
 assert.match(pagina,/const lijkt = huidig \? zoeker\.gelijkaardige\(huidig\.id\)\.filter\(\(e\) => kiesbaar\.has\(e\)\) : \[\];/);
 assert.match(pagina,/const kies = \(e\) => \(huidig \? pasWisselToe\(idx, e\) : voegOefeningToe\(e\)\);/);
 assert.match(pagina,/query \? zoekOefeningen\(anderen, query, \{ vertaal: t \}\)/);
 // Na het kiezen staat het venster om sets te loggen meteen open.
 assert.match(pagina,/function voegOefeningToe\(oefening\) \{\n  voegExtraToe\(state, oefening, crypto\.randomUUID\(\)\); bewaarState\(\);\n  sluitModal\('modal-wissel'\); render\(\); openOefening\(rijen\.length - 1\);\n\}/);
 // In het oefenblad van een extra oefening: weghalen in plaats van wisselen, en geen doel van de coach. Staan er al sets
 // in, dan vraagt de app het eerst.
 assert.match(pagina,/\$\{extra \? `<button type="button" id="knop-extra-weg" aria-label="\$\{t\('Deze oefening weghalen'\)\}">\$\{t\('Weghalen'\)\}<\/button>` : `<button type="button" id="knop-wissel">\$\{t\('Wissel oefening'\)\}<\/button>`\}/);
 assert.match(pagina,/\$\{extra \? `<p class="oefenblad-onder">\$\{t\('Zelf toegevoegd'\)\}<\/p>` : ''\}/);
 assert.match(pagina,/if \(isBegonnen\(rij\)\) vraagWeghalen\(rij\); else haalExtraWeg\(extra\);/);
 // Een nieuwe sessie begint zonder extra oefeningen.
 assert.match(pagina,/state = \{ \.\.\.leesTrainingStaat\(null\), sessionId: crypto\.randomUUID\(\) \};/);
});

test('de nieuwe teksten hebben hun Engelse vertaling',()=>{
 for(const [nl,en] of [['Oefening toevoegen','Add exercise'],['+ Oefening toevoegen','+ Add exercise'],['Weghalen','Remove'],['Zelf toegevoegd','Added by you']])assert.equal(woordenboek[nl],en,nl);
});
