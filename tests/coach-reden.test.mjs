import test from 'node:test';
import assert from 'node:assert/strict';
import {aandachtVolgorde,gelijkeOefening,gelijkTekst,laatsteDag,laatstTekst,logUitRijen,redenVan,samenLog,stilTekst,zelfIngevuld} from '../assets/features/coach/reden.js';
import {dagInZin,dagTitel,datumVoluit} from '../assets/features/coach/datum-woorden.js';
import {loadRosterBulk,loadRosterLicht,summarizeRosterClient} from '../assets/features/coach/roster-summary.js';

const vandaag='2026-12-22';
const dag=n=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const klant=(id='a',dagen=200)=>({id,voornaam:id.toUpperCase(),created_at:`${dag(dagen)}T09:00:00Z`});
const niets={training:null,voeding:null,dagboek:null,meting:null};
const training=(n,oefening,kg,reps)=>({user_id:'a',id:`${oefening}${n}`,log_date:dag(n),data:{sets:[{exercise_id:oefening.toLowerCase().replaceAll(' ','-'),exercise_name:oefening,set_num:1,reps,weight_kg:kg},{exercise_id:oefening.toLowerCase().replaceAll(' ','-'),exercise_name:oefening,set_num:2,reps:reps-1,weight_kg:kg}]}});

test('datums staan voluit en in gewone woorden',()=>{
 assert.equal(datumVoluit('2026-12-20',vandaag),'20 december');
 assert.equal(datumVoluit('2025-01-03',vandaag),'3 januari 2025');
 assert.deepEqual([0,1,2,6,7].map(n=>dagInZin(dag(n),vandaag)),['vandaag','gisteren','zondag','woensdag','op 15 december']);
 assert.equal(dagTitel(vandaag,vandaag),'Vandaag');
 assert.equal(dagTitel(dag(1),vandaag),'Maandag 21 december');
});

test('aandacht komt na 7 dagen zonder iets te loggen, met de reden in woorden',()=>{
 const reden=n=>redenVan({client:klant(),log:{...niets,voeding:dag(n)},vandaag});
 assert.equal(reden(6),null);
 assert.deepEqual(reden(7),{soort:'stil',dagen:7,tekst:'7 dagen niets gelogd'});
 assert.equal(reden(9).tekst,'9 dagen niets gelogd');
 assert.equal(stilTekst(59),'59 dagen niets gelogd');
 assert.equal(stilTekst(75),'2 maanden niets gelogd');
 assert.equal(stilTekst(700),'Meer dan een jaar niets gelogd');
});

test('wie nog nooit iets logde, staat pas na 7 dagen bij aandacht',()=>{
 assert.equal(redenVan({client:klant('n',3),log:niets,vandaag}),null);
 assert.equal(laatstTekst({client:klant('n',3),log:niets,vandaag}),'Nieuw sinds deze week');
 assert.deepEqual(redenVan({client:klant('n',7),log:niets,vandaag}),{soort:'nooit',dagen:7,tekst:'Nog niets gelogd'});
 assert.equal(laatstTekst({client:klant('n',7),log:niets,vandaag}),'Nog niets gelogd');
 // Zonder startdatum weten we niet dat de klant nieuw is.
 assert.equal(redenVan({client:{id:'x'},log:niets,vandaag}).tekst,'Nog niets gelogd');
});

test('de regel zegt wat de klant het laatst deed, training eerst',()=>{
 const regel=log=>laatstTekst({client:klant(),log:{...niets,...log},vandaag});
 assert.equal(regel({training:dag(1),voeding:vandaag}),'Trainde gisteren');
 assert.equal(regel({training:dag(2)}),'Trainde zondag');
 assert.equal(regel({training:dag(12),voeding:dag(1)}),'Logde gisteren eten');
 assert.equal(regel({dagboek:vandaag}),'Vulde vandaag het dagboek in');
 assert.equal(regel({meting:dag(3)}),'Nieuwe meting zaterdag');
 assert.equal(regel({training:dag(12)}),'12 dagen niets gelogd');
});

