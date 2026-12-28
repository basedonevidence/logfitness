import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {niveauBinnen,geldigeKaart} from '../assets/features/client/spieren-model.js';
import {spierenVanWorkout,klaarHtml,KLAAR_RIJEN,recordsVanWorkout,oefeningenVanWorkout,KLAAR_RECORDS} from '../assets/features/client/workout-klaar.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const OEFENINGEN=[
 {id:'ex_001',name_nl:'Bench Press (Barbell)',spieren:['borst'],hulpspieren:['triceps','schouders']},
 {id:'ex_005',name_nl:'Push-up',spieren:['borst'],hulpspieren:['triceps']},
 {id:'ex_025',name_nl:'Back Squat',spieren:['quadriceps','billen'],hulpspieren:['hamstrings','onderrug']},
 {id:'cardio_1',name_nl:'Lopen',cardio:true},
];
const set=(id,reps,extra={})=>({exercise_id:id,exercise_name:OEFENINGEN.find(o=>o.id===id)?.name_nl||id,set_num:1,reps,weight_kg:50,...extra});
const workout=(sets,naam='Bovenlichaam')=>({id:7,log_date:'2026-11-16',data:{datum:'2026-11-16',workout_name:naam,sets}});
const kaart=JSON.parse(lees('data/spierkaart/man.json'));

test('het niveau binnen één workout: tegenover de meest getrainde spier van die workout',()=>{
 assert.equal(niveauBinnen(6,6),3);assert.equal(niveauBinnen(4,6),3,'twee derde of meer');
 assert.equal(niveauBinnen(3.9,6),2);assert.equal(niveauBinnen(2,6),2,'een derde of meer');
 assert.equal(niveauBinnen(1.9,6),1);assert.equal(niveauBinnen(0.5,6),1);
 assert.equal(niveauBinnen(0,6),0);assert.equal(niveauBinnen(3,0),0);assert.equal(niveauBinnen(undefined,6),0);assert.equal(niveauBinnen(-1,6),0);
 // Eén oefening van drie sets kleurt haar hoofdspier vol; met de grenzen per week zou dat licht zijn.
 assert.equal(niveauBinnen(3,3),3);
});

test('wat deze workout trainde: de spieren met sets, de meest getrainde eerst, met hun niveau',()=>{
 const stand=spierenVanWorkout(workout([set('ex_001',8),set('ex_001',8),set('ex_001',6),set('ex_005',12),set('ex_005',10)]),OEFENINGEN);
 assert.deepEqual(stand.getraind.map(s=>[s.spier,s.sets]),[['borst',5],['triceps',2.5],['schouders',1.5]]);
 assert.equal(stand.meeste,5);
 assert.deepEqual(stand.niveaus,{borst:3,triceps:2,schouders:1});
 assert.equal(stand.getraind[0].label,'Borst');
 // Alleen de sets van deze workout: een andere dag of een set zonder herhalingen telt niet mee.
 const benen=spierenVanWorkout(workout([set('ex_025',5),set('ex_025',0),set('ex_025',null)],'Onderlichaam'),OEFENINGEN);
 assert.deepEqual(benen.getraind.map(s=>[s.spier,s.sets]),[['billen',1],['quadriceps',1],['hamstrings',0.5],['onderrug',0.5]]);
 assert.deepEqual(benen.niveaus,{billen:3,quadriceps:3,hamstrings:2,onderrug:2});
});

test('een workout zonder krachtsets of met onbekende oefeningen geeft niets om te tonen',()=>{
 for(const sets of [[],[{exercise_id:'cardio_1',duration_min:20,distance_km:4}],[set('onbekend',8)],[set('cardio_1',10)]]){
  const stand=spierenVanWorkout(workout(sets),OEFENINGEN);
  assert.deepEqual([stand.getraind.length,stand.meeste,Object.keys(stand.niveaus).length],[0,0,0],JSON.stringify(sets));
 }
 assert.equal(spierenVanWorkout(null,OEFENINGEN).getraind.length,0);
 assert.equal(spierenVanWorkout(workout([set('ex_001',8)]),null).getraind.length,0);
});

