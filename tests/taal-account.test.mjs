import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal,t,taal,TAAL_SLEUTEL,WACHT_SLEUTEL,zetTaal,neemTaalOver,opgeslagenTaal,wachtendeTaal,wisWachtendeTaal,bewaardeTaal} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en-account.js';
import basis from '../assets/i18n/en.js';
import {controleerDeel,controleerVertalingen,lees} from './helpers/taal-sleutels.mjs';
import {taalBesluit} from '../assets/ui/taal-besluit.js';
import {volgAccountTaal,inVeld} from '../assets/ui/taal-account.js';
import {taalknopHtml,TAAL_KORT,CONCEPT_PAGINAS,CONCEPT_WACHT_MS,BEWAARD_GEBEURTENIS,isGewijzigd,volgInvoer,vroegeInvoer,koppelTaalknop,plaatsTaalknop} from '../assets/ui/taalknop.js';
import {brandbarHtml,formatDate} from '../assets/ui/shell.js';
import {CONSENT_SCOPES,AI_SCOPES,consentState,consentEvent,aiKeuze} from '../assets/features/client/consent-model.js';
import {handoffMelding} from '../assets/features/client/kookboek-model.js';
import {isLaadtekst} from '../assets/ui/vloei.js';
import {VOORKEUREN} from '../assets/features/client/voorkeuren-model.js';

// Taalkeuze, fase 3 (19/11/2026): de taalkeuze rechtsboven, de taal bij het account, en de accountpagina, de
// metingen, de coachfeedback en de brug naar het kookboek in het Engels. De harde eis blijft: met Nederlands
// verandert er niets, en het coachportaal krijgt geen taalkeuze.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
// Een opslag zoals die van de browser, voor de duur van één test.
async function metOpslag(werk,begin={}){
 const eerder=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const kluis=new Map(Object.entries(begin));
 const opslag={getItem:k=>kluis.has(k)?kluis.get(k):null,setItem:(k,v)=>{kluis.set(k,String(v));},removeItem:k=>{kluis.delete(k);}};
 Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:opslag});
 try{return await werk(kluis,opslag);}
 finally{if(eerder)Object.defineProperty(globalThis,'localStorage',eerder);else delete globalThis.localStorage;}
}

// --- Volledigheid van het woordenboek ----------------------------------------------------------------------------
const SCRIPTS=['assets/ui/taalknop.js','assets/features/client/account.js','assets/features/client/feedback.js','assets/features/client/kookboek-handoff.js'];
const PAGINAS=['app/metingen.html','app/feedback.html','app/kookboek.html'];
// Tekst die via een variabele door t() gaat, wordt hier uit haar bron gehaald: verandert de Nederlandse tekst, dan
// faalt deze test tot het woordenboek volgt.
function dynamischeSleutels(){
 const uit=[];
 // De accountpagina draagt geen data-t (tests/taal.test.mjs eist dat): haar vaste tekst wordt door het script vertaald.
 const accountPagina=lees('app/account.html');
 for(const stuk of ['<title>Account en gegevens — MDK</title>','<p class="eyebrow">Jouw account</p>','<h1>Jouw gegevens.</h1>','<p class="stil">Je instellingen laden…</p>']){assert.ok(accountPagina.includes(stuk),stuk);uit.push(stuk.replace(/<[^>]+>/g,''));}
 assert.doesNotMatch(accountPagina,/\sdata-t[\s>=-]/);
 const account=lees('assets/features/client/account.js');
 assert.match(account,/\nvertaalVasteTekst\(document,\[document\.querySelector\('main'\)\]\);\n/);
 // De twee onderwerpen, hun tekst en hun stand (consent-model.js): in het Nederlands in de code, vertaald bij het tonen.
 for(const scope of CONSENT_SCOPES)uit.push(scope.title,scope.text);
 for(const stuk of ['<legend>${t(scope.title)}</legend><p>${e(t(scope.text))}</p>',"t('Geregistreerd: {stand}',{stand:t(state[scope.key].label)})",'renderError(t(error.message))'])assert.ok(account.includes(stuk),stuk);
 const standen=[consentState([]),consentState([{data:{consent_1:'ja',consent_2_export:'nee'}}]),consentState([{data:{consent_1:'nee'}},{data:{consent_1:'ja'}}])];
 for(const stand of standen)for(const {label} of Object.values(stand))uit.push(label);
 assert.throws(()=>consentEvent({consent_1:'ja'},consentState([]),'x'),fout=>{uit.push(fout.message);return true;});
 // De context en de vervangtekst van een eerdere registratie.
 uit.push(consentEvent({consent_1:'ja',consent_2_export:'nee'},consentState([]),'x').context,aiKeuze('ai_maaltijd',true,'x').context);
 for(const tekst of ['Deze eerdere registratie bevat geen contexttekst.','De exacte tekst is niet bij deze eerdere registratie opgeslagen.']){assert.ok(account.includes(`||'${tekst}'))`),tekst);uit.push(tekst);}
 // De regels van de AI-schakelaars staan al in het woordenboek van fase 1; de accountpagina toont ze in haar geschiedenis.
 for(const scope of AI_SCOPES)assert.ok(Object.hasOwn(basis,scope.title),scope.title);
 assert.ok(account.includes('e(t(row.data?.scope_text?.[scope.key]||scope.title))'));
 // De metingen: de namen van de velden in een melding.
 const metingen=lees('app/metingen.html');
 const velden=[...metingen.matchAll(/\{ id: '[a-z]+',\s*veld: '[a-z_]+',[^}]*label: '([^']+)' \}/g)].map(m=>m[1]);
 assert.equal(velden.length,8);assert.ok(metingen.includes('veld: t(v.label)'));
 uit.push(...velden);
 // De brug naar het kookboek: de meldingen uit kookboek-model.js.
 const brug=lees('assets/features/client/kookboek-handoff.js');
 assert.ok(brug.includes('kop.textContent=t(m.titel)')&&brug.includes('${e(t(m.uitleg))}'));
 for(const code of ['KOOKBOEK_NOT_CONFIGURED','AUTH_REQUIRED','RATE_LIMITED','OFFLINE','MISLUKT']){const melding=handoffMelding(code);uit.push(melding.titel,melding.uitleg);}
 return uit;
}

