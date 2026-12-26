import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TALEN,TAAL_SLEUTEL,TAALNAMEN,taal,taalKlaar,zetTaal,gebruikTaal,bewaardeTaal,t,meervoud,locale,getal,datum,heeftVertaling,vertaalPagina} from '../assets/ui/taal.js';
import woordenboek from '../assets/i18n/en.js';
import {brandbarHtml,navigatieHtml,formatDate} from '../assets/ui/shell.js';
import {standVanDeDag,dagKaarten} from '../assets/features/client/today-model.js';
import {wachtTekst} from '../assets/features/client/wachtrij.js';
import {AI_SCOPES} from '../assets/features/client/consent-model.js';
import {GESLACHTEN,geldigeKenmerken} from '../assets/features/client/kenmerken-model.js';
import {MELDINGEN,ICOON_TIP} from '../assets/services/login-state.js';
import {isLaadtekst} from '../assets/ui/vloei.js';

// Taalkeuze Nederlands/Engels, fase 1 (18/11/2026): het inlogscherm van de klant, de schil, het beginscherm en de
// pagina Meer. De harde eis: met Nederlands verandert er niets, en Engels komt er alleen na een uitdrukkelijke keuze.
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
// Deze test wisselt de taal van de module; elke test zet ze zelf terug op Nederlands.
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};
const stand=(extra={})=>standVanDeDag({daily:[],workouts:[],nutrition:[],programs:[],...extra},'2026-11-18');

test('Nederlands is de standaard en t geeft dan exact de invoer terug',()=>{
 assert.deepEqual([...TALEN],['nl','en']);
 assert.equal(TAAL_SLEUTEL,'mdk2-taal');
 assert.equal(taal(),'nl','zonder keuze (en zonder opslag, zoals in Node) is de taal Nederlands');
 assert.equal(locale(),'nl-BE');
 for(const tekst of ['Uitloggen','Jouw MDK’tje','','  met spaties  ','<p class="stil">Opmaak</p>','Bestaat niet in het woordenboek','{naam} zonder waarden'])assert.equal(t(tekst),tekst);
 // Ook wat geen tekst is, komt ongewijzigd terug.
 assert.equal(t(undefined),undefined);assert.equal(t(null),null);
 assert.equal(heeftVertaling('Uitloggen'),false,'in het Nederlands wordt het woordenboek niet eens geraadpleegd');
 assert.deepEqual({...TAALNAMEN},{nl:'Nederlands',en:'English'});
});

test('plaatshouders worden in beide talen ingevuld uit de waarden',async()=>{
 assert.equal(t('Welkom {naam}',{naam:'Sam'}),'Welkom Sam');
 assert.equal(t('{kcal} van {doel} kcal',{kcal:'1.200',doel:'1.850'}),'1.200 van 1.850 kcal');
 assert.equal(t('{a} en {b} en {a}',{a:1,b:0}),'1 en 0 en 1','een waarde mag meermaals voorkomen, en 0 is ook een waarde');
 assert.equal(t('Welkom {naam}',{}),'Welkom {naam}','een onbekende plaatshouder blijft staan');
 assert.equal(t('Welkom {naam}',{naam:'{naam}'}),'Welkom {naam}','een ingevulde waarde wordt niet opnieuw ingevuld');
 assert.equal(t('Welkom {constructor}',{}),'Welkom {constructor}','alleen eigen sleutels van de waarden tellen');
 await inEngels(()=>{
  assert.equal(t('Welkom {naam}',{naam:'Sam'}),'Welcome Sam');
  assert.equal(t('{kcal} van {doel} kcal',{kcal:'1,200',doel:'1,850'}),'1,200 of 1,850 kcal');
 });
});

