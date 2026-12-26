// De oefeningen uit free-exercise-db (publiek domein, alleen de tekst): hoe een oefening van die bron in de
// oefenlijst van Loggen 2 komt, wat de koppeling tegenhoudt, en dat de echte lijst en de echte koppeling kloppen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {werkOefenlijstBij,nieuweOefening,spierenVan,naamSleutel,bronPad,BRON,NIET_CATEGORIE,SPIER,SPIERGROEP,SECUNDAIR,MATERIAAL} from '../scripts/sync-oefeningen-fed.mjs';
import {werkOefenlijstBij as werkTekeningenBij,lijstNotitie,isEigen,inUitbreiding,BRON as WORKOUT_GUIDE} from '../scripts/sync-oefenbeelden.mjs';
import {SPIEREN,spierProfiel} from '../assets/features/client/spieren-model.js';
import {catalog,programSchema} from '../lib/server/ai-model.mjs';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const json=pad=>JSON.parse(lees(pad));
const ITEM=(over={})=>({id:'Zercher_Squats',name:'Zercher Squats',category:'strength',equipment:'barbell',primaryMuscles:['quadriceps'],secondaryMuscles:['calves','glutes','hamstrings'],instructions:['Stap 1.'],images:['Zercher_Squats/0.jpg'],...over});

test('een oefening van free-exercise-db krijgt de woorden van de oefenlijst, zonder foto en zonder uitleg',()=>{
 assert.deepEqual(nieuweOefening(ITEM(),'ex_400'),{id:'ex_400',name_nl:'Zercher Squats',name_en:'Zercher Squats',spiergroep:'benen',secundair:['kuiten','billen','hamstrings'],equipment:'barbell',spieren:['quadriceps'],hulpspieren:['kuiten','billen','hamstrings'],source:BRON,bron_id:'Zercher_Squats'});
 // Materiaal: zonder materiaal is het lichaamsgewicht; "other" blijft "overig".
 const materiaal=equipment=>nieuweOefening(ITEM({equipment}),'ex_401').equipment;
 assert.deepEqual(['dumbbell','cable','kettlebells','bands','body only','medicine ball','exercise ball','e-z curl bar','machine','other',null].map(materiaal),['dumbbells','cable machine','kettlebell','resistance band','bodyweight','medicine ball','fitnessbal','EZ-bar','machine','overig','bodyweight']);
 assert.throws(()=>nieuweOefening(ITEM({equipment:'trampoline'}),'ex_402'),/onbekend materiaal/);
 assert.throws(()=>nieuweOefening(ITEM({primaryMuscles:['brein']}),'ex_403'),/onbekende spier/);
 assert.throws(()=>nieuweOefening(ITEM({name:' '}),'ex_404'),/zonder naam/);
 // Spiergroepen: de bovenrug, de onderrug, de lats en de trapezius zijn "rug"; de nek krijgt haar eigen groep.
 const groep=spier=>nieuweOefening(ITEM({primaryMuscles:[spier],secondaryMuscles:[]}),'ex_405').spiergroep;
 assert.deepEqual(['chest','lats','middle back','lower back','traps','shoulders','biceps','triceps','forearms','quadriceps','hamstrings','adductors','glutes','abductors','calves','abdominals','neck'].map(groep),['borst','rug','rug','rug','rug','schouders','armen','armen','armen','benen','benen','benen','billen','billen','kuiten','core','nek']);
 // Elke spier van de bron heeft een groep, een woord voor de regel onder de naam, en (op de nek na) een spier op de kaart.
 assert.deepEqual(Object.keys(SPIERGROEP).sort(),Object.keys(SPIER).sort());assert.deepEqual(Object.keys(SECUNDAIR).sort(),Object.keys(SPIER).sort());
 for(const [bron,spier] of Object.entries(SPIER))assert.ok(spier===null?bron==='neck':spier in SPIEREN,bron);
});

