import test from 'node:test';
import assert from 'node:assert/strict';
import {ontbreekt,onvolledigeSets,eersteGetal,vakkenVan,zelfdeInvullen,doelZin,spierenZin,kortTip,vraagTekst,voorbeeldVoor,setsInRegel,zwaarteInRegel,naarVak,uitVak,setsTotaal,setsGedaan,setsBegonnen,isBegonnen,isKlaar,verderMet,bijeen} from '../assets/features/client/set-regels.js';
import {oefeningenInTraining,trainingRij} from '../assets/features/client/mdktje-actie.js';
import {leesTrainingStaat,setIngevuld} from '../assets/features/client/training-staat.js';
import {validateWorkoutSet,validateCardioSet} from '../assets/features/client/workout-validation.js';
import {gebruikTaal} from '../assets/ui/taal.js';

const set=(reps='',kg='',rpe='')=>({reps,kg,rpe,done:false});
const workout={workout_id:'w1',workout_name:'Full Body A',exercises:[{exercise_id:'ex_1',exercise_name:'Push-up',sets:3},{exercise_id:'ex_2',exercise_name:'Back Squat',sets:3},{exercise_id:'ex_c',exercise_name:'Lopen',sets:1}]};
const opzoek=id=>({ex_1:{id,name_nl:'Push-up'},ex_2:{id,name_nl:'Back Squat'},ex_c:{id,name_nl:'Lopen',cardio:true}})[id]||null;
const rij=staat=>trainingRij({gebruiker:'u1',datum:'2026-12-22',programId:'p1',workout,staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet});

test('de drie gevallen: kilo leeg, herhalingen leeg, en allebei leeg is gewoon niet gedaan',()=>{
 assert.equal(ontbreekt(set('15','')),'kg');
 assert.equal(ontbreekt(set('','85')),'reps');
 assert.equal(ontbreekt(set('','')),null);
 assert.equal(ontbreekt(set('8','85')),null);
 assert.equal(ontbreekt(set('15','0')),null,'0 kilo is een antwoord: enkel je eigen gewicht');
 assert.equal(ontbreekt(set('15','  ')),'kg');
 assert.equal(ontbreekt(set('','','8')),null,'enkel "Hoe zwaar" is geen set');
 assert.equal(ontbreekt(null),null);
});

test('cardio kent geen kilo\'s: minuten zijn genoeg, en bij enkel kilometers vraagt de app de minuten',()=>{
 assert.equal(ontbreekt({min:'20',km:''},true),null);assert.equal(ontbreekt({min:'20',km:'4'},true),null);
 assert.equal(ontbreekt({min:'',km:'4'},true),'min');assert.equal(ontbreekt({min:'',km:''},true),null);
});

test('een onvolledige set wordt gevraagd, in de volgorde van het scherm, en verdwijnt nooit stil',()=>{
 const staat=leesTrainingStaat(JSON.stringify({sets:{'0_ex_1':[set('15',''),set('12','0'),set()],'1_ex_2':[set('8','85'),set('','85'),set()],'2_ex_c':[{min:'20',km:''}]}}));
 const open=onvolledigeSets(oefeningenInTraining(workout,staat,opzoek));
 assert.deepEqual(open.map(o=>[o.oefening.name_nl,o.nummer,o.veld]),[['Push-up',1,'kg'],['Back Squat',2,'reps']]);
 // Het vangnet: zonder antwoord gaat de training niet naar het logboek. Vroeger viel de set zonder een woord weg.
 assert.throws(()=>rij(staat),/^Error: Push-up, set 1: /);
 // De klant vult in, of laat de set weg.
 open[0].set.kg='0';Object.assign(open[1].set,set());
 assert.deepEqual(onvolledigeSets(oefeningenInTraining(workout,staat,opzoek)),[]);
 assert.deepEqual(rij(staat).data.sets.map(s=>[s.exercise_name,s.set_num,s.reps??null,s.weight_kg??null,s.duration_min??null]),[['Push-up',1,15,0,null],['Push-up',2,12,0,null],['Back Squat',1,8,85,null],['Lopen',1,null,null,20]]);
 // Een set waar niets in staat, telt niet en vraagt niets.
 assert.deepEqual(onvolledigeSets(oefeningenInTraining(workout,leesTrainingStaat(JSON.stringify({sets:{'0_ex_1':[set(),set(),set()]}})),opzoek)),[]);
 assert.deepEqual(onvolledigeSets(null),[]);
});

