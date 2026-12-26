import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leesMaaltijden,zoekMaaltijden,geldigePorties,maaltijdTotalen,maaltijdItems} from '../assets/features/client/mijn-maaltijden-model.js';
import {komma,macroTekst} from '../assets/features/client/macro-tekst.js';
import {normalizeMeal} from '../assets/services/meal-model.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(pad,import.meta.url),'utf8'));
const HAVERMOUT={name:'Havermout met kwark',items:[{name:'Havermout',grams:60,kcal:222,eiwit:8.1,vet:4.2,kh:36,vezels:6},{name:'Magere kwark',grams:200,kcal:110,eiwit:20,vet:0.4,kh:7,vezels:0}]};
const RECEPT={name:'Kip wrap (Medium)',items:[{name:'Kip wrap (Medium)',grams:null,kcal:540,eiwit:49,vet:14,kh:52,vezels:0}]};
const RIJEN=[{id:'a1',data:HAVERMOUT,created_at:'2026-11-11T10:00:00Z'},{id:7,data:RECEPT},{id:'kapot',data:{name:'Leeg',items:[]}},{id:'fout',data:{items:[{name:'X',kcal:'veel'}]}},{data:HAVERMOUT},null,'tekst'];

test('de bibliotheek wordt nagekeken: een maaltijd die niet klopt valt weg, de rest blijft in volgorde',()=>{
 const lijst=leesMaaltijden(RIJEN);
 assert.deepEqual(lijst.map(m=>[m.id,m.naam,m.items.length]),[['a1','Havermout met kwark',2],['7','Kip wrap (Medium)',1]]);
 assert.equal(lijst[0].zoek,'havermout met kwark havermout magere kwark');
 assert.deepEqual(lijst[1].items,normalizeMeal(RECEPT).items);
 assert.deepEqual(leesMaaltijden(null),[]);assert.deepEqual(leesMaaltijden('x'),[]);
 // Een maaltijd zonder eigen naam heet naar haar eerste ingrediënt.
 assert.equal(leesMaaltijden([{id:1,data:{items:[{name:'Banaan',grams:120,kcal:107,eiwit:1.3,vet:0.4,kh:24,vezels:3}]}}])[0].naam,'Banaan');
});

test('zoeken in de bibliotheek: op naam of ingrediënt, elk woord, zonder accenten',()=>{
 const lijst=leesMaaltijden([...RIJEN,{id:'b2',data:{name:'Proteïneshake',items:[{name:'Whey',grams:30,kcal:120,eiwit:24,vet:1.5,kh:3,vezels:0}]}}]);
 assert.equal(zoekMaaltijden(lijst).length,3);assert.equal(zoekMaaltijden(lijst,'   ').length,3);
 assert.deepEqual(zoekMaaltijden(lijst,'KWARK').map(m=>m.id),['a1'],'een ingrediënt');
 assert.deepEqual(zoekMaaltijden(lijst,'kip wrap').map(m=>m.id),['7']);
 assert.deepEqual(zoekMaaltijden(lijst,'proteineshake').map(m=>m.id),['b2'],'zonder accent');
 assert.deepEqual(zoekMaaltijden(lijst,'whey shake').map(m=>m.id),['b2'],'naam en ingrediënt samen');
 assert.deepEqual(zoekMaaltijden(lijst,'havermout kip'),[]);assert.deepEqual(zoekMaaltijden(null,'x'),[]);
});