test('de spieren voor de spierkaart: hoofdspier voluit, hulpspieren zonder dubbels, schuine buikspieren bij draaien en buigen',()=>{
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['chest'],secondaryMuscles:['shoulders','triceps','chest']})),{spieren:['borst'],hulpspieren:['schouders','triceps']});
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['middle back'],secondaryMuscles:['biceps','lats','traps']})),{spieren:['bovenrug'],hulpspieren:['biceps','lats','trapezius']});
 // De heupabductoren horen bij de billen; de nek staat niet op de kaart.
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['abductors'],secondaryMuscles:['glutes']})),{spieren:['billen'],hulpspieren:[]});
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['neck'],secondaryMuscles:['traps']})),{spieren:[],hulpspieren:['trapezius']});
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['traps'],secondaryMuscles:['neck','shoulders']})),{spieren:['trapezius'],hulpspieren:['schouders']});
 // Een tweede hoofdspier in de bron telt als hulpspier.
 assert.deepEqual(spierenVan(ITEM({primaryMuscles:['hamstrings','glutes'],secondaryMuscles:[]})),{spieren:['hamstrings'],hulpspieren:['billen']});
 for(const id of ['Cable_Russian_Twists','Barbell_Side_Bend','Decline_Oblique_Crunch','Kettlebell_Windmill','Pallof_Press_With_Rotation','Side_Jackknife','Landmine_180s','Cross-Body_Crunch'])assert.deepEqual(spierenVan(ITEM({id,primaryMuscles:['abdominals'],secondaryMuscles:['shoulders']})),{spieren:['schuine-buik'],hulpspieren:['buik','schouders']},id);
 for(const id of ['Sit-Up','Cable_Reverse_Crunch','Hanging_Pike','Ab_Crunch_Machine'])assert.deepEqual(spierenVan(ITEM({id,primaryMuscles:['abdominals'],secondaryMuscles:[]})),{spieren:['buik'],hulpspieren:[]},id);
 // Een zijwaartse buiging voor een andere spier blijft die spier.
 assert.deepEqual(spierenVan(ITEM({id:'Side_Bend_Stretch',primaryMuscles:['lats'],secondaryMuscles:[]})).spieren,['lats']);
 assert.throws(()=>spierenVan(ITEM({secondaryMuscles:['brein']})),/onbekende hulpspier/);
});

