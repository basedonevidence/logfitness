import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kiesLichaam,lichaamBeheer,geldigLichaam,LICHAMEN,LICHAAM_SLEUTEL,LICHAAM_WACHT_SLEUTEL} from '../assets/features/client/lichaam-model.js';
import {VOORKEUREN} from '../assets/features/client/voorkeuren-model.js';
import {GESLACHTEN} from '../assets/features/client/kenmerken-model.js';
import {spierenVanWorkout,klaarHtml} from '../assets/features/client/workout-klaar.js';
import {gebruikTaal} from '../assets/ui/taal.js';
import workoutWoorden from '../assets/i18n/en-workout.js';
import progressieWoorden from '../assets/i18n/en-progressie.js';
import {metScript} from './helpers/pagina-met-script.mjs';

// De juiste lichaamsfiguur (man of vrouw) na een workout en op Progressie (19/11/2026). Vraag van Maxime: "als een
// klant man of vrouw is en ze completen hun workout dat de juiste figuur te zien is voor man of vrouw".
const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));

// --- De regel -------------------------------------------------------------------------------------------------
test('de regel: eerst de eigen keuze bij het account, dan het geslacht van Over jou, dan de oude keuze op het toestel, dan man',()=>{
 assert.deepEqual([...LICHAMEN],['man','vrouw']);
 assert.deepEqual([...LICHAMEN],[...VOORKEUREN.lichaam],'dezelfde waarden als de voorkeur bij het account');
 // Elke combinatie van de drie bronnen (leeg, man, vrouw): de eerste die iets zegt, wint.
 const waarden=[null,'man','vrouw'];
 for(const voorkeur of waarden)for(const geslacht of waarden)for(const lokaal of waarden){
  const verwacht=voorkeur??geslacht??lokaal??'man';
  assert.equal(kiesLichaam({voorkeur,geslacht,lokaal}),verwacht,JSON.stringify({voorkeur,geslacht,lokaal}));
 }
 // (a) wint van alles.
 assert.equal(kiesLichaam({voorkeur:'man',geslacht:'vrouw',lokaal:'vrouw'}),'man');
 assert.equal(kiesLichaam({voorkeur:'vrouw',geslacht:'man',lokaal:'man'}),'vrouw');
 // (b) wint van (c): een vrouw die op een oud toestel ooit "Man" liet staan, ziet de vrouw.
 assert.equal(kiesLichaam({geslacht:'vrouw',lokaal:'man'}),'vrouw');
 assert.equal(kiesLichaam({geslacht:'man',lokaal:'vrouw'}),'man');
 // (c) zodat wie al koos niets verliest, en (d) man.
 assert.equal(kiesLichaam({lokaal:'vrouw'}),'vrouw');
 assert.equal(kiesLichaam({}),'man');assert.equal(kiesLichaam(),'man');
});

test('de regel: "anders" en elke ongeldige waarde vallen door naar de volgende stap',()=>{
 assert.deepEqual(GESLACHTEN.map(([waarde])=>waarde),['man','vrouw','anders'],'Over jou kent ook "anders"');
 assert.equal(kiesLichaam({geslacht:'anders',lokaal:'vrouw'}),'vrouw');
 assert.equal(kiesLichaam({geslacht:'anders'}),'man');
 assert.equal(kiesLichaam({voorkeur:'anders',geslacht:'vrouw'}),'vrouw');
 const fout=['',' ','Vrouw','VROUW','vrouw ','x',0,1,true,false,undefined,null,{},[],['vrouw'],{toString:()=>'vrouw'},NaN];
 for(const waarde of fout){
  assert.equal(geldigLichaam(waarde),false,String(waarde));
  assert.equal(kiesLichaam({voorkeur:waarde,geslacht:'vrouw',lokaal:'man'}),'vrouw',`voorkeur ${String(waarde)}`);
  assert.equal(kiesLichaam({voorkeur:waarde,geslacht:waarde,lokaal:'vrouw'}),'vrouw',`geslacht ${String(waarde)}`);
  assert.equal(kiesLichaam({voorkeur:waarde,geslacht:waarde,lokaal:waarde}),'man',`lokaal ${String(waarde)}`);
 }
 assert.equal(geldigLichaam('man'),true);assert.equal(geldigLichaam('vrouw'),true);
});