test('volledigheid: elke tekst van de taalkeuze, de accountpagina, de metingen, de feedback en de kookboekbrug staat in het woordenboek, en het woordenboek bevat niets ongebruikts',()=>{
 const gebruikt=controleerDeel({naam:'en-account.js',woordenboek,scripts:SCRIPTS,paginas:PAGINAS,dynamisch:dynamischeSleutels(),minimum:110});
 assert.equal(Object.keys(woordenboek).length,gebruikt.size);
 // Het inlogscherm gebruikt het woord "Taal" ook; dat staat (met dezelfde vertaling) in het woordenboek van fase 1.
 assert.equal(basis.Taal,woordenboek.Taal);
});

test('het woordenboek: zelfde plaatshouders en opmaak, geen emoji, geen gedachtestreepjes, Brits Engels, laadteksten herkenbaar',()=>{
 controleerVertalingen('en-account.js',woordenboek);
 const bron=lees('assets/i18n/en-account.js');
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>m[2]);
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(en,en.trim(),nl);
  assert.doesNotMatch(en,/\b(?:program|programs|recognize|recognizes|color|favorite|canceled|center|pseudonymized)\b/i,en);
  // Een regel die in het Nederlands op een punt, vraagteken of beletselteken eindigt, doet dat in het Engels ook.
  assert.equal(/[.?…]$/.test(en),/[.?…]$/.test(nl),`slotteken: ${nl}`);
 }
 for(const nl of ['Je instellingen laden…','Feedback laden…','Laden…']){assert.equal(isLaadtekst({textContent:nl}),true,nl);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true,woordenboek[nl]);}
});