test('de oefenlijst aanvullen: wat er al is blijft weg, de rest komt erbij met een vast id',()=>{
 const lijst=[
  {id:'ex_001',name_nl:'Bench Press (Barbell)',name_en:'Barbell Bench Press',spiergroep:'borst'},
  {id:'ex_020',name_nl:'Deadlift',name_en:'Conventional Deadlift',spiergroep:'rug'},
  {id:'ex_165',name_nl:'Decline Bench Press',name_en:'Decline Bench Press',spiergroep:'borst',art:'decline-bench-press',source:WORKOUT_GUIDE},
 ];
 const bron=[
  ITEM({id:'Barbell_Bench_Press_-_Medium_Grip',name:'Barbell Bench Press - Medium Grip',primaryMuscles:['chest'],secondaryMuscles:[]}),
  ITEM({id:'Hamstring_Stretch',name:'Hamstring Stretch',category:'stretching',primaryMuscles:['hamstrings'],secondaryMuscles:[]}),
  ITEM({id:'Neck_Press',name:'Neck Press',primaryMuscles:['chest'],secondaryMuscles:[]}),
  ITEM({id:'Barbell_Guillotine_Bench_Press',name:'Barbell Guillotine Bench Press',primaryMuscles:['chest'],secondaryMuscles:[]}),
  ITEM({id:'Rowing_Stationary',name:'Rowing, Stationary',category:'cardio'}),
  ITEM({id:'Flutter_Kicks',name:'Flutter Kicks',primaryMuscles:['glutes'],secondaryMuscles:[]}),
  ITEM(),
 ];
 const koppeling={zelfde:{'Barbell_Bench_Press_-_Medium_Grip':'ex_001'},dubbel:{Neck_Press:'Barbell_Guillotine_Bench_Press'},niet:{Flutter_Kicks:'andere oefening met dezelfde naam'}};
 const nieuw=werkOefenlijstBij(lijst,bron,koppeling);
 // Wat er stond, staat er nog, ongewijzigd en vooraan; nieuw zijn alleen de guillotine en de Zercher squat.
 assert.deepEqual(nieuw.slice(0,3),lijst);
 assert.deepEqual(nieuw.slice(3).map(o=>[o.id,o.name_nl,o.bron_id,o.source]),[['ex_166','Barbell Guillotine Bench Press','Barbell_Guillotine_Bench_Press',BRON],['ex_167','Zercher Squats','Zercher_Squats',BRON]]);
 assert.deepEqual(NIET_CATEGORIE,['stretching','cardio']);
 // Een tweede keer geeft exact hetzelfde. Komt er in de bron een oefening tussen, dan houdt elke oefening haar id
 // en staat de nieuwe achteraan.
 assert.deepEqual(werkOefenlijstBij(nieuw,bron,koppeling),nieuw);
 const later=werkOefenlijstBij(nieuw,[ITEM({id:'Axle_Deadlift',name:'Axle Deadlift'}),...bron],koppeling);
 assert.deepEqual(later.slice(3).map(o=>[o.id,o.bron_id]),[['ex_166','Barbell_Guillotine_Bench_Press'],['ex_167','Zercher_Squats'],['ex_168','Axle_Deadlift']]);
 // Wordt een oefening later toch "zelfde", dan verdwijnt ze en blijven de andere nummers staan.
 const minder=werkOefenlijstBij(later,[ITEM({id:'Axle_Deadlift',name:'Axle Deadlift'}),...bron],{...koppeling,zelfde:{...koppeling.zelfde,Barbell_Guillotine_Bench_Press:'ex_001'},dubbel:{}, niet:{...koppeling.niet,Neck_Press:'zelfde als ex_001'}});
 assert.deepEqual(minder.slice(3).map(o=>o.id),['ex_167','ex_168']);
 // De tekeningen van Workout Guide en deze bron zitten elkaar niet in de weg: het andere script laat deze
 // oefeningen staan, en een nieuwe oefening daar krijgt een nummer boven het hoogste van de hele lijst.
 const wg=item=>({slug:item,name:'Nieuw van Workout Guide',equipment:'Barbell',primaryMuscle:'Chest',secondaryMuscles:[],isStretch:false});
 const metTekening=werkTekeningenBij(nieuw,[{...wg('decline-bench-press'),name:'Decline Bench Press'},wg('nieuw')],{zelfde:{},variant:{},geen:['ex_001','ex_020'],spieren:{ex_001:[['borst'],[]],ex_020:[['hamstrings'],[]]}});
 assert.deepEqual(metTekening.filter(o=>o.source===BRON),nieuw.filter(o=>o.source===BRON));assert.equal(metTekening.find(o=>o.art==='nieuw').id,'ex_168');
});