test('niets geladen is geen stilte, en 14 dagen terugkijken zegt niets over daarvoor',()=>{
 assert.equal(redenVan({client:klant(),log:niets,vandaag,bekend:false}),null);
 assert.equal(redenVan({client:klant(),log:{...niets,training:dag(10)},vandaag,bekend:false}),null);
 assert.equal(laatstTekst({client:klant(),log:niets,vandaag,bekend:false}),'Gegevens niet geladen');
 assert.equal(redenVan({client:klant(),log:niets,vandaag,terug:14}).tekst,'Al 14 dagen niets gelogd');
 assert.equal(laatstTekst({client:klant('n',2),log:niets,vandaag,terug:14}),'Nieuw sinds deze week');
});

test('cijfers van het toestel zijn geen dag waarop de klant iets invulde',()=>{
 const toestel={type:'daglog',datum:vandaag,stappen:'8123',slaap:'7u32',_gezondheid:{bron:'apple-gezondheid',op:'x',velden:{stappen:'8123',slaap:'7u32'}}};
 assert.equal(zelfIngevuld(toestel),false);
 assert.equal(zelfIngevuld({...toestel,energie:''}),false);
 assert.equal(zelfIngevuld({...toestel,energie:'8'}),true);
 assert.equal(zelfIngevuld({...toestel,stappen:'9000'}),true,'aangepast met de hand');
 assert.equal(zelfIngevuld({stappen:'5000'}),true,'zonder merkteken is het met de hand');
 const log=logUitRijen({daily:[{log_date:vandaag,data:toestel},{log_date:dag(8),data:{energie:'6',training:'Ja, cardio'}}]},vandaag);
 assert.deepEqual(log,{training:dag(8),voeding:null,dagboek:dag(8),meting:null});
 assert.equal(laatsteDag(samenLog(log,{...niets,voeding:dag(3)})),dag(3));
 assert.equal(logUitRijen({nutrition:[{log_date:'2026-12-24',data:{}}]},vandaag).voeding,null,'een dag in de toekomst telt niet');
});

test('een oefening die vier trainingen gelijk blijft, is een reden',()=>{
 const vier=[11,8,5,2].map(n=>training(n,'Overhead Press',42.5,6));
 assert.deepEqual(gelijkeOefening(vier,vandaag),{naam:'Overhead Press',keer:4});
 assert.equal(gelijkTekst({naam:'Overhead Press',keer:4}),'Overhead Press blijft vier trainingen gelijk');
 assert.equal(gelijkeOefening(vier.slice(1),vandaag),null,'drie keer is te weinig');
 assert.equal(gelijkeOefening([...vier,training(1,'Overhead Press',45,6)],vandaag),null,'zwaarder is vooruit');
 assert.equal(gelijkeOefening([...vier,training(1,'Overhead Press',42.5,7)],vandaag),null,'meer herhalingen is vooruit');
 assert.equal(gelijkeOefening([24,21,18,15].map(n=>training(n,'Squat',100,5)),vandaag),null,'al twee weken niet meer gedaan');
 assert.deepEqual(gelijkeOefening([23,16,9,2].map(n=>training(n,'Squat',100,5)),vandaag),{naam:'Squat',keer:4},'één keer per week telt ook');
 assert.deepEqual(gelijkeOefening([44,37,30,23,16,9,2].map(n=>training(n,'Squat',100,5)),vandaag),{naam:'Squat',keer:4},'met meer geschiedenis blijft het getal hetzelfde als in de lijst');
 assert.equal(gelijkeOefening([11,8,5,2].map(n=>training(n,'Push-up',0,15)),vandaag),null,'zonder gewicht zegt het niets');
 // De langste reeks wint; bij een gelijke reeks de zwaarste oefening.
 const vijf=[13,11,8,5,2].map(n=>training(n,'Bench Press',60,8));
 assert.equal(gelijkeOefening([...vier,...vijf],vandaag).naam,'Bench Press');
 assert.equal(gelijkeOefening([...vier,...[11,8,5,2].map(n=>training(n,'Back Squat',100,5))],vandaag).naam,'Back Squat');
 // Stil gaat voor: zonder verse training is de oefening niet de reden.
 assert.equal(redenVan({client:klant(),log:{...niets,training:dag(2)},gelijk:{naam:'Overhead Press',keer:4},vandaag}).soort,'gelijk');
 assert.equal(redenVan({client:klant(),log:{...niets,training:dag(8)},gelijk:{naam:'Overhead Press',keer:4},vandaag}).soort,'stil');
});

