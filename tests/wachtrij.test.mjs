import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOutbox,fingerprint} from '../assets/services/outbox.js';
import {wachtenden,verstuurWachtende,wachtTekst,toonWachtrij} from '../assets/features/client/wachtrij.js';
import {startSessie,toonStartFout,startFoutHtml} from '../assets/features/client/start.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const userId='11111111-1111-4111-8111-111111111111';
function opslag(){const data={};Object.defineProperties(data,{getItem:{value:key=>data[key]??null},setItem:{value:(key,value)=>{data[key]=value;}},removeItem:{value:key=>{delete data[key];}}});return data;}
// Een server die eerst weigert (geen verbinding) en daarna bewaart; hij onthoudt per aanvraagnummer één rij.
function server(){
 const rijen=new Map();let volgnummer=0;const s={online:false,verzoeken:[],rijen,
  saveRecord:async(tabel,rij)=>{s.verzoeken.push({tabel,rij});if(!s.online)throw new Error('offline');
   if(rij.id){const bestaand=[...rijen.values()].find(r=>r.id===rij.id);Object.assign(bestaand,{data:rij.data,log_date:rij.log_date});return bestaand;}
   if(!rijen.has(rij.request_id))rijen.set(rij.request_id,{id:++volgnummer,table:tabel,...rij});
   return rijen.get(rij.request_id);}};
 return s;
}
let teller=0;const uuid=()=>`00000000-0000-4000-8000-${String(++teller).padStart(12,'0')}`;
const item=(naam,kcal=100)=>({datum:'2026-11-13',maaltijd:'lunch',items:[{name:naam,kcal}],photoUrl:null,remember:false});
const sleutel=data=>`nutrition-2026-11-13-${fingerprint(data)}`;

test('vingerafdruk: dezelfde inhoud geeft dezelfde sleutel, andere inhoud een andere',()=>{
 assert.equal(fingerprint(item('Kipfilet')),fingerprint(item('Kipfilet')));
 assert.notEqual(fingerprint(item('Kipfilet')),fingerprint(item('Kwark')));
 assert.notEqual(fingerprint(item('Kipfilet',100)),fingerprint(item('Kipfilet',101)));
 assert.match(fingerprint(item('Kipfilet')),/^[0-9a-f]{8}$/);
 assert.match(fingerprint(undefined),/^[0-9a-f]{8}$/);assert.match(fingerprint(null),/^[0-9a-f]{8}$/);
 const queue=createOutbox({storage:opslag(),saveRecord:async()=>({id:1}),randomUUID:uuid});
 assert.equal(queue.fingerprint,fingerprint,'de wachtrij geeft de functie door aan de pagina\'s');
 // 500 verschillende registraties: geen twee dezelfde sleutel.
 assert.equal(new Set(Array.from({length:500},(_,i)=>fingerprint(item(`Product ${i}`,i)))).size,500);
});

test('K1: een registratie die nog wacht, houdt een ander product van dezelfde dag niet meer tegen',async()=>{
 const srv=server(),queue=createOutbox({storage:opslag(),saveRecord:srv.saveRecord,randomUUID:uuid});
 const rij=data=>({user_id:userId,log_date:'2026-11-13',data});
 // De verbinding valt weg bij het bewaren van de kipfilet.
 await assert.rejects(()=>queue.submit('nutrition_logs',rij(item('Kipfilet')),sleutel(item('Kipfilet'))));
 assert.equal(wachtenden(queue,userId).length,1);
 // Verbinding terug: een ander product gaat er gewoon door.
 srv.online=true;
 const kwark=await queue.submit('nutrition_logs',rij(item('Kwark')),sleutel(item('Kwark')));
 queue.acknowledge(userId,queue.key(userId,sleutel(item('Kwark'))));
 assert.equal(kwark.data.items[0].name,'Kwark');
 assert.equal(wachtenden(queue,userId).length,1,'de kipfilet wacht nog');
 // Dezelfde kipfilet opnieuw: dezelfde aanvraag, dus één rij op de server.
 const kip=await queue.submit('nutrition_logs',rij(item('Kipfilet')),sleutel(item('Kipfilet')));
 const aanvragen=srv.verzoeken.filter(v=>v.rij.data.items[0].name==='Kipfilet').map(v=>v.rij.request_id);
 assert.equal(aanvragen.length,2);assert.equal(aanvragen[0],aanvragen[1]);
 assert.equal(srv.rijen.size,2);assert.equal(kip.data.items[0].name,'Kipfilet');
 // De oude vorm van de sleutel (één per dag) blokkeerde hier: dat gedrag van de wachtrij zelf is ongewijzigd.
 const oud=createOutbox({storage:opslag(),saveRecord:async()=>{throw new Error('offline');},randomUUID:uuid});
 await assert.rejects(()=>oud.submit('nutrition_logs',rij(item('Kipfilet')),'nutrition-2026-11-13'));
 await assert.rejects(()=>oud.submit('nutrition_logs',rij(item('Kwark')),'nutrition-2026-11-13'),{code:'PENDING_WRITE'});
});