test('het blad: de naam, de figuur van voren en van achteren, de spieren en één knop, zonder uitleg',()=>{
 assert.equal(geldigeKaart(kaart),true);
 const stand=spierenVanWorkout(workout([set('ex_001',8),set('ex_001',8),set('ex_005',12),set('ex_025',5)]),OEFENINGEN);
 const html=klaarHtml({naam:'Bovenlichaam <b>',kaart,...stand});
 assert.match(html,/^<p class="eyebrow">Training afgerond<\/p><h2 class="titel" id="klaar-titel">Bovenlichaam &lt;b&gt;<\/h2>/);
 assert.equal(html.match(/<svg class="spierkaart-svg"/g).length,2);
 assert.match(html,/aria-label="Voorkant van het lichaam"/);assert.match(html,/aria-label="Achterkant van het lichaam"/);
 // De borst is het meest getraind en kleurt vol; de quadriceps licht; een spier die niet getraind is, blijft grijs.
 assert.match(html,/<path class="spier spier--3" data-spier="borst"/);
 assert.match(html,/<path class="spier spier--2" data-spier="quadriceps"/);
 assert.match(html,/<path class="spier spier--0" data-spier="kuiten"/);
 // De rijen: naam, balk naar verhouding, sets. De meest getrainde staat bovenaan met een volle balk.
 const rijen=[...html.matchAll(/<div class="klaar-rij"><span class="klaar-spier">([^<]+)<\/span><span class="spier-balk" aria-hidden="true"><i style="width:(\d+)%"><\/i><\/span><span class="spier-sets">([^<]+)<\/span><\/div>/g)].map(m=>[m[1],Number(m[2]),m[3]]);
 assert.deepEqual(rijen.slice(0,3),[['Borst',100,'3 sets'],['Triceps',50,'1,5 sets'],['Billen',33,'1 set']]);
 assert.ok(rijen.length<=KLAAR_RIJEN);
 // Eén echte knop die het blad sluit, en geen uitlegtekst: alleen de kleine regel boven de titel. De knop staat in
 // de voet, als laatste van het blad (1/12/2026).
 assert.match(html,/<div class="klaar-rijen">.*<\/div>\n  <div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Klaar<\/button><\/div>$/);
 assert.equal(html.match(/class="klaar-voet"/g).length,1);
 assert.equal(html.match(/<button/g).length,1);
 assert.deepEqual([...html.matchAll(/<p [^>]*>([^<]*)<\/p>/g)].map(m=>m[1]),['Training afgerond']);
 // Veel spieren: hoogstens zes rijen onder de figuur; de figuur zelf kleurt ze allemaal.
 const veel=Array.from({length:9},(_,i)=>({spier:'borst',label:`Spier ${i}`,sets:9-i}));
 assert.equal(klaarHtml({naam:'',kaart,getraind:veel,meeste:9,niveaus:{}}).match(/class="klaar-rij"/g).length,KLAAR_RIJEN);
 assert.match(klaarHtml({naam:'',kaart,getraind:veel,meeste:9,niveaus:{}}),/id="klaar-titel">Training<\/h2>/,'zonder naam');
});

