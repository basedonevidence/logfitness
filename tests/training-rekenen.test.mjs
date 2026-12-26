import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import * as regels from '../assets/services/training-rekenen.js';
import {setVolume,volumeVan,workoutVolume,totaalVolume,oefeningenVanTraining,recordsVanTraining,trainingOverzicht,trainingStand,sessiesPerOefening,nieuweRecords,oefenOverzicht,geschatte1RM} from '../assets/services/training-rekenen.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import * as recordsModel from '../assets/features/client/records-model.js';
import * as volumeModel from '../assets/features/client/volume-model.js';
import {recordsVanWorkout,oefeningenVanWorkout} from '../assets/features/client/workout-klaar.js';
import {sessionShape,setVolume as paneelSetVolume} from '../assets/features/client/data-panel-model.js';
import {maandCijfers} from '../assets/features/client/deelkaart-model.js';
import {estimateOneRepMax} from '../assets/features/coach/client-progress-model.js';

// De rekenregels van training (11/12/2026, API-laag fase 2): één bestand, waarmee de web-app en de server rekenen.
const set=(naam,kg,reps,extra={})=>({exercise_id:naam.toLowerCase(),exercise_name:naam,reps,weight_kg:kg,...extra});
const training=(id,datum,sets,naam='Onderlichaam')=>({id,log_date:datum,data:{datum,workout_name:naam,sets}});
const historiek=[
 training(1,'2026-11-20',[set('Squat',100,8),set('Squat',100,8),set('Dips',0,10)]),
 training(2,'2026-11-27',[set('Squat',105,6),set('Squat','102,5',8),set('Dips',null,12)]),
 training(3,'2026-12-04',[set('Squat',110,5),set('Squat',100,10),set('Dips',0,11),{exercise_id:'lopen',exercise_name:'Lopen',duration_min:25,distance_km:4.2}]),
 training(4,'2026-12-10',[set('Squat',110,6),set('Squat',105,8),set('Squat',105,8),set('Dips',0,14),set('Curl',12,10)]),
];
const vandaag='2026-12-10';

