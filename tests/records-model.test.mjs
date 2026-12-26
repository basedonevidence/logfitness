import test from 'node:test';
import assert from 'node:assert/strict';
import {geschatte1RM,oefenSleutel,sessiesPerOefening,besteVan,recordVerloop,nieuweRecords,verloopVan,oefenOverzicht,soortenVan,SOORT_LABEL,STATUS_LABEL,VERLOOP,nl,setTekst,recordTekst,recordZin} from '../assets/features/client/records-model.js';
import {estimateOneRepMax} from '../assets/features/coach/client-progress-model.js';

// Een workoutlog zoals de app hem bewaart: sets als [id, naam, kg, herhalingen].
const log=(datum,sets,extra={})=>({log_date:datum,data:{datum,workout_name:'Test',sets:sets.map(([exercise_id,exercise_name,weight_kg,reps],i)=>({exercise_id,exercise_name,set_num:i+1,reps,weight_kg,rpe:null})),...extra}});
const bench=(kg,reps)=>['ex_001','Bench Press',kg,reps];
const dag=(vandaag,terug)=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};
const VANDAAG='2026-11-11';
// Wekelijkse sessies van één oefening, de laatste twee dagen geleden.
const wekelijks=(reeks,naam=['ex_001','Bench Press'])=>sessiesPerOefening(reeks.map((sets,i)=>log(dag(VANDAAG,2+7*(reeks.length-1-i)),(Array.isArray(sets[0])?sets:[sets]).map(([kg,reps])=>[...naam,kg,reps]))))[0];

test('de geschatte 1RM volgt exact de regel van het coachscherm',()=>{
 for(const kg of [0,-5,0.5,20,82.5,100,1500,1501,'60',null,''])for(const reps of [0,1,2,5,8,10,11,2.5,'8',null,''])assert.equal(geschatte1RM(kg,reps),estimateOneRepMax(kg,reps),`${kg} kg × ${reps}`);
 assert.equal(geschatte1RM(100,1),100);assert.equal(geschatte1RM(80,8),101.33);assert.equal(geschatte1RM(82.5,6),99);assert.equal(geschatte1RM(60,12),null);
});

test('sessies per oefening: één sessie per dag, alleen echte sets, de recentste naam wint',()=>{
 const rijen=[
  log('2026-10-08',[bench(82.5,6),bench(80,8)]),
  log('2026-10-01',[bench(80,8),bench(80,7),['ex_005','Push-up',0,12],['ex_005','Push-up',null,10]]),
  log('2026-10-08',[['ex_001','Bench Press (Barbell)',60,12]]),                       // tweede log op dezelfde dag
  log('2026-10-08',[bench(80,0),bench(80,'x'),bench(-1,5),bench(2000,5),bench(80,2.5),['','',50,5],['','Eigen Oefening ',40,'6']]),
  {log_date:'geen datum',data:{sets:[{exercise_id:'ex_001',reps:5,weight_kg:500}]}},
  {log_date:'2026-10-09',data:{}},null,
 ];
 const [b,p,eigen]=sessiesPerOefening(rijen);
 assert.equal(b.sleutel,'ex_001');assert.equal(b.naam,'Bench Press (Barbell)','de naam van de recentste log');assert.equal(b.gewogen,true);
 assert.deepEqual(b.sessies.map(s=>s.datum),['2026-10-01','2026-10-08']);
 const [s1,s2]=b.sessies;
 assert.deepEqual({...s1,score:Math.round(s1.score*100)/100},{datum:'2026-10-01',sets:2,top:{kg:80,reps:8},e1rm:{waarde:101.33,kg:80,reps:8},volume:1200,reps:8,score:101.33});
 // Zwaarste set = hoogste gewicht; de beste schatting kan een andere set zijn; een set van 12 heeft geen schatting.
 assert.deepEqual({...s2,score:Math.round(s2.score*100)/100},{datum:'2026-10-08',sets:3,top:{kg:82.5,reps:6},e1rm:{waarde:101.33,kg:80,reps:8},volume:1855,reps:12,score:101.33});
 assert.deepEqual(p,{sleutel:'ex_005',naam:'Push-up',gewogen:false,sessies:[{datum:'2026-10-01',sets:2,top:{kg:0,reps:12},e1rm:null,volume:0,reps:12,score:12}]});
 // Zonder id telt de naam, ongeacht hoofdletters en spaties.
 assert.equal(eigen.sleutel,'naam:eigen oefening');assert.equal(eigen.naam,'Eigen Oefening');assert.equal(eigen.sessies[0].top.reps,6);
 assert.equal(oefenSleutel({exercise_id:' ex_9 ',exercise_name:'X'}),'ex_9');assert.equal(oefenSleutel({exercise_name:' Eigen  Oefening'}),'naam:eigen  oefening');assert.equal(oefenSleutel({}),null);
 assert.deepEqual(sessiesPerOefening(null),[]);assert.deepEqual(sessiesPerOefening([{log_date:'2026-10-01',data:{sets:'geen lijst'}}]),[]);
});