test('wie pas stilviel staat eerst, wie al lang weg is onderaan',()=>{
 const rij=(naam,reden)=>({client:{voornaam:naam},reden});
 const lijst=[rij('Lang',{soort:'stil',dagen:200}),rij('Nooit',{soort:'nooit',dagen:null}),rij('Bram',{soort:'gelijk',dagen:1}),rij('Twaalf',{soort:'stil',dagen:12}),rij('Nina',{soort:'stil',dagen:9}),rij('Nieuw',{soort:'nooit',dagen:8})];
 assert.deepEqual(lijst.sort(aandachtVolgorde).map(x=>x.client.voornaam),['Nieuw','Nina','Twaalf','Bram','Lang','Nooit']);
});

test('de lijst neemt de laatste log over, ook van voor de voorbije 14 dagen',async()=>{
 const clients=[klant('a'),klant('b')],vragen=[];
 const bulk=async naam=>{vragen.push(naam);return naam==='nutrition_logs'?[{user_id:'b',id:1,log_date:dag(1),data:{}}]:[];};
 const laatste=async ids=>{vragen.push('laatste');assert.deepEqual(ids,['a','b']);return new Map([['a',{...niets,training:dag(40)}],['b',{...niets,voeding:dag(1)}]]);};
 const rijen=await loadRosterBulk(clients,bulk,vandaag,null,null,laatste);
 assert.equal(vragen.length,7,'zes bulkvragen en één voor de laatste log');
 assert.deepEqual(rijen.map(x=>[x.client.id,x.attention,x.regel]),[['a',true,'40 dagen niets gelogd'],['b',false,'Logde gisteren eten']]);
 // Lukt die ene vraag niet, dan blijft de rest staan en zeggen we enkel wat we weten.
 const zonder=await loadRosterBulk(clients,bulk,vandaag,null,null,async()=>{throw Error('weg');});
 assert.equal(zonder.find(x=>x.client.id==='a').regel,'Al 14 dagen niets gelogd');
});

test('op een gsm volstaan twee vragen, met dezelfde woorden',async()=>{
 const clients=[klant('a'),klant('b',2),klant('c')],vragen=[];
 const bulk=async(naam,opties)=>{vragen.push([naam,opties.from]);return [11,8,5,2].map(n=>training(n,'Overhead Press',42.5,6));};
 const laatste=async()=>new Map([['a',{...niets,training:dag(2)}],['b',niets],['c',{...niets,voeding:dag(9)}]]);
 const rijen=await loadRosterLicht(clients,bulk,vandaag,laatste);
 assert.deepEqual(vragen,[['workout_logs',dag(27)]],'vier weken trainingen, voor een oefening van één keer per week');
 assert.ok(rijen.every(x=>x.licht===true&&x.adherence===undefined));
 assert.deepEqual(Object.fromEntries(rijen.map(x=>[x.client.id,[x.regel,x.reden?.tekst||null]])),{a:['Trainde zondag','Overhead Press blijft vier trainingen gelijk'],b:['Nieuw sinds deze week',null],c:['9 dagen niets gelogd','9 dagen niets gelogd']});
 // De trainingen vallen weg: de laatste log blijft kloppen. Alles weg: een fout, geen lege lijst.
 assert.equal((await loadRosterLicht(clients,async()=>{throw Error('weg');},vandaag,laatste)).find(x=>x.client.id==='a').reden,null);
 await assert.rejects(loadRosterLicht(clients,async()=>{throw Error('weg');},vandaag,async()=>{throw Error('weg');}),/Probeer het opnieuw/);
});

test('dagen die enkel het toestel invulde, tellen niet als dagboek in de score',()=>{
 const toestel=n=>({user_id:'a',id:n,log_date:dag(n),data:{stappen:'8000',gewicht:'80',_gezondheid:{velden:{stappen:'8000',gewicht:'80'}}}});
 const rij=summarizeRosterClient(klant(),{daily:[toestel(1),toestel(2),{user_id:'a',id:3,log_date:dag(3),data:{energie:'8'}}],nutrition:[],workouts:[],metrics:[],weekly:[],targets:[]},{},vandaag,{complete:true});
 assert.equal(rij.summary.daily.days,1);
 assert.equal(rij.adherence.components.find(c=>c.key==='daily').actual,1);
 assert.equal(rij.weight.latest,80,'het gewicht van het toestel blijft wel in de grafiek');
 assert.equal(rij.wellness.steps.value,8000);
});