test('Nederlands blijft exact wat het was; Engels komt uit het woordenboek',async()=>{
 // De modellen geven dezelfde Nederlandse tekst als voorheen: ze kennen de taal niet.
 assert.deepEqual(CONSENT_SCOPES.map(scope=>scope.title),['Gegevens voor je coaching','Gegevens voor systeemverbetering']);
 assert.equal(consentState([]).consent_1.label,'Nog geen keuze geregistreerd');
 assert.deepEqual(handoffMelding('OFFLINE'),{titel:'Geen verbinding.',uitleg:'Controleer je internetverbinding en probeer opnieuw.'});
 for(const pad of ['assets/features/client/consent-model.js','assets/features/client/kookboek-model.js'])assert.doesNotMatch(lees(pad),/taal\.js|\bt\(/,`${pad} blijft zonder taal`);
 // In het Nederlands geeft t() elke sleutel van dit deel ongewijzigd terug, ook met waarden.
 assert.equal(taal(),'nl');
 for(const nl of Object.keys(woordenboek))assert.equal(t(nl),nl);
 assert.equal(t('{veld}: waarde buiten bereik ({min}–{max}).',{veld:t('Gewicht'),min:30,max:200}),'Gewicht: waarde buiten bereik (30–200).');
 assert.equal(t('Versie {versie} · {bron}',{versie:'2026-09-09-v2-draft',bron:'app-account'}),'Versie 2026-09-09-v2-draft · app-account');
 assert.equal(t('Meting van {datum} opgeslagen.',{datum:'wo 18 nov 2026'}),'Meting van wo 18 nov 2026 opgeslagen.');
 assert.equal(t('Vet {waarde}%',{waarde:'15,2'}),'Vet 15,2%');
 // Wat bewaard wordt, blijft Nederlands, in elke taal.
 await inEngels(()=>{
  const registratie=consentEvent({consent_1:'ja',consent_2_export:'nee'},consentState([]),'x');
  assert.equal(registratie.scope_text.consent_1,CONSENT_SCOPES[0].text);assert.equal(registratie.context,'MDK Personal Coaching · accountinstellingen');
  assert.equal(t(CONSENT_SCOPES[0].title),'Data for your coaching');
  assert.equal(t(consentState([]).consent_1.label),'No choice recorded yet');
  assert.equal(t('{veld}: waarde buiten bereik ({min}–{max}).',{veld:t('Gewicht'),min:30,max:200}),'Weight: value out of range (30 to 200).');
  assert.equal(t(handoffMelding('OFFLINE').titel),'No connection.');
  // Een tekst uit een oudere registratie die niet in het woordenboek staat, blijft zoals ze bewaard is.
  assert.equal(t('Een oudere toestemmingstekst van 2025.'),'Een oudere toestemmingstekst van 2025.');
  // De datum van een registratie volgt de taal.
  assert.equal(formatDate('2026-11-18'),'18 Nov 2026');
 });
 assert.equal(formatDate('2026-11-18'),'18 nov 2026');
 // De pagina's zelf: de Nederlandse tekst staat er nog letterlijk, met alleen een merkteken erbij.
 const metingen=lees('app/metingen.html');
 for(const stuk of ['<h1 data-t>Metingen</h1>','>Gewicht en Tanita-scan. Eén meting per dag — opnieuw opslaan overschrijft.</p>','<label for="gewicht" data-t>Gewicht (kg)</label>','placeholder="76,5"','<button class="knop" id="knop-opslaan" type="submit" data-t>Meting opslaan</button>',"replace('.', taal() === 'nl' ? ',' : '.')",'new Intl.DateTimeFormat(locale(),'])assert.ok(metingen.includes(stuk),stuk);
 assert.match(metingen,/\n    vertaalPagina\(document\);\n/);
 for(const pad of [...PAGINAS,'app/account.html'])assert.match(lees(pad),/<html lang="nl">/,pad);
 for(const pad of ['assets/features/client/feedback.js','assets/features/client/kookboek-handoff.js'])assert.match(lees(pad),/\nvertaalPagina\(document\);\n/,pad);
 // De tijd van een registratie op de accountpagina volgt de taal; in het Nederlands is dat nl-BE zoals voorheen.
 assert.ok(lees('assets/features/client/account.js').includes("toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'})"));
});

// --- De taal bij het account: welke taal wint ---------------------------------------------------------------------
const niets={zetBrowser:null,bewaarAccount:null,wisWacht:false,herladen:false};
test('taalBesluit: een eigen keuze die nog wacht, wint en gaat naar het account',()=>{
 assert.deepEqual(taalBesluit({browser:'en',wacht:'en',account:null,actief:'en'}),{...niets,bewaarAccount:'en'});
 assert.deepEqual(taalBesluit({browser:'en',wacht:'en',account:'nl',actief:'en'}),{...niets,bewaarAccount:'en'},'ook als het account iets anders zegt');
 assert.deepEqual(taalBesluit({browser:'nl',wacht:'nl',account:'en',actief:'nl'}),{...niets,bewaarAccount:'nl'},'terug naar Nederlands is ook een keuze');
 // Staat ze al bij het account (het antwoord van een eerdere poging ging verloren), dan verdwijnt alleen het merkteken.
 assert.deepEqual(taalBesluit({browser:'en',wacht:'en',account:'en',actief:'en'}),{...niets,wisWacht:true});
 // Nooit herladen voor een eigen keuze: de pagina staat al in die taal.
 for(const account of [null,'nl','en'])assert.equal(taalBesluit({browser:'en',wacht:'en',account,actief:'en'}).herladen,false);
});

test('taalBesluit: zonder eigen keuze wint het account, met hoogstens één herlading en alleen als de taal echt verschilt',()=>{
 // Een nieuw toestel of na uitloggen: de browser heeft niets.
 assert.deepEqual(taalBesluit({browser:null,account:'en',actief:'nl'}),{...niets,zetBrowser:'en',herladen:true});
 assert.deepEqual(taalBesluit({browser:null,account:'nl',actief:'nl'}),niets,'Nederlands is al de standaard: niets te doen');
 // De browser heeft een andere taal dan het account (op een ander toestel gewisseld).
 assert.deepEqual(taalBesluit({browser:'nl',account:'en',actief:'nl'}),{...niets,zetBrowser:'en',herladen:true});
 assert.deepEqual(taalBesluit({browser:'en',account:'nl',actief:'en'}),{...niets,zetBrowser:'nl',herladen:true});
 // Na die ene herlading staan browser en account gelijk: er gebeurt niets meer, dus geen herlaadlus.
 assert.deepEqual(taalBesluit({browser:'en',account:'en',actief:'en'}),niets);
 assert.deepEqual(taalBesluit({browser:'nl',account:'nl',actief:'nl'}),niets);
 // De pagina staat al in de taal van het account (het inlogscherm nam ze net over): overnemen zonder herladen.
 assert.deepEqual(taalBesluit({browser:null,account:'en',actief:'en'}),{...niets,zetBrowser:'en'});
 // Elke uitkomst met herladen leidt na het overnemen tot een stand zonder herladen.
 for(const browser of [null,'nl','en'])for(const account of ['nl','en'])for(const actief of ['nl','en']){
  const eerste=taalBesluit({browser,account,actief});
  if(!eerste.zetBrowser){assert.equal(eerste.herladen,false);continue;}
  assert.deepEqual(taalBesluit({browser:eerste.zetBrowser,account,actief:eerste.zetBrowser}),niets,`${browser} ${account} ${actief}`);
 }
});

test('taalBesluit: een keuze van voor de taal bij het account gaat naar het account; rommel telt niet',()=>{
 assert.deepEqual(taalBesluit({browser:'en',account:null,actief:'en'}),{...niets,bewaarAccount:'en'});
 assert.deepEqual(taalBesluit({browser:'nl',account:null,actief:'nl'}),{...niets,bewaarAccount:'nl'});
 assert.deepEqual(taalBesluit({browser:null,account:null,actief:'nl'}),niets,'niemand koos iets: het account blijft leeg');
 assert.deepEqual(taalBesluit(),niets);
 // Een merkteken zonder de keuze erbij, of met een andere taal dan de browser: het merkteken vervalt en het account wint.
 assert.deepEqual(taalBesluit({browser:null,wacht:'en',account:'nl',actief:'nl'}),{...niets,wisWacht:true});
 assert.deepEqual(taalBesluit({browser:'nl',wacht:'en',account:'en',actief:'nl'}),{...niets,wisWacht:true,zetBrowser:'en',herladen:true});
 assert.deepEqual(taalBesluit({browser:'en',wacht:'fr',account:null,actief:'en'}),{...niets,wisWacht:true,bewaarAccount:'en'});
 // Een onbekende taal bij het account of in de browser telt als geen taal.
 assert.deepEqual(taalBesluit({browser:'en',account:'fr',actief:'en'}),{...niets,bewaarAccount:'en'});
 assert.deepEqual(taalBesluit({browser:'de',account:'en',actief:'nl'}),{...niets,zetBrowser:'en',herladen:true});
 // De talen zijn die van de voorkeuren bij het account.
 assert.deepEqual([...VOORKEUREN.taal],['nl','en']);
 assert.doesNotMatch(lees('assets/ui/taal-besluit.js'),/^import |localStorage|document|location|navigator/m,'pure logica, zonder browser');
});

test('zetTaal zet het merkteken van een eigen keuze; de taal van het account overnemen doet dat niet',async()=>{
 assert.equal(WACHT_SLEUTEL,'mdk2-taal-wacht','begint met mdk2-: uitloggen wist het mee');
 await metOpslag(kluis=>{
  assert.equal(opgeslagenTaal(),null);assert.equal(wachtendeTaal(),null);assert.equal(bewaardeTaal(),'nl');
  assert.equal(zetTaal('en'),true);
  assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(kluis.get(WACHT_SLEUTEL),'en');
  assert.equal(opgeslagenTaal(),'en');assert.equal(wachtendeTaal(),'en');
  wisWachtendeTaal();assert.equal(kluis.has(WACHT_SLEUTEL),false);assert.equal(opgeslagenTaal(),'en','de keuze zelf blijft');
  assert.equal(zetTaal('nl'),true);assert.equal(wachtendeTaal(),'nl');
  // Het account overnemen: de taal in de browser, zonder merkteken (en een eerder merkteken vervalt).
  assert.equal(neemTaalOver('en'),true);assert.equal(opgeslagenTaal(),'en');assert.equal(wachtendeTaal(),null);
  assert.equal(neemTaalOver('fr'),false);assert.equal(zetTaal('fr'),false);assert.equal(opgeslagenTaal(),'en');
  kluis.set(WACHT_SLEUTEL,'fr');assert.equal(wachtendeTaal(),null);kluis.set(TAAL_SLEUTEL,'EN');assert.equal(opgeslagenTaal(),null);
 });
 // Een opslag die weigert: geen fout, en niets overgenomen.
 const eerder=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem(){throw new Error('geblokkeerd');},setItem(){throw new Error('geblokkeerd');},removeItem(){throw new Error('geblokkeerd');}}});
  assert.equal(neemTaalOver('en'),false);assert.equal(zetTaal('en'),false);assert.equal(opgeslagenTaal(),null);assert.equal(wachtendeTaal(),null);wisWachtendeTaal();
  // Lukt alleen het merkteken niet, dan werkt de keuze toch in deze browser.
  const kluis=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:k=>kluis.get(k)??null,setItem(k,v){if(k===WACHT_SLEUTEL)throw new Error('vol');kluis.set(k,v);}}});
  assert.equal(zetTaal('en'),true);assert.equal(kluis.get(TAAL_SLEUTEL),'en');
 }finally{if(eerder)Object.defineProperty(globalThis,'localStorage',eerder);else delete globalThis.localStorage;}
});

