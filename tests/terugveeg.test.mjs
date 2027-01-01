import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {VEEG,VANDAAG,opSpelerbalk,richting,snelheid,gaatWeg,duur,hoever,vorigeX,naarTab,vorigeTab,zelfdeScherm,vorigScherm} from '../assets/ui/terugveeg-model.js';

// De veeg naar rechts in de web-app (23/12/2026). Wat hier vastligt, zijn de regels: wanneer is het een veeg, wanneer gaat
// het scherm weg, en waar komt de klant dan uit. Hoe het op het scherm loopt, staat in tests/browser/terugveeg.spec.mjs.

test('een veeg is naar rechts en veel meer opzij dan op en neer',()=>{
 assert.equal(richting(3,2),'wacht');assert.equal(richting(0,0),'wacht');
 assert.equal(richting(10,0),'veeg');assert.equal(richting(10,-6),'veeg');
 // Schuin naar beneden is schuiven, en naar links is geen terug.
 assert.equal(richting(10,8),'anders');assert.equal(richting(0,12),'anders');assert.equal(richting(-12,0),'anders');
});

test('de onderste strook van een video met bediening is van de speler, de rest van de video niet',()=>{
 // Op een iPhone ligt de balk met de tijdsbalk van 6 tot 37 px boven de onderkant (de broncode van Safari, 27/12/2026). Een duim
 // mikt niet zo juist: 60 px telt mee.
 for(const boven of [0,6,21,37,60])assert.equal(opSpelerbalk(700-boven,700),true,`${boven} px boven de onderkant`);
 for(const boven of [61,120,585])assert.equal(opSpelerbalk(700-boven,700),false,`${boven} px boven de onderkant`);
});

test('de snelheid telt alleen het laatste stukje, en stilhouden voor je loslaat is stilstaan',()=>{
 assert.equal(snelheid([]),0);assert.equal(snelheid([[0,10]]),0);
 assert.equal(snelheid([[0,0],[50,50],[100,150]]),1500);
 // Eerst snel, dan traag: het begin telt niet meer mee.
 assert.equal(snelheid([[0,0],[50,200],[200,210],[250,220]]),200);
 assert.equal(snelheid([[0,0],[50,200]],400),0);
 assert.ok(snelheid([[0,200],[50,150]])<0);
});

test('voorbij een derde gaat het scherm weg, korter alleen bij een snelle veeg',()=>{
 const breed=390;
 assert.equal(gaatWeg(130,0,breed),true);assert.equal(gaatWeg(120,0,breed),false);
 assert.equal(gaatWeg(60,900,breed),true);assert.equal(gaatWeg(60,500,breed),false);
 // Een tikje dat even verschuift, is geen veeg. Wie op het einde terugduwt, blijft staan.
 assert.equal(gaatWeg(12,3000,breed),false);assert.equal(gaatWeg(300,-400,breed),false);assert.equal(gaatWeg(300,-100,breed),true);
 // Op een breed scherm hoeft niemand een halve meter te vegen.
 assert.equal(gaatWeg(210,0,1180),true);
});

test('het wegschuiven duurt nooit te lang en nooit te kort',()=>{
 assert.equal(duur(0,0,414),300);assert.equal(duur(400,0,414),140);assert.equal(duur(100,4000,414),140);
 assert.equal(duur(200,0,420),200);
});

test('het vorige scherm komt van links en staat stil als dit weg is',()=>{
 for(const [dx,x] of [[0,-112],[200,-56],[400,0],[424,0]])assert.ok(Math.abs(vorigeX(dx,400)-x)<1e-9,`${dx} px`);
 assert.equal(hoever(100,400),.25);assert.equal(hoever(500,400),1);assert.equal(hoever(-5,400),0);assert.equal(hoever(5,0),1);
});

