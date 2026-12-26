// De klantpagina van de coach (22/12/2026, nr. 8): één regel per dag, en wat er op een dag gelogd is.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dagenVan,dagRegel,dagboekRegel,voedingRegel,setTekst,setRegels,oefeningenVan,trainingRegel,maaltijdenVan,metingVelden} from '../assets/features/coach/client-dagen.js';
const vandaag='2026-12-22';
const rij=(log_date,data,id=Math.random())=>({id,user_id:'sam',log_date,data});
const set=(kg,reps,extra={})=>({exercise_id:'back-squat',exercise_name:'Back Squat',weight_kg:kg,reps,...extra});

test('een dag bundelt training, voeding, dagboek en meting; de nieuwste dag staat bovenaan',()=>{
 const dagen=dagenVan({
  daily:[rij('2026-12-21',{energie:8,slaap:'6u30'}),rij('2026-12-20',{energie:3,slaap:'7.5'})],
  nutrition:[rij('2026-12-21',{maaltijd:'lunch',items:[{name:'Skyr',grams:200,kcal:126,eiwit:20,kh:8,vet:0.4}]}),rij('2026-12-21',{maaltijd:'diner',items:[{name:'Zalm',grams:150,kcal:330.4,eiwit:30,kh:0,vet:22}]})],
  workouts:[rij(vandaag,{workout_name:'Full Body A',sets:[set(87.5,8)]})],
  metrics:[rij('2026-12-19',{weight:81.3})],
 },vandaag);
 assert.deepEqual(dagen.map(d=>d.datum),['2026-12-22','2026-12-21','2026-12-20','2026-12-19']);
 assert.equal(dagRegel(dagen[0]),'Full Body A');
 assert.equal(dagRegel(dagen[1]),'Goed, 456 kcal, 6 u 30 slaap');
 assert.equal(dagRegel(dagen[2]),'Moe, 7 u 30 slaap','een oud cijfer tussen twee standen gaat naar boven: 3 is Moe');
 assert.equal(dagRegel(dagen[3]),'81,3 kg');
 assert.equal(voedingRegel(dagen[1]),'456 kcal, 50 g eiwit');
});
test('een regel draagt hoogstens drie feiten, het belangrijkste eerst',()=>{
 const [dag]=dagenVan({daily:[rij(vandaag,{energie:10,slaap:8,stappen:12000,gewicht:81.25})],workouts:[rij(vandaag,{workout_name:'Full Body B',sets:[set(80,5)]})],nutrition:[rij(vandaag,{kcal:1719.6,eiwit:105})]},vandaag);
 assert.equal(dagRegel(dag),'Topfit, Full Body B, 1.720 kcal');
 assert.equal(dagboekRegel(dag),'Topfit, 8 u slaap, 12.000 stappen','op het tabblad Dagboek telt enkel wat daar ingevuld is');
});
test('een dag in de toekomst of zonder geldige datum telt niet mee, en getypt eten blijft zichtbaar',()=>{
 const dagen=dagenVan({daily:[rij('2026-12-23',{energie:8}),rij('ooit',{energie:8}),rij('2026-12-18',{ontbijt:'Havermout',lunch:'Boterham'})]},vandaag);
 assert.deepEqual(dagen.map(d=>d.datum),['2026-12-18']);
 assert.equal(dagen[0].totaal,null);
 assert.equal(voedingRegel(dagen[0]),'Getypt in het dagboek: ontbijt, lunch');
 assert.equal(dagRegel(dagen[0]),'Eten getypt in het dagboek');
});
test('een training die de klant enkel meldde, staat bij die dag',()=>{
 const [dag]=dagenVan({daily:[rij('2026-12-13',{energie:8,training:'Ja, cardio',slaap:6.25})]},vandaag);
 assert.equal(dagRegel(dag),'Goed, Cardio, 6 u 15 slaap');
});