// Nagebootste diensten: het account met zijn taal, en wat er bewaard wordt.
function diensten(account,{faalt=false}={}){
 const bewaard=[];
 return {bewaard,leesVoorkeuren:async()=>({taal:account,lichaam:null}),bewaarVoorkeur:async(naam,waarde)=>{if(faalt)throw new Error('Je keuze is niet bewaard. Probeer het zo opnieuw.');bewaard.push([naam,waarde]);return true;}};
}
test('volgAccountTaal: een keuze in de browser gaat naar het account; lukt dat niet, dan blijft ze lokaal werken en wachten',async()=>{
 await metOpslag(async kluis=>{
  // Engels gekozen (rechtsboven, op Meer of op het inlogscherm): het account krijgt de keuze, het merkteken verdwijnt.
  zetTaal('en');
  const d=diensten(null);let herladen=0;
  const gedaan=await volgAccountTaal({diensten:d,herlaad:()=>{herladen++;}});
  assert.deepEqual(d.bewaard,[['taal','en']]);assert.equal(gedaan.bewaard,true);assert.equal(herladen,0);
  assert.equal(kluis.has(WACHT_SLEUTEL),false);assert.equal(kluis.get(TAAL_SLEUTEL),'en');
  // Daarna staan browser en account gelijk: geen verzoek meer.
  const rustig=diensten('en');await volgAccountTaal({diensten:rustig,herlaad:()=>{herladen++;}});
  assert.deepEqual(rustig.bewaard,[]);assert.equal(herladen,0);
  // Geen verbinding: de keuze blijft in de browser staan en het merkteken blijft wachten op een volgende pagina.
  zetTaal('nl');
  await assert.rejects(volgAccountTaal({diensten:diensten('en',{faalt:true})}),/niet bewaard/);
  assert.equal(kluis.get(TAAL_SLEUTEL),'nl');assert.equal(kluis.get(WACHT_SLEUTEL),'nl');
  const later=diensten('en');await volgAccountTaal({diensten:later});
  assert.deepEqual(later.bewaard,[['taal','nl']]);assert.equal(kluis.has(WACHT_SLEUTEL),false);
  // Koos de klant tijdens het bewaren iets anders, dan blijft dat nieuwe merkteken staan.
  zetTaal('en');
  const traag={leesVoorkeuren:async()=>({taal:'nl'}),bewaarVoorkeur:async()=>{zetTaal('nl');return true;}};
  await volgAccountTaal({diensten:traag});assert.equal(kluis.get(WACHT_SLEUTEL),'nl');
 });
});