test('een doel als "8-10" overnemen vult 8 in',()=>{
 assert.equal(eersteGetal('8-10'),'8');assert.equal(eersteGetal('8–12'),'8');assert.equal(eersteGetal(10),'10');assert.equal(eersteGetal('82,5'),'82.5');
 assert.equal(eersteGetal('AMRAP'),'');assert.equal(eersteGetal(null),'');assert.equal(eersteGetal('3 x 12'),'3');
 assert.equal(validateWorkoutSet({reps:eersteGetal('8-10'),kg:'60'}).reps,8,'en wordt dus aanvaard bij het afronden');
 assert.throws(()=>validateWorkoutSet({reps:'8-10',kg:'60'}));
});

test('"Zelfde invullen" vult enkel lege vakken, set per set, en laat "Hoe zwaar" leeg',()=>{
 const vorige=[{reps:8,weight_kg:87.5,rpe:9},{reps:7,weight_kg:87.5,rpe:9.5}],sets=[set(),set('6',''),set()];
 assert.equal(zelfdeInvullen(sets,vorige),5);
 assert.deepEqual(sets,[set('8','87.5'),set('6','87.5'),set('7','87.5')],'minder sets toen: de laatste herhaalt zich; wat er stond, blijft staan');
 assert.equal(zelfdeInvullen(sets,vorige),0,'een tweede tik verandert niets');
 const cardio=[{min:'',km:'',rpe:''}];assert.equal(zelfdeInvullen(cardio,[{duration_min:25,distance_km:null,rpe:6}],true),1);assert.deepEqual(cardio,[{min:'25',km:'',rpe:''}]);
 assert.equal(zelfdeInvullen([set()],[]),0);assert.equal(zelfdeInvullen([set()],null),0);
 // Een oude set op lichaamsgewicht: 0 kg is een echt cijfer. Zonder gewicht in het logboek blijft het vak leeg.
 assert.deepEqual(vakkenVan({reps:12,weight_kg:0}),{reps:'12',kg:'0'});assert.deepEqual(vakkenVan({reps:12,weight_kg:null}),{reps:'12',kg:''});
});

test('het doel staat in één gewone zin',()=>{
 const zin=(sets,reps_target,weight_target_kg=null)=>doelZin({sets,reps_target,weight_target_kg});
 assert.equal(zin(3,'6-8',85),'3 sets van 6 tot 8, met 85 kg');
 assert.equal(zin(3,'6–8','82,5'),'3 sets van 6 tot 8, met 82,5 kg');
 assert.equal(zin(3,'10'),'3 sets van 10');assert.equal(zin(3,10),'3 sets van 10');
 assert.equal(zin(1,'10'),'1 set van 10');assert.equal(zin(1,'AMRAP'),'1 set, AMRAP');
 assert.equal(zin(3,'30 sec'),'3 sets van 30 seconden');assert.equal(zin(3,'30s'),'3 sets van 30 seconden');assert.equal(zin(2,'30-45 seconden'),'2 sets van 30 tot 45 seconden');
 assert.equal(zin(3,'10 per kant'),'3 sets, 10 per kant');assert.equal(zin(3,'AMRAP',20),'3 sets, AMRAP, met 20 kg');
 assert.equal(zin(3,''),'3 sets');assert.equal(zin(3,null,40),'3 sets, met 40 kg');assert.equal(zin(3,'8',0),'3 sets van 8','een doel van 0 kg is geen doel');
 assert.equal(zin('4','8 tot 10'),'4 sets van 8 tot 10');assert.equal(zin(undefined,'8'),'1 set van 8');
 // Cardio houdt zijn eigen vorm, zonder kilo's.
 assert.equal(doelZin({sets:1,reps_target:'20',weight_target_kg:10},{cardio:true}),'20 min');assert.equal(doelZin({sets:4,reps_target:'5'},{cardio:true}),'4 × 5 min');assert.equal(doelZin({sets:1},{cardio:true}),'');
});