test('de workoutpagina toont het blad na het afronden en gaat bij het sluiten naar het beginscherm',()=>{
 const pagina=lees('app/workout.html');
 assert.match(pagina,/<div class="modal-achtergrond" id="modal-klaar" aria-hidden="true">\n    <div class="modal klaar-blad">\n      <button class="modal-sluit" data-sluit aria-label="Sluiten">×<\/button>\n      <div id="klaar-body"><\/div>/);
 assert.match(pagina,/'modal-klaar': 'Training afgerond'\};/);
 assert.match(pagina,/<link rel="stylesheet" href="\/assets\/features\/client\/spierkaart\.css">/);
 // Na het bewaren: eerst het blad; valt er niets te tonen, dan meteen naar het beginscherm, zoals voorheen. Dat ze wacht zolang er nog
 // iets te bewaren is, staat in trainingspagina.test.mjs.
 assert.match(pagina,/    const figuur = await wachtOpFiguur\(\);\n[\s\S]{0,1200}\n    if \(!toonKlaar\(saved, figuur\)\) naarBeginscherm\(\);\n/);
 assert.match(pagina,/const naarBeginscherm = \(\) => location\.replace\('\/app\/\?workout=opgeslagen'\);/);
 assert.equal(pagina.match(/location\.replace\('\/app\/\?workout=opgeslagen'\)/g).length,1,'één weg naar het beginscherm');
 // Elke manier van sluiten gaat langs sluitModal: de knop, het kruisje, ernaast tikken en Escape.
 assert.match(pagina,/if\(closing\.includes\('modal-klaar'\)\)naarBeginscherm\(\);/);
 // Geen figuur (geen verbinding, te traag) of geen krachtsets: geen leeg blad.
 assert.match(pagina,/const wachtOpFiguur = \(\) => Promise\.race\(\[laadSpierkaart\(\), new Promise\(\(klaar\) => setTimeout\(\(\) => klaar\(null\), 2500\)\)\]\);/);
 assert.match(pagina,/if \(!kaart \|\| !stand\.getraind\.length\) return false;/);
 // Het lichaam volgt de gedeelde regel van lichaam-model.js (19/11/2026); zie tests/lichaam-model.test.mjs.
 assert.doesNotMatch(pagina,/mdk2-spierkaart-lichaam/);
 // De spieren lichten op; met minder beweging zet de algemene regel dat uit.
 const stijl=lees('assets/features/client/workout-klaar.css');
 assert.match(pagina,/<link rel="stylesheet" href="\/assets\/features\/client\/workout-klaar\.css">/);
 assert.match(stijl,/\.klaar-blad :is\(\.spier--1, \.spier--2, \.spier--3\) \{ animation: klaar-licht \.5s ease-out \.28s both; \}/);
 assert.doesNotMatch(pagina,/\.klaar-rij \{/,'de opmaak van het blad staat op één plek');
 // De records van deze workout gaan mee naar het blad, gemeten tegen de historie van de klant.
 assert.match(pagina,/try \{ records = recordsVanWorkout\(metBekendeIds\(historie, zoeker\), rij\); \} catch \{ records = \[\]; \}/);
 assert.match(pagina,/klaarHtml\(\{ naam: rij\.data\?\.workout_name, kaart, \.\.\.stand, records, oefeningen: oefeningenVanWorkout\(rij\), lichaam, volume: workoutVolume\(rij\) \}\)/);
});

// --- records op het blad (18/11/2026) ---
const kg=(id,reps,gewicht,extra={})=>set(id,reps,{weight_kg:gewicht,...extra});
const op=(id,datum,sets)=>({id,log_date:datum,data:{datum,workout_name:'Training',sets}});

test('de records van één workout: gewicht en volume per oefening, gemeten tegen wat er al stond',()=>{
 const eerder=[op(1,'2026-11-02',[kg('ex_001',8,60),kg('ex_001',8,60)]),op(2,'2026-11-09',[kg('ex_001',8,62.5),kg('ex_001',6,62.5),kg('ex_025',5,100)])];
 // Zwaarder en meer volume op de bench; de squat staat er voor de tweede keer, even zwaar, met minder volume.
 const nu=op(3,'2026-11-16',[kg('ex_001',8,65),kg('ex_001',8,65),kg('ex_001',6,65),kg('ex_025',3,100)]);
 const records=recordsVanWorkout(eerder,nu);
 assert.deepEqual(records,[{sleutel:'ex_001',naam:'Bench Press (Barbell)',regels:[
  {soort:'gewicht',tekst:'Zwaarste set: 65 kg × 8. Je vorige record was 62,5 kg.'},
  {soort:'volume',tekst:'Meeste volume: 1.430 kg. Je vorige record was 960 kg.'},
 ]}]);
 // Alleen volume: zelfde gewicht, meer sets.
 assert.deepEqual(recordsVanWorkout(eerder,op(3,'2026-11-16',[kg('ex_001',8,62.5),kg('ex_001',8,62.5),kg('ex_001',8,62.5)])).map(r=>r.regels.map(x=>x.soort)),[['volume']]);
 // Zelfde gewicht met meer herhalingen is een gewichtsrecord (regel van records-model).
 assert.deepEqual(recordsVanWorkout([op(1,'2026-11-02',[kg('ex_001',5,60)])],op(2,'2026-11-09',[kg('ex_001',6,60)]))[0].regels[0],{soort:'gewicht',tekst:'Zwaarste set: 60 kg × 6. Je vorige record was 60 kg × 5.'});
 // De geschatte 1RM staat niet op het blad: alleen gewicht, volume en herhalingen.
 assert.ok(recordsVanWorkout(eerder,nu).every(r=>r.regels.every(x=>['gewicht','volume','reps'].includes(x.soort))));
});