test('volgAccountTaal: de taal van het account komt in een browser die er geen of een andere heeft, met één herlading',async()=>{
 await metOpslag(async kluis=>{
  // Na uitloggen en opnieuw aanmelden, of op een ander toestel: de browser heeft niets, het account zegt Engels.
  const d=diensten('en');let herladen=0;const herlaad=()=>{herladen++;};
  const gedaan=await volgAccountTaal({diensten:d,herlaad});
  assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(kluis.has(WACHT_SLEUTEL),false,'overnemen is geen eigen keuze');
  assert.equal(herladen,1);assert.equal(gedaan.herladen,true);assert.deepEqual(d.bewaard,[]);
  // Op het inlogscherm volgt toch al een nieuwe pagina: overnemen zonder herladen.
  kluis.clear();
  await volgAccountTaal({diensten:diensten('en'),herlaad,magHerladen:false});
  assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(herladen,1);
  // Een Nederlandstalig account in een browser zonder keuze: niets te doen.
  kluis.clear();
  await volgAccountTaal({diensten:diensten('nl'),herlaad});assert.equal(kluis.size,0);assert.equal(herladen,1);
  // Niemand aangemeld of geen voorkeuren: niets te doen.
  await volgAccountTaal({diensten:{leesVoorkeuren:async()=>null,bewaarVoorkeur:async()=>{throw new Error('mag niet');}},herlaad});assert.equal(herladen,1);
 });
 // Een browser die niets bewaart: de taal kan niet overgenomen worden, dus ook niet herladen (anders blijft dat duren).
 const eerder=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:()=>null,setItem(){throw new Error('geblokkeerd');},removeItem(){}}});
  let herladen=0;const gedaan=await volgAccountTaal({diensten:diensten('en'),herlaad:()=>{herladen++;}});
  assert.equal(herladen,0);assert.equal(gedaan.overgenomen,false);
 }finally{if(eerder)Object.defineProperty(globalThis,'localStorage',eerder);else delete globalThis.localStorage;}
 // De schil herlaadt niet onder de handen van wie al in een invulveld staat; de taal geldt dan vanaf de volgende pagina.
 assert.equal(inVeld({activeElement:{matches:kiezer=>kiezer.startsWith('input,textarea,select')}}),true);
 assert.equal(inVeld({activeElement:{matches:()=>false}}),false);assert.equal(inVeld({activeElement:null}),false);assert.equal(inVeld(null),false);
 assert.match(lees('assets/ui/taal-account.js'),/volgAccountTaal\(\{herlaad:\(\)=>\{if\(!inVeld\(\)\)location\.reload\(\);\}\}\)\.catch\(\(\)=>null\)/);
 // De module laadt de diensten pas wanneer ze nodig zijn, en nooit vanuit de vaste imports van de schil.
 const bron=lees('assets/ui/taal-account.js');
 assert.match(bron,/const d=diensten\|\|await import\('\.\.\/services\/index\.js'\);/);
 assert.doesNotMatch(bron,/^import [^\n]*services/m);
});

