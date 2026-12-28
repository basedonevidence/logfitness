import test from 'node:test';
import assert from 'node:assert/strict';
import {openTraining,conceptenVan,telSets,isOpen,trainingAdres,dagVoorTraining} from '../assets/features/client/open-training-model.js';
import {trainingSleutel,raakAan,leesTrainingStaat,ONBEKEND} from '../assets/features/client/training-staat.js';

// Nr. 4 van de werklijst (22/12/2026): een begonnen training is met één tik weer open. Ids met streepjes, zoals ze in
// de databank staan, zodat de sleutel op het toestel niet op een streepje geknipt mag worden.
const NU=Date.parse('2026-12-22T18:30:00+01:00'),UUR=3600000,KLANT='3f1c2a44-1111-4222-8333-444455556666';
const workout={workout_id:'w-a',workout_name:'Full Body A',exercises:[{exercise_id:'ex_001',sets:3},{exercise_id:'ex_002',sets:3},{exercise_id:'ex_003',sets:3},{exercise_id:'ex_004',sets:3},{exercise_id:'ex_005',sets:3},{exercise_id:'ex_006',sets:3}]};
const programmas=[{id:7,data:{program_id:'p-1-2026',status:'actief',workouts:[workout,{workout_id:'w-b',workout_name:'Full Body B',exercises:[{exercise_id:'ex_001',sets:2}]}]}}];
const set=(reps,kg)=>({reps,kg,rpe:'',done:false}),leeg=()=>set('','');
const staat=(sets,extra={})=>({sets,swaps:{},notes:{},extra:[],sessionId:'s',gewijzigd:NU-UUR,...extra});
const concept=(s,{plaats='p-1-2026-w-a',datum='2026-12-22'}={})=>({plaats,datum,staat:s});

test('een begonnen training geeft haar naam, de stand en het adres',()=>{
 const c=concept(staat({'0_ex_001':[set('8','87.5'),leeg(),leeg()]}));
 assert.deepEqual(openTraining({concepten:[c],programmas,nu:NU}),{naam:'Full Body A',gedaan:1,totaal:18,href:'/app/workout.html?program=p-1-2026&workout=w-a'});
 assert.deepEqual(openTraining({concepten:[c],programmas,nu:new Date(NU)}),openTraining({concepten:[c],programmas,nu:NU}),'nu mag een datum zijn');
 assert.equal(openTraining({concepten:[c],programmas:programmas.map(p=>p.data),nu:NU}).naam,'Full Body A','ook met de schema\'s zelf');
});

test('één ingevuld vak is genoeg om bezig te zijn, een lege of enkel geopende training is dat niet',()=>{
 assert.deepEqual(openTraining({concepten:[concept(staat({'0_ex_001':[set('8',''),leeg()]}))],programmas,nu:NU}),{naam:'Full Body A',gedaan:0,totaal:18,href:'/app/workout.html?program=p-1-2026&workout=w-a'});
 assert.equal(openTraining({concepten:[concept(staat({'0_ex_001':[leeg(),leeg(),leeg()]}))],programmas,nu:NU}),null);
 assert.equal(openTraining({concepten:[concept(staat({'0_ex_001':[{...leeg(),rpe:'8'}]}))],programmas,nu:NU}),null,'enkel "Hoe zwaar" is nog geen set');
 assert.equal(openTraining({concepten:[concept(staat({}))],programmas,nu:NU}),null);
 assert.equal(openTraining({concepten:[],programmas,nu:NU}),null);assert.equal(openTraining({programmas,nu:NU}),null);assert.equal(openTraining(),null);
});