test('volume: gewicht maal herhalingen; zonder gewicht, zonder herhalingen of cardio telt niet',()=>{
 assert.equal(setVolume(set('Squat',100,8)),800);
 assert.equal(setVolume(set('Squat','102,5','8')),820);
 assert.equal(setVolume({kg:'100',reps:'6'}),600);
 assert.equal(setVolume({reps_done:5,weight_kg:20}),100);
 for(const niets of [set('Dips',0,10),set('Dips',null,12),set('Squat',100,0),set('Squat',-5,5),{duration_min:25},null,{}])assert.equal(setVolume(niets),0);
 assert.equal(volumeVan(historiek[2].data.sets),550+1000);
 assert.equal(workoutVolume(historiek[3]),660+840+840+120);
 assert.equal(totaalVolume(historiek),1600+(630+820)+1550+2460);
 assert.equal(volumeVan(null),0);assert.equal(totaalVolume(null),0);
 // Afronden gebeurt per training, op hele kg.
 assert.equal(volumeVan([set('Curl',12.5,3),set('Curl',7.25,1)]),45);
});
test('één training: sets, oefeningen, volume en de records die ze opleverde',()=>{
 const overzicht=trainingOverzicht(historiek[3],historiek);
 assert.deepEqual({...overzicht,records:null},{datum:'2026-12-10',naam:'Onderlichaam',sets:5,oefeningen:3,volume:2460,records:null});
 assert.deepEqual(overzicht.records,[
  {sleutel:'squat',naam:'Squat',regels:[{soort:'gewicht',waarde:110,kg:110,reps:6,vorige:110,vorige_reps:5},{soort:'volume',waarde:2340,vorige:1600}]},
  {sleutel:'dips',naam:'Dips',regels:[{soort:'reps',waarde:14,vorige:12}]},
 ]);
 // De eerste keer zet de lat: Curl is geen record. Zonder eerdere trainingen is niets een record.
 assert.deepEqual(recordsVanTraining([],historiek[3]),[]);
 // De training zelf mag in de lijst van eerdere zitten (op id) of niet: hetzelfde antwoord.
 assert.deepEqual(recordsVanTraining(historiek.slice(0,3),historiek[3]),overzicht.records);
 // Wie een oude training nalogt, viert geen record dat intussen verbeterd is.
 assert.deepEqual(recordsVanTraining(historiek,historiek[1]),[]);
 assert.equal(oefeningenVanTraining(historiek[2]),3);
 assert.deepEqual(trainingOverzicht(null),{datum:'',naam:'',sets:0,oefeningen:0,volume:0,records:[]});
});
test('de stand: trainingen en volume van de laatste 30 dagen, records en elke oefening',()=>{
 const stand=trainingStand(historiek,vandaag);
 assert.equal(stand.vanaf,'2026-11-11');assert.equal(stand.dagen,30);
 assert.equal(stand.trainingen,4);assert.equal(stand.volume,totaalVolume(historiek));
 assert.deepEqual(stand.totaal,{trainingen:4,volume:totaalVolume(historiek)});
 assert.deepEqual(stand.records,nieuweRecords(sessiesPerOefening(historiek),vandaag));
 assert.deepEqual(stand.oefeningen,oefenOverzicht(historiek,vandaag));
 assert.deepEqual(stand.oefeningen.map(o=>[o.naam,o.aantal,o.verloop?.status??null]),[['Curl',1,null],['Dips',4,'sterker'],['Squat',4,'sterker']]);
 assert.equal(stand.oefeningen.find(o=>o.naam==='Squat').ooit.e1rm.waarde,geschatte1RM(100,10));
 // Een korter venster telt minder trainingen, maar de records meten nog altijd tegen alles.
 const week=trainingStand(historiek,vandaag,{dagen:7});
 assert.equal(week.trainingen,2);assert.equal(week.volume,1550+2460);assert.equal(week.totaal.trainingen,4);
 // Een training in de toekomst telt niet mee in het venster.
 assert.equal(trainingStand([...historiek,training(9,'2026-12-20',[set('Squat',200,1)])],vandaag).trainingen,4);
 const leeg=trainingStand(null,vandaag);
 assert.deepEqual([leeg.trainingen,leeg.volume,leeg.records,leeg.oefeningen],[0,0,[],[]]);
});
test('de andere plaatsen in de app geven hetzelfde als de regels',()=>{
 // De oude modellen geven de regels door: dezelfde functies, geen kopie.
 for(const naam of ['geschatte1RM','oefenSleutel','sessiesPerOefening','soortenVan','besteVan','recordVerloop','nieuweRecords','VERLOOP','verloopVan','oefenOverzicht'])assert.equal(recordsModel[naam],regels[naam],naam);
 for(const naam of ['volumeVan','workoutVolume','totaalVolume'])assert.equal(volumeModel[naam],regels[naam],naam);
 assert.equal(paneelSetVolume,setVolume);assert.equal(oefeningenVanWorkout,oefeningenVanTraining);
 // Het blad na een workout: dezelfde records, met tekst erbij.
 const blad=recordsVanWorkout(historiek,historiek[3]),kaal=recordsVanTraining(historiek,historiek[3]);
 assert.deepEqual(blad.map(o=>[o.sleutel,o.regels.map(r=>r.soort)]),kaal.map(o=>[o.sleutel,o.regels.map(r=>r.soort)]));
 assert.deepEqual(blad[0].regels,[{soort:'gewicht',tekst:'Zwaarste set: 110 kg × 6. Je vorige record was 110 kg × 5.'},{soort:'volume',tekst:'Meeste volume: 2.340 kg. Je vorige record was 1.600 kg.'}]);
 assert.deepEqual(blad[1].regels,[{soort:'reps',tekst:'Meeste herhalingen: 14. Je vorige record was 12.'}]);
 // Het datapaneel en de deelkaart tellen hetzelfde volume.
 for(const rij of historiek){
  const vorm=sessionShape(rij);
  assert.equal(vorm.volume,workoutVolume(rij));
  assert.equal(vorm.exercises.reduce((som,o)=>som+o.volume,0),workoutVolume(rij));
 }
 assert.equal(maandCijfers(historiek,vandaag).volume,totaalVolume(historiek));
 // De schatting van de 1RM is dezelfde als op het coachscherm.
 for(const [kg,reps] of [[100,1],[100,5],[82.5,10],[100,11],[0,5]])assert.equal(geschatte1RM(kg,reps),estimateOneRepMax(kg,reps));
});

// --- de serveracties training-stand en training ------------------------------------------------------
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333';
function nepDatabank({rijen=historiek,fout=null}={}){
 const aanroepen=[];
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:ik}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const aanroep={naam,stappen:[]};aanroepen.push(aanroep);
   // Zoals de databank: oplopend op id, na de gevraagde id, hoogstens `limit` rijen.
   const antwoord=()=>{
    if(fout)return {data:null,error:fout};
    const na=aanroep.stappen.find(s=>s[0]==='gt')?.[2]??0,max=aanroep.stappen.find(s=>s[0]==='limit')?.[1]??Infinity;
    return {data:[...rijen].sort((a,b)=>a.id-b.id).filter(r=>r.id>na).slice(0,max),error:null};
   };
   const q={then(ok,nok){return Promise.resolve(antwoord()).then(ok,nok);}};
   for(const m of ['select','eq','gt','order','limit'])q[m]=(...args)=>{aanroep.stappen.push([m,...args]);return q;};
   return q;
  },
 };
 return {aanroepen,userClientForToken:()=>client};
}
function vraag(handler,pad,{token='goed',methode='GET'}={}){
 const req=Readable.from([]);
 Object.assign(req,{method:methode,url:pad,headers:token?{authorization:`Bearer ${token}`}:{}});
 return new Promise(klaar=>{const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(status){this.status=status;},end(inhoud){klaar({status:this.status,body:JSON.parse(inhoud),kop:this.kop});}};handler(req,res);});
}
const maak=db=>createLogHandler({userClientForToken:db.userClientForToken,now:()=>Date.parse('2026-12-10T12:00:00Z')});
const kaal=waarde=>JSON.parse(JSON.stringify(waarde));