// --- De taalknop ---------------------------------------------------------------------------------------------------
test('de taalknop: twee korte knoppen met de gekozen taal aangeduid, toegankelijk, en de naam van elke taal in haar eigen taal',async()=>{
 assert.deepEqual({...TAAL_KORT},{nl:'NL',en:'EN'});
 const nl=taalknopHtml();
 assert.equal(nl,'<span class="taalknop" role="group" aria-label="Taal"><button type="button" data-taal="nl" lang="nl" title="Nederlands" aria-label="Nederlands (NL)" aria-pressed="true">NL</button><button type="button" data-taal="en" lang="en" title="English" aria-label="English (EN)" aria-pressed="false">EN</button></span>');
 await inEngels(()=>{
  const en=taalknopHtml();
  assert.match(en,/role="group" aria-label="Language"/);
  assert.match(en,/data-taal="nl" lang="nl" title="Nederlands" aria-label="Nederlands \(NL\)" aria-pressed="false">NL</,'de naam van een taal wordt niet vertaald');
  assert.match(en,/data-taal="en" lang="en" title="English" aria-label="English \(EN\)" aria-pressed="true">EN</);
 });
 // Het inlogscherm van de klant draagt dezelfde knoppen al in zijn HTML, rechtsboven.
 assert.ok(lees('app/login.html').includes(`<main class="scherm inlog">\n${taalknopHtml({actief:'nl',inlog:true})}\n`));
 assert.match(lees('assets/ui/login.css'),/\.taalknop--inlog \{\n  position: absolute;\n  top: calc\(8px \+ env\(safe-area-inset-top\)\);\n  right: calc\(12px \+ env\(safe-area-inset-right\)\);/);
 // De balk in de HTML van de pagina's blijft wat hij was: de schil zet de knoppen er bij het starten in.
 assert.doesNotMatch(brandbarHtml(false),/taalknop/);
 // De stijl: 44 px hoog, smaller op een smal scherm, en een plaatshouder tot de knoppen er staan.
 const css=lees('assets/stijl.css');
 assert.match(css,/\n\.mdk-shell--client \.taalknop button,\.mdk-shell--client \.brandbar-kant--rechts:not\(:has\(\.taalknop\)\)::before,\.mdk-shell--client \.brandbar-kant--rechts:not\(:has\(\.taalknop\)\)::after\{flex:0 1 auto;width:36px;min-width:26px;box-sizing:border-box;height:44px;min-height:44px;/);
 assert.match(css,/\n\.mdk-shell--client \.taalknop button\[aria-pressed="true"\]\{color:var\(--accent\)\}\n/);
 for(const regel of css.split('\n').filter(regel=>regel.includes('taalknop')&&!regel.startsWith('/*')&&!regel.startsWith(' ')))assert.match(regel,/^\.mdk-shell--client /,regel);
});

test('de taalknop staat alleen in de klant-app: de schil laadt hem nooit aan de coach-kant, en het coachportaal kent hem niet',()=>{
 const schil=lees('assets/ui/shell.js');
 assert.match(schil,/\n const klant=!\['coach','admin'\]\.includes\(role\);\n if\(klant\)import\('\.\/taal-account\.js'\)\.then\(module=>module\.volgAccountTaalEens\(\)\)\.catch\(\(\)=>\{\}\);\n const taalknop=klant\?import\('\.\/taalknop\.js'\)\.catch\(\(\)=>null\):null;\n/);
 assert.match(schil,/\n if\(!coach\)\{\n  const omgeving=brand\.querySelector\('#mdk-environment'\);if\(omgeving\)brand\.querySelector\('\.brandbar-kant'\)\?\.append\(omgeving\);\n/);
 assert.match(schil,/taalknop\?\.then\(module=>\{if\(!module\?\.plaatsTaalknop\(brand,\{meld:tekst=>toast\(tekst,\{error:true\}\)\}\)\)[^\n]*\}\)\.catch\(\(\)=>\{\}\);\n/,'een fout in de taalkeuze houdt de schil nooit tegen');
 assert.doesNotMatch(schil,/^import [^\n]*(taalknop|taal-account|taal-besluit)/m,'achteraf ingeladen: de coach-kant haalt ze niet op');
 for(const pad of ['coach/login.html','coach/index.html','coach/beheer.html'])assert.doesNotMatch(lees(pad),/taalknop|taal-account|data-taal/,pad);
 // Het inlogscherm: alleen aan de klantkant, en de taal van het account volgt na het aanmelden zonder herladen.
 const login=lees('assets/features/auth/login.js');
 assert.match(login,/async function volgTaalVanAccount\(\) \{\n  if \(coach\) return;\n/);
 assert.match(login,/await Promise\.race\(\[volgAccountTaal\(\{ magHerladen: false \}\), new Promise\(klaar => setTimeout\(klaar, 2000\)\)\]\);/);
 assert.match(login,/if \(!coach\) \{ await volgTaalVanAccount\(\); location\.href = /);
 // De keuze op Meer blijft staan en werkt via dezelfde zetTaal().
 assert.match(lees('assets/features/client/more.js'),/if\(zetTaal\(knop\.dataset\.taal\)\)location\.reload\(\);/);
});

// Nagebootste velden en knoppen: genoeg voor de logica van de taalknop.
const veld=velden=>({isConnected:true,disabled:false,matches:()=>true,...velden});
test('niet-bewaarde invoer: alleen een veld dat de klant zelf aanraakte en dat anders staat dan toen het getekend werd',()=>{
 assert.equal(isGewijzigd(veld({tagName:'TEXTAREA',type:'textarea',value:'Hallo',defaultValue:''})),true);
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'text',value:'82,4',defaultValue:'82,4'})),false,'onveranderd');
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'text',value:'',defaultValue:''})),false,'getypt en weer gewist');
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'text',value:'',defaultValue:'Bakker'})),true,'leeggemaakt is ook een wijziging');
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'text',value:'x',defaultValue:'',isConnected:false})),false,'het veld staat niet meer op de pagina (bewaard en opnieuw getekend)');
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'text',value:'x',defaultValue:'',disabled:true})),false);
 // Bladeren en zoeken is geen invoer.
 for(const type of ['date','week','search','hidden'])assert.equal(isGewijzigd(veld({tagName:'INPUT',type,value:'2026-11-19',defaultValue:''})),false,type);
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'radio',checked:true,defaultChecked:false})),true);
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'checkbox',checked:true,defaultChecked:true})),false);
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'file',files:{length:1}})),true);
 assert.equal(isGewijzigd(veld({tagName:'INPUT',type:'file',files:{length:0}})),false);
 // Een keuzelijst: zonder aangeduide standaard is de eerste keuze de standaard.
 const opties=(...gekozen)=>gekozen.map(([selected,defaultSelected])=>({selected,defaultSelected}));
 assert.equal(isGewijzigd(veld({tagName:'SELECT',type:'select-one',selectedIndex:0,options:opties([true,false],[false,false])})),false);
 assert.equal(isGewijzigd(veld({tagName:'SELECT',type:'select-one',selectedIndex:1,options:opties([false,false],[true,false])})),true);
 assert.equal(isGewijzigd(veld({tagName:'SELECT',type:'select-one',selectedIndex:1,options:opties([false,false],[true,true])})),false);
 assert.equal(isGewijzigd(veld({tagName:'DIV',textContent:' tekst '})),true,'een vrij tekstvak');
 assert.equal(isGewijzigd(null),false);
 // Volgen: alleen velden waar een invoer- of wijzigingsgebeurtenis van komt, tellen mee.
 const luisteraars={};let klok=1000;
 const invoer=volgInvoer({addEventListener:(soort,fn,vangen)=>{assert.equal(vangen,true);luisteraars[soort]=fn;}},()=>klok);
 assert.deepEqual(Object.keys(luisteraars).sort(),['change','input','mdk:bewaard']);
 assert.equal(invoer.nietBewaard(),false);assert.equal(invoer.sindsInvoer(),Infinity);
 // Een veld dat een script vulde (een bewaarde meting) telt niet mee: er kwam geen gebeurtenis van.
 const gevuld=veld({tagName:'INPUT',type:'text',value:'82,4',defaultValue:''});
 assert.equal(invoer.nietBewaard(),false);
 const notitie=veld({tagName:'TEXTAREA',type:'textarea',value:'Zwaar gegeten',defaultValue:''});
 luisteraars.input({target:notitie});klok=1250;
 assert.equal(invoer.nietBewaard(),true);assert.equal(invoer.sindsInvoer(),250);
 // Bewaard en opnieuw getekend: het oude veld is weg.
 notitie.isConnected=false;assert.equal(invoer.nietBewaard(),false);
 luisteraars.change({target:{matches:()=>false}});luisteraars.input({target:null});luisteraars.change({});
 assert.equal(invoer.nietBewaard(),false);assert.equal(gevuld.value,'82,4');
 // Een formulier dat na het bewaren blijft staan (de metingen): de pagina meldt zelf dat alles bewaard is.
 const gewicht=veld({tagName:'INPUT',type:'text',value:'82,4',defaultValue:''});
 luisteraars.input({target:gewicht});assert.equal(invoer.nietBewaard(),true);
 assert.equal(BEWAARD_GEBEURTENIS,'mdk:bewaard');luisteraars[BEWAARD_GEBEURTENIS]();
 assert.equal(invoer.nietBewaard(),false);
 assert.ok(lees('app/metingen.html').includes("document.dispatchEvent(new CustomEvent('mdk:bewaard'));"));
 // Daarna opnieuw typen telt weer.
 luisteraars.input({target:gewicht});assert.equal(invoer.nietBewaard(),true);
});