test('na 24 uur, of zodra ze bewaard is, is de training niet meer bezig',()=>{
 const sets={'0_ex_001':[set('8','80')]},open=extra=>openTraining({concepten:[concept(staat(sets,extra))],programmas,nu:NU});
 assert.ok(open({gewijzigd:NU-23.9*UUR}));assert.equal(open({gewijzigd:NU-24*UUR}),null);
 assert.equal(open({completedId:41}),null,'bewaard');
 assert.equal(open({afgerond:NU-UUR/2}),null,'zonder verbinding afgerond: wacht in de wachtrij');
 assert.ok(open({afgerond:NU-2*UUR}),'daarna nog iets gewijzigd: weer bezig');
});

test('is niet zeker of een bijwerking aankwam, dan is de training weer bezig, ook de volgende ochtend',()=>{
 const onzeker=extra=>[concept(staat({'0_ex_001':[set('8','80'),set('7','80')]},{completedId:41,opgeslagen:ONBEKEND,...extra}))],ochtend=Date.parse('2026-12-23T08:00:00+01:00');
 assert.equal(openTraining({concepten:onzeker(),programmas,nu:NU})?.gedaan,2);
 assert.equal(openTraining({concepten:onzeker({gewijzigd:NU}),programmas,nu:ochtend})?.href,'/app/workout.html?program=p-1-2026&workout=w-a&datum=2026-12-22');
 // Eerst zonder verbinding afgerond, en daarna raakte enkel die eerste poging op de server.
 assert.equal(openTraining({concepten:onzeker({afgerond:NU}),programmas,nu:NU})?.gedaan,2);
});

test('een concept van voor versie 1.1 heeft geen tijdstip: dan telt alleen dat van vandaag',()=>{
 const oud=datum=>openTraining({concepten:[concept({...staat({'0_ex_001':[set('8','80')]}),gewijzigd:undefined},{datum})],programmas,nu:NU});
 assert.equal(oud('2026-12-22').gedaan,1);assert.equal(oud('2026-12-21'),null);
});

test('na middernacht gaat de training van gisteravond verder, met haar eigen datum',()=>{
 const na=Date.parse('2026-12-23T00:20:00+01:00');
 assert.equal(openTraining({concepten:[concept(staat({'0_ex_001':[set('8','80')]},{gewijzigd:na-UUR}))],programmas,nu:na}).href,'/app/workout.html?program=p-1-2026&workout=w-a&datum=2026-12-22');
 assert.equal(trainingAdres('a b','c&d'),'/app/workout.html?program=a%20b&workout=c%26d');
});

test('de trainingspagina neemt de dag uit het adres alleen over als die training nog bezig is',()=>{
 const na=Date.parse('2026-12-23T00:20:00+01:00'),gisteren=(extra={})=>staat({'0_ex_001':[set('8','80')]},{gewijzigd:na-UUR,...extra});
 const dag=(gevraagd,toestand,nu=na)=>dagVoorTraining(gevraagd,{lees:()=>toestand,nu});
 assert.equal(dag('2026-12-22',gisteren()),'2026-12-22');
 assert.equal(dag('2026-12-22',gisteren({gewijzigd:na-25*UUR})),'2026-12-23','te lang geleden');
 assert.equal(dag('2026-12-22',staat({'0_ex_001':[leeg()]},{gewijzigd:na-UUR})),'2026-12-23','niets ingevuld');
 for(const vreemd of [null,'','gisteren','2026-12-24','2026-12-23'])assert.equal(dag(vreemd,gisteren()),'2026-12-23',String(vreemd));
});

test('staan er twee open, dan die waar de klant het laatst mee bezig was; een schema dat weg is, telt niet',()=>{
 const a=concept(staat({'0_ex_001':[set('8','80')]},{gewijzigd:NU-3*UUR})),b=concept(staat({'0_ex_001':[set('8','80')]},{gewijzigd:NU-UUR}),{plaats:'p-1-2026-w-b'});
 assert.equal(openTraining({concepten:[a,b],programmas,nu:NU}).naam,'Full Body B');
 assert.equal(openTraining({concepten:[concept(staat({'0_x':[set('8','80')]}),{plaats:'p-weg-w-a'}),a],programmas,nu:NU}).naam,'Full Body A');
 assert.equal(openTraining({concepten:[a],programmas:[],nu:NU}),null);
});