test('geen record bij een eerste keer, bij gelijk of minder, of als het intussen al verbeterd is',()=>{
 assert.deepEqual(recordsVanWorkout([],op(1,'2026-11-16',[kg('ex_001',8,60)])),[],'de eerste keer zet de lat');
 assert.deepEqual(recordsVanWorkout([op(1,'2026-11-02',[kg('ex_001',8,60)])],op(2,'2026-11-16',[kg('ex_001',8,60)])),[],'gelijk is geen record');
 assert.deepEqual(recordsVanWorkout([op(1,'2026-11-02',[kg('ex_001',8,60)])],op(2,'2026-11-16',[kg('ex_001',5,50)])),[]);
 // Een oude training nalogt de coach: ze was toen een record, maar een latere training deed al beter.
 const later=[op(1,'2026-11-02',[kg('ex_001',8,60)]),op(3,'2026-11-16',[kg('ex_001',8,70),kg('ex_001',8,70)])];
 assert.deepEqual(recordsVanWorkout(later,op(2,'2026-11-09',[kg('ex_001',8,65)])),[]);
 // De workout zelf telt niet als "eerder", ook niet als hij al in de lijst zit (opnieuw opslaan).
 const zelf=op(2,'2026-11-16',[kg('ex_001',8,65)]);
 assert.equal(recordsVanWorkout([op(1,'2026-11-02',[kg('ex_001',8,60)]),zelf],zelf).length,1);
 // Onbruikbare invoer geeft niets.
 for(const rij of [null,{},{log_date:'2026-11-16',data:{sets:[]}},{log_date:'',data:{sets:[kg('ex_001',8,60)]}}])assert.deepEqual(recordsVanWorkout([],rij),[]);
 assert.deepEqual(recordsVanWorkout(null,op(1,'2026-11-16',[kg('ex_001',8,60)])),[]);
});

test('op lichaamsgewicht telt het aantal herhalingen, en de volgorde is die van de workout',()=>{
 const eerder=[op(1,'2026-11-02',[set('ex_005',10,{weight_kg:null}),kg('ex_001',8,60)])];
 const nu=op(2,'2026-11-16',[set('ex_005',14,{weight_kg:null}),kg('ex_001',8,62.5)]);
 const records=recordsVanWorkout(eerder,nu);
 assert.deepEqual(records.map(r=>r.naam),['Push-up','Bench Press (Barbell)']);
 assert.deepEqual(records[0].regels,[{soort:'reps',tekst:'Meeste herhalingen: 14. Je vorige record was 10.'}]);
 assert.equal(oefeningenVanWorkout(nu),2);
 assert.equal(oefeningenVanWorkout(op(3,'2026-11-16',[kg('ex_001',8,60),kg('ex_001',8,60),{exercise_id:'cardio_1',exercise_name:'Lopen',duration_min:20}])),2,'cardio telt mee als oefening');
 assert.equal(oefeningenVanWorkout(null),0);
});

