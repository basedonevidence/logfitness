// Zoekvensters (oefening wisselen, voeding zoeken, zoeken in Mijn maaltijden) rond het toetsenbord van een iPhone.
// Melding van Maxime (12/11/2026): "wanneer ik een naam intyp komt het toetsenbord soms voor het zoekbalkje of
// voor het resultaat". Hier staat wanneer de laag van zo'n venster op het zichtbare deel boven het toetsenbord
// ligt, en dat de pagina's en de stijl het zoekvenster ook echt zo opbouwen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ZOEK_BLAD,zoekBladPlaats,schuifVoorVeld} from '../assets/features/client/zoek-blad-model.js';
import {metScript} from './helpers/pagina-met-script.mjs';

const lees=pad=>metScript(readFileSync(new URL(`../${pad}`,import.meta.url),'utf8'));
const RUST={toetsenbord:false,top:null,hoogte:null,krap:false,laag:false,typt:false};
// Een iPhone 13 als app op het beginscherm: venster 844 hoog, toetsenbord 336.
const VENSTER=844,ZICHT=508;

test('zonder toetsenbord blijft het zoekvenster zoals de stijl het zegt',()=>{
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER}),RUST);
 // Een adresbalk of een kleine afwijking van iOS is geen toetsenbord.
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:VENSTER-90,veldActief:true}),RUST);
 // Het zichtbare deel is gekrompen, maar er wordt niet getypt (een ander venster, of geen veld met focus).
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:ZICHT}),RUST);
 // Ingezoomd krimpt het zichtbare deel ook: dat is geen toetsenbord.
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:400,zichtbareTop:200,schaal:2,veldActief:true}),RUST);
});

test('met het toetsenbord open ligt de laag exact op het zichtbare deel, ook als iOS het beeld opschuift',()=>{
 const open={toetsenbord:true,krap:false,laag:false,typt:true};
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:ZICHT,veldActief:true}),{...open,top:0,hoogte:ZICHT});
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:ZICHT,zichtbareTop:120,veldActief:true}),{...open,top:120,hoogte:ZICHT});
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:ZICHT,zichtbareTop:336,veldActief:true}),{...open,top:336,hoogte:ZICHT});
 // iOS geeft de verschuiving al door maar de hoogte nog niet: de laag blijft binnen het venster.
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:VENSTER,zichtbareTop:336,veldActief:true}),{...open,top:336,hoogte:ZICHT});
 // Halve pixels van het toestel worden hele.
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:507.67,zichtbareTop:0.4,veldActief:true}),{...open,top:0,hoogte:507});
});

test('weinig hoogte boven het toetsenbord: eerst wijkt de titel, op zijn kant vult het blad het hele zichtbare deel',()=>{
 const stand=hoogte=>{const p=zoekBladPlaats({vensterHoogte:hoogte+300,zichtbareHoogte:hoogte,veldActief:true});return [p.toetsenbord,p.krap,p.laag];};
 assert.deepEqual(stand(508),[true,false,false],'iPhone 13');
 assert.deepEqual(stand(ZOEK_BLAD.krapOnder),[true,false,false]);
 assert.deepEqual(stand(ZOEK_BLAD.krapOnder-1),[true,true,false]);
 assert.deepEqual(stand(407),[true,true,false],'iPhone SE');
 assert.deepEqual(stand(ZOEK_BLAD.laagOnder),[true,true,false]);
 assert.deepEqual(stand(170),[true,true,true],'telefoon op zijn kant');
});

test('na het verlaten van het veld blijft het blad even staan zolang het toetsenbord er nog is',()=>{
 // Een tik op een resultaat haalt de focus eerst uit het zoekvak. Verschoof de lijst dan meteen, dan kwam de tik
 // op een ander resultaat terecht.
 const net={vensterHoogte:VENSTER,zichtbareHoogte:ZICHT,veldActief:false,typte:true};
 assert.equal(zoekBladPlaats({...net,sindsVeldMs:0}).toetsenbord,true);
 assert.equal(zoekBladPlaats({...net,sindsVeldMs:ZOEK_BLAD.naFocusMs-1}).toetsenbord,true);
 // Daarna terug naar rust, ook als iOS het zichtbare deel nog verkeerd opgeeft.
 assert.equal(zoekBladPlaats({...net,sindsVeldMs:ZOEK_BLAD.naFocusMs}).toetsenbord,false);
 // Is het toetsenbord al weg, dan wacht het blad niet.
 assert.equal(zoekBladPlaats({...net,zichtbareHoogte:VENSTER,sindsVeldMs:0}).toetsenbord,false);
});