test('de spieren onder de naam van een oefening, de belangrijkste eerst; zonder spieren haar groep',async()=>{
 assert.equal(spierenZin({spiergroep:'benen',spieren:['quadriceps'],hulpspieren:['billen','buik']}),'Quadriceps, billen, buik');
 assert.equal(spierenZin({spieren:['schuine-buik'],hulpspieren:[]}),'Schuine buikspieren');
 assert.equal(spierenZin({spiergroep:'mobiliteit',spieren:[],hulpspieren:[]}),'Mobiliteit');assert.equal(spierenZin({spiergroep:'rug'}),'Rug');
 // Een oefening van buiten de lijst, en een onbekende spier: er staat niets in plaats van iets fout.
 assert.equal(spierenZin({spiergroep:'overig'}),'');assert.equal(spierenZin({spieren:['staart']}),'');assert.equal(spierenZin(null),'');
 await gebruikTaal('en');
 try{assert.equal(spierenZin({spieren:['borst'],hulpspieren:['schouders']}),'Chest, shoulders');assert.equal(spierenZin({spiergroep:'benen'}),'Legs');}finally{await gebruikTaal('nl');}
});

// Dezelfde regel en dezelfde voorbeelden als `kortTip` in de iPhone-app (TrainingRegels.swift).
test('een lange tip van de coach staat er in het kort: de eerste twee zinnen',()=>{
 const lang='Knieën over je tenen, borst omhoog. Zak tot je heup onder je knie komt. Adem in voor je zakt en uit als je boven bent. Rust twee minuten.';
 assert.equal(kortTip(lang),'Knieën over je tenen, borst omhoog. Zak tot je heup onder je knie komt.');
 // Tachtig tekens of minder: de hele tip staat er gewoon.
 assert.equal(kortTip('Borst omhoog. Rug recht. Voeten plat.'),null);assert.equal(kortTip(`${'a'.repeat(38)}. ${'B'.repeat(38)}. C`.slice(0,80)),null);
 // Eén zin, of twee zonder derde: er valt niets te verbergen.
 assert.equal(kortTip('Blijf de hele beweging traag en houd je buik aangespannen, ook als het zwaar wordt op het einde'),null);
 assert.equal(kortTip('Blijf de hele beweging traag en houd je buik aangespannen. Stop als je rug begint te trekken of als het pijn doet.'),null);
 // Een punt in een getal, een afkorting of voor een kleine letter eindigt geen zin.
 assert.equal(kortTip('Begin met 12,5 kg of bv. 10 kg. Ga pas hoger als je alle sets haalt. Noteer hoe zwaar het was, dan weet ik genoeg.'),'Begin met 12,5 kg of bv. 10 kg. Ga pas hoger als je alle sets haalt.');
 // Een nieuwe regel is ook een einde, en die komt zelf niet mee. Uitroep en vraag ook, en een hoofdletter met accent.
 assert.equal(kortTip('Rustig zakken\nBoven even aanspannen\nDrie seconden naar beneden en dan pas weer omhoog, zonder te zwaaien'),'Rustig zakken\nBoven even aanspannen');
 assert.equal(kortTip('Voel je het in je rug? Stop dan meteen! Één keer minder is beter dan een week niet kunnen trainen door de pijn.'),'Voel je het in je rug? Stop dan meteen!');
 assert.equal(kortTip(`  ${lang}\r\n`),kortTip(lang));assert.equal(kortTip(null),null);assert.equal(kortTip(''),null);
});

test('de vraag bij het afronden: wat er ontbreekt, over welke oefening het gaat, en enkel bij lichaamsgewicht de uitleg over 0',()=>{
 assert.deepEqual(vraagTekst({set:set('15'),nummer:1,veld:'kg',naam:'Push-up',lichaamsgewicht:true}),{titel:'Set 1 heeft nog geen gewicht',regel:'Push-up, 15 herhalingen.',hulp:'Enkel je eigen gewicht? Vul 0 in.'});
 assert.deepEqual(vraagTekst({set:set('1'),nummer:3,veld:'kg',naam:'Deadlift'}),{titel:'Set 3 heeft nog geen gewicht',regel:'Deadlift, 1 herhaling.',hulp:''});
 assert.deepEqual(vraagTekst({set:set('','82.5'),nummer:2,veld:'reps',naam:'Back Squat',lichaamsgewicht:true}),{titel:'Set 2 heeft nog geen herhalingen',regel:'Back Squat, 82,5 kg.',hulp:''});
 assert.deepEqual(vraagTekst({set:{min:'',km:'4.2'},nummer:1,veld:'min',naam:'Lopen'}),{titel:'Set 1 heeft nog geen minuten',regel:'Lopen, 4,2 km.',hulp:''});
 assert.equal(vraagTekst({set:set('acht'),nummer:1,veld:'kg',naam:'Push-up'}).regel,'Push-up, acht herhalingen.','wat geen getal is, blijft staan zoals het getypt is');
});

