import test from 'node:test';
import assert from 'node:assert/strict';
import { rosterWindow, summarizeRosterClient, loadRosterEntry, loadRosterEntries, loadRosterBulk, weeklyDate, ROSTER_ROW_LIMIT } from '../assets/features/coach/roster-summary.js';
const client={id:'client-a',voornaam:'Alex'},today='2026-09-09';
const row=(date,data={})=>({log_date:date,data});
// Alles 14 dagen terug, behalve de trainingen: die lezen sinds 22/12/2026 28 dagen, zodat een oefening van één keer per
// week ook aan vier trainingen kan komen (reden.js). Metingen, weekreflecties en afspraken hebben geen ondergrens.
const VANAF={daily_logs:'2026-08-27',nutrition_logs:'2026-08-27',workout_logs:'2026-08-13'};
test('roster window includes exactly14 calendar days across a month boundary',()=>{
 const window=rosterWindow('2026-03-03');assert.equal(window.from,'2026-02-18');assert.equal(window.days.length,14);assert.equal(window.days.at(-1),'2026-03-03');
 assert.throws(()=>rosterWindow('2026-02-30'),/Ongeldige datum/);
});
test('activity includes all source counts and unique days but no invented adherence',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-09-01')],nutrition:[row(today),row(today)],workouts:[row('2026-09-08')],metrics:[row('2026-09-08',{gewicht_kg:80})]},{},today);
 assert.equal(entry.latest,today);assert.equal(entry.attention,false);assert.equal(entry.daysSince,0);assert.equal(entry.activityDays.length,3);assert.equal(entry.summary.nutrition.days,1);assert.equal(entry.summary.nutrition.count,2);assert.equal(entry.summary.workouts.last,'2026-09-08');
 assert.equal(entry.adherence.score,null);assert.equal(entry.adherence.state,'unknown');
});
test('out-of-window and future logs do not affect the roster',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-08-26'),row('2026-09-10')]},{},today);
 assert.equal(entry.activityDays.length,0);assert.equal(entry.latest,null);assert.equal(entry.attention,true);
});
test('missing data remains unknown and never counts as inactivity',()=>{
 const entry=summarizeRosterClient(client,{daily:[]},{nutrition:'Permission denied'},today);
 assert.equal(entry.unavailable,true);assert.equal(entry.attention,false);assert.equal(entry.summary.nutrition.error,'Permission denied');assert.equal(entry.adherence.score,null);
 const weeklyError=summarizeRosterClient(client,{daily:[row(today)]},{weekly:'Weekly unavailable'},today);assert.equal(weeklyError.summary.daily.error,'Weekly unavailable');assert.equal(weeklyError.summary.daily.partial,true);
 const dailyError=summarizeRosterClient(client,{nutrition:[row(today)],workouts:[row(today)]},{daily:'Daily unavailable'},today);assert.equal(dailyError.summary.workouts.partial,true);assert.equal(dailyError.summary.nutrition.partial,true);
});
test('weight comparison uses distinct days and prefers body metrics over same-day daily weight',()=>{
 const entry=summarizeRosterClient(client,{daily:[row('2026-08-28',{gewicht:'81,2'}),row(today,{gewicht:90})],metrics:[row(today,{gewicht_kg:80}),row(today,{gewicht_kg:79}),row('2026-09-01',{weight_kg:80.5}),row('2026-09-02',{gewicht_kg:0}),row('2026-09-03',{gewicht_kg:'invalid'})]},{},today);
 assert.equal(entry.weight.count,3);assert.equal(entry.weight.latest,80);assert.equal(entry.weight.first,81.2);assert.equal(entry.weight.delta,-1.2);assert.equal(entry.weight.firstDate,'2026-08-28');
 assert.deepEqual(entry.weight.series,[{date:'2026-08-28',value:81.2},{date:'2026-09-01',value:80.5},{date:today,value:80}]);
});
test('latest edited row wins for duplicate day; invalid and blank wellness do not become zeros',()=>{
 const entry=summarizeRosterClient(client,{daily:[{...row(today,{gewicht:75,stappen:' ',energie:'invalid'}),id:1,updated_at:'2026-09-09T08:00:00Z'},{...row(today,{gewicht:76,slaap:'7u, 23u–06u',stappen:0,energie:8}),id:2,updated_at:'2026-09-09T12:00:00Z'},row('2026-09-08',{stemming:6,stress:3})]},{},today);
 assert.equal(entry.weight.latest,76);assert.deepEqual(entry.wellness.energy,{value:8,date:today,unit:'/10'});assert.equal(entry.wellness.steps.value,0);assert.equal(entry.wellness.sleep.value,'7u, 23u–06u');assert.equal(entry.wellness.mood.date,'2026-09-08');
});
test('body composition keeps real dated values including weekly Tanita fields and measurement precedence',()=>{
 const entry=summarizeRosterClient(client,{daily:[row(today,{tanitaVet:25})],weekly:[{week:'2026-W36',data:{weekTot:'2026-09-06',tanitaGewicht:'82,5',tanitaVet:24,tanitaSpier:65}}],metrics:[row(today,{weight:81,fat_pct:23,muscle:66})]},{},today);
 assert.equal(entry.bodyComposition.fatPct,23);assert.equal(entry.bodyComposition.muscleKg,66);assert.equal(entry.bodyComposition.fatDate,today);
 assert.deepEqual(entry.bodyComposition.series,[{date:'2026-09-06',weight:82.5,fatPct:24,muscleKg:65},{date:today,weight:81,fatPct:23,muscleKg:66}]);
});
test('single measurement has no trend; legacy source caps explicitly make observations incomplete',()=>{
 const entry=summarizeRosterClient(client,{metrics:[row(today,{gewicht:80})],nutrition:Array.from({length:ROSTER_ROW_LIMIT},()=>row(today))},{},today);
 assert.equal(entry.weight.delta,null);assert.deepEqual(entry.truncated,['nutrition']);assert.equal(entry.summary.nutrition.partial,true);assert.equal(entry.unavailable,true);assert.equal(entry.attention,false);
 const complete=summarizeRosterClient(client,{nutrition:Array.from({length:501},()=>row(today))},{},today,{complete:true});assert.deepEqual(complete.truncated,[]);assert.equal(complete.summary.nutrition.count,501);
});
test('weekly checkins use covered end date, never arbitrary edit time, and combine with daily dates once',()=>{
 assert.equal(weeklyDate({week:'2026-W36'}),'2026-09-06');assert.equal(weeklyDate({week:'2026-W00'}),null);
 const entry=summarizeRosterClient(client,{daily:[row('2026-09-06')],weekly:[{week:'2026-W36',updated_at:today,data:{}},{week:'2026-W37',updated_at:today,data:{}},{week:'2026-W20',updated_at:today,data:{}}]},{},today);
 assert.equal(entry.summary.daily.days,1);assert.equal(entry.summary.daily.count,2);assert.equal(entry.summary.weekly.count,1);assert.equal(entry.latest,'2026-09-06');
});
test('alternate checkin text meals and reported training count once alongside dedicated logs',()=>{
 const entry=summarizeRosterClient(client,{daily:[row(today,{training:'Ja, krachttraining',ontbijt:'Havermout'}),row('2026-09-08',{training:'Ja, cardio',lunch:'Brood'}),row('2026-09-07',{training:'Nee, rustdag',diner:'  '})],nutrition:[row(today)],workouts:[row(today)]},{},today);
 assert.equal(entry.summary.workouts.count,2);assert.equal(entry.summary.workouts.selfReported,1);assert.equal(entry.summary.nutrition.days,2);assert.equal(entry.summary.nutrition.typedDays,2);
});
test('loader bounds daily activity queries but loads all weekly, body and effective target history',async()=>{
 const seen=[];const entry=await loadRosterEntry(client,async(name,options)=>{seen.push({name,options});if(name==='body_metrics')throw new Error('Unavailable');return name==='workout_logs'?Array.from({length:501},(_,id)=>({...row(today),id})):[];},today);
 assert.equal(seen.length,6);for(const {name,options}of seen){assert.equal(options.from,VANAF[name]);assert.equal(options.to,today);assert.equal(options.limit,undefined);assert.equal(options.userId,client.id);}
 assert.equal(entry.latest,today);assert.equal(entry.summary.workouts.count,501);assert.deepEqual(entry.truncated,[]);assert.equal(entry.summary.metrics.error,'Unavailable');
});
test('an earlier weekly key with a later in-window end is fetched and counted',async()=>{
 const entry=await loadRosterEntry(client,async(name,options)=>name==='weekly_summaries'&&!options.from?[{id:1,week:'2026-W34',data:{weekVan:'2026-08-23',weekTot:'2026-08-30'}}]:[],today);
 assert.equal(entry.summary.weekly.count,1);assert.equal(entry.summary.daily.days,1);assert.equal(entry.latest,'2026-08-30');
});
test('body chart includes old measurements without counting old activity or changing14-dayweight series',()=>{
 const entry=summarizeRosterClient(client,{metrics:[row('2026-01-01',{weight:90,fat_pct:28,muscle:62}),row(today,{weight:80,fat_pct:21,muscle:65})],weekly:[{week:'2026-W20',data:{weekTot:'2026-05-17',tanitaGewicht:85,tanitaVet:25,tanitaSpier:63}}]},{},today,{complete:true});
 assert.equal(entry.summary.metrics.count,1);assert.equal(entry.summary.weekly.count,0);assert.equal(entry.activityDays.length,1);assert.deepEqual(entry.weight.series,[{date:today,value:80}]);assert.equal(entry.weight.delta,null);
 assert.deepEqual(entry.bodyComposition.series.map(p=>p.date),['2026-01-01','2026-05-17',today]);assert.equal(entry.bodyComposition.fatPct,21);
});
test('a later source/read failure preserves other activity but cannot produce a score',async()=>{
 const entry=await loadRosterEntry(client,async name=>{if(name==='targets')throw Error('Target history incomplete');return name==='daily_logs'?[row(today)]:[];},today);
 assert.equal(entry.latest,today);assert.equal(entry.adherence.score,null);assert.equal(entry.adherence.state,'unknown');assert.match(entry.errors.targets,/history/);
});
test('roster loads at most8 source calls concurrently and sorts inactivity first',async()=>{
 let active=0,maximum=0;const clients=[client,{id:'b',voornaam:'Bea'},{id:'c',voornaam:'Chris'}];
 const read=async(name,{userId})=>{active++;maximum=Math.max(maximum,active);await new Promise(resolve=>setTimeout(resolve,2));active--;return userId==='b'&&name==='daily_logs'?[row(today)]:[];};
 const entries=await loadRosterEntries(clients,read,today);assert.ok(maximum<=8);assert.equal(entries.at(-1).client.id,'b');
});
// De bulklader haalt alle klanten in zes queries op in plaats van zes per klant. Het
// gevaar zit in de verdeling achteraf: rijen bij de verkeerde klant, of een klant zonder
// rijen die undefined krijgt en daardoor ten onrechte 'nog geen score' toont.
const afspraak=(user_id,id)=>({id,user_id,valid_from:'2026-08-01',data:{adherence:{workouts_per_week:7,checkins_per_week:7,nutrition_days_per_week:7}}});
const bulkKlanten=[{id:'client-a',voornaam:'Alex',created_at:'2026-08-01T12:00:00Z'},{id:'client-b',voornaam:'Bea',created_at:'2026-08-01T12:00:00Z'}];
function bulkLezer({faal=null,rijenVoorA=['2026-09-08','2026-09-07']}={}){
 const gezien=[];
 const read=async(name,options)=>{
  gezien.push({name,options});
  if(faal===name)throw new Error('Bron onbereikbaar');
  if(name==='targets')return bulkKlanten.map((klant,i)=>afspraak(klant.id,i+1));
  if(['daily_logs','nutrition_logs','workout_logs'].includes(name))
   return rijenVoorA.map((log_date,i)=>({id:i+1,user_id:'client-a',log_date,data:{}}));
  return [];
 };
 return {read,gezien};
}
test('de bulklader doet zes queries voor alle klanten samen, met dezelfde datumgrenzen als de per-klant-versie',async()=>{
 const {read,gezien}=bulkLezer();
 await loadRosterBulk(bulkKlanten,read,today);
 assert.equal(gezien.length,6);
 for(const {name,options} of gezien){
  assert.deepEqual(options.userIds,['client-a','client-b']);
  assert.equal(options.from,VANAF[name]);
  assert.equal(options.to,today);
  assert.equal(options.userId,undefined);
 }
});
test('bulkrijen landen bij de juiste klant; een klant zonder rijen krijgt een echte nul, geen streep',async()=>{
 const {read}=bulkLezer();
 const entries=await loadRosterBulk(bulkKlanten,read,today);
 const alex=entries.find(e=>e.client.id==='client-a'),bea=entries.find(e=>e.client.id==='client-b');
 assert.equal(alex.summary.daily.days,2);assert.equal(alex.activityDays.length,2);
 // Geen enkele rij van Alex mag bij Bea belanden.
 assert.equal(bea.summary.daily.days,0);assert.equal(bea.summary.nutrition.days,0);assert.equal(bea.summary.workouts.days,0);
 assert.equal(bea.activityDays.length,0);
 // De kern: Bea heeft een afspraak en geen registraties, dus 0 procent en niet 'onbekend'.
 assert.equal(bea.adherence.score,0);assert.equal(bea.adherence.state,'low');
 assert.equal(bea.unavailable,false);
 assert.ok(alex.adherence.score>0);
});
test('een onbereikbare bron in de bulk raakt elke klant, want de bron ontbreekt voor iedereen',async()=>{
 const {read}=bulkLezer({faal:'nutrition_logs'});
 const entries=await loadRosterBulk(bulkKlanten,read,today);
 for(const entry of entries){
  assert.equal(entry.unavailable,true);
  assert.equal(entry.adherence.score,null);
  assert.equal(entry.adherence.state,'unknown');
  assert.match(entry.errors.nutrition,/onbereikbaar/);
 }
});
test('de Kompas-status komt uit een bulklezing en een mislukking laat de badge weg zonder de score te raken',async()=>{
 const {read}=bulkLezer();
 const staat=new Map([['client-a',{mode:'kompas',enabled:true,grant_status:'active'}]]);
 const entries=await loadRosterBulk(bulkKlanten,read,today,async()=>staat);
 assert.deepEqual(entries.find(e=>e.client.id==='client-a').kompas,{mode:'kompas',enabled:true,grant_status:'active'});
 assert.equal(entries.find(e=>e.client.id==='client-b').kompas,null);
 const stuk=await loadRosterBulk(bulkKlanten,read,today,async()=>{throw new Error('Kompas weg');});
 for(const entry of stuk){assert.deepEqual(entry.kompas,{unavailable:true});assert.equal(entry.unavailable,false);}
 assert.equal(stuk.find(e=>e.client.id==='client-b').adherence.score,0);
});
