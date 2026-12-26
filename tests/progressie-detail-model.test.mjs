import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PAGINA,DELEN,ONDERDELEN,VAN,plaatsVan,adresVan,ouderVan,GEWICHT_PERIODES,metGemiddelde,gewichtVan,gewichtVlak,metingenVan,recordsMetVorige,oefeningLijn,WEKEN,trainingWeken,trainingNaam,trainingenPerMaand,notitieVan,trainingInhoud} from '../assets/features/client/progressie-detail-model.js';
import {reeksVan,dagTerug} from '../assets/features/client/progressie-model.js';
import {progressieGewicht,progressieKracht,progressieStand} from '../assets/services/progressie-kaart.js';
import {oefenOverzicht} from '../assets/features/client/records-model.js';
import {klantSam} from './helpers/klant-sam.mjs';

// De detailpagina's van Progressie (22/12/2026, werklijst nrs. 16 en 26): adressen, en de cijfers die de pagina zelf
// uitrekent uit wat de klant bewaarde. Waar de server dezelfde vraag beantwoordt, moet hetzelfde antwoord komen.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const vandaag='2026-12-22',terug=dagen=>dagTerug(vandaag,dagen);
const weging=(dagen,weight)=>({log_date:terug(dagen),data:{weight}});
const training=(dagen,sets,extra={})=>({id:`t${dagen}`,log_date:terug(dagen),data:{sets,...extra}});
const set=(naam,kg,reps=8,extra={})=>({exercise_id:naam.toLowerCase(),exercise_name:naam,weight_kg:kg,reps,...extra});