test('een set die meetelt, is een set waar niets ontbreekt',()=>{
 for(const [s,cardio] of [[set('8','0')],[set('8','')],[set('','5')],[set()],[{min:'5',km:''},true],[{min:'',km:'3'},true]])assert.equal(setIngevuld(s,cardio)&&ontbreekt(s,cardio)!==null,false);
});

test('het voorbeeld in een leeg vak: vorige keer, anders het doel; het wordt nooit vanzelf ingevuld',()=>{
 const slot={reps_target:'8-10',weight_target_kg:60},vorige=[{reps:8,weight_kg:87.5},{reps:7,weight_kg:87.5}];
 assert.deepEqual([0,1,2].map(i=>voorbeeldVoor(i,{slot,vorige})),[{reps:'8',kg:'87.5'},{reps:'7',kg:'87.5'},{reps:'7',kg:'87.5'}]);
 assert.deepEqual(voorbeeldVoor(0,{slot}),{reps:'8',kg:'60'},'nog geen vorige keer: het doel');
 assert.deepEqual(voorbeeldVoor(0,{slot:{reps_target:'AMRAP',weight_target_kg:0}}),{reps:'',kg:''},'een doel van 0 kg is geen voorbeeld');
 assert.deepEqual(voorbeeldVoor(0,{slot,vorige:[{reps:12,weight_kg:0}]}),{reps:'12',kg:'0'},'vorige keer op eigen gewicht is wel een voorbeeld');
 assert.deepEqual(voorbeeldVoor(0),{reps:'',kg:''});
 // Cardio: de minuten van vorige keer, anders die uit het doel; geen kilo's.
 assert.deepEqual(voorbeeldVoor(0,{slot:{reps_target:'20 min'},cardio:true}),{min:'20',km:''});
 assert.deepEqual(voorbeeldVoor(0,{slot:{reps_target:'20 min'},vorige:[{duration_min:25,distance_km:4.2}],cardio:true}),{min:'25',km:'4.2'});
 assert.deepEqual(voorbeeldVoor(0,{slot:{reps_target:'5 km'},cardio:true}),{min:'',km:''});
});

test('de sets van een vorige keer in één regel: gelijke sets één keer, hetzelfde gewicht niet herhaald',()=>{
 const keer=(...sets)=>setsInRegel(sets.map(([reps,weight_kg])=>({reps,weight_kg})));
 assert.equal(keer([7,87.5],[7,87.5],[7,87.5]),'87,5 kg × 7');
 assert.equal(keer([7,87.5],[7,87.5],[6,87.5],[6,85]),'87,5 kg × 7, 7, 6 / 85 kg × 6');
 assert.equal(keer([15,0],[12,0]),'15 herhalingen / 12 herhalingen');
 assert.equal(setsInRegel([{duration_min:25,distance_km:4.2}]),'25 min · 4,2 km');
 assert.equal(setsInRegel(null),'');
 assert.equal(zwaarteInRegel([{rpe:8},{rpe:8}]),'Hoe zwaar: 8');assert.equal(zwaarteInRegel([{rpe:8},{rpe:8.5},{}]),'Hoe zwaar: 8, 8,5');
 assert.equal(zwaarteInRegel([{rpe:null},{}]),'');assert.equal(zwaarteInRegel(undefined),'');
});

