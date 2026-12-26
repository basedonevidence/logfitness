import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {maaltijdKaart,inhoudVan} from '../assets/features/client/maaltijden-kaart.js';
import {kcalTekst} from '../assets/features/client/macro-tekst.js';
import {leesMaaltijden} from '../assets/features/client/mijn-maaltijden-model.js';
import {gebruikEngelseLijst} from '../assets/features/client/voedingslijst-taal.js';
import {gebruikTaal} from '../assets/ui/taal.js';

// De pagina Mijn maaltijden (22/12/2026, nr. 27 van de werklijst): per kaart de naam, de kcal en één knop; de
// bestanddelen, delen met een QR-code en verwijderen pas na openen.
const lees=pad=>readFileSync(new URL(pad,import.meta.url),'utf8');
const [HAVERMOUT,RECEPT,VREEMD]=leesMaaltijden([
 {id:'a1',data:{name:'Havermout met kwark',items:[{name:'Havermout',grams:60,kcal:222,eiwit:8.1,vet:4.2,kh:36,vezels:6},{name:'Magere kwark',grams:200,kcal:110,eiwit:20,vet:0.4,kh:7,vezels:0}]}},
 {id:7,data:{name:'Kip wrap (Medium)',items:[{name:'Kip wrap (Medium)',grams:null,kcal:1540,eiwit:49,vet:14,kh:52,vezels:0}]}},
 {id:'"x',data:{name:'<b>Soep</b>',items:[{name:'"Soep" <i>',grams:12.5,kcal:90,eiwit:null,vet:null,kh:null,vezels:null}]}},
]);
// Wat de klant ziet zolang de kaart dicht is: alles behalve de delen met hidden.
const zichtbaar=html=>html.replace(/<div class="[^"]*" data-achter="[^"]*" hidden>[\s\S]*?<\/div>/g,'');
const knoppen=html=>[...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map(m=>m[1].replace(/<[^>]+>/g,''));

test('een kaart die dicht is: de naam, de kcal en één knop',()=>{
 const kaart=maaltijdKaart(HAVERMOUT),dicht=zichtbaar(kaart);
 assert.equal(kaart.split(' hidden>').length-1,2,'de bestanddelen en de twee knoppen eronder staan er verborgen bij');
 assert.deepEqual(knoppen(dicht),['Havermout met kwark 332 kcal','Toevoegen aan dag']);
 assert.match(dicht,/data-open="a1" aria-expanded="false"/);
 assert.match(dicht,/data-use="a1" aria-label="Toevoegen aan dag: Havermout met kwark"/,'de naam voor de schermlezer begint met wat er op de knop staat');
 assert.doesNotMatch(dicht,/Magere kwark|eiwit|QR|Verwijderen/);
});

test('open: de macro\'s in één zin, elk ingrediënt met zijn gewicht, delen en verwijderen',()=>{
 const kaart=maaltijdKaart(HAVERMOUT,{uit:true});
 assert.doesNotMatch(kaart,/ hidden/);assert.match(kaart,/data-open="a1" aria-expanded="true"/);
 assert.deepEqual(knoppen(kaart),['Havermout met kwark 332 kcal','Toevoegen aan dag','Deel met een QR-code','Verwijderen']);
 assert.equal(inhoudVan(HAVERMOUT),'<p>28,1 g eiwit, 43 g koolhydraten, 4,6 g vet, 6 g vezels</p><ul><li><span>Havermout</span><span>60 g</span></li><li><span>Magere kwark</span><span>200 g</span></li></ul>');
 // Een recept uit het kookboek heeft geen gewicht: dan staat er niets, geen "0 g".
 assert.match(inhoudVan(RECEPT),/<ul><li><span>Kip wrap \(Medium\)<\/span><\/li><\/ul>$/);
 // Geen puntjes, geen streepjes, en een getal met een punt bij de duizendtallen en een komma.
 for(const html of [kaart,maaltijdKaart(RECEPT,{uit:true})])assert.doesNotMatch(html,/[·—–]/);
 assert.equal(kcalTekst(1540),'1.540 kcal');assert.equal(kcalTekst(null),'0 kcal');
});

test('wat de klant typte komt als gewone tekst op het scherm, ook in de naam voor de schermlezer',()=>{
 const kaart=maaltijdKaart(VREEMD,{uit:true});
 assert.doesNotMatch(kaart,/<b>|<i>/);
 assert.match(kaart,/<span class="meal-naam">&lt;b&gt;Soep&lt;\/b&gt;<\/span>/);
 assert.match(kaart,/data-use="&quot;x" aria-label="Toevoegen aan dag: &lt;b&gt;Soep&lt;\/b&gt;"/);
 assert.match(kaart,/<li><span>&quot;Soep&quot; &lt;i&gt;<\/span><span>12,5 g<\/span><\/li>/);
});

test('Engels: de vaste tekst en de namen uit de voedingslijst; de maaltijd zelf verandert niet',async()=>{
 const voor=JSON.stringify(HAVERMOUT);
 await gebruikTaal('en');gebruikEngelseLijst({items:{'Magere kwark':['Low-fat quark']}});
 try{
  const kaart=maaltijdKaart(HAVERMOUT,{uit:true});
  assert.deepEqual(knoppen(kaart),['Havermout met kwark 332 kcal','Add to day','Share with a QR code','Remove']);
  assert.match(kaart,/<p>28\.1 g protein, 43 g carbs, 4\.6 g fat, 6 g fibre<\/p>/);
  assert.match(kaart,/<span>Low-fat quark<\/span><span>200 g<\/span>/);
  assert.equal(kcalTekst(1540),'1,540 kcal');
 }finally{gebruikEngelseLijst(null);await gebruikTaal('nl');}
 assert.equal(JSON.stringify(HAVERMOUT),voor);
});

test('de pagina: één gele knop, een weg terug, en dezelfde balk "Zet terug" als op Voeding',()=>{
 const pagina=lees('../app/maaltijden.html'),main=pagina.slice(pagina.indexOf('<main '),pagina.indexOf('<script type="module" src="/assets/features/client/meals.js">'));
 assert.deepEqual([...main.matchAll(/class="(knop[^"]*)"/g)].map(m=>m[1]),['knop']);
 assert.match(main,/<a class="terug" href="\/app\/voeding\.html" data-t>Voeding<\/a>/);
 assert.match(main,/<div class="terugzet-vak" id="terugzet-pagina" role="status" aria-live="polite"><\/div>/);
 assert.match(main,/<div id="meal-zoek" hidden><label for="meal-search"/,'zoeken staat er pas bij een lange lijst');
 assert.doesNotMatch(main,/[·—–←]/);
 for(const blad of ['eten-delen.css','meals.css'])assert.match(pagina,new RegExp(`<link rel="stylesheet" href="/assets/features/client/${blad}">`));
 const script=lees('../assets/features/client/meals.js');
 // Toevoegen loopt via de wachtrij; "Zet terug" haalt precies die rij weg, ook als ze nog niet verstuurd is.
 assert.match(script,/import \{haalWeg,plaatsInWachtrij\} from '\.\/terugzetten\.js';/);
 assert.match(script,/knop:\{label:t\('Zet terug'\),doe:metFocus=>zetTerug\(toevoeging,metFocus\)\}/);
 assert.match(script,/wacht\?t\('Toegevoegd, wacht op verbinding'\):t\('Toegevoegd'\)/);
 // De knoppen van de pagina werken zodra het script er is; de lijst laden komt als laatste.
 assert.match(script,/\nawait start\(\);\n$/);
 // Geen letters onder 13 px, en elke eigen knop is minstens 44 px hoog.
 const stijl=lees('../assets/features/client/meals.css');
 for(const [,maat] of stijl.matchAll(/font-size:([\d.]+)px/g))assert.ok(Number(maat)>=13,`${maat} px`);
 for(const knop of ['.meal-kop','.meal-library-card .knop','.meal-buttons button','.compose-result'])assert.ok(Number(stijl.split(`\n${knop}{`)[1]?.match(/min-height:(\d+)px/)?.[1])>=44,knop);
 for(const knop of ['.meal-close','.compose-item-kop button'])assert.match(stijl.split(`\n${knop}{`)[1]||'',/^[^}]*width:44px;height:44px/,knop);
});