test('de bijtekst wijkt vanaf het typen en blijft weg tot het venster sluit',()=>{
 const typt=opties=>zoekBladPlaats({vensterHoogte:VENSTER,...opties}).typt;
 // Op een telefoon vanaf de focus: het toetsenbord komt eraan, het blad staat dan al goed.
 assert.equal(typt({veldActief:true,aanraking:true}),true);
 // Met een muis en een los toetsenbord blijft de bijtekst staan.
 assert.equal(typt({veldActief:true,aanraking:false}),false);
 // Een toetsenbord op het scherm telt altijd, wat het toestel ook over zijn aanwijzer zegt.
 assert.equal(typt({veldActief:true,aanraking:false,zichtbareHoogte:ZICHT}),true);
 // Eens weg, blijft ze weg: ook zonder focus en zonder toetsenbord verspringt het zoekvak niet nog eens.
 assert.equal(typt({veldActief:false,aanraking:true,typte:true}),true);
 assert.equal(typt({veldActief:false,aanraking:true,typte:false}),false);
 // Een gesloten venster, of een venster onder een ander, begint opnieuw.
 assert.deepEqual(zoekBladPlaats({vensterHoogte:VENSTER,zichtbareHoogte:ZICHT,open:false,veldActief:true,aanraking:true,typte:true}),RUST);
});

test('een veld in de lijst schuift alleen als het buiten beeld valt',()=>{
 const lijst={lijstTop:200,lijstOnder:500};
 assert.equal(schuifVoorVeld({...lijst,veldTop:300,veldOnder:350}),0);
 assert.equal(schuifVoorVeld({...lijst,veldTop:208,veldOnder:258}),0,'net binnen de marge');
 assert.equal(schuifVoorVeld({...lijst,veldTop:480,veldOnder:530}),38,'onder de rand: naar onder, met wat lucht');
 assert.equal(schuifVoorVeld({...lijst,veldTop:150,veldOnder:200}),-58,'boven de rand: naar boven, met wat lucht');
 assert.equal(schuifVoorVeld({...lijst,veldTop:480.4,veldOnder:530.4,marge:0}),30);
});