// Een nagebootste groep met twee knoppen.
function groep(){
 const maak=code=>{const attributen={'aria-pressed':String(code==='nl')};const knop={dataset:{taal:code},setAttribute:(naam,waarde)=>{attributen[naam]=waarde;},attributen,closest:kiezer=>kiezer==='button[data-taal]'?knop:null};return knop;};
 const knoppen={nl:maak('nl'),en:maak('en')},attributen={};let klik=null;
 return {knoppen,attributen,addEventListener:(soort,fn)=>{assert.equal(soort,'click');klik=fn;},querySelectorAll:()=>Object.values(knoppen),setAttribute:(naam,waarde)=>{attributen[naam]=waarde;},tik:code=>klik({target:code?knoppen[code]:{closest:()=>null}})};
}
test('wisselen: de keuze bewaren en herladen; de gekozen taal aantikken doet niets; niet-bewaarde invoer vraagt eerst een bevestiging',async()=>{
 await metOpslag(async kluis=>{
  let herladen=0,gevraagd=[],gemeld=[],uitgesteld=[];
  const opties={herlaad:()=>{herladen++;},bevestig:tekst=>{gevraagd.push(tekst);return false;},meld:tekst=>gemeld.push(tekst),straks:(fn,ms)=>uitgesteld.push([fn,ms])};
  // De gekozen taal (Nederlands) of naast de knoppen tikken: er gebeurt niets.
  const rustig=groep();koppelTaalknop(rustig,opties);
  rustig.tik('nl');rustig.tik(null);
  assert.equal(kluis.size,0);assert.equal(herladen,0);
  // Engels, zonder invoer: bewaren, de knop aanduiden en meteen herladen.
  rustig.tik('en');
  assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(kluis.get(WACHT_SLEUTEL),'en','een eigen keuze: ze gaat daarna naar het account');
  assert.equal(herladen,1);assert.deepEqual(gevraagd,[]);
  assert.equal(rustig.knoppen.en.attributen['aria-pressed'],'true');assert.equal(rustig.knoppen.nl.attributen['aria-pressed'],'false');assert.equal(rustig.attributen['aria-busy'],'true');
  // Een tweede tik tijdens het herladen doet niets meer.
  rustig.tik('en');assert.equal(herladen,1);
  // Met niet-bewaarde invoer: eerst de vraag. Nee: er verandert niets.
  kluis.clear();
  const vol=groep();koppelTaalknop(vol,{...opties,nietBewaard:()=>true});
  vol.tik('en');
  assert.deepEqual(gevraagd,['Wat je op deze pagina invulde en nog niet bewaarde, gaat verloren als je van taal wisselt. Toch wisselen?']);
  assert.equal(kluis.size,0);assert.equal(herladen,1);assert.equal(vol.knoppen.en.attributen['aria-pressed'],'false');
  // Ja: dan wisselt de taal.
  const ja=groep();koppelTaalknop(ja,{...opties,nietBewaard:()=>true,bevestig:()=>true});
  ja.tik('en');assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(herladen,2);
  // Net getypt op een pagina die een concept bewaart: het herladen wacht tot het concept bewaard is.
  kluis.clear();
  const typt=groep();koppelTaalknop(typt,{...opties,sindsInvoer:()=>150});
  typt.tik('en');
  assert.equal(herladen,2);assert.equal(uitgesteld.length,1);assert.equal(uitgesteld[0][1],CONCEPT_WACHT_MS-150);
  uitgesteld[0][0]();assert.equal(herladen,3);
  assert.ok(CONCEPT_WACHT_MS>400,'langer dan de 400 ms waarna de check-in zijn concept bewaart');
  assert.match(lees('app/daglog.html'),/bewaarTimer = setTimeout\(\(\) => \{ bewaarTimer = null; bewaarConcept\(d\); \}, 400\);/);
 });
 // De browser bewaart niets: een melding, geen herlading.
 const eerder=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:()=>null,setItem(){throw new Error('geblokkeerd');}}});
  let herladen=0;const gemeld=[];const stuk=groep();koppelTaalknop(stuk,{herlaad:()=>{herladen++;},meld:tekst=>gemeld.push(tekst)});
  stuk.tik('en');
  assert.deepEqual(gemeld,['Je keuze kon niet worden bewaard.']);assert.equal(herladen,0);assert.equal(stuk.knoppen.en.attributen['aria-pressed'],'false');
 }finally{if(eerder)Object.defineProperty(globalThis,'localStorage',eerder);else delete globalThis.localStorage;}
});