test('Engels: de vertaling uit het woordenboek, en zonder vertaling het Nederlands',async()=>{
 await inEngels(()=>{
  assert.equal(taal(),'en');
  assert.equal(t('Uitloggen'),'Log out');
  assert.equal(t('Vandaag'),'Today');
  assert.equal(heeftVertaling('Uitloggen'),true);
  assert.equal(t('Deze zin staat nergens in het woordenboek.'),'Deze zin staat nergens in het woordenboek.','terugval op het Nederlands');
  assert.equal(t('Onbekend {naam}',{naam:'Sam'}),'Onbekend Sam','ook bij terugval worden de plaatshouders ingevuld');
  // Een sleutel die toevallig een eigenschap van elk object is, is geen vertaling.
  for(const tekst of ['constructor','toString','__proto__','hasOwnProperty'])assert.equal(t(tekst),tekst);
  assert.equal(t(undefined),undefined);
 });
 assert.equal(taal(),'nl');assert.equal(t('Uitloggen'),'Uitloggen','terug in het Nederlands');
 assert.equal(await gebruikTaal('fr'),false,'een onbekende taal wordt geweigerd');assert.equal(taal(),'nl');
});

test('meervoud kiest op het aantal en vult {n} in',async()=>{
 assert.equal(meervoud(1,'1 registratie wacht op verbinding.','{n} registraties wachten op verbinding.'),'1 registratie wacht op verbinding.');
 assert.equal(meervoud(3,'1 registratie wacht op verbinding.','{n} registraties wachten op verbinding.'),'3 registraties wachten op verbinding.');
 assert.equal(meervoud(0,'1 dag','{n} dagen'),'0 dagen');
 assert.equal(meervoud(2,'1 dag','{n} dagen van {wie}',{wie:'Sam'}),'2 dagen van Sam');
 // Zoals de wachtrij het altijd al deed: alleen het getal 1 is enkelvoud.
 assert.equal(wachtTekst(1),'1 registratie wacht op verbinding.');assert.equal(wachtTekst(12),'12 registraties wachten op verbinding.');
 await inEngels(()=>{
  assert.equal(wachtTekst(1),'1 entry is waiting for a connection.');
  assert.equal(wachtTekst(12),'12 entries are waiting for a connection.');
 });
});

