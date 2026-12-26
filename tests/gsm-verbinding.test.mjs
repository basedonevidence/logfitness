import test from 'node:test';
import assert from 'node:assert/strict';
import {haalBestand} from '../gsm/dienst/haal.js';
import {ruimOp} from '../gsm/dienst/opruimen.js';

// Een nagemaakte browser: genoeg om te zien wat de telefoonversie doet als het klaarzetten hapert.
class Werker extends EventTarget{state='installing';wordt(state){this.state=state;this.dispatchEvent(new Event('statechange'));}}
let nummer=0;
async function verbinding({registreer,swjs=async()=>new Response('')}={}){
 const sw=registreer?Object.assign(new EventTarget(),{controller:null,registratie:null,keren:0}):undefined;
 if(sw){
  sw.getRegistration=async()=>sw.registratie||undefined;
  sw.register=async()=>registreer(++sw.keren,sw);
  sw.neemOver=werker=>{sw.registratie={active:werker,postMessage(){}};sw.controller=werker;sw.dispatchEvent(new Event('controllerchange'));};
 }
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:sw}});
 globalThis.fetch=async pad=>pad==='/sw.js'?swjs():Response.json(pad.endsWith('/sessie')?{user:{id:'ik'}}:null);
 // Elke keer een verse module: ze onthoudt of de service worker klaar is.
 return {sw,...await import(`../gsm/scherm/verbinding.js?proef=${++nummer}`)};
}
const sessieVan=({maakLokaleClient})=>{let winkel;maakLokaleClient((adres,sleutel,opties)=>{winkel=opties.auth.storage;return {};},'proef');return winkel.getItem();};
const klaar=(sw,werker=Object.assign(new Werker(),{postMessage(){}}))=>{const registratie={installing:werker,active:null};setTimeout(()=>{registratie.installing=null;registratie.active=werker;werker.wordt('activated');sw.neemOver(werker);});return registratie;};

test('wie hier voor het eerst is, wacht niet tot alles binnen is: het startscherm komt meteen',async()=>{
 const v=await verbinding({registreer:()=>new Promise(()=>{})});
 assert.equal(await Promise.race([sessieVan(v),new Promise(verder=>setTimeout(()=>verder('wacht nog'),200))]),null);
 assert.equal(await v.toestel.gebruiker(),null);assert.equal(v.sw.keren,0);
 assert.equal(await sessieVan(await verbinding()),null,'een browser zonder service worker');
 const terug=await verbinding({registreer:(keer,sw)=>klaar(sw)});terug.sw.neemOver(new Werker());
 assert.deepEqual(JSON.parse(await sessieVan(terug)),{user:{id:'ik'}},'wie al begon, krijgt zijn sessie');
});

test('breekt het klaarzetten af, dan zegt de app dat, en de volgende poging lukt',async()=>{
 const v=await verbinding({registreer:(keer,sw)=>{if(keer>1)return klaar(sw);const werker=new Werker();setTimeout(()=>werker.wordt('redundant'));return {installing:werker,active:null};}});
 await assert.rejects(v.dienstKlaar(),/Het klaarzetten brak af/);
 await v.dienstKlaar();assert.equal(v.sw.keren,2);
});

test('is de telefoon vol, dan zegt het scherm dat, en krijgt het internet niet de schuld',async()=>{
 const bericht=()=>Object.assign(new Event('message'),{data:{vol:true}});
 for(const eerst of [true,false]){
  const v=await verbinding({registreer:(keer,sw)=>{const werker=new Werker();setTimeout(()=>{if(eerst)sw.dispatchEvent(bericht());werker.wordt('redundant');if(!eerst)setTimeout(()=>sw.dispatchEvent(bericht()),10);});return {installing:werker,active:null};}});
  await assert.rejects(v.dienstKlaar(),/^Error: Er is geen plaats meer op dit toestel\.$/);
 }
});

test('van taal wisselen herlaadt het scherm pas als de service worker aangemeld is, maar blijft er niet op wachten',async()=>{
 const wacht=ms=>new Promise(verder=>setTimeout(verder,ms));
 let aan;const v=await verbinding({registreer:(keer,sw)=>new Promise(verder=>{aan=()=>verder(klaar(sw));})}),bezig=v.dienstKlaar();
 let weg=false;const mag=v.magWeg(400).then(()=>{weg=true;});
 await wacht(40);assert.equal(weg,false,'de aanmelding loopt nog');
 aan();await mag;assert.equal(weg,true);await bezig;
 await (await verbinding({registreer:()=>klaar()})).magWeg(400);
 const traag=await verbinding({registreer:()=>new Promise(()=>{})});void traag.dienstKlaar();const t0=Date.now();await traag.magWeg(50);assert.ok(Date.now()-t0<300,'een traag net');
 const stuk=await verbinding({registreer:()=>{throw new TypeError('Failed to register a ServiceWorker');}});stuk.dienstKlaar().catch(()=>{});await stuk.magWeg(400);
});