test('records: de eerste sessie zet de lat, gelijk is geen record, en bij gelijk gewicht tellen de herhalingen',()=>{
 const [b]=sessiesPerOefening([log('2026-10-01',[bench(80,8),bench(80,7)]),log('2026-10-08',[bench(82.5,6),bench(80,8),bench(60,12)]),log('2026-10-15',[bench(82.5,7)]),log('2026-10-22',[bench(82.5,7)])]);
 assert.deepEqual(soortenVan(b),['gewicht','e1rm','volume']);
 assert.deepEqual(recordVerloop(b),[
  {sleutel:'ex_001',naam:'Bench Press',soort:'gewicht',datum:'2026-10-08',waarde:82.5,reps:6,kg:82.5,vorige:80,vorige_reps:8},
  {sleutel:'ex_001',naam:'Bench Press',soort:'volume',datum:'2026-10-08',waarde:1855,vorige:1200},
  {sleutel:'ex_001',naam:'Bench Press',soort:'gewicht',datum:'2026-10-15',waarde:82.5,reps:7,kg:82.5,vorige:82.5,vorige_reps:6},
  {sleutel:'ex_001',naam:'Bench Press',soort:'e1rm',datum:'2026-10-15',waarde:101.75,kg:82.5,reps:7,vorige:101.33},
 ]);
 assert.deepEqual(besteVan(b),{gewicht:{waarde:82.5,reps:7,kg:82.5,datum:'2026-10-15'},e1rm:{waarde:101.75,kg:82.5,reps:7,datum:'2026-10-15'},volume:{waarde:1855,datum:'2026-10-08'}});
 // Het beste van een periode: wie het eerst die waarde haalde, houdt de datum.
 assert.deepEqual(besteVan(b,{vanaf:'2026-10-10'}),{gewicht:{waarde:82.5,reps:7,kg:82.5,datum:'2026-10-15'},e1rm:{waarde:101.75,kg:82.5,reps:7,datum:'2026-10-15'},volume:{waarde:577.5,datum:'2026-10-15'}});
 assert.deepEqual(besteVan(b,{vanaf:'2026-11-01'}),{});
 // Lichaamsgewicht: alleen de meeste herhalingen.
 const [p]=sessiesPerOefening([log('2026-10-01',[['ex_005','Push-up',0,12]]),log('2026-10-08',[['ex_005','Push-up',0,12],['ex_005','Push-up',0,15]])]);
 assert.deepEqual(soortenVan(p),['reps']);
 assert.deepEqual(recordVerloop(p),[{sleutel:'ex_005',naam:'Push-up',soort:'reps',datum:'2026-10-08',waarde:15,vorige:12}]);
 assert.deepEqual(besteVan(p),{reps:{waarde:15,datum:'2026-10-08'}});
 // Eén sessie: geen records.
 assert.deepEqual(recordVerloop(sessiesPerOefening([log('2026-10-01',[bench(100,5)])])[0]),[]);
});

test('nieuwe records: per oefening de recentste, de zwaarste set voorop, binnen het venster',()=>{
 const rijen=[log('2026-10-01',[bench(80,8),['ex_025','Back Squat',100,5],['ex_005','Push-up',0,12]]),log('2026-10-08',[bench(82.5,6),bench(80,8),['ex_005','Push-up',0,14]]),log('2026-10-15',[bench(82.5,7),['ex_025','Back Squat',100,5]]),log('2026-10-20',[['ex_025','Back Squat',105,5]])];
 const oefeningen=sessiesPerOefening(rijen);
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-25').map(r=>[r.naam,r.soort,r.datum,r.waarde]),[['Back Squat','gewicht','2026-10-20',105],['Bench Press','gewicht','2026-10-15',82.5],['Push-up','reps','2026-10-08',14]]);
 // Een venster van vijf dagen: alleen wat daarin viel (20 tot 25 oktober, de randen inbegrepen: 21 tot 25).
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-25',{dagen:6}).map(r=>r.naam),['Back Squat']);
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-25',{dagen:5}),[]);
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-19',{dagen:30}).map(r=>r.naam),['Bench Press','Push-up'],'wat na vandaag ligt telt niet');
 // De records van één dag, voor de melding na een workout.
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-25',{op:'2026-10-08'}).map(r=>[r.naam,r.soort]),[['Bench Press','gewicht'],['Push-up','reps']]);
 assert.deepEqual(nieuweRecords(oefeningen,'2026-10-25',{op:'2026-10-01'}),[],'de eerste sessie is geen record');
 assert.deepEqual(nieuweRecords([],'2026-10-25'),[]);
});