test('een keuze die nog niet bij het account raakte, gaat voor op wat daar en bij Over jou staat',()=>{
 assert.equal(kiesLichaam({voorkeur:'vrouw',geslacht:'vrouw',lokaal:'man',wacht:true}),'man');
 assert.equal(kiesLichaam({geslacht:'vrouw',lokaal:'man',wacht:true}),'man');
 // Zonder geldige lokale keuze betekent de vlag niets.
 assert.equal(kiesLichaam({voorkeur:'vrouw',lokaal:null,wacht:true}),'vrouw');
 assert.equal(kiesLichaam({geslacht:'vrouw',lokaal:'x',wacht:true}),'vrouw');
 assert.equal(kiesLichaam({wacht:true}),'man');
});

// --- Lezen en bewaren -----------------------------------------------------------------------------------------
const opslagMet=(begin={})=>{const data=new Map(Object.entries(begin));return {data,getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>{data.set(k,String(v));},removeItem:k=>{data.delete(k);}};};
function opstelling({lokaal,wacht=false,voorkeur=null,geslacht=null,voorkeurFout=false,kenmerkenFout=false,bewaarFout=false,wachtMs=50}={}){
 const opslag=opslagMet({...(lokaal?{[LICHAAM_SLEUTEL]:lokaal}:{}),...(wacht?{[LICHAAM_WACHT_SLEUTEL]:'1'}:{})});
 const log={voorkeuren:0,kenmerken:0,bewaard:[]},stand={voorkeur,geslacht,voorkeurFout,kenmerkenFout,bewaarFout};
 const beheer=lichaamBeheer({opslag,wachtMs,
  leesVoorkeuren:async()=>{log.voorkeuren++;if(stand.voorkeurFout)throw Error('geen sessie');return {taal:null,lichaam:stand.voorkeur};},
  getKenmerken:async()=>{log.kenmerken++;if(stand.kenmerkenFout)throw Error('Je gegevens laden niet. Probeer het zo opnieuw.');return {geslacht:stand.geslacht,geboortejaar:null,beroep:null};},
  bewaarVoorkeur:async(naam,waarde)=>{log.bewaard.push([naam,waarde]);if(stand.bewaarFout)throw Error('Je keuze is niet bewaard. Probeer het zo opnieuw.');stand.voorkeur=waarde;return true;},
 });
 return {beheer,opslag,log,stand};
}

test('lezen: de voorkeur bij het account wint, zonder Over jou op te vragen, en dit toestel krijgt er een kopie van',async()=>{
 const {beheer,opslag,log}=opstelling({voorkeur:'vrouw',geslacht:'man',lokaal:'man'});
 assert.equal(beheer.lokaal(),'man','voor de eerste tekening: wat het toestel al weet');
 assert.equal(await beheer.lees(),'vrouw');
 assert.deepEqual([log.voorkeuren,log.kenmerken],[1,0],'geen verzoek naar Over jou als de klant zelf al koos');
 assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'vrouw');assert.equal(beheer.lokaal(),'vrouw');
 assert.deepEqual(log.bewaard,[],'lezen schrijft niets naar het account');
});

test('lezen: zonder eigen keuze geldt het geslacht van Over jou; "anders" of leeg valt door naar het toestel en dan man',async()=>{
 const vrouw=opstelling({geslacht:'vrouw'});
 assert.equal(vrouw.beheer.lokaal(),'man');assert.equal(await vrouw.beheer.lees(),'vrouw');
 assert.deepEqual([vrouw.log.voorkeuren,vrouw.log.kenmerken],[1,1]);
 // Het geslacht wordt niet naar het toestel of het account gekopieerd: wijzigt de klant het bij Over jou, dan volgt de figuur.
 assert.equal(vrouw.opslag.getItem(LICHAAM_SLEUTEL),null);assert.deepEqual(vrouw.log.bewaard,[]);
 vrouw.stand.geslacht='man';assert.equal(await vrouw.beheer.lees(),'man');
 assert.equal(await opstelling({geslacht:'vrouw',lokaal:'man'}).beheer.lees(),'vrouw','Over jou wint van de oude keuze');
 assert.equal(await opstelling({geslacht:'anders',lokaal:'vrouw'}).beheer.lees(),'vrouw');
 assert.equal(await opstelling({geslacht:'anders'}).beheer.lees(),'man');
 assert.equal(await opstelling({lokaal:'vrouw'}).beheer.lees(),'vrouw','wie al koos, verliest niets');
 assert.equal(await opstelling().beheer.lees(),'man');
});

