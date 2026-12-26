import test from 'node:test';
import assert from 'node:assert/strict';
import {previousPerformance,exerciseHistory,normaalNaam} from '../assets/features/client/training-helpers.js';
import {maakOefenzoeker,leesOefeningExtra,vorigeVan,metBekendeIds} from '../assets/features/client/oefening-op-naam.js';
import {slotOefening,setSleutel,setsVoor,trainingRij,oefeningenInTraining} from '../assets/features/client/mdktje-actie.js';
import {telSets} from '../assets/features/client/open-training-model.js';
import {leesTrainingStaat} from '../assets/features/client/training-staat.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import {sessiesPerOefening} from '../assets/services/training-rekenen.js';

// Nr. 36 van de werklijst (22/12/2026): een oefening waarvan de coach de naam intypte. Haar sets staan in het logboek
// zonder id, of met de getypte naam als id.
const log=(id,datum,sets)=>({id,log_date:datum,data:{sets}});
const getypt=(naam,reps,kg,id='')=>({exercise_id:id,exercise_name:naam,reps,weight_kg:kg});
const catalogus=[
 {id:'ex_010',name_nl:'Machine Chest Press',name_en:'Machine Chest Press',spiergroep:'borst'},
 {id:'ex_011',name_nl:'Shrug (Dumbbell)',name_en:'Dumbbell Shrug',spiergroep:'rug'},
 {id:'ex_012',name_nl:'Push-up',name_en:'Push Up',spiergroep:'borst'},
 {id:'ex_013',name_nl:'Dumbbell Shrug',name_en:'Iets anders',spiergroep:'rug'},
];
const extra={versie:1,namen:{'chestpress machine':'ex_010','oude naam':'ex_999'},lichaamsgewicht:['ex_012'],gelijk:{ex_010:['ex_012','ex_999','ex_011','ex_013']}};

test('"Vorige keer" toont nooit de cijfers van een andere oefening die ook geen id heeft',()=>{
 const rijen=[log(2,'2026-12-20',[getypt('Bench Press Supine - Plateloaded',8,100)]),log(1,'2026-12-13',[getypt('Chest supported row',10,40)])];
 // Zo ging het tot 22/12/2026: twee lege ids zijn gelijk, dus kwam de laatste set van een heel andere oefening boven.
 const oud=rijen.map(rij=>rij.data.sets.filter(set=>String(set.exercise_id)===String(''))).find(sets=>sets.length);
 assert.equal(oud[0].weight_kg,100,'het oude gedrag: 100 kg van een andere oefening bij Chest supported row');
 const roei={id:'',name_nl:'Chest supported row',onbekend:true};
 assert.equal(previousPerformance(rijen,vorigeVan(roei)).sets[0].weight_kg,40);
 assert.equal(previousPerformance(rijen,vorigeVan(roei)).date,'2026-12-13');
 assert.deepEqual(exerciseHistory(rijen,vorigeVan(roei)).map(s=>s.date),['2026-12-13']);
 // Een leeg id zegt niets, ook niet als het logboek sets zonder id heeft.
 for(const leeg of ['',null,undefined,{},{id:'',naam:''},{id:undefined}])assert.equal(previousPerformance(rijen,leeg),null);
 // Nog nooit gelogd: niets, en zeker niet die van een ander.
 assert.equal(previousPerformance(rijen,vorigeVan({id:'',name_nl:'Hip Thrust',onbekend:true})),null);
});

test('een getypte naam vindt haar oefening: eerst in de lijst met namen, dan exact in de oefenlijst',()=>{
 assert.equal(normaalNaam('  Chestpress   MACHINE '),'chestpress machine');
 const zoeker=maakOefenzoeker(catalogus,extra);
 const chest=zoeker.vind({exercise_id:'',exercise_name:'Chestpress  Machine'});
 assert.deepEqual([chest.id,chest.name_nl,chest.sleutelId,chest.naamInSchema],['ex_010','Machine Chest Press','','Chestpress  Machine']);
 assert.equal(zoeker.vind({exercise_id:'Shrug (Dumbbell)'}).id,'ex_011','de naam staat soms in het veld van het id');
 // De Nederlandse naam gaat voor de Engelse van een andere oefening.
 assert.equal(zoeker.vind({exercise_id:'',exercise_name:'dumbbell shrug'}).id,'ex_013');
 // Een bekend id blijft wat het is, ook als de naam in het schema anders is.
 const bekend=zoeker.vind({exercise_id:'ex_012',exercise_name:'Chestpress machine'});
 assert.equal(bekend.id,'ex_012');assert.equal('sleutelId' in bekend,false);
 // Niet gevonden, of een naam die naar een oefening wijst die er niet meer is: niets verzinnen.
 assert.equal(zoeker.vind({exercise_id:'',exercise_name:'Chest supported row'}),null);
 assert.equal(zoeker.vind({exercise_id:'',exercise_name:'Oude naam'}),null);
 assert.equal(zoeker.vind({exercise_id:'',exercise_name:''}),null);assert.equal(zoeker.vind(null),null);
 assert.equal(zoeker.vind({exercise_id:'constructor'}),null);
});