test('datum en getal volgen de taal: nl-BE in het Nederlands, en-GB in het Engels',async()=>{
 const opties={day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Brussels'};
 assert.equal(getal(1850),(1850).toLocaleString('nl-BE'));assert.equal(getal(1850),'1.850');
 assert.equal(getal(12.5,{maximumFractionDigits:1}),'12,5');
 assert.equal(datum('2026-11-18T12:00:00Z',opties),new Date('2026-11-18T12:00:00Z').toLocaleDateString('nl-BE',opties));
 assert.equal(datum(new Date('2026-11-18T12:00:00Z'),opties),'18 nov 2026');
 // formatDate uit de schil geeft in het Nederlands wat ze altijd gaf.
 assert.equal(formatDate('2026-11-18'),new Date('2026-11-18T12:00:00Z').toLocaleDateString('nl-BE',opties));
 assert.equal(formatDate('2026-03-01'),'1 mrt 2026');assert.equal(formatDate('2026-W07'),'Week 07 · 2026');assert.equal(formatDate(''),'—');assert.equal(formatDate('geen datum'),'—');
 await inEngels(()=>{
  assert.equal(locale(),'en-GB');
  assert.equal(getal(1850),'1,850');assert.equal(getal(12.5,{maximumFractionDigits:1}),'12.5');
  assert.equal(datum('2026-11-18T12:00:00Z',opties),'18 Nov 2026');
  assert.equal(formatDate('2026-11-18'),'18 Nov 2026');assert.equal(formatDate('2026-W07'),'Week 07 · 2026');
 });
 assert.equal(formatDate('2026-11-18'),'18 nov 2026');
});

test('de keuze komt uit de opslag onder mdk2-taal; al de rest geeft Nederlands',async()=>{
 const eerder=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),plaats=Object.getOwnPropertyDescriptor(globalThis,'location');
 const zet=waarde=>Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:waarde});
 try{
  const kluis=new Map(),opslag={getItem:k=>kluis.has(k)?kluis.get(k):null,setItem:(k,v)=>{kluis.set(k,String(v));}};
  zet(opslag);
  assert.equal(bewaardeTaal(),'nl','geen keuze');
  assert.equal(zetTaal('en'),true);assert.equal(kluis.get('mdk2-taal'),'en');assert.equal(bewaardeTaal(),'en');
  assert.equal(taal(),'nl','de taal van een geladen pagina verandert pas na herladen');
  // Een vers geladen module (zoals na het herladen van de pagina) leest de keuze en haalt het woordenboek op.
  const vers=await import('../assets/ui/taal.js?na-herladen');
  assert.equal(vers.taal(),'en');await vers.taalKlaar();assert.equal(vers.t('Uitloggen'),'Log out');assert.equal(vers.locale(),'en-GB');
  assert.equal(zetTaal('fr'),false,'alleen nl en en');assert.equal(kluis.get('mdk2-taal'),'en');
  assert.equal(zetTaal('nl'),true);assert.equal(bewaardeTaal(),'nl');
  for(const rommel of ['fr','EN','',' en','null','{"taal":"en"}']){kluis.set('mdk2-taal',rommel);assert.equal(bewaardeTaal(),'nl',JSON.stringify(rommel));}
  // De coach-kant wordt nooit vertaald, ook niet als dezelfde browser Engels koos in de klant-app.
  kluis.set('mdk2-taal','en');
  Object.defineProperty(globalThis,'location',{configurable:true,writable:true,value:{pathname:'/coach/klant.html'}});
  assert.equal(bewaardeTaal(),'nl');
  globalThis.location.pathname='/app/meer.html';assert.equal(bewaardeTaal(),'en');
  if(plaats)Object.defineProperty(globalThis,'location',plaats);else delete globalThis.location;
  // Een opslag die weigert (Safari met "Blokkeer alle cookies") of ontbreekt: Nederlands, zonder fout.
  zet({getItem(){throw new Error('geblokkeerd');},setItem(){throw new Error('geblokkeerd');}});
  assert.equal(bewaardeTaal(),'nl');assert.equal(zetTaal('en'),false);
  zet(undefined);assert.equal(bewaardeTaal(),'nl');assert.equal(zetTaal('en'),false);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('geen toegang');}});
  assert.equal(bewaardeTaal(),'nl');assert.equal(zetTaal('en'),false);
 }finally{
  if(eerder)Object.defineProperty(globalThis,'localStorage',eerder);else delete globalThis.localStorage;
  if(plaats)Object.defineProperty(globalThis,'location',plaats);else delete globalThis.location;
 }
 assert.equal(taal(),'nl');
 // De taal van het toestel telt niet mee: nergens in de module wordt ze gelezen.
 assert.doesNotMatch(lees('assets/ui/taal.js').replace(/\/\/[^\n]*/g,''),/navigator|languages|Accept-Language/);
 // Geen wachten op het hoogste niveau van de module, en het woordenboek alleen op vraag.
 assert.doesNotMatch(lees('assets/ui/taal.js'),/^(?:let |const |export const )[^\n(]*=\s*await |^await /m);
 assert.doesNotMatch(lees('assets/ui/taal.js'),/^import /m,'geen vaste import: een Nederlandstalige klant haalt het woordenboek niet op');
});