test('lezen mislukt nooit: een fout of een trage dienst valt terug op de volgende stap van de regel',async()=>{
 // De voorkeur laadt niet: het geslacht geldt.
 assert.equal(await opstelling({voorkeur:'man',voorkeurFout:true,geslacht:'vrouw'}).beheer.lees(),'vrouw');
 // Over jou laadt niet: het toestel, dan man.
 assert.equal(await opstelling({geslacht:'vrouw',kenmerkenFout:true,lokaal:'vrouw'}).beheer.lees(),'vrouw');
 assert.equal(await opstelling({geslacht:'vrouw',kenmerkenFout:true}).beheer.lees(),'man');
 // Alles mislukt.
 assert.equal(await opstelling({voorkeurFout:true,kenmerkenFout:true}).beheer.lees(),'man');
 // Over jou antwoordt niet: na de wachttijd geldt de volgende stap, het blad wacht er niet op.
 const traag=lichaamBeheer({opslag:opslagMet({[LICHAAM_SLEUTEL]:'vrouw'}),wachtMs:20,leesVoorkeuren:async()=>({lichaam:null}),getKenmerken:()=>new Promise(()=>{}),bewaarVoorkeur:async()=>true});
 const start=Date.now();assert.equal(await traag.lees(),'vrouw');assert.ok(Date.now()-start<1000);
 // Diensten die onbruikbare antwoorden geven of ontbreken.
 assert.equal(await lichaamBeheer({leesVoorkeuren:async()=>null,getKenmerken:async()=>null}).lees(),'man');
 assert.equal(await lichaamBeheer({leesVoorkeuren:async()=>({lichaam:'x'}),getKenmerken:async()=>({geslacht:7})}).lees(),'man');
 assert.equal(await lichaamBeheer().lees(),'man');assert.equal(lichaamBeheer().lokaal(),'man');
 // Een opslag die gooit (Safari met "Blokkeer alle cookies"): de regel werkt verder zonder.
 const stuk={getItem(){throw Error('SecurityError');},setItem(){throw Error('SecurityError');},removeItem(){throw Error('SecurityError');}};
 const zonder=lichaamBeheer({opslag:stuk,leesVoorkeuren:async()=>({lichaam:'vrouw'}),getKenmerken:async()=>({geslacht:'man'}),bewaarVoorkeur:async()=>true});
 assert.equal(zonder.lokaal(),'man');assert.equal(await zonder.lees(),'vrouw');assert.equal(await zonder.bewaar('man'),true);
});

test('bewaren: de keuze gaat naar het account en blijft op het toestel staan; nooit naar Over jou',async()=>{
 const {beheer,opslag,log}=opstelling({geslacht:'man'});
 assert.equal(await beheer.bewaar('vrouw'),true);
 assert.deepEqual(log.bewaard,[['lichaam','vrouw']]);
 assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'vrouw');assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),null);
 assert.equal(beheer.lokaal(),'vrouw');assert.equal(await beheer.lees(),'vrouw','de eigen keuze wint nu van Over jou');
 // Een ongeldige keuze doet niets.
 for(const waarde of ['anders','',null,undefined,'Vrouw'])assert.equal(await beheer.bewaar(waarde),false);
 assert.deepEqual(log.bewaard,[['lichaam','vrouw']]);assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'vrouw');
 // Het beheer kent de dienst die Over jou bewaart niet eens.
 const bron=lees('assets/features/client/lichaam-model.js')+lees('assets/features/client/lichaam.js');
 assert.doesNotMatch(bron,/saveKenmerken|from\('klant_kenmerken'\)/);
 assert.match(lees('assets/features/client/lichaam.js'),/import \{leesVoorkeuren,bewaarVoorkeur,getKenmerken\} from '\.\.\/\.\.\/services\/index\.js';/);
});