test('het blad met records: het aantal oefeningen, de figuur, dan de records met confetti, dan pas de sets',()=>{
 const rij=workout([set('ex_001',8),set('ex_001',8),set('ex_025',5)]),stand=spierenVanWorkout(rij,OEFENINGEN);
 const records=[{sleutel:'ex_001',naam:'Bench <i>',regels:[{soort:'gewicht',tekst:'Zwaarste set: 65 kg × 8. Je vorige record was 62,5 kg.'},{soort:'volume',tekst:'Meeste volume: 1.430 kg. Je vorige record was <960> kg.'}]}];
 // Een getal en zijn eenheid staan met een vaste spatie bij elkaar; hier lezen ze als een gewone.
 const html=klaarHtml({naam:'Bovenlichaam',kaart,...stand,records,oefeningen:2}).replaceAll('\u00a0',' ');
 assert.match(html,/<p class="klaar-aantal">2 oefeningen gedaan<\/p>/);
 assert.match(klaarHtml({naam:'x',kaart,...stand,oefeningen:1}),/<p class="klaar-aantal">1 oefening gedaan<\/p>/);
 // Volgorde: figuur, records, sets per spier, knop.
 const plek=tekst=>html.indexOf(tekst);
 assert.ok(plek('class="spierkaart"')>0&&plek('class="spierkaart"')<plek('class="klaar-records"')&&plek('class="klaar-records"')<plek('class="klaar-rijen"')&&plek('class="klaar-rijen"')<plek('id="klaar-knop"'));
 assert.match(html,/<section class="klaar-records" aria-label="Nieuw record"><span class="klaar-confetti" aria-hidden="true">(?:<i><\/i>){14}<\/span><p class="klaar-records-kop">Nieuw record<\/p><div class="klaar-record"><strong>Bench &lt;i&gt;<\/strong><span class="klaar-record-regel" data-soort="gewicht">Zwaarste set: 65 kg × 8\. Je vorige record was 62,5 kg\.<\/span><span class="klaar-record-regel" data-soort="volume">Meeste volume: 1\.430 kg\. Je vorige record was &lt;960&gt; kg\.<\/span><\/div><\/section>/);
 // Zonder records geen blok en geen confetti; zonder figuur (coachportaal) blijft de rest staan.
 const zonder=klaarHtml({naam:'x',kaart,...stand});
 assert.doesNotMatch(zonder,/klaar-records|klaar-confetti|klaar-aantal/);
 const geenFiguur=klaarHtml({naam:'x',kaart:null,...stand,records});
 assert.doesNotMatch(geenFiguur,/class="spierkaart"/);assert.match(geenFiguur,/klaar-records/);assert.match(geenFiguur,/class="klaar-rij"/);
 // Veel records: hoogstens zes oefeningen, de rest in één regel.
 const veel=Array.from({length:KLAAR_RECORDS+2},(_,i)=>({sleutel:`o${i}`,naam:`Oefening ${i}`,regels:[{soort:'gewicht',tekst:'Zwaarste set: 10 kg × 5. Je vorige record was 9 kg.'}]}));
 const lang=klaarHtml({naam:'x',kaart,...stand,records:veel});
 assert.equal(lang.match(/class="klaar-record"/g).length,KLAAR_RECORDS);
 assert.match(lang,/<p class="klaar-records-kop">8 nieuwe records<\/p>/);assert.match(lang,/<p class="klaar-records-meer">en nog 2 oefeningen met een record<\/p>/);
});

test('de confetti is klein, speelt één keer en valt weg bij minder beweging',()=>{
 const stijl=lees('assets/features/client/workout-klaar.css');
 assert.match(stijl,/\.klaar-confetti i \{[^}]*animation: klaar-confetti 1\.25s [^;]* both; \}/,'één keer, niet in een lus');
 assert.doesNotMatch(stijl,/klaar-confetti[^}]*infinite/);
 for(let i=1;i<=14;i++)assert.match(stijl,new RegExp(`\\.klaar-confetti i:nth-child\\(${i}\\) \\{ --dx: -?\\d+px; --dy: -\\d+px; --rot: -?\\d+deg;`),`stukje ${i}`);
 assert.match(stijl,/@media \(prefers-reduced-motion: reduce\) \{\n  \.klaar-records \{ animation: none; \}\n  \.klaar-confetti \{ display: none; \}\n\}/);
});

test('het coachportaal toont hetzelfde blad na het opslaan van een workout',()=>{
 const coach=lees('assets/features/coach/client.js'),pagina=lees('coach/klant.html');
 assert.match(pagina,/<link rel="stylesheet" href="\/assets\/features\/client\/spierkaart\.css"><link rel="stylesheet" href="\/assets\/features\/client\/workout-klaar\.css">/);
 assert.match(coach,/import \{ spierenVanWorkout, recordsVanWorkout, oefeningenVanWorkout, klaarHtml \} from '\.\.\/client\/workout-klaar\.js';/);
 // De records worden gemeten tegen de workouts van voor deze sessie, en het blad is extra: het mag het opslaan niet breken.
 assert.match(coach,/const eerder=\[\.\.\.\(state\.data\.workouts\|\|\[\]\)\];\n   const saved=await saveRecord\('workout_logs',row\);/);
 assert.match(coach,/toonKlaar\(saved,eerder\)\.catch\(\(\)=>\{\}\);/);
 assert.match(coach,/if\(!stand\.getraind\.length&&!records\.length\)return;/);
});