test('tabbladen: terug naar waar de klant vandaan kwam, en Vandaag is het einde',()=>{
 const T='/app/programma.html',V='/app/voeding.html',P='/app/progressie.html';
 let stand=naarTab(null,VANDAAG);assert.deepEqual(stand,{nu:VANDAAG,eerder:[]});assert.equal(vorigeTab(stand),VANDAAG);
 stand=naarTab(stand,V);assert.equal(vorigeTab(stand),VANDAAG);
 stand=naarTab(stand,P);assert.equal(vorigeTab(stand),V);
 stand=naarTab(stand,T);assert.deepEqual(stand,{nu:T,eerder:[VANDAAG,V,P]});
 // Hetzelfde tabblad nog eens openen verandert niets.
 assert.deepEqual(naarTab(stand,T),stand);
 // Terugvegen loopt dezelfde weg af.
 stand=naarTab(stand,P,{terug:true});assert.deepEqual(stand,{nu:P,eerder:[VANDAAG,V]});
 stand=naarTab(stand,V,{terug:true});stand=naarTab(stand,VANDAAG,{terug:true});assert.deepEqual(stand,{nu:VANDAAG,eerder:[]});
 // Heen en weer tikken tussen twee tabbladen: elk tabblad staat er hoogstens één keer in, dus nooit eindeloos terugvegen.
 stand=naarTab(null,VANDAAG);for(let i=0;i<10;i++){stand=naarTab(stand,V);stand=naarTab(stand,P);}
 assert.deepEqual(stand,{nu:P,eerder:[VANDAAG,V]});
 // Kapotte of oude opslag: gewoon naar Vandaag.
 for(const kapot of [null,undefined,{},{eerder:'x'},{nu:V,eerder:null}]){assert.equal(vorigeTab(kapot),VANDAAG);assert.equal(naarTab(kapot,P).nu,P);}
});

test('hetzelfde scherm is dezelfde pagina, met hetzelfde programma of hetzelfde deel',()=>{
 assert.equal(zelfdeScherm('/app/','/app/index.html'),true);
 assert.equal(zelfdeScherm('/app/programma.html','/app/programma.html'),true);
 assert.equal(zelfdeScherm('/app/programma.html?id=a','/app/programma.html?id=a'),true);
 assert.equal(zelfdeScherm('/app/programma.html?id=a','/app/programma.html?id=b'),false);
 assert.equal(zelfdeScherm('/app/progressie.html?deel=kracht','/app/progressie.html'),false);
 // Een andere dag op dezelfde pagina is geen ander scherm.
 assert.equal(zelfdeScherm('/app/voeding.html?datum=2026-12-01','/app/voeding.html'),true);
 for(const niets of ['',null,undefined])assert.equal(zelfdeScherm(niets,'/app/'),false);
});

test('het vorige scherm is een scherm van de app, niet het inloggen en niet hetzelfde',()=>{
 assert.equal(vorigScherm('/app/','/app/daglog.html'),'/app/');
 assert.equal(vorigScherm('/app/progressie.html?deel=voeding','/app/vraag.html'),'/app/progressie.html?deel=voeding');
 for(const van of ['','/app/login.html','/app/offline.html','/coach/','https://elders.example/app/','/app/daglog.html'])assert.equal(vorigScherm(van,'/app/daglog.html'),'',String(van));
});

test('de veeg staat alleen in de klant-app, en de stijl hoort bij het script',()=>{
 const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
 assert.match(lees('assets/ui/shell.js'),/if\(!coach\)import\('\.\/terugveeg\.js'\)/);
 assert.match(lees('assets/features/auth/login.js'),/if \(!coach\) import\('\.\.\/\.\.\/ui\/terugveeg\.js'\)/);
 const js=lees('assets/ui/terugveeg.js'),css=lees('assets/ui/terugveeg.css');
 // Elke klasse die het script zet, heeft een stijl of is enkel een merkteken dat het zelf weer weghaalt.
 for(const klas of new Set(js.match(/mdk-veeg[a-z-]*/g)))assert.ok(css.includes(`.${klas}`),`${klas} ontbreekt in terugveeg.css`);
 // Vingers laten schuiven moet de browser weten: deze twee luisteraars mogen niet passief zijn.
 assert.match(js,/addEventListener\('touchstart',begin,\{passive:false,capture:true\}\)/);assert.match(js,/addEventListener\('touchmove',beweeg,\{passive:false,capture:true\}\)/);
 assert.ok(VEEG.rand<=30&&VEEG.beslis<10);
});