test('bewaren zonder verbinding: de keuze geldt op dit toestel, ook tegen Over jou in, en gaat later alsnog naar het account',async()=>{
 const {beheer,opslag,log,stand}=opstelling({geslacht:'vrouw',bewaarFout:true});
 assert.equal(await beheer.lees(),'vrouw');
 assert.equal(await beheer.bewaar('man'),false);
 assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'man');assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),'1');
 assert.equal(beheer.lokaal(),'man');
 // De volgende pagina, nog steeds zonder verbinding: de eigen keuze geldt, en er wordt opnieuw geprobeerd.
 assert.equal(await beheer.lees(),'man');
 await new Promise(klaar=>setTimeout(klaar,5));
 assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),'1');assert.equal(log.bewaard.length,2);
 // Met verbinding: de keuze raakt bij het account en de vlag verdwijnt.
 stand.bewaarFout=false;
 assert.equal(await beheer.lees(),'man');
 await new Promise(klaar=>setTimeout(klaar,5));
 assert.deepEqual(log.bewaard.at(-1),['lichaam','man']);assert.equal(stand.voorkeur,'man');
 assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),null);assert.equal(await beheer.lees(),'man');
});

test('twee keuzes kort na elkaar: de laatste geldt, ook als de eerste later bevestigd wordt',async()=>{
 const opslag=opslagMet(),vrij=[];
 const beheer=lichaamBeheer({opslag,leesVoorkeuren:async()=>({lichaam:null}),getKenmerken:async()=>({geslacht:null}),bewaarVoorkeur:()=>new Promise(klaar=>vrij.push(klaar))});
 const eerste=beheer.bewaar('vrouw'),tweede=beheer.bewaar('man');
 assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'man');
 vrij[0](true);assert.equal(await eerste,true);
 assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),'1','de nieuwere keuze wacht nog');assert.equal(beheer.lokaal(),'man');
 vrij[1](true);assert.equal(await tweede,true);
 assert.equal(opslag.getItem(LICHAAM_WACHT_SLEUTEL),null);assert.equal(opslag.getItem(LICHAAM_SLEUTEL),'man');
});

// --- Het blad na een workout ----------------------------------------------------------------------------------
const OEFENINGEN=[{id:'ex_001',name_nl:'Bench Press (Barbell)',spieren:['borst'],hulpspieren:['triceps','schouders']}];
const rij={id:7,log_date:'2026-11-19',data:{datum:'2026-11-19',workout_name:'Bovenlichaam',sets:[{exercise_id:'ex_001',exercise_name:'Bench Press (Barbell)',set_num:1,reps:8,weight_kg:50}]}};
const kaart=JSON.parse(lees('data/spierkaart/vrouw.json')),stand=spierenVanWorkout(rij,OEFENINGEN);
const KEUZE=/<div class="klaar-lichaam" role="group" aria-label="([^"]+)"><button type="button" data-lichaam="man" aria-pressed="(true|false)">([^<]+)<\/button><button type="button" data-lichaam="vrouw" aria-pressed="(true|false)">([^<]+)<\/button><\/div>/;