// --- de knop Klaar staat vast onderaan (1/12/2026) ---
// Wens van Maxime: "zet de knop Klaar vast onderaan". Met een record erbij is het blad hoger dan een iPhone 13;
// de knop viel dan onder de rand en de klant moest in het blad schuiven.
test('de knop Klaar staat in een voet die onderaan het blad blijft staan: bij de klant, in de chat en bij de coach',()=>{
 const stijl=lees('assets/features/client/workout-klaar.css');
 // De voet kleeft onderaan het schuivende blad en is dicht, zodat de rijen eronder door schuiven.
 assert.match(stijl,/\n\.klaar-voet \{ position: sticky; bottom: 0; z-index: 1; padding-top: 12px; background: linear-gradient\(180deg, transparent 0, var\(--card\) 10px\); \}/);
 // Het blad zelf blijft het schuivende vak: daar kleeft de voet aan.
 assert.match(lees('assets/features/client/training.css'),/\n\.modal \{ position: relative; width: 100%; max-width: 480px; max-height: 92vh; overflow-y: auto;/);
 assert.match(stijl,/\ndialog\.klaar-venster \{[^}]*max-height: calc\(100dvh - 48px\); overflow-y: auto;[^}]*\}/);
 // De ruimte onder de knop zit in de voet en niet meer in het blad; anders schuift er inhoud onder de knop door.
 assert.match(stijl,/\n\.modal\.klaar-blad \{ padding-bottom: 0; \}/);
 assert.match(stijl,/\n\.modal\.klaar-blad \.klaar-voet \{ padding-bottom: calc\(24px \+ env\(safe-area-inset-bottom\)\); \}/);
 assert.match(stijl,/\ndialog\.klaar-venster \{[^}]*padding: 24px 24px 0;[^}]*\}\ndialog\.klaar-venster \.klaar-voet \{ padding-bottom: 24px; \}/);
 // Even hoog als voorheen: de 18 px boven de knop zit in de voet, niet meer als marge op de knop.
 assert.match(stijl,/\n\.klaar-blad \.knop \{ margin-top: 0; \}/);
 assert.doesNotMatch(stijl,/\.klaar-blad \.knop \{ margin-top: 18px; \}/);
 // Met het toetsenbord: de keuze van het lichaam schuift tot boven de voet en verdwijnt er niet achter.
 assert.match(stijl,/\n\.klaar-blad \.klaar-lichaam button \{ scroll-margin-bottom: calc\(100px \+ env\(safe-area-inset-bottom\)\); \}/);
 // De drie plaatsen tekenen het blad met dezelfde klaarHtml en krijgen dus dezelfde voet.
 for(const pad of ['assets/features/client/pagina-workout.js','assets/features/client/mdktje-training.js','assets/features/coach/client.js'])assert.match(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'),/klaarHtml\(\{/,pad);
 // De voet is er altijd en altijd als laatste: met en zonder figuur, records, keuze van het lichaam of volume.
 const stand=spierenVanWorkout(workout([set('ex_001',8),set('ex_005',12)]),OEFENINGEN);
 const record=[{sleutel:'ex_001',naam:'Bench Press (Barbell)',regels:[{soort:'gewicht',tekst:'Zwaarste set: 50 kg × 8. Je vorige record was 45 kg.'}]}];
 for(const extra of [{},{kaart:null},{records:record},{lichaam:'vrouw'},{volume:400,oefeningen:2,records:record,lichaam:'man'}]){
  const html=klaarHtml({naam:'Bovenlichaam',kaart,...stand,...extra});
  assert.match(html,/<\/div>\n  <div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">Klaar<\/button><\/div>$/,JSON.stringify(Object.keys(extra)));
  assert.equal(html.match(/class="klaar-voet"/g).length,1);
  // In de voet staat alleen de knop; de keuze van het lichaam en de records schuiven mee met de inhoud.
  assert.ok(html.indexOf('class="klaar-voet"')>html.indexOf('class="klaar-rijen"'));
  for(const deel of ['class="klaar-lichaam"','class="klaar-records"','class="spierkaart"'])assert.ok(html.indexOf(deel)<html.indexOf('class="klaar-voet"'),deel);
 }
});
