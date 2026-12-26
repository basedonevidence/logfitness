import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAdherence, completeAgreement, effectiveTarget, resolveAgreement, aangenomenAfspraak, deelscore, AANNAME } from '../assets/features/coach/adherence.js';
import { summarizeRosterClient, rosterWindow } from '../assets/features/coach/roster-summary.js';
const today='2026-09-09', window=rosterWindow(today), client={id:'a',created_at:'2026-08-01T12:00:00Z'};
// Dertien afgeronde dagen: het venster van veertien dagen zonder vandaag.
const alle=window.days.filter(date=>date<today);
const days=['2026-09-02','2026-09-03','2026-09-04','2026-09-05','2026-09-06','2026-09-07','2026-09-08'];
const target=(from='2026-08-01',rates=[7,7,7],id=1)=>({id,valid_from:from,data:{adherence:{workouts_per_week:rates[0],checkins_per_week:rates[1],nutrition_days_per_week:rates[2]}}});
const rows=(dates=days)=>dates.map((log_date,id)=>({id:id+1,log_date,data:{}}));
const sources=(patch={})=>({daily:rows(alle),weekly:[],nutrition:rows(alle),workouts:rows(alle),metrics:[],targets:[target()],...patch});
const score=(patch={},options={})=>calculateAdherence({client,sources:sources(patch),errors:{},window,today,...options});
const component=(result,key)=>result.components.find(c=>c.key===key);
// Tien afgeronde dagen, zodat een deel van de afspraak op een heel aantal dagen valt.
const tien={id:'a',created_at:'2026-08-30T12:00:00Z'},dagen10=alle.slice(-10);
const deel=(aandeel,patch={})=>{const gekozen=rows(dagen10.slice(0,aandeel*10));
 return calculateAdherence({client:tien,sources:{daily:gekozen,weekly:[],nutrition:gekozen,workouts:gekozen,metrics:[],targets:[target('2026-08-30')],...patch},errors:{},window,today});};