test('sets staan met een komma en één keer het gewicht; de RPE staat er één keer als ze gelijk bleef',()=>{
 assert.equal(setTekst(set(87.5,7)),'87,5 kg × 7');
 assert.deepEqual(setRegels([set(87.5,8,{rpe:8}),set(87.5,8,{rpe:8}),set(87.5,7,{rpe:8}),set(90,5)]),['87,5 kg × 8, 8, 7 (RPE 8)','90 kg × 5']);
 assert.deepEqual(setRegels([set(60,8,{rpe:7}),set(60,8,{rpe:8.5})]),['60 kg × 8 (RPE 7), 8 (RPE 8,5)']);
 // Een ingevoerde log met enkel RIR: nooit als RPE tonen, want 2 herhalingen over is geen RPE 2.
 assert.deepEqual(setRegels([set(60,8,{rir:2}),set(60,8,{rir:2})]),['60 kg × 8, 8 (RIR 2)']);
 assert.deepEqual(setRegels([set(60,8,{rpe:8,rir:2})]),['60 kg × 8 (RPE 8)']);
});
test('een set zonder gewicht en cardio zijn geen 0 kg',()=>{
 assert.deepEqual(setRegels([set(0,15),set(null,15),set('',12)]),['Herhalingen: 15, 15, 12']);
 assert.deepEqual(setRegels([set(0,1)]),['1 herhaling']);
 assert.deepEqual(setRegels([{duration_min:42,distance_km:7.5},{duration_min:10}]),['42 min, 7,5 km','10 min']);
 assert.deepEqual(setRegels([set(60,null)]),['60 kg × ?']);
 assert.deepEqual(setRegels([]),[]);
});
test('een training per oefening, met de notitie één keer en "1 set" in het enkelvoud',()=>{
 const training=rij(vandaag,{sets:[set(80,5,{notes:'Diep'}),set(80,5,{notes:'Diep'}),{exercise_id:'plank',exercise_name:'Plank',reps:1}]});
 assert.deepEqual(oefeningenVan(training),[{naam:'Back Squat',regels:['80 kg × 5, 5'],notities:['Diep']},{naam:'Plank',regels:['1 herhaling'],notities:[]}]);
 assert.equal(trainingRegel(training),'2 oefeningen, 3 sets');
 assert.equal(trainingRegel(training,{volume:true}),'2 oefeningen, 3 sets, 800 kg in totaal');
 assert.equal(trainingRegel(rij(vandaag,{sets:[set(80,5)]})),'1 oefening, 1 set');
 assert.equal(trainingRegel(rij(vandaag,{})),'Geen sets');
});

test('maaltijden staan in de volgorde van de dag, met hun som en zonder verzonnen nullen',()=>{
 const [dag]=dagenVan({nutrition:[rij(vandaag,{maaltijd:'diner',items:[{name:'Rijst',grams:80,kcal:280}]}),rij(vandaag,{maaltijd:'ontbijt',items:[{naam:'Appel',gram:120}]})]},vandaag);
 const maaltijden=maaltijdenVan(dag);
 assert.deepEqual(maaltijden.map(m=>m.naam),['Ontbijt','Diner']);
 assert.deepEqual(maaltijden[0].items[0],{naam:'Appel',gram:120,kcal:null,eiwit:null,kh:null,vet:null});
 assert.equal(maaltijden[1].totaal.kcal,280);
});
test('een meting toont gewone namen, ook voor velden van vroeger, en verzwijgt een onbekend veld niet',()=>{
 assert.deepEqual(metingVelden({weight:81.3,waist_cm:92,tanitaVet:'19,3',nek_cm:38}).map(({naam,waarde})=>`${naam}: ${waarde}`),['Gewicht: 81,3 kg','Buikomtrek: 92 cm','Vetpercentage: 19,3 %','Nek cm: 38']);
 assert.deepEqual(metingVelden({}),[]);
});

// Het blad na het loggen is dat van de klant-app en spreekt de klant aan. Op de klantpagina leest de coach het.
test('na het loggen voor een klant staat er "Het vorige record", niet "Je vorige record"',()=>{
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 assert.match(lees('assets/features/client/workout-klaar.js'),/Je vorige record was/,'de zin is veranderd: pas de vervanging in client.js mee aan');
 assert.ok(lees('assets/features/coach/client.js').includes("regel.tekst.replace('Je vorige record','Het vorige record')"));
});