// --- adressen ---------------------------------------------------------------------------------------------------------
test('elk deel heeft zijn eigen adres, en dat adres brengt terug op dezelfde plaats',()=>{
 assert.deepEqual(plaatsVan(''),{deel:''});assert.deepEqual(plaatsVan('?deel=gewicht'),{deel:'gewicht'});
 assert.deepEqual(plaatsVan('?deel=kracht&toon=records'),{deel:'kracht',toon:'records'});
 assert.deepEqual(plaatsVan('?deel=kracht&training=abc-1'),{deel:'kracht',toon:'trainingen',training:'abc-1'});
 // De adressen die de andere pagina's gebruiken, staan vast.
 for(const deel of ['gewicht','kracht','training','voeding','dagboek'])assert.equal(adresVan({deel}),`${PAGINA}?deel=${deel}`);
 assert.equal(adresVan(),PAGINA);assert.equal(adresVan({deel:''}),PAGINA);
 // Heen en terug, voor elk scherm dat er is.
 const alle=[{deel:''},...DELEN.map(deel=>({deel})),...Object.entries(ONDERDELEN).flatMap(([deel,delen])=>delen.map(toon=>({deel,toon}))),{deel:'kracht',toon:'trainingen',training:'een id & meer'}];
 for(const plaats of alle)assert.deepEqual(plaatsVan(new URL(adresVan(plaats),'https://voorbeeld.test').search),plaats,JSON.stringify(plaats));
});
test('een onbekend deel toont het hoofdscherm, en het oude adres van de doelen blijft werken',()=>{
 for(const zoek of ['?deel=','?deel=onzin','?toon=records','?deel=__proto__','?deel=constructor'])assert.deepEqual(plaatsVan(zoek),{deel:''},zoek);
 assert.deepEqual(plaatsVan('?deel=voeding&toon=records'),{deel:'voeding'});assert.deepEqual(plaatsVan('?deel=gewicht&training=1'),{deel:'gewicht'});
 assert.deepEqual(plaatsVan('','#doelen'),{deel:'doelen'});assert.deepEqual(plaatsVan('?deel=gewicht','#doelen'),{deel:'gewicht'});assert.deepEqual(plaatsVan('','#iets'),{deel:''});
});
test('de terugknop gaat telkens één stap terug, en het hoofdscherm heeft er geen',()=>{
 assert.equal(ouderVan({deel:''}),null);assert.equal(ouderVan(),null);
 assert.deepEqual(ouderVan({deel:'gewicht'}),{deel:''});assert.deepEqual(ouderVan({deel:'kracht',toon:'records'}),{deel:'kracht'});
 assert.deepEqual(ouderVan({deel:'kracht',toon:'trainingen',training:'1'}),{deel:'kracht',toon:'trainingen'});
});
test('vanaf Training en Voeding: de knop terug brengt de klant weer daar, ook van dieper op de pagina',()=>{
 // Deze twee adressen gebruiken de pagina's Training en Voeding zelf.
 assert.deepEqual(plaatsVan('?deel=training&van=training'),{deel:'training',van:'training'});assert.deepEqual(plaatsVan('?deel=voeding&van=voeding'),{deel:'voeding',van:'voeding'});
 for(const van of Object.keys(VAN)){
  assert.equal(adresVan({deel:van,van}),`${PAGINA}?deel=${van}&van=${van}`);
  assert.equal(adresVan(ouderVan({deel:van,van})),VAN[van]);assert.equal(ouderVan({deel:van,van}).deel,van,'de naam op de knop is die van het deel');
 }
 assert.deepEqual(VAN,{training:'/app/programma.html',voeding:'/app/voeding.html'});
 // Dieper blijft `van` staan, stap voor stap tot aan de pagina waar hij vandaan kwam.
 const diep=plaatsVan('?deel=kracht&training=1&van=training');
 assert.deepEqual(diep,{deel:'kracht',toon:'trainingen',training:'1',van:'training'});
 const stappen=[];for(let nu=diep;nu;nu=ouderVan(nu)){stappen.push(adresVan(nu));if(nu.pagina)break;}
 assert.deepEqual(stappen,[`${PAGINA}?deel=kracht&training=1&van=training`,`${PAGINA}?deel=kracht&toon=trainingen&van=training`,`${PAGINA}?deel=kracht&van=training`,'/app/programma.html']);
 // Een ander woord, of het hoofdscherm zelf: dan blijft het "‹ Progressie".
 for(const zoek of ['?deel=training&van=','?deel=training&van=vandaag','?deel=training&van=__proto__','?deel=training&van=constructor'])assert.deepEqual(plaatsVan(zoek),{deel:'training'},zoek);
 assert.deepEqual(plaatsVan('?van=training'),{deel:''});assert.equal(adresVan({deel:'',van:'training'}),PAGINA);
});
test('elk adres heeft een scherm, en elk scherm een adres',()=>{
 const pagina=lees('assets/features/client/progress.js'),namen=[...pagina.slice(pagina.indexOf('const SCHERMEN={'),pagina.indexOf('const schermVan=')).matchAll(/'?([a-z/]*)'?:\[[a-z]+Scherm,/gi)].map(m=>m[1]);
 assert.deepEqual(namen.sort(),['',...DELEN,...Object.entries(ONDERDELEN).flatMap(([deel,delen])=>delen.map(toon=>`${deel}/${toon}`)),'kracht/training'].sort());
});

// --- gewicht ----------------------------------------------------------------------------------------------------------
test('gewicht: het gemiddelde van zeven dagen is hetzelfde als dat van de server',()=>{
 const metingen=[weging(300,86),weging(88,83.4),weging(85,82.9),weging(83,83.1),weging(40,82.2),weging(34,81.8),weging(33,82),weging(2,81.4),weging(0,81.1)];
 const server=progressieGewicht({metingen},{vandaag}),eigen=metGemiddelde(reeksVan('gewicht',{metingen},vandaag));
 assert.deepEqual(eigen.filter(p=>p.datum>=terug(89)),server.punten);
 // Een weging van zeven dagen eerder telt niet meer mee, die van zes dagen eerder wel.
 assert.deepEqual(eigen.filter(p=>[terug(34),terug(33)].includes(p.datum)).map(p=>p.gemiddelde),[82,81.9]);
 assert.deepEqual(metGemiddelde(null),[]);assert.deepEqual(metGemiddelde([null,{datum:'x',waarde:80},{datum:terug(1),waarde:'80'}]),[]);
});
test('gewicht: het verschil over de periode telt de getallen zoals de klant ze ziet',()=>{
 assert.deepEqual([...GEWICHT_PERIODES],[30,90,365,0]);
 const punten=metGemiddelde(reeksVan('gewicht',{metingen:[weging(88,82.94),weging(50,82),weging(12,81.6),weging(0,81.26)]},vandaag));
 const negentig=gewichtVan(punten,vandaag,90);
 assert.equal(negentig.punten.length,4);assert.equal(negentig.verschil,-1.6);assert.equal(negentig.heel,true);assert.equal(negentig.laatste.datum,vandaag);
 const dertig=gewichtVan(punten,vandaag,30);
 assert.equal(dertig.vanaf,terug(29));assert.equal(dertig.punten.length,2);assert.equal(dertig.verschil,-0.3);assert.equal(dertig.heel,false,'pas twaalf dagen geleden begonnen: dan zegt de tekst sinds wanneer');
 // Eén weging is geen verloop, en niets is geen fout.
 assert.equal(gewichtVan(punten.slice(-1),vandaag,90).verschil,null);
 assert.deepEqual(gewichtVan(null,vandaag,90),{vanaf:terug(89),punten:[],eerste:null,laatste:null,heel:false,verschil:null});
 // Een datum in de toekomst of een kapotte rij telt niet mee.
 assert.equal(gewichtVan([{datum:'2027-01-01',kg:70},{datum:terug(1),kg:'80'},null],vandaag,90).punten.length,0);
});
test('gewicht: de lijn blijft binnen het vlak, en het doel staat er altijd in',()=>{
 const punten=[{datum:terug(80),kg:83,gemiddelde:83},{datum:terug(40),kg:82.4,gemiddelde:82.2},{datum:vandaag,kg:81.1,gemiddelde:81.4}];
 const vlak=gewichtVlak(punten,{doel:78.2});
 assert.deepEqual([vlak.lijn[0].x,vlak.lijn[1].x,vlak.lijn[2].x],[0,50,100]);
 for(const p of [...vlak.lijn,...vlak.punten,{y:vlak.doel.y}])assert.ok(p.y>=0&&p.y<=100,JSON.stringify(p));
 assert.ok(vlak.lijn[0].y<vlak.lijn[1].y&&vlak.lijn[1].y<vlak.lijn[2].y&&vlak.lijn[2].y<vlak.doel.y,'lager gewicht, lager op het scherm');
 // Zonder doel geen stippellijn; een kleine schommeling wordt geen bergketen.
 assert.equal(gewichtVlak(punten).doel,null);assert.equal(gewichtVlak(punten,{doel:0}).doel,null);
 const vlakjes=gewichtVlak([{datum:terug(3),kg:80,gemiddelde:80},{datum:vandaag,kg:80.2,gemiddelde:80.1}]).punten.map(p=>p.y);
 assert.ok(Math.abs(vlakjes[0]-vlakjes[1])<=10.01,`200 gram beslaat ${Math.abs(vlakjes[0]-vlakjes[1])} van de 100`);
 assert.equal(gewichtVlak(punten.slice(0,1)),null);assert.equal(gewichtVlak([]),null);assert.equal(gewichtVlak(null),null);
});
test('alle metingen: per dag één rij, nieuwste eerst, met wat er die dag is',()=>{
 assert.deepEqual(metingenVan({punten:[{datum:terug(9),kg:82},{datum:terug(1),kg:81.4}],vet:[{datum:terug(9),waarde:20.4},{datum:terug(5),waarde:20.2}],spier:[{datum:terug(1),waarde:62}]}),[
  {datum:terug(1),kg:81.4,vet:null,spier:62},{datum:terug(5),kg:null,vet:20.2,spier:null},{datum:terug(9),kg:82,vet:20.4,spier:null},
 ]);
 assert.deepEqual(metingenVan(),[]);assert.deepEqual(metingenVan({punten:[{datum:'kapot',kg:80},{datum:terug(1),kg:null}]}),[]);
});

// --- kracht -----------------------------------------------------------------------------------------------------------
test('records: zoveel als de server telt, elk met wat het vorige beste was',()=>{
 const rijen=[training(60,[set('Squat',80,8)]),training(40,[set('Squat',85,8)]),training(3,[set('Squat',87.5,8),set('Dips',0,12)]),training(20,[set('Dips',0,9)]),training(2,[set('Curl',15,10)])];
 const records=recordsMetVorige(rijen,vandaag);
 assert.equal(records.length,progressieKracht({trainingen:rijen},{vandaag}).records);
 const squat=records.find(r=>r.naam==='Squat'),dips=records.find(r=>r.naam==='Dips');
 assert.equal(squat.soort,'gewicht');assert.deepEqual(squat.ervoor,{waarde:85,kg:85,reps:8});assert.equal(squat.kg,87.5);
 assert.equal(dips.soort,'reps');assert.equal(dips.ervoor.waarde,9);
 assert.equal(records.some(r=>r.naam==='Curl'),false,'een eerste keer is geen record');
 assert.deepEqual(recordsMetVorige([],vandaag),[]);assert.deepEqual(recordsMetVorige(null,vandaag),[]);
});
test('records en trainingen van de voorbeeldklant: dezelfde aantallen als de server',()=>{
 const sam=klantSam({vandaag,userId:'11111111-1111-4111-8111-111111111111'}),server=progressieKracht({trainingen:sam.workout_logs},{vandaag});
 assert.equal(recordsMetVorige(sam.workout_logs,vandaag).length,server.records);
 assert.equal(trainingenPerMaand(sam.workout_logs).flatMap(m=>m.trainingen).length,server.trainingen);
 assert.ok(server.records>0&&server.trainingen>0,'anders zegt deze test niets');
});
test('de lijn van een oefening: kilo’s, of herhalingen als er geen gewicht bij hoort',()=>{
 const rijen=[training(30,[set('Squat',80),set('Push-up',0,10)]),training(20,[set('Squat',82.5),set('Push-up',0,12)]),training(2,[set('Squat',85),set('Push-up',0,15)])];
 const alle=oefenOverzicht(rijen,vandaag),squat=alle.find(o=>o.naam==='Squat'),pushup=alle.find(o=>o.naam==='Push-up');
 assert.deepEqual(oefeningLijn(squat).map(p=>p.waarde),[80,82.5,85]);assert.deepEqual(oefeningLijn(pushup).map(p=>p.waarde),[10,12,15]);
 assert.deepEqual(oefeningLijn(null),[]);assert.deepEqual(oefeningLijn({gewogen:true,reeks:[{datum:vandaag,kg:0,reps:8}]}),[]);
});

// --- training ---------------------------------------------------------------------------------------------------------
test('trainingen per week: hoogstens dertien weken, en nooit lege weken van voor de klant begon',()=>{
 // 22 december 2026 is een dinsdag: de week begon gisteren, en daarin is nog niet getraind.
 const weken=trainingWeken([2,4,9,11,16].map(dagen=>training(dagen,[set('Squat',100,5)])),vandaag);
 assert.deepEqual(weken.map(w=>[w.start,w.aantal,w.huidig]),[['2026-11-30',1,false],['2026-12-07',2,false],['2026-12-14',2,false],['2026-12-21',0,true]],'de eerste week is die waarin de klant begon');
 // Een week zonder training midden in de reeks blijft wel staan: dat is waar gebeurd.
 const gat=trainingWeken([training(30,[set('Squat',100)]),training(1,[set('Squat',100)])],vandaag);
 assert.deepEqual(gat.map(w=>w.aantal),[1,0,0,0,0,1]);
 // Dezelfde staven als op de kaart van de server.
 const sam=klantSam({vandaag,userId:'11111111-1111-4111-8111-111111111111'}),kaart=progressieStand({trainingen:sam.workout_logs},{vandaag}).kaarten.training;
 assert.deepEqual(trainingWeken(sam.workout_logs,vandaag).map(w=>w.aantal),kaart.grafiek.punten);
 assert.equal(trainingWeken(Array.from({length:120},(_,i)=>training(i*3,[set('Squat',100)])),vandaag).length,WEKEN);
 assert.deepEqual(trainingWeken([],vandaag),[]);assert.deepEqual(trainingWeken(null,vandaag),[]);
});
test('vorige trainingen: per maand, nieuwste eerst, elk met haar naam, haar sets en haar volume',()=>{
 const rijen=[training(40,[set('Squat',100,5)],{workout_name:'Dag 1'}),training(1,[set('Squat',100,5),set('Squat',100,5)],{training:'Dag 2'}),{id:'t1b',log_date:terug(1),created_at:'2026-12-21T20:00:00Z',data:{sets:[]}},{id:'kapot',log_date:'gisteren',data:{}}];
 const maanden=trainingenPerMaand(rijen);
 assert.deepEqual(maanden.map(m=>[m.maand,m.trainingen.length]),[['2026-12',2],['2026-11',1]]);
 assert.deepEqual(maanden[0].trainingen.map(r=>r.id),['t1b','t1'],'twee op één dag: de laatst bewaarde eerst');
 assert.deepEqual(maanden[0].trainingen[1],{id:'t1',datum:terug(1),naam:'Dag 2',sets:2,volume:1000});
 assert.equal(trainingNaam({data:{}}),'');assert.equal(trainingNaam(null),'');assert.deepEqual(trainingenPerMaand(null),[]);
});
test('één training: elke oefening met elke set, en de notitie één keer',()=>{
 const inhoud=trainingInhoud(training(1,[
  set('Squat',100,5,{rpe:8,notes:'Rustig laten zakken'}),set('Squat',100,4,{rpe:9,notes:'Rustig laten zakken'}),
  set('Curl',15,12,{notes:'[Extra oefening] met de kabel'}),set('Leg Press',160,8,{notes:'[Gewisseld van: Hack Squat]'}),
  {exercise_id:'fiets',exercise_name:'Fiets',duration_min:20,distance_km:'8,5',rpe:6},set('Squat',90,6),
 ]));
 assert.deepEqual(inhoud.map(o=>[o.naam,o.sets.length,o.cardio,o.extra,o.van]),[['Squat',3,false,false,''],['Curl',1,false,true,''],['Leg Press',1,false,false,'Hack Squat'],['Fiets',1,true,false,'']]);
 assert.deepEqual(inhoud[0].sets.map(s=>[s.nummer,s.reps,s.kg,s.zwaar]),[[1,5,100,8],[2,4,100,9],[3,6,90,null]]);assert.deepEqual(inhoud[0].notities,['Rustig laten zakken']);
 assert.deepEqual(inhoud[1].notities,['met de kabel']);assert.deepEqual([inhoud[3].sets[0].minuten,inhoud[3].sets[0].km,inhoud[3].sets[0].zwaar],[20,8.5,6]);
 // Een leeg vak blijft leeg: nul kilo is iets anders dan niets ingevuld.
 assert.equal(trainingInhoud(training(1,[{exercise_name:'Plank',reps:''}]))[0].sets[0].reps,null);assert.equal(trainingInhoud(training(1,[set('Push-up',0,10)]))[0].sets[0].kg,0);
 assert.deepEqual(trainingInhoud(null),[]);
});
test('een notitie: wat de app er zelf voor zette, wordt een gewoon gegeven',()=>{
 assert.deepEqual(notitieVan('[Gewisseld van: Back Squat] knie voelde stijf'),{tekst:'knie voelde stijf',van:'Back Squat',extra:false});
 assert.deepEqual(notitieVan('[Gewisseld van: onbekend]'),{tekst:'',van:'',extra:false});assert.deepEqual(notitieVan('[Extra oefening]'),{tekst:'',van:'',extra:true});
 assert.deepEqual(notitieVan('Gewoon [een] notitie'),{tekst:'Gewoon [een] notitie',van:'',extra:false});assert.deepEqual(notitieVan(null),{tekst:'',van:'',extra:false});
 // Deze voorvoegsels schrijft de app zelf: verandert dat, dan moet deze regel mee.
 const bron=lees('assets/features/client/mdktje-actie.js')+lees('assets/features/client/pagina-workout.js')+lees('assets/features/client/training-staat.js');
 assert.ok(bron.includes('[Gewisseld van: '),'gewisseld');assert.ok(bron.includes('[Extra oefening]'),'extra');
});