test('de drie zoekvensters zijn als zoekvenster opgebouwd: zoekvak vast, al de rest in de lijst die scrolt',()=>{
 const workout=lees('app/workout.html'),voeding=lees('app/voeding.html'),maaltijden=lees('assets/features/client/mijn-maaltijden-flow.js');
 // Oefening wisselen.
 assert.match(workout,/id="modal-wissel"[^>]*>\s*<div class="modal zoek-blad">/);
 assert.match(workout,/<div id="wissel-body" class="zoek-blad-kolom">/);
 assert.match(workout,/<input type="text" class="wissel-zoek" id="wissel-zoek"[^>]*>\s*<div class="wissel-lijst zoek-blad-lijst" id="wissel-lijst">/);
 // De titel, de regel eronder en "Lijkt hierop" (22/12/2026, nr. 23) staan boven het zoekvak; tijdens het typen maken de
 // regel en "Lijkt hierop" plaats voor de lijst (zoek-blad-bij).
 assert.match(workout,/<h2 class="titel zoek-blad-kop">\$\{huidig \? t\('Wissel oefening'\) : t\('Oefening toevoegen'\)\}<\/h2>\s*\$\{huidig \? `<p class="sub zoek-blad-bij">/);
 assert.match(workout,/<section class="lijkt-hierop zoek-blad-bij" aria-labelledby="lijkt-kop">/);
 // Het zoekvak heeft een naam voor wie de telefoon laat voorlezen.
 assert.match(workout,/id="wissel-zoek"[^>]*aria-label="\$\{t\('Zoek een oefening op naam, spier of materiaal'\)\}"/);
 assert.match(workout,/volgZoekBladen\(\[document\.getElementById\('modal-wissel'\)\]\)/);
 // Een andere zoekterm begint bovenaan de lijst.
 assert.match(workout,/lijstEl\.scrollTop = 0;/);
 // Voeding zoeken: de knoppen, de maaltijd in opbouw en de resultaten zitten samen in de lijst.
 const zoek=voeding.slice(voeding.indexOf('id="modal-zoek"'),voeding.indexOf('id="modal-eigen"'));
 assert.match(zoek,/<div class="modal zoek-blad">/);
 const lijst=zoek.slice(zoek.indexOf('class="zoek-blad-lijst" id="zoek-lijst"'));
 assert.ok(zoek.indexOf('id="zoek-invoer"')<zoek.indexOf('id="zoek-lijst"'),'het zoekvak staat boven de lijst');
 for(const id of ['knop-eigen-maaltijd','knop-streepjescode','opbouw-banner','zoek-resultaten'])assert.ok(lijst.includes(`id="${id}"`),`${id} in de lijst`);
 assert.match(voeding,/volgZoekBladen\(\[document\.getElementById\('modal-zoek'\),document\.getElementById\('modal-maaltijden'\)\]\)/);
 // Tijdens het typen staan de resultaten meteen onder het zoekvak; een zoekopdracht bij merkproducten laat de lijst staan.
 assert.match(voeding,/toonResultaten\(q\);\s*\/\/[^\n]*\n\s*toonResultatenBovenaan\(\$\('zoek-lijst'\), el\);/);
 assert.equal(voeding.split('toonResultatenBovenaan(').length-1,1);
 // Mijn maaltijden: alleen met een zoekveld een zoekvenster, en niet bij het kiezen van de porties.
 assert.match(maaltijden,/zoekVenster\(metZoek\);/);
 assert.match(maaltijden,/function tekenPortie\(\)\{\s*zoekVenster\(false\);/);
 assert.match(maaltijden,/<div class="zoek-blad-lijst"><div id="maaltijden-resultaten"><\/div>/);
});

test('de stijl houdt een breed scherm zonder toetsenbord zoals het was',()=>{
 // Een eigen bestand, alleen geladen op de twee pagina's met een zoekvenster: de gedeelde stijl en de coach-kant
 // weten er niet van.
 const blok=lees('assets/features/client/zoek-blad.css').replace(/\/\*[\s\S]*?\*\/\n?/g,'');
 assert.ok(blok.length>200);
 assert.doesNotMatch(lees('assets/stijl.css'),/zoek-blad|zoek-typt|toetsenbord--/);
 for(const pagina of ['app/workout.html','app/voeding.html'])assert.match(lees(pagina),/<link rel="stylesheet" href="\/assets\/features\/client\/zoek-blad\.css">/,pagina);
 // Buiten het toetsenbord gelden de regels alleen op een smal scherm.
 const los=blok.replace(/@media\(max-width:639px\)\{[\s\S]*?\n\}\n/,'');
 assert.ok(los.length<blok.length,'de regels voor de rust staan binnen de breedtegrens');
 for(const regel of los.split('\n').filter(r=>r.includes('{')))assert.match(regel,/^\.(toetsenbord|zoek-typt)/,regel);
 // Het greepje bovenaan het blad krimpt niet mee met een lange lijst: anders verspringt het zoekvak 4 pixels.
 assert.match(blok,/\.zoek-blad:before,[^{]*\{flex:0 0 auto\}/);
 // De klassen die de pagina's gebruiken, bestaan in de stijl.
 for(const klasse of ['zoek-blad-kolom','zoek-blad-lijst','zoek-blad-bij','zoek-blad-kop','toetsenbord--krap','toetsenbord--laag','zoek-typt'])assert.ok(blok.includes(`.${klasse}`),klasse);
});