test('server: training-stand geeft de stand uitgerekend terug, gelijk aan wat de web-app zelf rekent',async()=>{
 const db=nepDatabank(),antwoord=await vraag(maak(db),'/api/v2/log/training-stand');
 assert.equal(antwoord.status,200);
 const {user_id,...gerekend}=antwoord.body.data;
 assert.equal(user_id,ik);
 assert.deepEqual(gerekend,kaal(trainingStand(historiek,vandaag)));
 assert.equal(db.aanroepen[0].naam,'workout_logs');
 assert.deepEqual(db.aanroepen[0].stappen.filter(s=>s[0]==='eq'),[['eq','user_id',ik]]);
 // De app mag haar eigen kalenderdag meegeven.
 const gisteren=await vraag(maak(nepDatabank()),'/api/v2/log/training-stand?vandaag=2026-12-09');
 assert.deepEqual(gisteren.body.data.vandaag,'2026-12-09');assert.equal(gisteren.body.data.trainingen,3);
});
test('server: training-stand leest de hele historiek, ook als ze meer dan één bladzijde is',async()=>{
 const veel=Array.from({length:2300},(_,i)=>training(i+1,'2026-12-01',[set('Squat',50,5)]));
 const db=nepDatabank({rijen:veel}),antwoord=await vraag(maak(db),'/api/v2/log/training-stand');
 assert.equal(antwoord.body.data.totaal.trainingen,2300);assert.equal(antwoord.body.data.totaal.volume,2300*250);
 assert.equal(db.aanroepen.length,3);
 assert.deepEqual(db.aanroepen.map(a=>a.stappen.find(s=>s[0]==='gt')[2]),[0,1000,2000]);
});
test('server: training geeft één training in cijfers, met haar records tegen al de rest',async()=>{
 const db=nepDatabank(),antwoord=await vraag(maak(db),'/api/v2/log/training?id=4');
 assert.equal(antwoord.status,200);
 const {id,user_id,rij,...gerekend}=antwoord.body.data;
 assert.equal(id,4);assert.equal(user_id,ik);assert.deepEqual(rij,kaal(historiek[3]));
 assert.deepEqual(gerekend,kaal(trainingOverzicht(historiek[3],historiek)));
 assert.equal(gerekend.records.length,2);
 const weg=await vraag(maak(nepDatabank()),'/api/v2/log/training?id=99');
 assert.equal(weg.status,404);assert.equal(weg.body.error.code,'NOT_FOUND');
});
test('server: voor een klant vraagt de server de rijen van die klant; de databank beslist wat leesbaar is',async()=>{
 const db=nepDatabank({rijen:[]}),antwoord=await vraag(maak(db),`/api/v2/log/training-stand?user_id=${klant}`);
 assert.equal(antwoord.status,200);assert.equal(antwoord.body.data.user_id,klant);
 assert.deepEqual([antwoord.body.data.trainingen,antwoord.body.data.volume,antwoord.body.data.records,antwoord.body.data.oefeningen],[0,0,[],[]]);
 assert.deepEqual(db.aanroepen[0].stappen.find(s=>s[0]==='eq'),['eq','user_id',klant]);
 // Een training die de databank niet laat lezen, bestaat voor de vrager niet.
 assert.equal((await vraag(maak(nepDatabank({rijen:[]})),`/api/v2/log/training?id=4&user_id=${klant}`)).status,404);
});
test('server: weigert zonder aanmelding, met een foute datum, klant of id, en met POST',async()=>{
 const db=nepDatabank(),handler=maak(db);
 for(const pad of ['/api/v2/log/training-stand','/api/v2/log/training?id=4']){
  assert.equal((await vraag(handler,pad,{token:null})).status,401);
  assert.equal((await vraag(handler,pad,{token:'fout'})).status,401);
  const post=await vraag(handler,pad,{methode:'POST'});
  assert.equal(post.status,405);assert.equal(post.kop.Allow,'GET');
 }
 const datum=await vraag(handler,'/api/v2/log/training-stand?vandaag=gisteren');
 assert.equal(datum.status,400);assert.equal(datum.body.error.veld,'vandaag');
 assert.equal((await vraag(handler,'/api/v2/log/training-stand?user_id=iemand')).status,400);
 for(const id of ['','0','-1','abc','1.5','4;drop'])assert.equal((await vraag(handler,`/api/v2/log/training?id=${encodeURIComponent(id)}`)).status,400,id);
 assert.equal((await vraag(handler,'/api/v2/log/training?id=4&user_id=iemand')).status,400);
 assert.equal(db.aanroepen.length,0);
});
test('server: een fout van de databank geeft een leesfout, geen halve stand',async()=>{
 const db=nepDatabank({fout:{code:'XX000',message:'stuk'}});
 for(const pad of ['/api/v2/log/training-stand','/api/v2/log/training?id=4']){
  const antwoord=await vraag(maak(db),pad);
  assert.equal(antwoord.status,502);assert.equal(antwoord.body.error.message,'Gegevens ophalen is mislukt. Probeer opnieuw.');
 }
});