test('de koppeling wordt nagekeken: geen spoken, geen dubbels, en geen twee oefeningen met dezelfde naam',()=>{
 const lijst=[{id:'ex_001',name_nl:'Bench Press (Barbell)',name_en:'Barbell Bench Press',spiergroep:'borst'}];
 const bron=[ITEM(),ITEM({id:'Neck_Press',name:'Neck Press'}),ITEM({id:'Jogging',name:'Jogging',category:'cardio'})];
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{zelfde:{Bestaat_Niet:'ex_001'}}),/niet in de bron staat: Bestaat_Niet/);
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{zelfde:{Zercher_Squats:'ex_999'}}),/ex_999 bestaat niet in de oefenlijst/);
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{zelfde:{Zercher_Squats:'ex_001'},niet:{Zercher_Squats:'ook hier'}}),/twee keer in de koppeling: Zercher_Squats/);
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{zelfde:{Jogging:'ex_001'}}),/Jogging is cardio en hoeft niet in de koppeling/);
 // Een dubbel moet verwijzen naar een oefening die er zelf wel komt.
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{dubbel:{Neck_Press:'Bestaat_Niet'}}),/Bestaat_Niet wordt zelf niet toegevoegd/);
 assert.throws(()=>werkOefenlijstBij(lijst,bron,{zelfde:{Zercher_Squats:'ex_001'},dubbel:{Neck_Press:'Zercher_Squats'}}),/Zercher_Squats wordt zelf niet toegevoegd/);
 // Een oefening van de bron mag niet verwijzen naar een andere oefening van dezelfde bron als "zelfde".
 const metBron=werkOefenlijstBij(lijst,bron,{});
 assert.throws(()=>werkOefenlijstBij(metBron,bron,{zelfde:{Neck_Press:metBron.find(o=>o.bron_id==='Zercher_Squats').id}}),/bestaat niet in de oefenlijst/);
 // Dezelfde naam als een bestaande oefening (Nederlandse of Engelse naam, op hoofdletters en streepjes na), of
 // twee keer dezelfde naam in de bron: het script stopt.
 assert.throws(()=>werkOefenlijstBij(lijst,[ITEM({id:'Barbell_Bench_Press',name:'Barbell bench-press'})],{}),/Barbell_Bench_Press heet zoals ex_001 Bench Press \(Barbell\): zet ze in de koppeling/);
 assert.throws(()=>werkOefenlijstBij(lijst,[ITEM(),ITEM({id:'Zercher_Squats_2',name:'Zercher  Squats'})],{}),/Zercher_Squats_2 heet zoals Zercher_Squats/);
 assert.equal(naamSleutel('Push-Up (Wide)'),naamSleutel('push up wide'));assert.notEqual(naamSleutel('Squat with Bands'),naamSleutel('Squats - With Bands'));
 assert.throws(()=>bronPad('/bestaat/niet'),/geen exercises\.json gevonden/);
});

// --- de echte bestanden ----------------------------------------------------------
// De oefeningen uit openGym (zonder tekening) hebben hun eigen test: tests/oefeningen-opengym.test.mjs.
// Zonder de uitbreiding van de open oefenlijst die achteraan staat (vanaf ex_10001, scripts/maak-open-oefenlijst.mjs).
const lijst=json('data/exercises.json'),alle=lijst.exercises.filter(o=>!inUitbreiding(o)),oefeningen=alle.filter(o=>o.source!=='opengym'),koppeling=json('scripts/oefeningen-fed-koppeling.json');
const eigen=oefeningen.filter(isEigen),tekening=oefeningen.filter(o=>o.source===WORKOUT_GUIDE),fed=oefeningen.filter(o=>o.source===BRON);



test('de AI kiest nog altijd alleen uit de 163 eigen oefeningen',()=>{
 assert.equal(catalog.length,163);assert.ok(catalog.every(isEigen));
 const toegelaten=programSchema.properties.workouts.items.properties.exercises.items.properties.exercise_id.enum;
 assert.equal(toegelaten.length,163);assert.equal(toegelaten.some(id=>fed.some(o=>o.id===id)||tekening.some(o=>o.id===id)),false);
});

test('de trainingspagina toont een oefening zonder video met een halter, zonder knop Uitleg, en laat kiezen uit de lijst met video',()=>{
 const html=lees('app/workout.html');
 // Sinds 22/12/2026 staat naast elke oefening een beeld uit haar video (oefening-beeldje.js); zonder video een halter in
 // lijnen. De knop Uitleg staat er alleen als er iets te tonen valt.
 assert.ok(html.includes('beeldjeHtml(videoIndex, rij.oefening.id)'));
 assert.ok(html.includes('if (beeldAdres(videoIndex, ex.id) || ex.art) return `<button type="button" class="oefenblad-uitleg" id="knop-oefenbeeld"'));
 assert.ok(html.includes("bibliotheek = teKiezen(alleOefeningen, index)"),'kiezen uit de publieke lijst met video');
 assert.equal(fed.some(o=>o.needs_media),false);
});