// Een klein nagebootst document: genoeg voor vertaalPagina, die alleen querySelectorAll en een paar eigenschappen gebruikt.
function nepPagina(){
 const el=(soort,velden)=>({soort,attributen:{},getAttribute(naam){return naam in this.attributen?this.attributen[naam]:null;},setAttribute(naam,waarde){this.attributen[naam]=waarde;},...velden});
 const titel=el('tekst',{textContent:'Vandaag | MDK'}),kop=el('tekst',{textContent:'\n Welkom terug '}),vrij=el('tekst',{textContent:'Naam van de coach'});
 const uitleg=el('html',{innerHTML:'Is <strong id="code-email"></strong> bekend bij MDK, dan krijg je nu een code per mail.'});
 const veld=el('attr',{});veld.attributen={'data-t-attr':'placeholder, aria-label,title',placeholder:'jouw@email.be','aria-label':'E-mailadres'};
 const html={lang:'nl'};
 return {titel,kop,vrij,uitleg,veld,html,documentElement:html,querySelectorAll(kiezer){return {'[data-t]':[titel,kop,vrij],'[data-t-html]':[uitleg],'[data-t-attr]':[veld]}[kiezer]||[];}};
}
test('vertaalPagina: bij Nederlands gebeurt er niets, bij Engels krijgen data-t, data-t-html en data-t-attr hun vertaling en wordt html[lang] en',async()=>{
 const nl=nepPagina();
 assert.equal(vertaalPagina(nl),false);
 assert.equal(nl.titel.textContent,'Vandaag | MDK');assert.equal(nl.kop.textContent,'\n Welkom terug ');assert.equal(nl.html.lang,'nl');assert.equal(nl.veld.attributen.placeholder,'jouw@email.be');
 assert.equal(vertaalPagina(undefined),false,'zonder document (Node) doet ze niets');
 await inEngels(()=>{
  const en=nepPagina();
  assert.equal(vertaalPagina(en),true);
  assert.equal(en.titel.textContent,'Today | MDK');
  assert.equal(en.kop.textContent,'Welcome back','witruimte rond de tekst telt niet mee voor de sleutel');
  assert.equal(en.vrij.textContent,'Naam van de coach','tekst zonder vertaling blijft staan');
  assert.equal(en.uitleg.innerHTML,'If <strong id="code-email"></strong> is known to MDK, you will now receive a code by email.');
  assert.deepEqual(en.veld.attributen,{'data-t-attr':'placeholder, aria-label,title',placeholder:'you@email.com','aria-label':'Email address'},'een attribuut dat ontbreekt, wordt niet toegevoegd');
  assert.equal(en.html.lang,'en');
  // Een tweede keer verandert niets meer.
  assert.equal(vertaalPagina(en),true);assert.equal(en.kop.textContent,'Welcome back');
  assert.equal(vertaalPagina(undefined),false);
 });
});

