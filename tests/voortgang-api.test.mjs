import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {buildClientProgress,selectClientSeries,estimateOneRepMax} from '../assets/features/coach/client-progress-model.js';
import {geschatte1RM} from '../assets/services/training-rekenen.js';

// De voortgang van een klant via de server (11/12/2026, API-laag fase 2): de reeksen achter de grafieken van de
// coach, met hetzelfde model als het coachportaal.
const vandaag='2026-12-10';
const rij=(id,datum,data,extra={})=>({id,log_date:datum,data,updated_at:`${datum}T08:00:00Z`,...extra});
const set=(kg,reps,extra={})=>({exercise_id:'squat',exercise_name:'Squat',set_num:1,weight_kg:kg,reps,...extra});
const bronnen={
 daily_logs:[rij(1,'2026-11-30',{gewicht:'81,4',stappen:'8200',slaap:'7u30',energie:7}),rij(2,'2026-12-09',{gewicht:80.6,stappen:9100,stemming:8})],
 weekly_summaries:[{id:1,week:'2026-W49',data:{gewicht:81},updated_at:'2026-12-06T08:00:00Z'}],
 body_metrics:[rij(1,'2026-12-01',{weight:81.2,fat_pct:21.5}),rij(2,'2026-12-08',{weight:80.9,fat_pct:21})],
 workout_logs:[rij(1,'2026-11-20',{workout_name:'Benen',sets:[set(100,8),set(100,8,{set_num:2})]}),rij(2,'2026-12-04',{workout_name:'Benen',sets:[set(110,5),set(105,8,{set_num:2}),{exercise_id:'dips',exercise_name:'Dips',set_num:1,reps:12}]})],
 nutrition_logs:[rij(1,'2026-12-09',{maaltijd:'ontbijt',items:[{name:'Havermout',kcal:220,eiwit:8,kh:36,vet:4}]}),rij(2,'2026-12-09',{maaltijd:'diner',items:[{name:'Kip',kcal:330,eiwit:62,kh:0,vet:7}]})],
};
const alsModel=b=>({daily:b.daily_logs,weekly:b.weekly_summaries,metrics:b.body_metrics,workouts:b.workout_logs,nutrition:b.nutrition_logs});
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333';
function nepDatabank({tabellen=bronnen,fout=null}={}){
 const aanroepen=[];
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:ik}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const aanroep={naam,stappen:[]};aanroepen.push(aanroep);
   const antwoord=()=>{
    if(fout&&(fout.tabel===undefined||fout.tabel===naam))return {data:null,error:fout};
    const na=aanroep.stappen.find(s=>s[0]==='gt')?.[2]??0,max=aanroep.stappen.find(s=>s[0]==='limit')?.[1]??Infinity;
    return {data:[...(tabellen[naam]||[])].sort((a,b)=>a.id-b.id).filter(r=>r.id>na).slice(0,max),error:null};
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
const model=buildClientProgress(alsModel(bronnen),{},vandaag);

test('de geschatte 1RM is één regel: het coachmodel geeft wat de gedeelde regel geeft',()=>{
 for(const [kg,reps] of [[100,1],[100,5],['82,5','10'],[100,11],[0,5],[100,0],[1500,3],[1501,3],[100,2.5],[null,5],['',5]])assert.equal(estimateOneRepMax(kg,reps),geschatte1RM(kg,reps),`${kg} × ${reps}`);
 assert.equal(estimateOneRepMax(100,5),116.67);
 // Alleen een getal of tekst is invoer in het coachmodel.
 for(const kg of [true,[100],{}])assert.equal(estimateOneRepMax(kg,5),null);
});
test('server: voortgang geeft het model van het coachportaal terug, uit dezelfde vijf bronnen',async()=>{
 const db=nepDatabank(),antwoord=await vraag(maak(db),'/api/v2/log/voortgang');
 assert.equal(antwoord.status,200);
 const {user_id,...gerekend}=antwoord.body.data;
 assert.equal(user_id,ik);
 assert.deepEqual(gerekend,kaal(model));
 assert.deepEqual(db.aanroepen.map(a=>a.naam).sort(),['body_metrics','daily_logs','nutrition_logs','weekly_summaries','workout_logs']);
 for(const aanroep of db.aanroepen)assert.deepEqual(aanroep.stappen.find(s=>s[0]==='eq'),['eq','user_id',ik]);
 // Wat erin zit: de laatste stand en de reeksen.
 const stat=sleutel=>gerekend.stats.find(s=>s.key===sleutel);
 assert.equal(stat('weight').value,80.6);assert.equal(stat('fatPct').value,21);assert.equal(stat('kcal').value,550);
 assert.equal(stat('sessionVolume').value,550+840);assert.equal(stat('sessionVolume').status,'partial');
 assert.deepEqual(gerekend.strength.squat.e1rm.map(p=>p.value),[geschatte1RM(100,8),geschatte1RM(105,8)]);
 assert.deepEqual(gerekend.exercises.map(o=>o.id),['dips','squat']);
});
test('server: met metric komt alleen de stand en die ene grafiek terug',async()=>{
 const gewicht=await vraag(maak(nepDatabank()),'/api/v2/log/voortgang?metric=weight&range=14');
 assert.equal(gewicht.status,200);
 assert.deepEqual(Object.keys(gewicht.body.data).sort(),['exercises','grafiek','latest','stats','today','user_id']);
 assert.deepEqual(gewicht.body.data.grafiek,kaal(selectClientSeries(model,{metric:'weight',range:'14'})));
 assert.deepEqual(gewicht.body.data.grafiek.series[0].points.map(p=>[p.date,p.value]),[['2026-11-30',81.4],['2026-12-01',81.2],['2026-12-06',81],['2026-12-08',80.9],['2026-12-09',80.6]]);
 assert.deepEqual(gewicht.body.data.stats,kaal(model.stats));
 const kracht=await vraag(maak(nepDatabank()),'/api/v2/log/voortgang?metric=strength&range=all&exercise_id=squat');
 assert.deepEqual(kracht.body.data.grafiek,kaal(selectClientSeries(model,{metric:'strength',range:'all',exerciseId:'squat'})));
 assert.deepEqual(kracht.body.data.grafiek.series.map(s=>[s.key,s.points.length]),[['topSet',2],['e1rm',2]]);
 // Zonder periode: 30 dagen, zoals het coachportaal.
 const kort=await vraag(maak(nepDatabank()),'/api/v2/log/voortgang?metric=sessionVolume&vandaag=2026-12-10');
 assert.equal(kort.body.data.grafiek.from,'2026-11-11');assert.equal(kort.body.data.grafiek.series[0].points.length,2);
});
test('server: voortgang leest elke bron helemaal, ook als ze meer dan één bladzijde is',async()=>{
 const dagen=Array.from({length:1200},(_,i)=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-i);return rij(i+1,d.toISOString().slice(0,10),{gewicht:80+i*0.01});});
 const db=nepDatabank({tabellen:{daily_logs:dagen}}),antwoord=await vraag(maak(db),'/api/v2/log/voortgang');
 assert.equal(antwoord.body.data.series.weight.length,1200);
 assert.deepEqual(db.aanroepen.filter(a=>a.naam==='daily_logs').map(a=>a.stappen.find(s=>s[0]==='gt')[2]),[0,1000]);
});
test('server: voor een klant vraagt de server de rijen van die klant; wat de databank niet laat lezen, is er niet',async()=>{
 const db=nepDatabank({tabellen:{}}),antwoord=await vraag(maak(db),`/api/v2/log/voortgang?user_id=${klant}`);
 assert.equal(antwoord.status,200);assert.equal(antwoord.body.data.user_id,klant);
 assert.deepEqual(antwoord.body.data.exercises,[]);assert.deepEqual(antwoord.body.data.series.weight,[]);
 assert.equal(antwoord.body.data.stats.find(s=>s.key==='weight').status,'missing');
 for(const aanroep of db.aanroepen)assert.deepEqual(aanroep.stappen.find(s=>s[0]==='eq'),['eq','user_id',klant]);
});
test('server: voortgang weigert zonder aanmelding, met een foute datum, klant, grafiek of periode, en met POST',async()=>{
 const db=nepDatabank(),handler=maak(db);
 assert.equal((await vraag(handler,'/api/v2/log/voortgang',{token:null})).status,401);
 assert.equal((await vraag(handler,'/api/v2/log/voortgang',{token:'fout'})).status,401);
 const post=await vraag(handler,'/api/v2/log/voortgang',{methode:'POST'});
 assert.equal(post.status,405);assert.equal(post.kop.Allow,'GET');
 for(const [vraagdeel,veld] of [['vandaag=morgen','vandaag'],['user_id=iemand',undefined],['metric=geheim','metric'],['metric=weight&range=7','range'],['range=7','range'],[`metric=strength&exercise_id=${'x'.repeat(201)}`,'exercise_id']]){
  const antwoord=await vraag(handler,`/api/v2/log/voortgang?${vraagdeel}`);
  assert.equal(antwoord.status,400,vraagdeel);assert.equal(antwoord.body.error.veld,veld,vraagdeel);
 }
 assert.equal(db.aanroepen.length,0);
});
test('server: valt één bron uit, dan komt er een leesfout, geen stand met een gat',async()=>{
 for(const tabel of [undefined,'body_metrics']){
  const antwoord=await vraag(maak(nepDatabank({fout:{code:'XX000',message:'stuk',tabel}})),'/api/v2/log/voortgang');
  assert.equal(antwoord.status,502);assert.equal(antwoord.body.error.message,'Gegevens ophalen is mislukt. Probeer opnieuw.');
 }
});