test('het blad: met een lichaam staat onder de figuur de keuze Man / Vrouw, het getoonde lichaam ingedrukt',()=>{
 const records=[{sleutel:'ex_001',naam:'Bench',regels:[{soort:'gewicht',tekst:'Zwaarste set: 65 kg × 8. Je vorige record was 62,5 kg.'}]}];
 const vrouw=klaarHtml({naam:'Bovenlichaam',kaart,...stand,records,oefeningen:1,lichaam:'vrouw'});
 assert.deepEqual(vrouw.match(KEUZE).slice(1),['Lichaam','false','Man','true','Vrouw']);
 assert.deepEqual(klaarHtml({naam:'x',kaart,...stand,lichaam:'man'}).match(KEUZE).slice(1),['Lichaam','true','Man','false','Vrouw']);
 // De plaats: meteen onder de figuur, boven de records en de sets.
 const plek=tekst=>vrouw.indexOf(tekst);
 assert.ok(plek('class="spierkaart"')<plek('class="klaar-lichaam"')&&plek('class="klaar-lichaam"')<plek('class="klaar-records"')&&plek('class="klaar-records"')<plek('class="klaar-rijen"')&&plek('class="klaar-rijen"')<plek('id="klaar-knop"'));
 assert.match(vrouw,/<\/svg><\/div>\n  <div class="klaar-lichaam"/);
 assert.equal(vrouw.match(/<button/g).length,3,'twee keuzes en de knop Klaar');
 // Zonder lichaam (het coachportaal) of zonder figuur staat de keuze er niet, en is het blad wat het was.
 const zonder=klaarHtml({naam:'Bovenlichaam',kaart,...stand,records,oefeningen:1});
 assert.doesNotMatch(zonder,/klaar-lichaam|data-lichaam/);
 assert.equal(vrouw.replace(KEUZE,'').replace('</svg></div>\n  <section','</svg></div><section'),zonder);
 for(const lichaam of [null,undefined,'','anders','Vrouw',true])assert.equal(klaarHtml({naam:'Bovenlichaam',kaart,...stand,records,oefeningen:1,lichaam}),zonder,String(lichaam));
 assert.doesNotMatch(klaarHtml({naam:'x',kaart:null,...stand,lichaam:'vrouw'}),/klaar-lichaam/);
});

test('de keuze op het blad in het Engels: dezelfde woorden en vertalingen als op Progressie',async()=>{
 for(const nl of ['Lichaam','Man','Vrouw'])assert.equal(workoutWoorden[nl],progressieWoorden[nl],nl);
 await gebruikTaal('en');
 try{assert.deepEqual(klaarHtml({naam:'x',kaart,...stand,lichaam:'vrouw'}).match(KEUZE).slice(1),['Body','false','Man','true','Woman']);}
 finally{await gebruikTaal('nl');}
 assert.deepEqual(klaarHtml({naam:'x',kaart,...stand,lichaam:'vrouw'}).match(KEUZE).slice(1),['Lichaam','false','Man','true','Vrouw']);
});

// --- De pagina's ----------------------------------------------------------------------------------------------
test('de workoutpagina: het lichaam wordt bij het laden gelezen, zonder het blad op te houden, en is op het blad te wisselen',()=>{
 const pagina=lees('app/workout.html');
 assert.match(pagina,/import \{ lokaalLichaam, leesLichaam, bewaarLichaam \} from '\/assets\/features\/client\/lichaam\.js';/);
 // Eerst wat het toestel al weet; de regel volgt bij het laden, en daarna wordt de figuur alvast opgehaald.
 assert.match(pagina,/let lichaam = lokaalLichaam\(\);/);
 assert.match(pagina,/\n    render\(\);\n(?:    \/\/[^\n]*\n)+    leesLichaam\(\)\.then\(\(model\) => \{ if \(!lichaamGekozen\) lichaam = model; laadSpierkaart\(\); \}\);\n/);
 assert.doesNotMatch(pagina,/await leesLichaam\(\)/,'het laden van de workout en het blad wachten er niet op');
 // Het blad zelf wacht alleen op de figuur, hoogstens 2,5 seconden, zoals voorheen.
 assert.match(pagina,/const wachtOpFiguur = \(\) => Promise\.race\(\[laadSpierkaart\(\), new Promise\(\(klaar\) => setTimeout\(\(\) => klaar\(null\), 2500\)\)\]\);/);
 // Wisselen: de keuze wordt bewaard en het blad hertekend zonder opkomst en zonder confetti.
 assert.match(pagina,/lichaam = gekozen; lichaamGekozen = true;\n  bewaarLichaam\(gekozen\);\n  tekenKlaar\(kaart, true\);/);
 assert.match(pagina,/body\.classList\.toggle\('klaar-venster--stil', stil\);/);
 const stijl=lees('assets/features/client/workout-klaar.css');
 assert.match(stijl,/\.klaar-venster--stil \.klaar-records, \.klaar-venster--stil \.klaar-confetti i, \.klaar-venster--stil :is\(\.spier--1, \.spier--2, \.spier--3\) \{ animation: none; \}/);
 assert.match(stijl,/\.modal\.klaar-blad \.klaar-lichaam button \{[^}]*min-height: 44px;/,'knoppen minstens 44 px hoog');
 // De opslag van het toestel en Over jou worden nergens rechtstreeks aangesproken: alles loopt langs de regel.
 assert.doesNotMatch(pagina,/mdk2-spierkaart-lichaam|getKenmerken|saveKenmerken|klant_kenmerken/);
});