test('porties: het totaal schaalt mee, en alleen een aantal groter dan nul telt',()=>{
 const [havermout,recept]=leesMaaltijden(RIJEN);
 assert.deepEqual(maaltijdTotalen(havermout),{kcal:332,eiwit:28.1,kh:43,vet:4.6,vezels:6});
 assert.deepEqual(maaltijdTotalen(havermout,1.5),{kcal:498,eiwit:42.2,kh:64.5,vet:6.9,vezels:9});
 assert.deepEqual(maaltijdTotalen(recept,2),{kcal:1080,eiwit:98,kh:104,vet:28,vezels:0});
 assert.deepEqual(maaltijdTotalen(havermout,0),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
 assert.equal(macroTekst(maaltijdTotalen(havermout,1.5)),'42,2 g eiwit, 64,5 g koolhydraten, 6,9 g vet, 9 g vezels');
 assert.equal(macroTekst({eiwit:33,kh:65,vet:null},{vezels:false}),'33 g eiwit, 65 g koolhydraten, 0 g vet');
 assert.equal(komma(0.25),'0,3');assert.equal(komma(2),'2');
 // Een waarde die ontbreekt telt als 0 in plaats van het totaal te breken.
 assert.deepEqual(maaltijdTotalen({items:[{name:'Soep',grams:300,kcal:90,eiwit:null,vet:null,kh:null,vezels:null}]},2),{kcal:180,eiwit:0,kh:0,vet:0,vezels:0});
 // Ook een waarde die geen getal is, telt als 0 (een vak dat de klant half invulde), en zonder ingrediënten zijn het nullen.
 assert.deepEqual(maaltijdTotalen({items:[{name:'Rijst',kcal:NaN,eiwit:4},{name:'Kip',kcal:190,eiwit:36}]}),{kcal:190,eiwit:40,kh:0,vet:0,vezels:0});
 assert.deepEqual(maaltijdTotalen({items:[]}),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});assert.deepEqual(maaltijdTotalen(null),{kcal:0,eiwit:0,kh:0,vet:0,vezels:0});
 for(const n of [0.1,0.25,1,4,20])assert.equal(geldigePorties(n),true,String(n));
 for(const n of [0,-1,20.5,NaN,Infinity,'2',null,undefined])assert.equal(geldigePorties(n),false,String(n));
});

test('toevoegen aan de dag: elk ingrediënt geschaald, als bron Mijn maaltijden',()=>{
 const [havermout,recept]=leesMaaltijden(RIJEN);
 assert.deepEqual(maaltijdItems(havermout),[
  {name:'Havermout',grams:60,kcal:222,eiwit:8.1,kh:36,vet:4.2,vezels:6,source:'saved',confidence:'user',edited:false},
  {name:'Magere kwark',grams:200,kcal:110,eiwit:20,kh:7,vet:0.4,vezels:0,source:'saved',confidence:'user',edited:false}]);
 assert.deepEqual(maaltijdItems(havermout,0.5),[
  {name:'Havermout',grams:30,kcal:111,eiwit:4.1,kh:18,vet:2.1,vezels:3,source:'saved',confidence:'user',edited:true},
  {name:'Magere kwark',grams:100,kcal:55,eiwit:10,kh:3.5,vet:0.2,vezels:0,source:'saved',confidence:'user',edited:true}]);
 // Een recept heeft geen gewicht: één portie blijft zoals het is, bij meer of minder staat het aantal in de naam.
 assert.deepEqual(maaltijdItems(recept),[{name:'Kip wrap (Medium)',kcal:540,eiwit:49,kh:52,vet:14,vezels:0,source:'saved',confidence:'user',edited:false}]);
 assert.deepEqual(maaltijdItems(recept,2),[{name:'Kip wrap (Medium) × 2',kcal:1080,eiwit:98,kh:104,vet:28,vezels:0,source:'saved',confidence:'user',edited:true}]);
 assert.equal(maaltijdItems(recept,1.5)[0].name,'Kip wrap (Medium) × 1,5');
 assert.equal('grams' in maaltijdItems(recept,2)[0],false);
 // De naam blijft binnen wat een item mag hebben.
 const lang=leesMaaltijden([{id:1,data:{name:'x'.repeat(200),items:[{name:'x'.repeat(200),grams:null,kcal:1,eiwit:1,vet:1,kh:1,vezels:0}]}}])[0];
 assert.equal(maaltijdItems(lang,3)[0].name.length,200);
 for(const fout of [0,-2,NaN,21])assert.throws(()=>maaltijdItems(havermout,fout),/aantal porties/);
});