test('de stand telt een gewisselde oefening, extra sets, extra oefeningen en cardio mee',()=>{
 const s=staat({'0_ex_099':[set('8','80'),set('8','80'),set('8','80'),set('6','85')],'1_ex_002':[{min:'20',km:'4',rpe:''},leeg()],'x-u1_ex_050':[set('12','10'),leeg()],'0_ex_001':[set('1','1')]},
  {swaps:{0:{exercise:{id:'ex_099',name_nl:'Leg Press'},original_id:'ex_001',original_name:'Back Squat'}},extra:[{id:'u1',exercise:{id:'ex_050',name_nl:'Face Pull'}}]});
 // 0: 4 sets (één meer dan het schema), 1: 3 van het schema, 2 tot 5: telkens 3, extra: 2.
 assert.deepEqual(telSets(workout,s),{gedaan:4+1+1,totaal:4+3+3+3+3+3+2});
});

test('koos de klant zelf een andere oefening, dan telt de stand enkel de sets die daarbij horen',()=>{
 const roeien={id:'ex_060',name_nl:'Roeien',cardio:true},pull={id:'ex_050',name_nl:'Face Pull',cardio:false},kilos=set('8','80'),minuten={min:'20',km:''};
 const s=staat({'0_ex_060':[kilos,{...kilos,...minuten}],'1_ex_050':[minuten,kilos],'x-u1_ex_060':[minuten,kilos]},
  {swaps:{0:{exercise:roeien,original_id:'ex_001',original_name:'Back Squat'},1:{exercise:pull,original_id:'ex_002',original_name:'Lopen'}},extra:[{id:'u1',exercise:roeien}]});
 assert.equal(telSets(workout,s).gedaan,3);
});

test('de concepten van het toestel: alleen die van deze klant, ook met streepjes in de ids, en nooit die van de coach',()=>{
 const opslag={getItem(k){return Object.hasOwn(this,k)?this[k]:null;}};Object.defineProperty(opslag,'getItem',{enumerable:false});
 opslag[trainingSleutel(KLANT,'p-1-2026','w-a','2026-12-22')]=JSON.stringify(staat({'0_ex_001':[set('8','80')]}));
 opslag[trainingSleutel(`coach-${KLANT}`,'p-1-2026','w-a','2026-12-22')]=JSON.stringify(staat({'0_ex_001':[set('9','90')]}));
 opslag[trainingSleutel('andere-klant','p-1-2026','w-b','2026-12-22')]=JSON.stringify(staat({'0_ex_001':[set('9','90')]}));
 opslag[`mdk2-wo-${KLANT}-rommel`]='{';opslag['mdk2-pending-x']='{}';
 const gevonden=conceptenVan(opslag,KLANT);
 assert.deepEqual(gevonden.map(c=>[c.plaats,c.datum]),[['p-1-2026-w-a','2026-12-22']]);
 assert.equal(openTraining({concepten:gevonden,programmas,nu:NU}).gedaan,1);
 assert.deepEqual(conceptenVan(null,KLANT),[]);assert.deepEqual(conceptenVan(opslag,''),[]);
 // Geblokkeerde opslag (Safari zonder cookies) mag het beginscherm nooit breken.
 assert.deepEqual(conceptenVan(new Proxy({},{ownKeys(){throw new Error('geweigerd');}}),KLANT),[]);
});

test('raakAan zet het tijdstip; dat overleeft het bewaren op het toestel',()=>{
 const s=raakAan(leesTrainingStaat('{}'),NU);assert.equal(leesTrainingStaat(JSON.stringify(s)).gewijzigd,NU);
 assert.equal(isOpen({datum:'2026-12-22',staat:s},NU),false,'een tijdstip zonder ingevuld vak is niet genoeg');
});