test('hoe ver een oefening staat, en waar de klant verdergaat',()=>{
 const rijen=sets=>oefeningenInTraining(workout,leesTrainingStaat(JSON.stringify({sets})),opzoek);
 const leeg=rijen({});
 assert.deepEqual(leeg.map(r=>[setsGedaan(r),setsTotaal(r),isBegonnen(r),isKlaar(r)]),[[0,3,false,false],[0,3,false,false],[0,1,false,false]]);
 assert.equal(verderMet(leeg).oefening.name_nl,'Push-up','nog niets gedaan: de eerste');assert.equal(setsBegonnen(leeg),0);
 // Een set waar iets ontbreekt, is begonnen maar niet gedaan. Een set erbij telt mee in het totaal.
 const bezig=rijen({'0_ex_1':[set('15',''),set('12','0'),set(),set()]});
 assert.deepEqual([setsGedaan(bezig[0]),setsTotaal(bezig[0]),setsBegonnen(bezig)],[1,4,2]);
 assert.equal(verderMet(bezig).oefening.name_nl,'Push-up','die is nog niet af');
 // De klant begon met de tweede: verder met die, dan met wat erna komt, en dan pas wat hij oversloeg.
 const af=[set('8','85'),set('8','85'),set('6','85')];
 assert.equal(verderMet(rijen({'1_ex_2':af.slice(0,1)})).oefening.name_nl,'Back Squat');
 assert.equal(verderMet(rijen({'1_ex_2':af})).oefening.name_nl,'Lopen');
 assert.equal(verderMet(rijen({'1_ex_2':af,'2_ex_c':[{min:'20',km:''}]})).oefening.name_nl,'Push-up');
 assert.equal(verderMet(rijen({'0_ex_1':af,'1_ex_2':af,'2_ex_c':[{min:'20',km:''}]})),null,'alles af');
 assert.equal(verderMet([]),null);assert.equal(verderMet(null),null);assert.equal(setsBegonnen(undefined),0);
});

test('na een wissel tussen kracht en cardio telt de knop om af te ronden enkel de sets die meegaan in het logboek',()=>{
 const staat=leesTrainingStaat(JSON.stringify({swaps:{1:{exercise:{id:'ex_9',name_nl:'Roeien',cardio:true},original_id:'ex_2',original_name:'Back Squat'}},
  // Roeien in de plaats van de squat: er staan nog kilo's. Bij de push-up staan nog minuten van een wissel die de klant terugzette.
  sets:{'1_ex_9':[set('8','60'),{...set('8','60'),min:'20'}],'0_ex_1':[{min:'20'},set('12','0')]}}));
 assert.equal(setsBegonnen(oefeningenInTraining(workout,staat,opzoek)),2);assert.equal(rij(staat).data.sets.length,2);
 staat.sets['1_ex_9'].push({km:'4'});staat.sets['0_ex_1'].push(set('12',''));   // hier vraagt de app eerst wat er ontbreekt
 assert.equal(setsBegonnen(oefeningenInTraining(workout,staat,opzoek)),4);
});

test('een komma op het scherm, een punt op het toestel',()=>{
 assert.equal(naarVak('82.5'),'82,5');assert.equal(naarVak(7),'7');assert.equal(naarVak(null),'');
 assert.equal(uitVak('82,5'),'82.5');assert.equal(uitVak(' 82.5 '),'82.5');assert.equal(uitVak('82,'),'82','nog aan het typen');assert.equal(uitVak(''),'');
 for(const getypt of ['82,5','0','100'])assert.equal(naarVak(uitVak(getypt)),getypt);
});

test('in het Engels dezelfde regels',async()=>{
 await gebruikTaal('en');
 try{
  assert.equal(doelZin({sets:3,reps_target:'6-8',weight_target_kg:82.5}),'3 sets of 6 to 8, at 82.5 kg');
  assert.equal(doelZin({sets:1,reps_target:'30 sec'}),'1 set of 30 seconds');
  assert.equal(vraagTekst({set:set('15'),nummer:1,veld:'kg',naam:'Push-up',lichaamsgewicht:true}).titel,'Set 1 has no weight yet');
  assert.equal(naarVak('82.5'),'82.5');assert.equal(uitVak('82,5'),'82.5');assert.equal(setsInRegel([{reps:7,weight_kg:87.5},{reps:6,weight_kg:87.5}]),'87.5 kg × 7, 6');
 }finally{await gebruikTaal('nl');}
});

test('breekt een zin af op een smal scherm, dan blijven getal, eenheid en het woord ervoor bij elkaar',()=>{
 const vast=zin=>bijeen(zin).replaceAll('\u00a0','_');
 assert.equal(vast('3 sets van 8 tot 10, met 60 kg'),'3 sets van 8 tot 10, met_60_kg');
 assert.equal(vast('Zwaarste set: 62,5 kg × 8. Je vorige record was 1.100 kg.'),'Zwaarste set:_62,5_kg × 8. Je vorige record was_1.100_kg.');
 assert.equal(vast('87,5 kg'),'87,5_kg');assert.equal(vast('Lopen, 4,2 km.'),'Lopen,_4,2_km.');
 for(const zin of ['3 sets van 30 seconden','2 sets, AMRAP','Set 2 heeft nog geen gewicht',''])assert.equal(bijeen(zin),zin);
 assert.equal(bijeen(null),'');
});
