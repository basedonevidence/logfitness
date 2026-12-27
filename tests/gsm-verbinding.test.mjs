import test,{beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {haalBestand} from '../gsm/dienst/haal.js';
import {ruimOp} from '../gsm/dienst/opruimen.js';

// Een nagemaakte browser: genoeg om te zien wat de telefoonversie doet als het klaarzetten hapert.
class Werker extends EventTarget{state='installing';wordt(state){this.state=state;this.dispatchEvent(new Event('statechange'));}}
const winkel=new Map();let nummer=0,herladen=0;
Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:naam=>winkel.get(naam)??null,setItem:(naam,waarde)=>winkel.set(naam,String(waarde)),removeItem:naam=>winkel.delete(naam)}});
globalThis.location={href:'https://jij.github.io/app/start.html',origin:'https://jij.github.io',pathname:'/app/start.html',reload:()=>{herladen++;}};
beforeEach(()=>{winkel.clear();herladen=0;});
// Alles afwerken wat klaarstaat, ook als de klok nagemaakt is.
const even=()=>new Promise(verder=>setImmediate(verder));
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

test('neemt de service worker een scherm niet over, dan laadt het opnieuw, maar nooit eindeloos',async t=>{
 // Zo doet Safari het met een scherm dat opgevraagd werd net voor de service worker actief werd.
 t.mock.timers.enable({apis:['setTimeout']});
 const doof=()=>({active:{postMessage(){}}}),wacht=async ms=>{await even();t.mock.timers.tick(ms);await even();};
 for(let keer=1;keer<=3;keer++){void (await verbinding({registreer:doof})).dienstKlaar();await wacht(2000);assert.equal(herladen,keer-1,'even geduld');await wacht(2000);assert.equal(herladen,keer);}
 // Een scherm van de app vraagt veel na elkaar. Elke vraag krijgt dan de melding, en geen enkele herlaadt nog.
 const op=await verbinding({registreer:doof}),meldingen=[];for(let vraag=0;vraag<3;vraag++){op.dienstKlaar().catch(fout=>meldingen.push(fout.message));await wacht(4000);}
 assert.deepEqual(meldingen,Array(3).fill('Dit duurt lang. Sluit de app en open ze opnieuw.'));assert.equal(herladen,3);
 // Een scherm dat wel overgenomen wordt, herlaadt niet. Daarna zijn er weer evenveel kansen.
 let goed=false;(await verbinding({registreer:(keer,sw)=>klaar(sw)})).dienstKlaar().then(()=>{goed=true;});await wacht(9000);assert.equal(goed,true);assert.equal(herladen,3);assert.equal(winkel.size,0);
 void (await verbinding({registreer:doof})).dienstKlaar();await wacht(4000);assert.equal(herladen,4);
});

test('is de service worker van een andere app hier nog de baas, dan gaat die weg en laadt het scherm opnieuw',async()=>{
 const baas=async naam=>{const v=await verbinding({registreer:(keer,sw)=>klaar(sw)});let weg=0;v.sw.neemOver({scriptURL:`https://jij.github.io/${naam}`,postMessage(){}});v.sw.registratie.unregister=async()=>{weg++;return true;};void sessieVan(v);await even();return {weg,aangemeld:v.sw.keren};};
 assert.deepEqual(await baas('service-worker.js'),{weg:1,aangemeld:0});assert.equal(herladen,1);
 assert.deepEqual(await baas('sw.js'),{weg:0,aangemeld:0},'die van LogFitness zelf blijft');assert.equal(herladen,1);
});

test('staat die andere app nog open in een tabblad, dan wacht het scherm tot dat dicht is, zonder te herladen',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const onze=Object.assign(new Werker(),{state:'installed',postMessage(){}}),registratie={installing:null,waiting:onze,active:{scriptURL:'https://jij.github.io/service-worker.js',postMessage(){}}};
 const v=await verbinding({registreer:()=>registratie});let klaar=false;v.dienstKlaar().then(()=>{klaar=true;});
 await even();t.mock.timers.tick(20000);await even();assert.equal(herladen,0);assert.equal(klaar,false);
 registratie.active=onze;registratie.waiting=null;onze.wordt('activated');v.sw.neemOver(onze);await even();assert.equal(klaar,true);assert.equal(herladen,0);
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
 // Een nieuwe versie kan ook net dan beginnen: terwijl de lijst opgevraagd wordt, of tussen twee kasten die weg mogen.
 for(const wanneer of ['keys','delete']){
  const net={},vraag=kast('logfit-kern-0',...alles,...(wanneer==='delete'?['logfit-kern-3']:[])),echt=vraag[wanneer];
  vraag[wanneer]=async naam=>{net.installing={};if(!vraag.namen.includes('logfit-kern-3'))vraag.namen.push('logfit-kern-3');return echt(naam);};
  await ruimOp(vraag,net,houden);assert.ok(vraag.namen.includes('logfit-kern-3'),wanneer);
 }
});