test('de schil, het beginscherm en de wachtrij: Nederlands zoals het was, Engels na de keuze, de coach-kant en de tekst van de coach altijd onvertaald',async()=>{
 const balk=brandbarHtml(false),menu=navigatieHtml(false,'vandaag'),coachBalk=brandbarHtml(true),coachMenu=navigatieHtml(true,'klanten');
 assert.match(menu,/<span>Vandaag<\/span>.*<span>Training<\/span>.*<span>Voeding<\/span>.*<span>Progressie<\/span>.*<span>Meer<\/span>/);
 const leeg=dagKaarten(stand()),vol=dagKaarten(stand({daily:[{log_date:'2026-11-18',data:{energie:'8'}}],workouts:[{log_date:'2026-11-18',data:{}}],nutrition:[{log_date:'2026-11-18',data:{items:[{kcal:1200.4}]}}],targets:{data:{target_kcal:1850}}}));
 assert.deepEqual([leeg.dagboek.detail,leeg.workouts.detail,leeg.voeding.detail],['Hoe voel je je vandaag?','Jouw programma’s','Wat heb je gegeten?']);
 assert.deepEqual([vol.dagboek.detail,vol.workouts.detail,vol.voeding.detail],['Ingevuld','Vandaag getraind','1.200 van 1.850 kcal']);
 const open={naam:'Voeding',gedaan:1,totaal:18,href:'/app/workout.html?program=p1&workout=w1'};
 assert.equal(dagKaarten(standVanDeDag({},'2026-11-18',{open})).workouts.bezig,'Bezig, 1 van 18 sets');
 const programma={data:{status:'actief',program_id:'p1',workouts:[{workout_id:'w1',workout_name:'Voeding'}]}};
 assert.equal(dagKaarten(stand({programs:[programma]})).workouts.detail,'Voeding');
 await inEngels(()=>{
  assert.match(brandbarHtml(false),/>Skip to content<\/a>.*aria-label="MDK today".*<span class="workspace-label">Your coaching<\/span>/);
  assert.match(navigatieHtml(false,'vandaag'),/<span>Today<\/span>.*<span>Training<\/span>.*<span>Nutrition<\/span>.*<span>Progress<\/span>.*<span>More<\/span>/);
  // Alleen de tekst wisselt: adressen, pictogrammen en de actieve tab blijven.
  assert.equal(navigatieHtml(false,'vandaag').replace(/<span>[^<]*<\/span><\/a>/g,''),menu.replace(/<span>[^<]*<\/span><\/a>/g,''));
  assert.equal(brandbarHtml(true),coachBalk,'de balk van de coach blijft Nederlands');
  assert.equal(navigatieHtml(true,'klanten'),coachMenu,'het menu van de coach blijft Nederlands');
  const leegEn=dagKaarten(stand()),volEn=dagKaarten(stand({daily:[{log_date:'2026-11-18',data:{energie:'8'}}],workouts:[{log_date:'2026-11-18',data:{}}],nutrition:[{log_date:'2026-11-18',data:{items:[{kcal:1200.4}]}}],targets:{data:{target_kcal:1850}}}));
  assert.deepEqual([leegEn.dagboek.detail,leegEn.workouts.detail,leegEn.voeding.detail],['How do you feel today?','Your programmes','What did you eat?']);
  assert.deepEqual([volEn.dagboek.detail,volEn.workouts.detail,volEn.voeding.detail],['Filled in','Trained today','1,200 of 1,850 kcal']);
  const bezig=dagKaarten(standVanDeDag({},'2026-11-18',{open})).workouts;
  assert.deepEqual([bezig.detail,bezig.bezig],['Voeding','In progress, 1 of 18 sets'],'de naam van de training blijft zoals de coach ze schreef');
  assert.equal(dagKaarten(stand({nutrition:[{log_date:'2026-11-18',data:{items:[{kcal:2500}]}}]})).voeding.detail,'2,500 kcal today');
  // De naam van een workout is van de coach: ook als ze toevallig een woord uit het woordenboek is, blijft ze staan.
  assert.equal(dagKaarten(stand({programs:[programma]})).workouts.detail,'Voeding');
  // De ondertitels passen ook in het Engels op de kaart (zelfde grens als in het Nederlands).
  for(const kaart of [...Object.values(leegEn),...Object.values(volEn)])assert.ok(kaart.detail.length<=34&&!/\.$/.test(kaart.detail),kaart.detail);
  assert.deepEqual([leegEn.dagboek.href,leegEn.workouts.href,leegEn.voeding.href],[leeg.dagboek.href,leeg.workouts.href,leeg.voeding.href],'de adressen blijven dezelfde');
 });
 assert.equal(brandbarHtml(false),balk);assert.equal(navigatieHtml(false,'vandaag'),menu);
 // In het beginscherm gaan alleen de titels en de vaste ondertitels door t(); wat uit de stand komt, blijft staan.
 const vandaag=lees('assets/features/client/today.js');
 assert.match(vandaag,/<strong>\$\{e\(t\(titel\)\)\}<\/strong><small><span class="home-detail">\$\{e\(detail\)\}<\/span>/,'de titel gaat door t(); de regel eronder komt al in de gekozen taal uit today-model.js of uit t()');
 assert.match(vandaag,/aria-label="\$\{e\(t\('Skool community'\)\)\}"/);
 assert.match(vandaag,/\$\{e\(r\.naam\.slice\(0,80\)\)\} · \$\{e\(r\.tekst\.slice\(0,80\)\)\}/,'de records van de workout blijven zoals ze bewaard zijn');
 // De schil wacht alleen bij Engels op het woordenboek en vertaalt alleen de klant-schil.
 const schil=lees('assets/ui/shell.js');
 assert.match(schil,/\n if\(taal\(\)!=='nl'\)await taalKlaar\(\);\n/);
 assert.match(schil,/\n if\(!coach&&taal\(\)!=='nl'\)vertaalSchil\(brand,nav\);\n/);
 assert.match(schil,/const COACH_NAV=\[\['klanten','Klanten'/,'het coachmenu is niet aangeraakt');
});

// --- Volledigheid ---------------------------------------------------------------------------------------------
// De omgezette bestanden van fase 1. Elke letterlijke t('...'), meervoud(n,'...','...') en data-t in deze bestanden
// moet in het woordenboek staan, en het woordenboek mag niets bevatten dat hier niet voorkomt.
const SCRIPTS=['assets/ui/shell.js','assets/ui/ai-keuze-eens.js','assets/features/client/today.js','assets/features/client/home-doelkaart.js','assets/features/client/today-model.js','assets/features/client/wachtrij.js','assets/features/client/more.js','assets/features/client/meer-model.js','assets/ui/datum.js','assets/features/auth/login.js'];
const PAGINAS=['app/index.html','app/meer.html','app/login.html'];
const ontsnap=tekst=>tekst.replace(/\\(['"\\])/g,'$1');
function sleutelsUitScript(bron){
 const uit=[];
 for(const m of bron.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g))uit.push(ontsnap(m[2]));
 for(const m of bron.matchAll(/\bmeervoud\(\s*[^,()]+,\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*,\s*(['"])((?:\\.|(?!\3)[^\\])*)\3/g))uit.push(ontsnap(m[2]),ontsnap(m[4]));
 return uit;
}
function sleutelsUitPagina(html){
 const uit=[];
 for(const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\sdata-t(?=[\s>])[^>]*>([^<]*)</g))uit.push(m[2].trim());
 for(const m of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\sdata-t-html(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g))uit.push(m[2].trim());
 for(const m of html.matchAll(/<[a-z][a-z0-9]*\b[^>]*\sdata-t-attr="([^"]*)"[^>]*>/g)){
  for(const naam of m[1].split(',').map(deel=>deel.trim()).filter(Boolean)){
   const waarde=m[0].match(new RegExp(`\\s${naam}="([^"]*)"`));
   assert.ok(waarde,`data-t-attr noemt ${naam}, maar het element heeft dat attribuut niet`);
   uit.push(waarde[1]);
  }
 }
 return uit;
}
// Tekst die via een variabele door t() gaat: ze staat elders in de code en wordt hier uit haar bron gehaald, zodat
// een wijziging aan de Nederlandse tekst deze test laat falen tot het woordenboek volgt.
function dynamischeSleutels(){
 const uit=[];
 // Het menu: de namen van de vijf tabs.
 const menu=lees('assets/ui/shell.js').match(/const CLIENT_NAV=(\[\[.*?\]\]);/)[1];
 const tabs=[...menu.matchAll(/\['[a-z]+','([^']+)'/g)].map(m=>m[1]);
 assert.equal(tabs.length,5);uit.push(...tabs);
 // Het beginscherm: de titels van de tegels (sinds 22/12/2026: Training, Dagboek, Voeding en Jouw MDK’tje). De teksten van de Skool-knop en de ondertitel van het MDK’tje staan letterlijk in t(...) en komen via de gewone weg mee.
 const vandaag=lees('assets/features/client/today.js');
 const tegels=vandaag.match(/const tegels=(\[\[.*?\]\]);/)[1];
 const titels=[...tegels.matchAll(/\['[a-z]+','([^']+)'/g)].map(m=>m[1]);
 assert.deepEqual(titels,['Training','Dagboek','Voeding','Jouw MDK’tje']);
 uit.push(...titels);
 // De pagina Meer: de regels naast de schakelaars, de keuzes bij Geslacht en de meldingen van het formulier.
 uit.push(...AI_SCOPES.map(scope=>scope.title),
  // De regel van voor 16/12/2026: de accountpagina toont een eerdere keuze met de tekst die de klant toen las.
  'MDK’tje (ook voor mijn coach) gebruikt mijn logboek (Anthropic, VS)',
  ...GESLACHTEN.map(([,naam])=>naam));
 for(const invoer of [{geslacht:'x'},{geboortejaar:'12'},{beroep:'x'.repeat(200)}]){const na=geldigeKenmerken(invoer,2026);assert.equal(na.ok,false);uit.push(na.fout);}
 // Het inlogscherm: de meldingen uit login-state.js.
 uit.push(...Object.values(MELDINGEN),ICOON_TIP);
 // Meldingen die als fout binnenkomen en op het scherm getoond worden: letterlijk terug te vinden in hun bron.
 const uitBron={
  'assets/services/auth-core.js':['Vul een geldig e-mailadres in.','Vul de code uit je mail in (6 tot 8 cijfers).','De testomgeving is nog niet geconfigureerd.','De mailservice is niet bereikbaar. Probeer opnieuw.','Te veel pogingen. Wacht even en probeer opnieuw.','Open eerst de uitnodigingsmail om je account te activeren. Geen uitnodiging ontvangen? Neem contact op met je beheerder.','De mailservice kan je code nu niet versturen. Probeer later opnieuw of neem contact op met je beheerder.','De inlogcode kon niet worden aangevraagd. Probeer opnieuw.','Code onjuist of verlopen. Vraag zo nodig een nieuwe code aan.','Inloggen werd niet bevestigd. Probeer opnieuw.','De inlogservice is niet bereikbaar. Probeer opnieuw.'],
  'assets/services/kenmerken.js':['Je gegevens zijn niet bewaard. Probeer het zo opnieuw.','Log opnieuw in.'],
 };
 for(const [pad,teksten] of Object.entries(uitBron)){const bron=lees(pad);for(const tekst of teksten){assert.ok(bron.includes(`'${tekst}'`),`${pad} bevat niet meer: ${tekst}`);uit.push(tekst);}}
 return uit;
}

test('volledigheid: elke tekst van de omgezette schermen staat in het woordenboek, en het woordenboek bevat niets ongebruikts',()=>{
 const letterlijk=new Map();
 for(const pad of SCRIPTS)for(const sleutel of sleutelsUitScript(lees(pad)))letterlijk.set(sleutel,pad);
 for(const pad of PAGINAS)for(const sleutel of sleutelsUitPagina(lees(pad)))letterlijk.set(sleutel,pad);
 // De telling bewaakt de regex zelf: vindt ze plots veel minder, dan is zij stuk en niet de code.
 assert.ok(letterlijk.size>=80,`slechts ${letterlijk.size} letterlijke sleutels gevonden`);
 for(const pad of [...SCRIPTS,...PAGINAS])assert.ok([...letterlijk.values()].includes(pad)||pad==='assets/features/client/wachtrij.js'||sleutelsUitScript(lees(pad)).length>0,`${pad}: geen enkele sleutel gevonden`);
 assert.ok(sleutelsUitScript(lees('assets/features/client/wachtrij.js')).length>=3,'ook de teksten van meervoud tellen mee');
 const dynamisch=dynamischeSleutels();
 const gebruikt=new Set([...letterlijk.keys(),...dynamisch]);
 const ontbreekt=[...gebruikt].filter(sleutel=>!Object.prototype.hasOwnProperty.call(woordenboek,sleutel));
 assert.deepEqual(ontbreekt,[],'deze teksten staan niet in assets/i18n/en.js');
 const ongebruikt=Object.keys(woordenboek).filter(sleutel=>!gebruikt.has(sleutel));
 assert.deepEqual(ongebruikt,[],'deze sleutels van assets/i18n/en.js worden nergens gebruikt');
 assert.equal(Object.keys(woordenboek).length,gebruikt.size);
});

test('het woordenboek: gewone tekst, zelfde plaatshouders en opmaak, geen emoji en geen gedachtestreepjes',()=>{
 const bron=lees('assets/i18n/en.js');
 // Geen sleutel staat er twee keer (een object slikt dat stil in).
 const sleutels=[...bron.matchAll(/^ (['"])((?:\\.|(?!\1)[^\\])*)\1:/gm)].map(m=>ontsnap(m[2]));
 assert.equal(sleutels.length,Object.keys(woordenboek).length,'een sleutel staat dubbel of de regels zijn anders opgemaakt');
 assert.equal(new Set(sleutels).size,sleutels.length);
 const plaatshouders=tekst=>[...tekst.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(m=>m[1]).sort();
 const opmaak=tekst=>[...tekst.matchAll(/<[^>]+>/g)].map(m=>m[0]);
 for(const [nl,en] of Object.entries(woordenboek)){
  assert.equal(typeof en,'string',nl);assert.ok(en.trim().length>0,nl);assert.equal(en,en.trim(),nl);
  assert.deepEqual(plaatshouders(en),plaatshouders(nl),`plaatshouders: ${nl}`);
  assert.deepEqual(opmaak(en),opmaak(nl),`opmaak: ${nl}`);
  assert.doesNotMatch(en,/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]|—|–/u,`geen emoji of gedachtestreepje: ${en}`);
  // Brits Engels.
  assert.doesNotMatch(en,/\b(?:program|programs|recognize|recognizes|color|favorite|canceled|center)\b/i,en);
  // Een regel die in het Nederlands zonder punt eindigt, krijgt er in het Engels geen, en omgekeerd.
  assert.equal(/[.?…]$/.test(en.replace(/<\/p>$/,'')),/[.?…]$/.test(nl.replace(/<\/p>$/,'')),`slotteken: ${nl}`);
 }
 // Laadteksten eindigen op "loading…", zodat de vloeiende overgang ze ook in het Engels als laadtekst herkent.
 for(const nl of ['Je dag laden…','Inlogpagina laden…']){assert.match(woordenboek[nl],/loading…$/);assert.equal(isLaadtekst({textContent:woordenboek[nl]}),true,woordenboek[nl]);assert.equal(isLaadtekst({textContent:nl}),true,nl);}
 assert.equal(isLaadtekst({textContent:'Welcome back'}),false);
});

test('de taalkeuze staat bovenaan elk scherm en op het inlogscherm van de klant, niet aan de coach-kant',()=>{
 // Sinds 22/12/2026 (nr. 22 van de werklijst) staat ze niet ook nog eens op Meer: NL en EN staan bovenaan elk scherm.
 const meer=lees('assets/features/client/more.js');
 assert.doesNotMatch(meer,/taalBlok|zetTaal|TAALNAMEN|taal-knop|data-taal=/);
 assert.doesNotMatch(lees('assets/features/client/meer.css'),/taal-knop|taal-keuze/);
 // Het inlogscherm: sinds 19/11/2026 staat de taalkeuze rechtsboven, met dezelfde twee knoppen (NL en EN) als in de
 // balk van de app (tests/taal-account.test.mjs); het script koppelt ze alleen aan de klantkant.
 const login=lees('app/login.html');
 assert.match(login,/<main class="scherm inlog">\n<span class="taalknop taalknop--inlog" role="group" aria-label="Taal"><button type="button" data-taal="nl" lang="nl" [^>]*aria-pressed="true">NL<\/button><button type="button" data-taal="en" lang="en" [^>]*aria-pressed="false">EN<\/button><\/span>\n/);
 assert.doesNotMatch(login,/taal-wissel|inlog-taal/,'de knop onderaan is verhuisd naar rechtsboven');
 assert.match(lees('assets/stijl.css'),/\.mdk-shell--client \.taalknop button,[^{]*\{[^}]*min-height:44px/,'minstens 44 px hoog');
 const script=lees('assets/features/auth/login.js');
 assert.match(script,/async function startTaal\(\) \{\n  if \(coach\) return;\n/,'aan de coach-kant gebeurt er niets');
 assert.match(script,/koppelTaalknop\(groep, \{ meld: tekst => message\(tekst, true\) \}\);/);
 assert.match(script,/\} catch \{ \/\* het scherm blijft Nederlands \*\/ \}/,'lukt het laden van de taal niet, dan werkt het inloggen gewoon');
 for(const pad of ['coach/login.html','coach/index.html'])assert.doesNotMatch(lees(pad),/taal-wissel|taalknop|data-t\b|taal\.js/,pad);
 // Alleen de pagina's van fase 1 dragen data-t; de andere klantpagina's blijven zoals ze waren.
 for(const pad of ['app/voeding.html','app/programma.html','app/progressie.html','app/vraag.html','app/account.html'])assert.doesNotMatch(lees(pad),/\sdata-t[\s>=-]/,pad);
 // De pagina's van fase 1 roepen vertaalPagina op; html[lang] staat in de HTML zelf nog altijd op nl.
 for(const pad of ['assets/features/client/today.js','assets/features/client/more.js'])assert.match(lees(pad),/\nvertaalPagina\(document\);\n/,pad);
 for(const pad of PAGINAS)assert.match(lees(pad),/<html lang="nl">/,pad);
});