test('Progressie volgt dezelfde regel: de spierkaart en de deelkaart tonen het lichaam van het blad, en een keuze gaat naar het account',()=>{
 const bron=lees('assets/features/client/progressie-bron.js'),spieren=lees('assets/features/client/progressie-spieren.js'),delen=lees('assets/features/client/progressie-delen.js');
 // Eén keer gelezen per bezoek, voor de kaart getekend wordt; de spierkaart en de deelkaart krijgen hetzelfde lichaam.
 assert.match(bron,/ lichaam:\(\)=>eens\('lichaam',leesLichaam\),/);
 assert.match(spieren,/const lichaamVan=gekozen=>gekozen==='vrouw'\?'vrouw':'man';/);
 assert.match(spieren,/const \[trainingen,catalogus,gekozen\]=await Promise\.all\(\[bron\.trainingen\(\),bron\.catalogus\(\),bron\.lichaam\(\)\]\);\n let lichaam=lichaamVan\(gekozen\),tekening=await bron\.spierkaart\(lichaam\)/);
 assert.match(spieren,/bron\.lichaam\(\)\.then\(bron\.spierkaart\)/,'ook de figuur op het hoofdscherm');
 assert.match(delen,/bron\.lichaam\(\)\.then\(bron\.spierkaart\)/);assert.match(delen,/tekenDeelkaart\(canvas,gegevens\.get\(gekozen\),\{logo,kaart:tekening\}\);/);
 assert.match(delen,/catalogus:tekening\?catalogus:null/,'zonder tekening is er geen spierenkaart om te delen');
 // Een keuze geldt meteen voor de rest van het bezoek en gaat naar het account.
 assert.match(spieren,/lichaam=keuze;tekening=nieuw;bron\.zet\('lichaam',keuze\);bewaarLichaam\(keuze\);bron\.vergeet\('deelkaartjes'\);/,'de kleine deelkaarten worden met het nieuwe lichaam getekend');
 assert.doesNotMatch(bron+spieren+delen,/localStorage|saveKenmerken|klant_kenmerken/);
});

test('het coachportaal blijft zoals het is: de coach kiest zelf, per klant onthouden in zijn browser',()=>{
 const coach=lees('assets/features/coach/client.js');
 assert.match(coach,/const LICHAAM_SLEUTEL=`mdk2-coach-spierkaart-\$\{userId\}`,spierkaarten=new Map\(\);/);
 assert.doesNotMatch(coach,/lichaam\.js|lichaam-model\.js|leesLichaam|bewaarLichaam|bewaarVoorkeur/);
 // Het blad van de coach krijgt geen lichaam mee: zijn eigen keuze blijft de enige onder de figuur.
 assert.match(coach,/klaarHtml\(\{naam:`\$\{saved\.data\?\.workout_name\|\|'Training'\} · \$\{clientName\}`,kaart:stand\.getraind\.length\?figuur:null,\.\.\.stand,records,oefeningen:oefeningenVanWorkout\(saved\),volume:workoutVolume\(saved\)\}\)/);
 assert.equal(LICHAAM_SLEUTEL,'mdk2-spierkaart-lichaam');assert.equal(LICHAAM_WACHT_SLEUTEL,'mdk2-spierkaart-lichaam-wacht');
});