test('de voedingspagina: achter de plus staat Mijn maaltijden, met een eigen venster',()=>{
 const pagina=lees('../app/voeding.html');
 // Sinds 22/12/2026 (nr. 10) een van de vier knoppen onder het zoekveld.
 assert.match(pagina,/<button id="knop-maaltijden" type="button" disabled>Mijn maaltijden<\/button>/);
 assert.match(pagina,/<div class="modal-achter" id="modal-maaltijden" aria-hidden="true">\s*<div class="modal keuze-venster">/);
 assert.match(pagina,/'modal-maaltijden': 'Mijn maaltijden'/);
 assert.match(pagina,/createMijnMaaltijdenFlow\(\{trigger:\$\('knop-maaltijden'\),inhoud:\$\('maaltijden-inhoud'\)/);
 assert.match(pagina,/const maaltijdRij = \(\{ naam, items \}\) => rijVan\(items, actieMaaltijd, \{ name: naam \}\);/);
 assert.match(pagina,/const rijVan = \(items, maaltijd, extra = \{\}\) => \(\{ datum: dag, maaltijd, items, photoUrl: null, remember: false, \.\.\.extra \}\);/,'een maaltijd uit de bibliotheek wordt niet opnieuw bewaard');
 // De plus voegt meteen één portie toe, met "Zet terug"; het blad met porties sluit na het toevoegen.
 assert.match(pagina,/meteen:\(keuzeUit\)=>voegToeMetTerug\(\[maaltijdRij\(keuzeUit\)\]\),maakVoegToe:\(\)=>\{const bewaar=maakBewaarder\(\);return \(keuzeUit\)=>voegToeEnSluit\(maaltijdRij\(keuzeUit\),bewaar\);\},/);
 // Een eigen maaltijd is een stap verder: Mijn maaltijden blijft eronder liggen ("‹ Mijn maaltijden", 23/12/2026).
 assert.match(pagina,/eigenMaaltijd:openEigen\}\);/);
 assert.match(pagina,/\$\('knop-maaltijden'\)\.disabled=false;/);
 // De link naar de pagina Mijn maaltijden (beheren) staat onder de lijst, en enkel als er iets te beheren is.
 assert.match(pagina,/<a class="nutrition-library" id="maaltijden-beheren" href="\/app\/maaltijden\.html" hidden>Maaltijden beheren of delen<\/a>/);
 assert.match(pagina,/beheren:\$\('maaltijden-beheren'\)/);
 const flow=lees('../assets/features/client/mijn-maaltijden-flow.js');
 assert.match(flow,/if\(beheren\)\{beheren\.hidden=!lijst\?\.length;\$\('maaltijden-resultaten'\)\.after\(beheren\);\}/);
 assert.match(flow,/<button type="button" class="tekst-knop" id="maaltijden-eigen">\$\{t\('Zelf een maaltijd invoeren'\)\}<\/button>/);assert.match(flow,/Nog geen maaltijden bewaard\./);
 assert.doesNotMatch(flow,/[\u{1F300}-\u{1FAFF}]/u,'geen emoji');
 // Het aantal porties is een stap binnen dit venster: de knop bovenaan gaat terug naar de maaltijden (23/12/2026), en
 // op de lijst zelf naar het blad met de vier keuzes, dat er echt onder ligt.
 assert.match(flow,/function tekenPortie\(\)\{\n  zoekVenster\(false\);zetTerug\(t\('Mijn maaltijden'\)\);/);
 assert.match(flow,/gekozen=null;zetTerug\(maaltijd\(\),'modal-zoek'\);/);
 assert.match(flow,/return \{open:start,stapTerug,ververs:laadLijst\};/);assert.doesNotMatch(flow,/Andere maaltijd kiezen|maaltijden-terug/);
 // Huisregel: elke actie is een echte knop, geen onderstreept linkje.
 assert.doesNotMatch(flow,/action-link|<a /);assert.doesNotMatch(lees('../assets/features/client/recept-portie.js'),/action-link|<a /);
 const stijl=lees('../assets/features/client/nutrition.css');
 for(const knop of ['pill','tekst-knop'])assert.match(stijl,new RegExp(`\\.${knop}\\{[^}]*min-height:44px`),knop);
 assert.doesNotMatch(stijl.match(/\.tekst-knop\{[^}]*\}/)[0],/underline/);
 assert.doesNotMatch(stijl,/kookboek-venster|kookboek-pillen|kookboek-terug|keuze-terug/);
});
