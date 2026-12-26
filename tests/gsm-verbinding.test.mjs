import test from 'node:test';
import assert from 'node:assert/strict';
import {haalBestand} from '../gsm/dienst/haal.js';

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