test('verloop: sterker, plateau of terugval, en geen uitspraak bij te weinig of te oude sessies',()=>{
 const status=reeks=>verloopVan(wekelijks(reeks),VANDAAG)?.status??null;
 assert.equal(status([[100,5],[100,5],[100,5],[100,6]]),'sterker');
 assert.equal(status([[100,5],[100,5],[100,5],[100.5,5]]),'sterker','ook een kleine stap telt');
 assert.equal(status([[100,5],[100,5],[100,5],[100,5]]),'plateau');
 assert.equal(status([[100,5],[100,5],[100,5],[90,5]]),'plateau','één mindere dag is geen terugval');
 assert.equal(status([[100,5],[100,5],[97.5,5],[97.5,5]]),'plateau','een paar procent lager is nog geen terugval');
 assert.equal(status([[100,5],[100,5],[90,5],[90,5]]),'terugval');
 assert.equal(status([[100,5],[100,5],[100,5]]),null,'drie sessies zijn te weinig');
 // Alleen de laatste zes sessies tellen: oude toppen van lang geleden maken er geen terugval van.
 assert.equal(status([[120,5],[120,5],[100,5],[100,5],[100,5],[100,5],[100,5],[100,5]]),'plateau');
 assert.equal(status([[120,5],[100,5],[100,5],[100,5],[100,5],[100,5]]),'terugval');
 // Ook buiten het bereik van de 1RM-schatting, en op lichaamsgewicht.
 assert.equal(status([[60,12],[60,12],[60,12],[60,13]]),'sterker');
 assert.equal(verloopVan(wekelijks([[0,10],[0,10],[0,10],[0,12]],['ex_005','Push-up']),VANDAAG).status,'sterker');
 assert.equal(verloopVan(wekelijks([[0,12],[0,12],[0,12],[0,12]],['ex_005','Push-up']),VANDAAG).status,'plateau');
 // Wat er vergeleken wordt, staat erbij.
 assert.deepEqual(verloopVan(wekelijks([[100,5],[102.5,4],[100,5],[100,6]]),VANDAAG),{status:'sterker',sessies:4,eerder:{datum:dag(VANDAAG,23),kg:100,reps:5},recent:{datum:dag(VANDAAG,2),kg:100,reps:6}});
 // Een sessie met alleen lichaamsgewicht telt niet mee bij een gewogen oefening.
 const gemengd=wekelijks([[100,5],[100,5],[0,20],[100,5],[100,6]]);
 assert.equal(verloopVan(gemengd,VANDAAG).sessies,4);assert.equal(verloopVan(gemengd,VANDAAG).status,'sterker');
 // Te lang geleden: geen uitspraak. Sessies na vandaag tellen niet.
 const oud=wekelijks([[100,5],[100,5],[100,5],[100,6]]);
 assert.equal(verloopVan(oud,dag(VANDAAG,-33)).status,'sterker');assert.equal(verloopVan(oud,dag(VANDAAG,-34)),null);
 assert.equal(verloopVan(oud,dag(VANDAAG,3)),null,'de laatste sessie ligt dan in de toekomst: drie tellen er nog');
 assert.deepEqual(VERLOOP,{minSessies:4,venster:6,terugval:-0.05,maxDagenStil:35});
 // De woorden sinds 22/12/2026 (werklijst nrs. 5 en 16); de regels erachter bleven gelijk.
 assert.deepEqual(STATUS_LABEL,{sterker:'Gaat vooruit',plateau:'Blijft gelijk',terugval:'Iets minder'});
});