test('wachtenden: geen onleesbare concepten, geen bevestigde registraties; per soort en zonder een sleutel',async()=>{
 const local=opslag(),srv=server(),queue=createOutbox({storage:local,saveRecord:srv.saveRecord,randomUUID:uuid});
 await assert.rejects(()=>queue.submit('nutrition_logs',{user_id:userId,log_date:'2026-11-13',data:item('Kipfilet')},'a'));
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,log_date:'2026-11-13',data:{workout_name:'Bovenlichaam',sets:[]}},'w1'));
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,log_date:'2026-11-12',data:{workout_name:'Onderlichaam',sets:[]}},'w2'));
 local.setItem(queue.key(userId,'kapot'),'geen-json');
 srv.online=true;await queue.submit('nutrition_logs',{user_id:userId,log_date:'2026-11-13',data:item('Kwark')},'b');srv.online=false;
 assert.equal(queue.pending(userId).length,5);
 assert.deepEqual(wachtenden(queue,userId).map(e=>e.key.split('-').pop()).sort(),['a','w1','w2']);
 assert.deepEqual(wachtenden(queue,userId,{tabel:'nutrition_logs'}).map(e=>e.row.data.items[0].name),['Kipfilet']);
 assert.equal(wachtenden(queue,userId,{tabel:'workout_logs',zonder:[queue.key(userId,'w1')]}).length,1);
 assert.deepEqual(wachtenden(queue,'iemand-anders'),[]);
 assert.deepEqual(wachtenden(null,userId),[]);assert.deepEqual(wachtenden(queue,''),[]);
 assert.deepEqual(wachtenden({pending(){throw new Error('opslag geblokkeerd');}},userId),[]);
});

test('verstuurWachtende: wat lukt gaat mee, wat niet lukt blijft wachten, en er komt nooit een dubbele rij',async()=>{
 const srv=server(),queue=createOutbox({storage:opslag(),saveRecord:srv.saveRecord,randomUUID:uuid});
 await assert.rejects(()=>queue.submit('nutrition_logs',{user_id:userId,log_date:'2026-11-13',data:item('Kipfilet')},sleutel(item('Kipfilet'))));
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,log_date:'2026-11-13',data:{workout_name:'Bovenlichaam',sets:[1]}},'workout-x'));
 // Nog altijd geen verbinding: alles blijft staan.
 let uit=await verstuurWachtende(queue,userId);
 assert.deepEqual([uit.klaar.length,uit.open.length],[0,2]);assert.equal(wachtenden(queue,userId).length,2);
 // Verbinding terug.
 srv.online=true;
 uit=await verstuurWachtende(queue,userId);
 assert.deepEqual([uit.klaar.length,uit.open.length],[2,0]);
 assert.equal(uit.klaar.find(e=>e.table==='nutrition_logs').saved.data.items[0].name,'Kipfilet');
 assert.equal(wachtenden(queue,userId).length,0);
 // De voedingsregistratie is uit de wachtrij; van de workout blijft het bewijs staan voor de workoutpagina.
 const rest=queue.pending(userId);
 assert.equal(rest.length,1);assert.equal(rest[0].table,'workout_logs');assert.ok(rest[0].saved?.id);
 // Nog eens versturen doet niets meer.
 const voor=srv.verzoeken.length;uit=await verstuurWachtende(queue,userId);
 assert.deepEqual([uit.klaar.length,uit.open.length,srv.verzoeken.length],[0,0,voor]);
 assert.equal(srv.rijen.size,2);
 // Alleen één soort, en zonder een sleutel.
 srv.online=false;
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,log_date:'2026-11-13',data:{workout_name:'A',sets:[]}},'workout-a'));
 await assert.rejects(()=>queue.submit('workout_logs',{user_id:userId,log_date:'2026-11-13',data:{workout_name:'B',sets:[]}},'workout-b'));
 srv.online=true;
 uit=await verstuurWachtende(queue,userId,{tabel:'workout_logs',zonder:[queue.key(userId,'workout-a')]});
 assert.deepEqual(uit.klaar.map(e=>e.row.data.workout_name),['B']);
 assert.deepEqual(wachtenden(queue,userId).map(e=>e.row.data.workout_name),['A']);
});