test('zonder het extra bestand werkt alles verder: geen gelijkaardige oefeningen, geen lichaamsgewicht, wel de namen uit de lijst',()=>{
 for(const ruw of [null,undefined,'kapot',[],{namen:[1],lichaamsgewicht:'x',gelijk:null}]){
  assert.deepEqual(leesOefeningExtra(ruw),{namen:{},lichaamsgewicht:[],gelijk:{}});
  const zoeker=maakOefenzoeker(catalogus,ruw);
  assert.deepEqual(zoeker.gelijkaardige('ex_010'),[]);assert.equal(zoeker.isLichaamsgewicht('ex_012'),false);
  assert.equal(zoeker.vind({exercise_id:'',exercise_name:'shrug (dumbbell)'}).id,'ex_011');
 }
 const zoeker=maakOefenzoeker(catalogus,extra);
 assert.deepEqual(zoeker.gelijkaardige('ex_010').map(o=>o.id),['ex_012','ex_011','ex_013'],'een id dat niet meer bestaat, valt weg');
 assert.deepEqual(zoeker.gelijkaardige('ex_010',2).map(o=>o.id),['ex_012','ex_011']);
 assert.equal(zoeker.isLichaamsgewicht('ex_012'),true);
 // Laadde de oefenlijst zelf niet, dan geldt een id zoals het in het schema staat (de sets van vorige keer blijven
 // vindbaar); een getypte naam zonder id blijft onbekend.
 const zonder=maakOefenzoeker(null,null);
 assert.deepEqual(zonder.vind({exercise_id:'ex_010',exercise_name:'Shrug'}),{id:'ex_010',name_nl:'Shrug',spiergroep:'overig',cardio:false});
 assert.equal(zonder.vind({exercise_id:'',exercise_name:'Shrug'}),null);
});

test('"Vorige keer" telt wat onder de getypte naam gelogd is en wat onder het id gelogd is',()=>{
 const zoeker=maakOefenzoeker(catalogus,extra),oefening=zoeker.vind({exercise_id:'',exercise_name:'Chestpress machine'});
 const rijen=[
  log(3,'2026-12-19',[getypt('Machine Chest Press',8,62.5,'ex_010')]),
  log(2,'2026-12-12',[getypt('Chestpress machine',8,60)]),
  log(1,'2026-12-05',[getypt('Chest supported row',10,40)]),
 ];
 assert.deepEqual(exerciseHistory(rijen,vorigeVan(oefening)).map(s=>[s.date,s.sets[0].weight_kg]),[['2026-12-19',62.5],['2026-12-12',60]]);
 assert.equal(previousPerformance(rijen.slice(1),vorigeVan(oefening)).sets[0].weight_kg,60);
 // Voor de records telt het als één oefening; de bewaarde trainingen zelf veranderen niet.
 const samen=metBekendeIds(rijen,zoeker);
 assert.equal(samen[1].data.sets[0].exercise_id,'ex_010');assert.equal(rijen[1].data.sets[0].exercise_id,'');
 assert.equal(samen[0],rijen[0]);assert.equal(samen[2],rijen[2],'een naam die niemand kent, blijft zoals ze is');
 assert.deepEqual(sessiesPerOefening(samen).map(o=>[o.sleutel,o.sessies.length]),[['ex_010',2],['naam:chest supported row',1]]);
 assert.deepEqual(metBekendeIds([null,{data:null}],zoeker),[null,{data:null}]);
});

test('het schema wijzigt niet: de sets blijven op het toestel onder het id van het schema en gaan met het gevonden id naar het logboek',()=>{
 const zoeker=maakOefenzoeker(catalogus,extra),opzoek=(id,slot)=>zoeker.vind(slot);
 const workout={workout_id:'w1',workout_name:'Upper',exercises:[{exercise_id:'',exercise_name:'Chestpress machine',sets:2},{exercise_name:'Chest supported row',sets:1},{exercise_id:'ex_012',exercise_name:'Push-up',sets:1}]},voor=JSON.stringify(workout);
 // Een concept van voor deze versie stond al onder dezelfde sleutels.
 const staat=leesTrainingStaat(JSON.stringify({sets:{'0_':[{reps:'8',kg:'60',rpe:''},{reps:'',kg:'',rpe:''}],'1_undefined':[{reps:'10',kg:'40',rpe:''}]}}));
 const chest=slotOefening(workout,staat,0,opzoek);
 assert.equal(chest.id,'ex_010');assert.equal(setSleutel(0,chest),'0_');assert.equal(setsVoor(workout,staat,0,chest)[0].kg,'60');
 const roei=slotOefening(workout,staat,1,opzoek);
 assert.deepEqual([roei.name_nl,roei.onbekend,setSleutel(1,roei)],['Chest supported row',true,'1_undefined']);
 assert.deepEqual(telSets(workout,staat),{gedaan:2,totaal:4},'het beginscherm telt dezelfde sets');
 const rij=trainingRij({gebruiker:'u1',datum:'2026-12-22',programId:'p1',workout,staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet});
 assert.deepEqual(rij.data.sets.map(s=>[s.exercise_id,s.exercise_name,s.reps,s.weight_kg]),[['ex_010','Machine Chest Press',8,60],['','Chest supported row',10,40]]);
 assert.equal(JSON.stringify(workout),voor);
 assert.deepEqual(oefeningenInTraining(workout,staat,opzoek).map(r=>[r.idx,r.oefening.name_nl,r.sets.length]),[[0,'Machine Chest Press',2],[1,'Chest supported row',1],[2,'Push-up',0]]);
});