test('het overzicht: de recentst getrainde oefening eerst, met beste waarden, verloop en de laatste tien sessies',()=>{
 const rijen=[...Array.from({length:12},(_,i)=>log(dag(VANDAAG,80-7*i),[bench(60+2.5*i,5)])),log(dag(VANDAAG,1),[['ex_025','Back Squat',100,5]]),log(dag(VANDAAG,40),[['ex_005','Push-up',0,12]])];
 const overzicht=oefenOverzicht(rijen,VANDAAG);
 assert.deepEqual(overzicht.map(o=>[o.naam,o.aantal,o.laatste]),[['Back Squat',1,dag(VANDAAG,1)],['Bench Press',12,dag(VANDAAG,3)],['Push-up',1,dag(VANDAAG,40)]]);
 const b=overzicht[1];
 assert.equal(b.gewogen,true);assert.equal(b.verloop.status,'sterker');
 assert.deepEqual(b.ooit.gewicht,{waarde:87.5,reps:5,kg:87.5,datum:dag(VANDAAG,3)});
 // De laatste 30 dagen: de sessies van 3, 10, 17 en 24 dagen geleden.
 assert.equal(b.recent.gewicht.waarde,87.5);assert.equal(b.recent.volume.waarde,437.5);
 assert.equal(b.reeks.length,10);assert.deepEqual(b.reeks.at(-1),{datum:dag(VANDAAG,3),score:87.5*(1+5/30),kg:87.5,reps:5});assert.equal(b.reeks[0].kg,65);
 assert.equal(overzicht[0].verloop,null);assert.deepEqual(overzicht[2].recent,{},'niets in de laatste 30 dagen');assert.deepEqual(overzicht[2].ooit,{reps:{waarde:12,datum:dag(VANDAAG,40)}});
 assert.deepEqual(oefenOverzicht([],VANDAAG),[]);
});

test('getallen zoals de klant ze leest',()=>{
 assert.equal(nl(82.5),'82,5');assert.equal(nl(1980),'1.980');assert.equal(nl(101.75),'101,75');assert.equal(nl(100),'100');
 assert.equal(setTekst({kg:82.5,reps:6}),'82,5 kg × 6');assert.equal(setTekst({kg:0,reps:12}),'12 herhalingen');
 assert.equal(recordTekst('gewicht',{waarde:82.5,kg:82.5,reps:7}),'82,5 kg × 7');assert.equal(recordTekst('e1rm',{waarde:101.75}),'101,75 kg');
 assert.equal(recordTekst('volume',{waarde:1855.4}),'1.855 kg');assert.equal(recordTekst('reps',{waarde:15}),'15 herhalingen');
 assert.equal(setTekst({kg:0,reps:1}),'1 herhaling');assert.equal(recordTekst('reps',{waarde:1}),'1 herhaling');
 assert.deepEqual(SOORT_LABEL,{gewicht:'Zwaarste set',e1rm:'Geschat maximum',volume:'Meeste volume',reps:'Meeste herhalingen'});
});

// Een record als gewone zin (22/12/2026, werklijst nr. 5): vroeger stond er "87,5 kg × 8 was 87,5 kg".
test('een record in een gewone zin, met wat het vorige beste was',()=>{
 assert.equal(recordZin({soort:'gewicht',waarde:87.5,kg:87.5,reps:8,ervoor:{waarde:85,kg:85,reps:8}}),'87,5 kg, 8 keer. Je vorige record was 85 kg.');
 // Hetzelfde gewicht, vaker: dan staan de herhalingen er twee keer, anders zegt de zin niets.
 assert.equal(recordZin({soort:'gewicht',waarde:87.5,kg:87.5,reps:8,ervoor:{waarde:87.5,kg:87.5,reps:7}}),'87,5 kg, 8 keer. Je vorige record was 87,5 kg, 7 keer.');
 assert.equal(recordZin({soort:'gewicht',waarde:100,kg:100,reps:1,ervoor:{waarde:97.5,kg:97.5,reps:2}}),'100 kg, 1 keer. Je vorige record was 97,5 kg.');
 assert.equal(recordZin({soort:'reps',waarde:15,ervoor:{waarde:12}}),'15 keer. Je vorige record was 12 keer.');
 assert.equal(recordZin({soort:'volume',waarde:1855.4,ervoor:{waarde:1800}}),'In totaal 1.855 kg in één training. Je vorige record was 1.800 kg.');
 assert.equal(recordZin({soort:'e1rm',waarde:101.75,ervoor:{waarde:99.166}}),'Geschat maximum: 101,8 kg. Je vorige record was 99,2 kg.');
 assert.equal(recordZin({soort:'gewicht',waarde:60,kg:60,reps:10}),'60 kg, 10 keer.','zonder vorige beste enkel het nieuwe');
});