test('80% van de afspraak halen is 100%; daaronder schaalt de deelscore met factor 1,25',()=>{
 assert.equal(dagen10.length,10);
 assert.equal(deel(1).score,100);assert.equal(deel(0.8).score,100);assert.equal(deel(0.4).score,50);assert.equal(deel(0).score,0);
 for(const c of deel(0.4).components)assert.equal(c.score,50);
 // Grensgeval: net onder de drempel blijft onder 100, net erboven blijft erop staan.
 assert.equal(deel(0.7).score,87);assert.equal(deel(0.9).score,100);
 assert.equal(deelscore(8,10),100);assert.equal(deelscore(4,10),50);assert.equal(deelscore(0,10),0);assert.equal(deelscore(3,0),null);
});
test('een volledig gevolgde afspraak over het hele venster levert 100 en de groene status',()=>{
 const result=score();assert.equal(result.score,100);assert.equal(result.state,'good');assert.equal(result.from,alle[0]);assert.equal(result.to,alle.at(-1));assert.equal(result.days,13);assert.equal(result.coverage.assessedDays,13);
 for(const c of result.components){assert.equal(c.actual,13);assert.equal(c.expected,13);assert.equal(c.score,100);assert.equal(c.applicable,true);assert.equal(c.assumed,false);}
 assert.deepEqual(result.assumed,[]);
});
test('workouts, check-ins en voeding wegen even zwaar; een overschot compenseert een ander onderdeel niet',()=>{
 assert.equal(score({workouts:[]}).score,67);assert.equal(score({daily:[]}).score,67);assert.equal(score({nutrition:[]}).score,67);
 const result=score({workouts:Array.from({length:70},(_,id)=>({id,log_date:alle[0]})),daily:[],nutrition:[]});
 assert.equal(result.score,33);assert.equal(result.state,'low');assert.equal(component(result,'workouts').score,100);
});
test('nul registraties met een afspraak is een echte 0, geen onbekende score',()=>{
 const result=score({daily:[],workouts:[],nutrition:[]});assert.equal(result.score,0);assert.equal(result.state,'low');
});
test('vandaag telt niet mee in teller of noemer; toekomstige registraties nooit',()=>{
 const met=score({daily:rows([...alle,today,'2026-09-10']),nutrition:rows([...alle,today,'2026-09-10']),workouts:rows([...alle,today,'2026-09-10'])});
 assert.equal(met.score,score().score);for(const c of met.components)assert.equal(c.actual,13);
 assert.equal(score({daily:rows([today]),workouts:rows([today]),nutrition:rows([today])}).score,0);
});
test('zonder vastgelegde afspraak rekent de score met een zichtbare aanname in plaats van een streep',()=>{
 const geen=calculateAdherence({client:tien,sources:{daily:rows(dagen10.slice(0,8)),weekly:[],nutrition:rows(dagen10.slice(0,8)),workouts:rows(dagen10.slice(0,4)),metrics:[],targets:[]},errors:{},window,today});
 assert.equal(geen.score,100);assert.equal(geen.state,'good');
 // Twee trainingen per week over tien dagen is 2,857 verwachte sessies; vijf dagboekdagen
 // per week over tien dagen is er 7,143.
 assert.equal(component(geen,'workouts').expected,2.857);assert.equal(component(geen,'daily').expected,7.143);
 assert.deepEqual(geen.assumed.map(a=>[a.key,a.perWeek]),[['workouts',2],['daily',5],['nutrition',5]]);
 for(const c of geen.components){assert.equal(c.assumed,true);assert.equal(c.assumedDays,10);}
 assert.deepEqual(geen.coverage.assumedDates,dagen10);
 assert.deepEqual(AANNAME,{workouts_per_week:2,checkins_per_week:5,nutrition_days_per_week:5});
});
test('een ontbrekend veld gebruikt alleen daar de aanname; vastgelegde velden blijven leidend',()=>{
 const result=score({targets:[target('2026-08-01',[null,7,7])]});
 assert.equal(component(result,'workouts').assumed,true);assert.equal(component(result,'workouts').expected,3.714);
 assert.equal(component(result,'daily').assumed,false);assert.equal(component(result,'nutrition').assumed,false);
 assert.deepEqual(result.assumed.map(a=>a.key),['workouts']);
 assert.deepEqual(resolveAgreement({adherence:{workouts_per_week:4}}),{rates:{workouts_per_week:4,checkins_per_week:5,nutrition_days_per_week:5},assumed:['checkins_per_week','nutrition_days_per_week']});
 assert.deepEqual(resolveAgreement({}).assumed,['workouts_per_week','checkins_per_week','nutrition_days_per_week']);
});
test('een afspraak geldt ook voor de dagen ervoor; een latere afspraak herschrijft oudere dagen niet',()=>{
 // Alleen opgeschreven op 09-06, maar de verwachting gold al eerder: geen aanname meer.
 const laat=score({targets:[target('2026-09-06',[7,7,7])]});
 assert.deepEqual(laat.assumed,[]);assert.equal(component(laat,'daily').expected,13);assert.equal(laat.score,100);
 const gewijzigd=score({targets:[target('2026-09-06',[14,7,7],2),target('2026-08-01',[7,7,7],1)]});
 assert.equal(gewijzigd.days,13);assert.equal(component(gewijzigd,'workouts').expected,16);assert.equal(component(gewijzigd,'daily').expected,13);
});
test('mislukte of ontbrekende bronnen onderdrukken de score, ook voor een gewaarborgd onderdeel',()=>{
 for(const source of ['daily','weekly','nutrition','workouts','targets']){
  const failed=score({},{errors:{[source]:'Unavailable'}});assert.equal(failed.score,null);assert.equal(failed.state,'unknown');assert.ok(failed.missingSources.includes(source));
  assert.equal(score({[source]:undefined}).score,null);
 }
 assert.equal(score({targets:[target('2026-08-01',[0,7,7])]},{errors:{workouts:'Unavailable'}}).score,null);
 assert.equal(score({},{errors:{metrics:'Measurements unavailable'}}).score,100);
});
test('een bekende afkapping onderdrukt de score; een volledig resultaat boven 500 rijen niet',()=>{
 assert.equal(score({},{truncated:['nutrition']}).score,null);
 const complete=summarizeRosterClient(client,sources({nutrition:Array.from({length:501},(_,id)=>({id,log_date:alle[id%13]}))}),{},today,{complete:true});
 assert.equal(complete.adherence.score,100);assert.equal(complete.summary.nutrition.count,501);assert.deepEqual(complete.truncated,[]);
 assert.equal(summarizeRosterClient(client,sources({nutrition:Array.from({length:500},(_,id)=>({id,log_date:alle[id%13]}))}),{},today).adherence.score,null);
});
test('meerdere maaltijden of check-ins op een dag tellen als één dag; losse sessies tellen apart',()=>{
 const dag=alle[0],result=score({targets:[target('2026-08-01',[2,1,1])],daily:[{id:1,log_date:dag},{id:2,log_date:dag}],weekly:[{id:3,log_date:dag}],nutrition:[{id:1,log_date:dag},{id:2,log_date:dag}],workouts:[{id:1,log_date:dag},{id:2,log_date:dag}]});
 assert.equal(component(result,'daily').actual,1);assert.equal(component(result,'nutrition').actual,1);assert.equal(component(result,'workouts').actual,2);
 assert.equal(result.score,67);
});
test('dubbele workoutrijen of herhaalde ontvangstbewijzen tellen één keer',()=>{
 const result=score({targets:[target('2026-08-01',[3,0,0])],workouts:[{id:1,log_date:alle[0]},{id:1,log_date:alle[0]},{id:2,request_id:'request-a',log_date:alle[1]},{id:3,request_id:'request-a',log_date:alle[1]}]});
 assert.equal(component(result,'workouts').actual,2);assert.equal(component(result,'workouts').expected,5.571);assert.equal(result.score,45);
});
test('bij dezelfde ingangsdatum wint de hoogste canonieke id, ook bij bigint-ids',()=>{
 const targets=[target('2026-08-01',[7,7,7],'9007199254740992'),target('2026-08-01',[14,7,7],'9007199254740993')];
 assert.equal(effectiveTarget(targets,'2026-09-05').id,'9007199254740993');
 assert.equal(component(score({targets}),'workouts').expected,26);assert.equal(component(score({targets}),'workouts').score,63);assert.equal(score({targets}).score,88);
});
test('nieuwe klanten tellen alleen verstreken dagen sinds hun startdatum',()=>{
 const vandaag=score({},{client:{...client,created_at:`${today}T10:00:00Z`}});
 assert.equal(vandaag.score,null);assert.equal(vandaag.days,0);assert.match(vandaag.reason,/Vandaag/);
 const nieuw=score({},{client:{...client,created_at:'2026-09-07T10:00:00Z'}});
 assert.equal(nieuw.days,2);assert.equal(nieuw.score,100);for(const c of nieuw.components){assert.equal(c.actual,2);assert.equal(c.expected,2);}
 // De UTC-datum is gisteren, maar hetzelfde tijdstip is vandaag in Brussel.
 assert.equal(score({},{client:{...client,created_at:'2026-09-08T22:30:00Z'}}).days,0);
});
test('zonder startdatum telt de score vanaf de eerste echte registratie',()=>{
 const result=score({daily:rows(days),nutrition:rows(days),workouts:rows(days)},{client:{id:'a'}});
 assert.equal(result.from,days[0]);assert.equal(result.days,7);assert.equal(result.score,100);
 const leeg=calculateAdherence({client:{id:'a'},sources:{daily:[],weekly:[],nutrition:[],workouts:[],metrics:[],targets:[]},errors:{},window,today});
 assert.equal(leeg.score,null);assert.match(leeg.reason,/logde nog niets/);
 // Een weekreflectie is ook een echte registratie en mag het startpunt zijn.
 const weekly=calculateAdherence({client:{id:'a'},sources:{daily:[],weekly:[{id:1,log_date:'2026-09-07'}],nutrition:[],workouts:[],metrics:[],targets:[target('2026-08-01',[0,7,0])]},errors:{},window,today});
 assert.equal(weekly.from,'2026-09-07');assert.equal(weekly.days,2);
});
test('een expliciete 0 is een bewust gewaarborgd onderdeel en blijft buiten het gemiddelde',()=>{
 const result=score({targets:[target('2026-08-01',[0,7,7])]});
 assert.equal(result.score,100);assert.equal(component(result,'workouts').applicable,false);assert.equal(component(result,'workouts').score,null);assert.equal(component(result,'workouts').actual,0);
 assert.equal(score({targets:[target('2026-08-01',[0,0,0])]}).score,null);
 // Registraties op gewaarborgde dagen compenseren niets nadat de afspraak herstart.
 const herstart=score({targets:[target('2026-08-01',[0,7,7]),target('2026-09-06',[7,7,7],2)],workouts:rows(days.slice(0,4))});
 assert.equal(component(herstart,'workouts').actual,0);assert.equal(component(herstart,'workouts').expected,3);assert.equal(herstart.score,67);
});
test('ongeldige bewaarde frequenties of datums leveren nooit een geloofwaardige score',()=>{
 for(const rates of [[-1,7,7],[22,7,7],[7,8,7],[7,7,8],[3.5,7,7],['7',7,7]]){
  assert.equal(completeAgreement(target('2026-08-01',rates).data),null);
  assert.equal(resolveAgreement(target('2026-08-01',rates).data),null);
  const result=score({targets:[target('2026-08-01',rates)]});
  assert.equal(result.score,null);assert.match(result.reason,/ongeldige waarde/);
 }
 assert.equal(score({targets:[target(),target('2026-02-30')]}).score,null);
});
test('weekreflectie, getypte maaltijden en gemelde training gebruiken officiële routes zonder dubbeltelling',()=>{
 const result=summarizeRosterClient(client,sources({targets:[target('2026-08-01',[2,2,2])],daily:[{id:1,log_date:'2026-09-06',data:{training:'Ja, cardio',ontbijt:'Havermout'}},{id:2,log_date:'2026-09-07',data:{training:'Ja, krachttraining',lunch:'Brood'}}],weekly:[{id:1,week:'2026-W36',data:{weekTot:'2026-09-06'}}],nutrition:[{id:1,log_date:'2026-09-06'}],workouts:[{id:1,log_date:'2026-09-06'}]}),{},today,{complete:true});
 for(const key of ['workouts','daily','nutrition'])assert.equal(component(result.adherence,key).actual,2);
 assert.equal(result.adherence.score,67);
});
test('zonder afspraak volgt de workoutverwachting het programma, met twee per week als ondergrens',()=>{
 assert.deepEqual(aangenomenAfspraak(null),{workouts_per_week:2,checkins_per_week:5,nutrition_days_per_week:5});
 assert.equal(aangenomenAfspraak(1).workouts_per_week,2);    // onder de ondergrens telt de ondergrens
 assert.equal(aangenomenAfspraak(2).workouts_per_week,2);
 assert.equal(aangenomenAfspraak(4).workouts_per_week,4);    // volgt de routine van de klant
 assert.equal(aangenomenAfspraak(30).workouts_per_week,21);  // begrensd door het domeinmaximum
 for(const ongeldig of [0,-1,2.5,'3',null,undefined])assert.equal(aangenomenAfspraak(ongeldig).workouts_per_week,2);
 // Vier per week over dertien afgeronde dagen is 7,429 verwachte sessies.
 const metProgramma=score({targets:[]},{trainingenPerWeek:4});
 assert.equal(component(metProgramma,'workouts').expected,7.429);
 assert.equal(component(metProgramma,'workouts').assumed,true);
 assert.deepEqual(metProgramma.assumed.find(a=>a.key==='workouts'),{key:'workouts',field:'workouts_per_week',label:'Training',eenheid:'trainingen',perWeek:4,uitProgramma:true});
 // Zonder programma blijft het de ondergrens, en dan staat er geen programmagetal op de kaart.
 const zonder=score({targets:[]});
 assert.equal(component(zonder,'workouts').expected,3.714);
 assert.equal(zonder.assumed.find(a=>a.key==='workouts').uitProgramma,false);
 // Een vastgelegde afspraak blijft leidend, ook als het programma iets anders zegt.
 const afgesproken=score({},{trainingenPerWeek:7});
 assert.equal(component(afgesproken,'workouts').expected,13);
 assert.equal(component(afgesproken,'workouts').assumed,false);
 assert.deepEqual(afgesproken.assumed,[]);
});