test('komt er een tijd niets meer bij, dan zegt het scherm dat, en het klaarzetten loopt verder',async()=>{
 const wacht=ms=>new Promise(verder=>setTimeout(verder,ms)),bericht=()=>Object.assign(new Event('message'),{data:{klaarzetten:.5}});
 let verder;const werker=Object.assign(new Werker(),{postMessage(){}}),registratie={installing:werker,active:null};
 const v=await verbinding({registreer:(keer,sw)=>{verder=()=>{registratie.installing=null;registratie.active=werker;werker.wordt('activated');sw.neemOver(werker);};return registratie;}});
 let gezegd=0;const bezig=v.wachtOpDienst(()=>gezegd++,60);
 for(let i=0;i<4;i++){await wacht(30);v.sw.dispatchEvent(bericht());}
 assert.equal(gezegd,0,'er komt nog altijd iets binnen');
 await wacht(120);assert.equal(gezegd,1);
 verder();await bezig;await wacht(90);assert.equal(gezegd,1,'daarna zwijgt het');
 const stuk=await verbinding({registreer:()=>{const w=new Werker();setTimeout(()=>w.wordt('redundant'));return {installing:w,active:null};}});
 await assert.rejects(stuk.wachtOpDienst(()=>gezegd++,250),/Het klaarzetten brak af/);await wacht(300);assert.equal(gezegd,1,'na een fout ook');
});

test('zonder internet vraagt de app niet om een andere browser, en na een hapering gaat ze gewoon verder',async()=>{
 const weiger=()=>{throw new TypeError('Failed to register a ServiceWorker');};
 for(const swjs of [async()=>{throw new TypeError('Failed to fetch');},async()=>new Response('',{status:503})]){
  const v=await verbinding({registreer:weiger,swjs});
  await assert.rejects(v.dienstKlaar(),fout=>fout.code===undefined&&/Geen internet/.test(fout.message));
 }
 const even=await verbinding({registreer:(keer,sw)=>keer===1?weiger():klaar(sw)});await even.dienstKlaar();assert.equal(even.sw.keren,2);
 await assert.rejects((await verbinding({registreer:weiger})).dienstKlaar(),{code:'GEEN_DIENST'},'dit venster laat geen service worker toe');
 await assert.rejects((await verbinding()).dienstKlaar(),{code:'GEEN_DIENST'},'deze browser kent geen service worker');
});

test('een bestand voor de voorraad: enkele pogingen, en een doorgestuurd adres geeft een gewoon antwoord',async()=>{
 const pauze=async()=>{},na=(mislukt,goed)=>{let keer=0;return async()=>{if(++keer<=mislukt)throw new TypeError('Failed to fetch');return goed();};};
 assert.equal(await (await haalBestand('/a.js',{},{haal:na(2,()=>new Response('a')),pauze})).text(),'a');
 await assert.rejects(haalBestand('/a.js',{},{haal:na(3,()=>new Response('a')),pauze}),/Failed to fetch/);
 await assert.rejects(haalBestand('/a.js',{},{haal:async()=>new Response('',{status:404}),pauze}),/\/a\.js: 404/);
 const gezien=[];await haalBestand('/a.js',{integrity:'sha256-x'},{haal:async(...wat)=>{gezien.push(wat);return new Response('a');},pauze});assert.deepEqual(gezien,[['/a.js',{integrity:'sha256-x'}]]);
 // Cloudflare Pages stuurt /app/start.html door naar /app/start. Een browser weigert zo'n antwoord voor een pagina.
 const doorgestuurd=()=>Object.defineProperty(new Response('<h1>x</h1>',{headers:{'Content-Type':'text/html; charset=utf-8'}}),'redirected',{value:true});
 const antwoord=await haalBestand('/app/start.html',{},{haal:async()=>doorgestuurd(),pauze});
 assert.equal(antwoord.redirected,false);assert.equal(antwoord.headers.get('Content-Type'),'text/html; charset=utf-8');assert.equal(await antwoord.text(),'<h1>x</h1>');
});

test('de voorraad van een vorige versie gaat weg, maar nooit die van een versie die klaarstaat',async()=>{
 const kast=(...namen)=>({namen,keys:async()=>[...namen],delete:async naam=>{namen.splice(namen.indexOf(naam),1);return true;}});
 const houden=['logfit-kern-2','logfit-beeld-a','logfit-fotos'],alles=['logfit-kern-1','logfit-kern-2','logfit-beeld-a','logfit-fotos','van-een-andere-app'];
 const gewoon=kast(...alles);await ruimOp(gewoon,{},houden);assert.deepEqual(gewoon.namen,alles.slice(1));
 for(const bezig of [{waiting:{}},{installing:{}}]){const nieuwer=kast(...alles,'logfit-kern-3');await ruimOp(nieuwer,bezig,houden);assert.ok(nieuwer.namen.includes('logfit-kern-3'));}
 // Begint er net dan een nieuwe versie, dan staat haar kast nog niet in de lijst die al opgevraagd was.
 const net={},vraag=kast(...alles);const keys=vraag.keys;vraag.keys=async()=>{const uit=await keys();net.installing={};vraag.namen.push('logfit-kern-3');return uit;};
 await ruimOp(vraag,net,houden);assert.ok(vraag.namen.includes('logfit-kern-3'));
});
