import test from 'node:test';
import assert from 'node:assert/strict';
import {beginschermStand,bewaarKeuze,keuzeVan} from '../assets/services/beginscherm-doelen.js';
import {parseTargetInput} from '../assets/features/coach/target-fields.js';

// De doelenkaart op het beginscherm (16/12/2026): één hoofddoel en hoogstens drie kleine doelen, gekozen door de coach.
const vandaag='2026-12-16'; // een woensdag; de week begint op 14/12
const doel={target_kcal:2200,target_stappen:10000,doel_gewicht_kg:78,doel_spiermassa_kg:64,adherence:{workouts_per_week:3,checkins_per_week:7}};
const bronnen={
 metingen:[{log_date:'2026-11-01',data:{gewicht_kg:85,muscle_kg:61}},{log_date:'2026-12-01',data:{gewicht_kg:82,muscle_kg:62}},{log_date:'2026-12-16',data:{gewicht_kg:80.8,muscle_kg:62.5}}],
 dagboek:[{log_date:'2026-12-16',data:{stappen:'8500'}},{log_date:'2026-12-14',data:{stappen:4000}},{log_date:'2026-12-13',data:{stappen:9000}}],
 trainingen:[{id:1,log_date:'2026-12-13',data:{sets:[]}},{id:2,log_date:'2026-12-15',data:{sets:[]}}],
 voeding:[{log_date:vandaag,data:{items:[{kcal:100},{kcal:65}]}}],
};

test('zonder keuze: het eerste gezette doel, met stappen, voeding en workouts',()=>{
 assert.deepEqual(keuzeVan(doel),{gekozen:false,hoofddoel:'gewicht',klein:['stappen','voeding','workouts']});
 assert.deepEqual(keuzeVan(null),{gekozen:false,hoofddoel:null,klein:['stappen','voeding','workouts']});
});
test('de keuze van de coach: onbekende waarden vallen weg, een lege lijst blijft leeg, een gewist doel valt terug',()=>{
 assert.deepEqual(keuzeVan({...doel,beginscherm:{hoofddoel:'spier',klein:['checkin','iets','stappen']}}),{gekozen:true,hoofddoel:'spier',klein:['stappen','checkin']});
 assert.deepEqual(keuzeVan({...doel,beginscherm:{hoofddoel:'vet',klein:[]}}),{gekozen:true,hoofddoel:'gewicht',klein:[]});
});
test('het hoofddoel: de afgelegde weg sinds de dag dat dit doel gezet werd',()=>{
 // Het doel van 78 kg staat sinds 1/12 (twee versies); daarvoor was het 80 kg.
 const versies=[{valid_from:'2026-12-10',data:doel},{valid_from:'2026-12-01',data:{doel_gewicht_kg:78}},{valid_from:'2026-11-01',data:{doel_gewicht_kg:80}}];
 const {hoofddoel}=beginschermStand(versies,bronnen,vandaag);
 assert.deepEqual([hoofddoel.huidig,hoofddoel.datum,hoofddoel.rest,hoofddoel.richting,hoofddoel.start,hoofddoel.deel],[80.8,vandaag,2.8,'omlaag',82,0.3]);
 // Weg van het doel: de balk blijft leeg. Voorbij het doel: gehaald.
 assert.equal(beginschermStand([{valid_from:'2026-12-01',data:{doel_gewicht_kg:90}}],bronnen,vandaag).hoofddoel.deel,0);
 const voorbij=beginschermStand([{valid_from:'2026-12-01',data:{doel_gewicht_kg:81}}],bronnen,vandaag).hoofddoel;
 assert.deepEqual([voorbij.rest,voorbij.richting,voorbij.deel],[0,'gehaald',1]);
 // Nog niets gelogd: geen stand en geen balk.
 const leeg=beginschermStand([{valid_from:'2026-12-01',data:doel}],{},vandaag).hoofddoel;
 assert.deepEqual([leeg.huidig,leeg.start,leeg.deel],[null,null,null]);
});
test('de kleine doelen: vandaag of deze week, zonder iets te schatten',()=>{
 const klein=(data,extra={})=>Object.fromEntries(beginschermStand([{valid_from:'2026-12-01',data}],{...bronnen,...extra},vandaag).klein.map(d=>[d.soort,[d.huidig,d.doel,d.deel]]));
 assert.deepEqual(klein(doel),{stappen:[8500,10000,0.85],voeding:[165,2200,0.08],workouts:[1,3,0.33]});
 assert.deepEqual(klein({...doel,beginscherm:{hoofddoel:'gewicht',klein:['checkin']}}),{checkin:[2,7,0.29]});
 // Stappen van gisteren tellen niet als vandaag; een dag zonder voeding is geen 0.
 assert.deepEqual(klein(doel,{dagboek:[{log_date:'2026-12-15',data:{stappen:9000}}],voeding:[]}),{stappen:[null,10000,null],voeding:[null,2200,null],workouts:[1,3,0.33]});
 // Zonder afspraak volgt het aantal workouts het actieve programma (alleen de nieuwste versie ervan); 0 = niet verwacht.
 const programmas=[{program_id:'b',status:'gestopt',workouts_per_week:5},{program_id:'a',status:'actief',workouts_per_week:4},{program_id:'b',status:'actief',workouts_per_week:2}];
 assert.deepEqual(klein({doel_gewicht_kg:78},{programmas}).workouts,[1,4,0.25]);
 assert.deepEqual(klein({adherence:{workouts_per_week:0}},{programmas}).workouts,[1,null,null]);
});
test('bewaren: alleen de keuze en de streefwaarde wijzigen, de rest van de doelen blijft',()=>{
 const vorige={...doel,fase:'cut',authored_by:'client'};
 const nieuw=bewaarKeuze(vorige,{hoofddoel:'spier',klein:['workouts','stappen'],streefwaarde:'65,5'});
 assert.deepEqual(nieuw,{...doel,fase:'cut',doel_spiermassa_kg:65.5,beginscherm:{hoofddoel:'spier',klein:['stappen','workouts']}});
 assert.equal(vorige.authored_by,'client');
 assert.deepEqual(bewaarKeuze(null,{hoofddoel:'oefening',streefwaarde:'120',oefening:' Back Squat '}),{doel_oefening_kg:120,doel_oefening:'Back Squat',beginscherm:{hoofddoel:'oefening',klein:[]}});
 assert.throws(()=>bewaarKeuze(doel,{hoofddoel:'',streefwaarde:'1'}),/Kies één hoofddoel/);
 assert.throws(()=>bewaarKeuze(doel,{hoofddoel:'vet',streefwaarde:''}),/streefwaarde/);
 assert.throws(()=>bewaarKeuze(doel,{hoofddoel:'vet',streefwaarde:'90'}),/tussen 1 en 70/);
 assert.throws(()=>bewaarKeuze(doel,{hoofddoel:'oefening',streefwaarde:'100'}),/Kies de oefening/);
 assert.throws(()=>bewaarKeuze(doel,{hoofddoel:'gewicht',streefwaarde:'78',klein:['stappen','voeding','workouts','checkin']}),/hoogstens 3/);
});
test('het gewone doelenformulier laat de keuze voor het beginscherm staan',()=>{
 const beginscherm={hoofddoel:'spier',klein:['stappen']};
 assert.deepEqual(parseTargetInput({valid_from:vandaag,target_kcal:'2100'},{...doel,beginscherm},{today:vandaag}).data.beginscherm,beginscherm);
});