test('de knoppen komen in het rechtervak van de balk; de check-in, de weeklog en de workout bewaren zelf een concept en wisselen zonder vraag',async()=>{
 assert.deepEqual([...CONCEPT_PAGINAS],['/app/daglog.html','/app/weeklog.html','/app/workout.html']);
 // Die drie pagina's bewaren hun invoer in de browser, per gebruiker.
 assert.match(lees('app/daglog.html'),/const PREFIX = `mdk2-daglog-concept-\$\{sessie\.user\.id\}-`;/);
 assert.match(lees('app/weeklog.html'),/const conceptSleutel = \(week\) => `mdk2-weeklog-concept-\$\{sessie\.user\.id\}-\$\{week\}`;/);
 assert.match(lees('app/workout.html'),/const STATE_KEY = `mdk2-wo-\$\{sessie\.user\.id\}-\$\{programId\}-\$\{workoutId\}-\$\{datum\}`;/);
 function balk(){
  let inhoud='',knoppen=null;const luisteraars={};
  const vak={insertAdjacentHTML:(plaats,html)=>{assert.equal(plaats,'beforeend');inhoud+=html;knoppen=groep();},querySelector:kiezer=>kiezer==='.taalknop'?knoppen:null};
  const doc={addEventListener:(soort,fn)=>{luisteraars[soort]=fn;}};
  return {vak,doc,luisteraars,get inhoud(){return inhoud;},get knoppen(){return knoppen;},querySelector:kiezer=>kiezer==='.brandbar-kant--rechts'?vak:null};
 }
 await metOpslag(async kluis=>{
  const notitie=veld({tagName:'TEXTAREA',type:'textarea',value:'Nog niet bewaard',defaultValue:''});
  // Een gewone pagina (metingen): getypt en niet bewaard, dus eerst de vraag.
  let gevraagd=0,herladen=0;
  const gewoon=balk();
  assert.ok(plaatsTaalknop(gewoon,{doc:gewoon.doc,pad:'/app/metingen.html',bevestig:()=>{gevraagd++;return false;},herlaad:()=>{herladen++;}}));
  assert.equal(gewoon.inhoud,taalknopHtml());
  gewoon.knoppen.tik('en');assert.equal(gevraagd,0);assert.equal(herladen,1,'zonder invoer wisselt de taal meteen');
  kluis.clear();
  const metInvoer=balk();plaatsTaalknop(metInvoer,{doc:metInvoer.doc,pad:'/app/metingen.html',bevestig:()=>{gevraagd++;return false;},herlaad:()=>{herladen++;},straks:fn=>fn()});
  metInvoer.luisteraars.input({target:notitie});
  metInvoer.knoppen.tik('en');assert.equal(gevraagd,1);assert.equal(herladen,1);assert.equal(kluis.size,0);
  // De check-in bewaart zelf een concept: geen vraag, wel even wachten zodat het concept er staat.
  const uitgesteld=[];
  const checkin=balk();plaatsTaalknop(checkin,{doc:checkin.doc,pad:'/app/daglog.html',bevestig:()=>{gevraagd++;return false;},herlaad:()=>{herladen++;},straks:(fn,ms)=>uitgesteld.push(ms)});
  checkin.luisteraars.input({target:notitie});
  checkin.knoppen.tik('en');assert.equal(gevraagd,1);assert.equal(kluis.get(TAAL_SLEUTEL),'en');assert.equal(uitgesteld.length,1);assert.ok(uitgesteld[0]>0&&uitgesteld[0]<=CONCEPT_WACHT_MS);
  // Een tweede keer plaatsen doet niets, en zonder rechtervak of zonder document ook niet.
  assert.equal(plaatsTaalknop(checkin,{doc:checkin.doc}),null);
  assert.equal(plaatsTaalknop({querySelector:()=>null},{doc:checkin.doc}),null);assert.equal(plaatsTaalknop(null),null);
 });
});

// Sneller laden (19/11/2026): de taalknop wordt op vraag geladen en volgde pas vanaf dan welke velden aangeraakt
// werden. Wie meteen na het laden typte en van taal wisselde, kreeg geen waarschuwing. De kop van de pagina onthoudt
// de aangeraakte velden nu vanaf het begin; de knop neemt die lijst één keer over.
test('wat de klant aanraakte voor de taalknop geladen was, telt mee',()=>{
 const veld=(waarde,standaard='')=>({tagName:'INPUT',type:'text',value:waarde,defaultValue:standaard,matches:()=>true});
 const geenVeld={tagName:'DIV',matches:()=>false};
 const doc={addEventListener(){}};
 // De lijst van de kop: één keer overgenomen, daarna houdt de kop niets meer bij.
 const bron={__mdkInvoer:[veld('82,4'),geenVeld,null]};
 const lijst=vroegeInvoer(bron);assert.equal(lijst.length,3);assert.equal(bron.__mdkInvoer,null);
 assert.deepEqual(vroegeInvoer(bron),[]);assert.deepEqual(vroegeInvoer({}),[]);assert.deepEqual(vroegeInvoer(null),[]);
 // Een vroeg aangeraakt en gewijzigd veld is niet-bewaarde invoer; iets dat geen veld is, telt niet.
 let klok=5000;
 const metInvoer=volgInvoer(doc,()=>klok,lijst);
 assert.equal(metInvoer.nietBewaard(),true);assert.equal(metInvoer.sindsInvoer(),0,'geteld als pas getypt');
 // Aangeraakt maar terug op de beginwaarde: niets te verliezen.
 assert.equal(volgInvoer(doc,()=>klok,[veld('80','80')]).nietBewaard(),false);
 // Zonder vroege invoer is alles zoals voorheen.
 const leeg=volgInvoer(doc,()=>klok,[]);assert.equal(leeg.nietBewaard(),false);assert.equal(leeg.sindsInvoer(),Infinity);
 assert.equal(volgInvoer(doc,()=>klok,undefined).nietBewaard(),false);
 // Na "bewaard" is ook de vroege invoer weg.
 const luisteraars={};
 const bewaard=volgInvoer({addEventListener:(soort,fn)=>{luisteraars[soort]=fn;}},()=>klok,[veld('82,4')]);
 assert.equal(bewaard.nietBewaard(),true);luisteraars['mdk:bewaard']();assert.equal(bewaard.nietBewaard(),false);
});