test('een training die gewijzigd is na een mislukte poging: eerst de poging afleveren, dan bijwerken',async()=>{
 // Zo doet de workoutpagina het; de wachtrij zelf blijft weigeren om een wachtende poging stil te vervangen.
 const srv=server(),queue=createOutbox({storage:opslag(),saveRecord:srv.saveRecord,randomUUID:uuid});
 const rij=sets=>({user_id:userId,log_date:'2026-11-13',data:{workout_name:'Bovenlichaam',sets}});
 await assert.rejects(()=>queue.submit('workout_logs',rij([1,2]),'workout-s'));
 srv.online=true;
 await assert.rejects(()=>queue.submit('workout_logs',rij([1,2,3]),'workout-s'),{code:'PENDING_WRITE'});
 const eerste=await queue.retry(userId,queue.key(userId,'workout-s'));
 const bewaard=await srv.saveRecord('workout_logs',{...rij([1,2,3]),id:eerste.id});
 assert.equal(bewaard.id,eerste.id);assert.deepEqual(bewaard.data.sets,[1,2,3]);
 assert.equal(srv.rijen.size,1,'één training, niet twee');
 const workout=lees('app/workout.html');
 assert.match(workout,/try \{\n      saved = await outbox\.submit\('workout_logs', rij, operationKey\);\n    \} catch \(fout\) \{\n      if \(fout\?\.code !== 'PENDING_WRITE'\) throw fout;/);
 assert.match(workout,/const eerste = await outbox\.retry\(sessie\.user\.id, outbox\.key\(sessie\.user\.id, operationKey\)\);\n(?: {6}\S.*\n){0,9} {6}saved = await werkBij\(eerste\.id\);/);
 assert.match(workout,/const werkBij = \(id\) => \{[^\n]*return saveRecord\('workout_logs', \{ \.\.\.rij, id \}\); \};/);
 // De training van de pagina zelf gaat bij het openen niet vanzelf mee; de andere wel.
 assert.match(workout,/await verstuurWachtende\(outbox, sessie\.user\.id, \{ tabel: 'workout_logs', zonder: \[dezeTraining\] \}\);/);
});

// --- wat de klant ziet ------------------------------------------------------------------------------------------
function blok(){
 const kinderen=[];
 const maak=tag=>({tagName:tag.toUpperCase(),textContent:'',className:'',type:'',onclick:null,disabled:false});
 return {hidden:true,kinderen,ownerDocument:{createElement:maak},append:(...k)=>kinderen.push(...k),set textContent(w){kinderen.length=0;},get textContent(){return kinderen.map(k=>k.textContent).join('');}};
}
test('de regel op de pagina: verborgen als er niets wacht, anders het aantal en een echte knop',async()=>{
 assert.equal(wachtTekst(1),'1 registratie wacht op verbinding.');
 assert.equal(wachtTekst(3),'3 registraties wachten op verbinding.');
 const b=blok();let geroepen=0;
 toonWachtrij(b,2,async()=>{geroepen++;});
 assert.equal(b.hidden,false);
 assert.deepEqual(b.kinderen.map(k=>[k.tagName,k.textContent,k.className]),[['SPAN','2 registraties wachten op verbinding.',''],['BUTTON','Opnieuw versturen','knop knop--stil']]);
 assert.equal(b.kinderen[1].type,'button');
 const klaar=b.kinderen[1].onclick();assert.equal(b.kinderen[1].disabled,true,'tijdens het versturen niet nog eens');
 await klaar;assert.equal(geroepen,1);assert.equal(b.kinderen[1].disabled,false);
 // Mislukt het versturen, dan komt de knop toch terug.
 toonWachtrij(b,1,async()=>{throw new Error('nog geen verbinding');});
 assert.equal(b.kinderen.length,2,'het blok is opnieuw gevuld, niet aangevuld');
 await assert.rejects(()=>b.kinderen[1].onclick());assert.equal(b.kinderen[1].disabled,false);
 toonWachtrij(b,0,()=>{});
 assert.equal(b.hidden,true);assert.equal(b.kinderen.length,0);
 assert.doesNotThrow(()=>toonWachtrij(null,2,()=>{}));
});

test('K3: lukt de aanmelding niet, dan staat er een melding met een knop; de pagina loopt niet verder',async()=>{
 const doel={innerHTML:'',hidden:true,knop:{onclick:null},querySelector(kiezer){return kiezer==='[data-opnieuw]'?this.knop:null;}};
 const formulier={hidden:false};let herladen=0;
 const belofte=startSessie(async()=>{throw new Error('Je sessie kon niet worden bevestigd. Log zo nodig opnieuw in.');},doel,{verberg:[formulier,null],herlaad:()=>{herladen++;}});
 const uitkomst=await Promise.race([belofte.then(()=>'verder'),new Promise(r=>setTimeout(()=>r('gestopt'),20))]);
 assert.equal(uitkomst,'gestopt','wat na de aanmelding komt, loopt niet meer');
 assert.equal(doel.hidden,false);assert.equal(formulier.hidden,true);
 assert.equal(doel.innerHTML,'<div class="error-state" role="alert">Je sessie kon niet worden bevestigd. Log zo nodig opnieuw in.</div><button type="button" class="knop knop--stil" data-opnieuw>Opnieuw proberen</button>');
 doel.knop.onclick();assert.equal(herladen,1);
 // Een bericht met tekens die in HTML iets betekenen, en geen bericht.
 assert.match(startFoutHtml('<b>fout</b>'),/&lt;b&gt;fout&lt;\/b&gt;/);
 assert.match(startFoutHtml(''),/De pagina kon niet starten\. Probeer het opnieuw\./);
 // Met een sessie loopt de pagina gewoon door en verandert er niets.
 const rustig={innerHTML:'ongemoeid',hidden:true,querySelector(){throw new Error('niet nodig');}};
 const sessie={user:{id:userId}};
 assert.equal(await startSessie(async()=>sessie,rustig),sessie);
 assert.equal(rustig.innerHTML,'ongemoeid');
 // Geen sessie (de pagina gaat naar het inlogscherm): geen melding, en de pagina loopt ook niet verder.
 const zonder=await Promise.race([startSessie(async()=>null,rustig).then(()=>'verder'),new Promise(r=>setTimeout(()=>r('gestopt'),20))]);
 assert.equal(zonder,'gestopt');assert.equal(rustig.innerHTML,'ongemoeid');
 assert.equal(typeof toonStartFout,'function');
});

test('de pagina\'s gebruiken de eigen plaats in de wachtrij, het opnieuw versturen en de startmelding',()=>{
 const voeding=lees('app/voeding.html');
 // De dag komt sinds 22/12/2026 uit de registratie zelf: "Zet terug" kan ze op een andere dag terugzetten dan die openstaat.
 assert.match(voeding,/const wachtSleutel = \(data\) => `nutrition-\$\{data\.datum\}-\$\{outbox\.fingerprint\(data\)\}`;/);
 // Een tweede tik op + terwijl de eerste nog op verbinding wacht, is een tweede portie en krijgt haar eigen plaats; een
 // poging die mislukte, hergebruikt de hare (de regel zelf staat in tests/terugzetten.test.mjs).
 assert.match(voeding,/const operationKey = plaatsInWachtrij\(wachtSleutel\(data\), \{ bezet: \(plaats\) => Boolean\(inWachtrij\(plaats\)\), mislukt: misluktePlaatsen \}\);/);
 assert.equal(voeding.split("outbox.submit('nutrition_logs'").length-1,1,'een los product, een maaltijd in opbouw en een bewaarde maaltijd gaan allemaal door voegRijToe');
 // Zonder verbinding is een registratie in de wachtrij geen fout: ze telt als toegevoegd en vertrekt later vanzelf.
 assert.match(voeding,/if \(await staatTeWachten\(operationKey\)\) \{[^\n]*return \{ wacht: true, toevoeging \}; \}/);
 assert.match(voeding,/return Boolean\(entry && !entry\.invalid && !entry\.saved\) && await zonderVerbinding\(\);/);
 assert.match(voeding,/await voegToeEnSluit\(rijVan\(dit\.items, dit\.maaltijd, [^\n]*\), dit\.bewaar\);\n        if \(opbouw === dit\) \{ opbouw = null; tekenOpbouw\(\); \}/);
 assert.doesNotMatch(voeding,/operationKey = `nutrition-\$\{dag\}`/,'geen gedeelde plaats per dag meer');
 assert.match(voeding,/<div class="melding melding--info" id="wachtrij" role="status" hidden><\/div>/);
 assert.match(voeding,/addEventListener\('online', \(\) => \{ if \(wachtenden\(outbox, sessie\.user\.id, \{ tabel: 'nutrition_logs' \}\)\.length\) werkWachtrijBij\(\{ stil: true \}\); \}\);/);
 assert.match(voeding,/const sessie = await startSessie\(vereisSessie, document\.getElementById\('maaltijden'\), \{/);
 assert.match(lees('assets/features/client/meals.js'),/operationKey=`personal-meal-\$\{row\.id\}-\$\{outbox\.fingerprint\(fixedPayload\.data\)\}`;/);
 assert.match(lees('app/workout.html'),/const inhoud = document\.getElementById\('inhoud'\);\nconst sessie = await startSessie\(vereisSessie, inhoud\);/);
 assert.match(lees('app/workout.html'),/if \(\/niet gevonden\/\.test\(err\.message\)\) inhoud\.innerHTML = `<p class="training-leeg">\$\{escapeHtml\(t\(err\.message\)\)\}<\/p><a class="knop" href="\/app\/programma\.html">\$\{t\('Naar je trainingen'\)\}<\/a>`;\n    else toonStartFout\(inhoud, err\.message\);/);
 // Het Dagboek is sinds 22/12/2026 één kaart, geen formulier; de weekreflectie vraagt niets meer.
 assert.match(lees('app/daglog.html'),/<div id="start-fout" hidden><\/div>\s*<div id="dagboek">/);assert.match(lees('assets/features/client/pagina-daglog.js'),/const sessie=await startSessie\(vereisSessie,\$\('start-fout'\),\{verberg:\[\$\('dagboek'\)\]\}\);/);
 for(const [naam,formulier] of [['metingen','formulier']]){
  const pagina=lees(`app/${naam}.html`);
  assert.match(pagina,new RegExp(`<div id="start-fout" hidden></div>\\s*<form [^>]*id="${formulier}"`),`${naam}: het blok staat voor het formulier`);
  assert.ok(pagina.includes(`const sessie = await startSessie(vereisSessie, document.getElementById('start-fout'), { verberg: [document.getElementById('${formulier}')`),naam);
 }
 for(const naam of ['voeding','workout','daglog','metingen'])assert.doesNotMatch(lees(`app/${naam}.html`),/const sessie ?= ?await vereisSessie\(\);/,`${naam}: geen kale aanmelding meer`);
 const vandaag=lees('assets/features/client/today.js');
 assert.match(vandaag,/const wacht=await verstuurWachtende\(outbox,gebruiker\)\.catch\(\(\)=>\(\{klaar:\[\],open:wachtenden\(outbox,gebruiker\)\}\)\);/);
 assert.match(vandaag,/if\(wacht\.open\.length\)\{const blok=document\.createElement\('div'\);blok\.className='melding melding--info';blok\.id='home-wachtrij';/);
 // Geen uitleg erbij: alleen de regel en de knop.
 assert.doesNotMatch(lees('assets/features/client/wachtrij.js').replace(/\/\/[^\n]*/g,''),/Meer|uitleg|<p /);
});
