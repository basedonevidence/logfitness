import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {klantPaginas,actieveTab,zetSchil,kopBlok,balkBlok,menuBlok,VOORAF,LETTERTYPES,ZONDER_SCHIL,APP_KOP,appKopBlok,appKopPaginas,zetAppKop,VROEG_SCRIPT,INVOER_SCRIPT,vasteImports,scriptsVan,voorafVan,LETTER_PAGINAS,letterBlok,zetLetters} from '../scripts/sync-klant-schil.mjs';
import {brandbarHtml,navigatieHtml} from '../assets/ui/shell.js';
import {MENU_ICONEN,HOME_ICONEN} from '../assets/ui/iconen.js';
import {letterFactor,letterScript,GEWONE_LETTER,GROOTSTE_FACTOR} from '../assets/ui/letters.js';
import {isUnchangingAsset,canCacheRequest} from '../assets/ui/pwa-policy.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const pagina=naam=>lees(`app/${naam}`);

test('elke klantpagina draagt balk en menu al in de HTML, gelijk aan wat de schil zelf opbouwt',()=>{
 const paginas=klantPaginas();
 assert.equal(paginas.length,17);
 for(const naam of paginas){
  const html=pagina(naam),tab=actieveTab(html);
  assert.ok(['vandaag','training','voeding','progressie','meer'].includes(tab),naam);
  // In de pas met het script: opnieuw draaien verandert niets.
  assert.equal(zetSchil(html,tab),html,`${naam} loopt niet gelijk: draai node scripts/sync-klant-schil.mjs`);
  // De balk direct na <body>, het menu als laatste in <body>, de kop vlak voor </head>.
  assert.match(html,/<body\b[^>]*><!--klant-schil:balk--><header class="mdk-brandbar" data-statisch>/,naam);
  assert.ok(html.includes(`${menuBlok(tab)}</body>`),`${naam}: menu als laatste in de body`);
  assert.ok(html.includes(`${kopBlok(voorafVan(html))}</head>`),`${naam}: kop`);
  assert.ok(html.includes(`<header class="mdk-brandbar" data-statisch>${brandbarHtml(false)}</header>`),`${naam}: de balk is die van de schil`);
  assert.ok(html.includes(`<nav class="mdk-navigation" aria-label="Hoofdnavigatie" data-statisch>${navigatieHtml(false,tab)}</nav>`),`${naam}: het menu is dat van de schil`);
  assert.equal(html.match(/aria-current="page"/g).length,1,`${naam}: precies één actieve tab`);
  assert.equal(html.match(/class="mdk-brandbar"/g).length,1,naam);assert.equal(html.match(/class="mdk-navigation"/g).length,1,naam);
  // <main> heeft zijn klasse en id al, zodat de inhoud niet verspringt wanneer de schil start.
  const main=html.match(/<main\b[^>]*>/g);
  assert.equal(main.length,1,naam);assert.match(main[0],/\bclass="[^"]*\bmdk-main\b/,naam);assert.match(main[0],/\bid="[^"]+"/,naam);
 }
 // Het inlogscherm en de offlinepagina hebben geen schil; de coach-kant bouwt hem zoals voorheen met het script.
 for(const naam of ZONDER_SCHIL)assert.doesNotMatch(pagina(naam),/klant-schil|data-statisch/,naam);
 assert.doesNotMatch(lees('coach/index.html'),/klant-schil|data-statisch|view-transition/);
});

test('Meer is de vijfde tab: de pagina zelf en wat erachter ligt, lichten Meer op (keuze van Maxime, 13/11/2026)',()=>{
 for(const naam of ['meer.html','account.html','feedback.html'])assert.equal(actieveTab(pagina(naam)),'meer',naam);
 for(const [naam,tab] of [['index.html','vandaag'],['daglog.html','vandaag'],['programma.html','training'],['workout.html','training'],['voeding.html','voeding'],['progressie.html','progressie'],['metingen.html','progressie'],['vraag.html','vandaag']])assert.equal(actieveTab(pagina(naam)),tab,naam);
 // Het menu staat in elke klantpagina met vijf tabs, in dezelfde volgorde.
 for(const naam of klantPaginas())assert.deepEqual([...pagina(naam).match(/<nav class="mdk-navigation"[^>]*>.*?<\/nav>/s)[0].matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]),['/app/','/app/programma.html','/app/voeding.html','/app/progressie.html','/app/meer.html'],naam);
 // De coach-kant houdt haar eigen menu.
 assert.doesNotMatch(navigatieHtml(true,'klanten'),/\/app\/meer\.html/);
});

test('de schil neemt een vaste balk en een vast menu over en bouwt ze alleen als ze ontbreken',()=>{
 const schil=lees('assets/ui/shell.js');
 assert.match(schil,/const vasteBalk=document\.querySelector\('\.mdk-brandbar\[data-statisch\]'\),vastMenu=document\.querySelector\('\.mdk-navigation\[data-statisch\]'\);/);
 assert.match(schil,/if\(document\.querySelector\('\.mdk-brandbar'\)&&!vasteBalk\)return;/,'een tweede aanroep doet nog altijd niets');
 assert.match(schil,/if\(vasteBalk\)brand\.removeAttribute\('data-statisch'\);else\{brand\.className='mdk-brandbar';brand\.innerHTML=brandbarHtml\(coach\);document\.body\.prepend\(brand\);\}/);
 assert.match(schil,/nav\.innerHTML=navigatieHtml\(coach,active\);document\.body\.append\(nav\);/);
 // Zelfde tekst als vroeger, voor klant en coach.
 assert.equal(brandbarHtml(false),'<a class="skip-link" href="#main-content">Naar inhoud</a><span class="brandbar-kant"></span><a class="mdk-wordmark" aria-label="MDK vandaag" href="/app/"><img src="/assets/icons/logo-mdk.png" alt="" width="167" height="120" class="mdk-logo"><span>PERSONAL COACHING</span></a><span class="brandbar-kant brandbar-kant--rechts"><span class="workspace-label">Jouw traject</span><span id="mdk-environment"></span></span>');
 assert.match(brandbarHtml(true),/aria-label="MDK coach" href="\/coach\/".*Coach workspace/);
 assert.equal(navigatieHtml(false,'voeding').match(/<a /g).length,5);assert.ok(navigatieHtml(false,'meer').endsWith(`<a href="/app/meer.html" aria-current="page"><span class="nav-icon" aria-hidden="true">${MENU_ICONEN.meer}</span><span>Meer</span></a>`));assert.match(navigatieHtml(false,'voeding'),/<a href="\/app\/voeding\.html" aria-current="page">/);
 assert.equal(navigatieHtml(true,'klanten').match(/<a /g).length,5);
 assert.doesNotMatch(navigatieHtml(false,'vandaag'),/vraag/);
});

// 22/12/2026 (nr. 5): het menu droeg losse tekens (◉ ↗ ◔ ▥ ⋯), de tegels lijntekeningen. Nu dragen ze dezelfde.
test('het menu onderaan draagt de lijntekeningen van de tegels, en elke tab van klant, coach en beheer heeft er een',()=>{
 assert.equal(MENU_ICONEN.training,HOME_ICONEN.workouts,'Training: dezelfde halter als de tegel');
 assert.equal(MENU_ICONEN.voeding,HOME_ICONEN.voeding,'Voeding: dezelfde appel als de tegel');
 for(const [soort,aantal] of [[false,5],[true,5],['beheer',3]]){
  const html=navigatieHtml(soort,'klanten'),tekeningen=[...html.matchAll(/<span class="nav-icon" aria-hidden="true">(.*?)<\/span><span>/g)].map(m=>m[1]);
  assert.equal(tekeningen.length,aantal);assert.equal(new Set(tekeningen).size,aantal,'elke tab zijn eigen tekening');
  for(const tekening of tekeningen){assert.match(tekening,/^<svg [^>]*aria-hidden="true">.+<\/svg>$/);assert.ok(Object.values(MENU_ICONEN).includes(tekening));}
  assert.doesNotMatch(html,/[◉↗◔▥⋯⚙↩]|undefined/);
 }
 // De kleur komt van de tab zelf (geel als hij actief is) en nooit uit de tekening.
 assert.doesNotMatch(Object.values(MENU_ICONEN).join(''),/fill=|stroke="|#[0-9a-f]{3,6}/i);
 const css=lees('assets/stijl.css');
 assert.match(css,/\}\.nav-icon svg\{[^}]*fill:none;stroke:currentColor;stroke-width:1\.9;/);
});

// 22/12/2026 (nr. 11): "← Portal" is weg, een terugknop is minstens 44 px hoog, inzoomen mag en de letters volgen de telefoon.
test('geen enkele klantpagina heeft nog "← Portal" bovenaan, en een terugknop is minstens 44 px hoog',()=>{
 for(const naam of klantPaginas())assert.doesNotMatch(pagina(naam),/Portal/,naam);
 const css=lees('assets/stijl.css');
 assert.match(css,/\.mdk-shell--client \.terug,\.mdk-shell--client \.mdk-main \.kicker>a:only-child\{display:inline-flex;align-items:center;gap:9px;min-height:44px;/);
});
test('de letters volgen de instelling van de telefoon: nooit kleiner dan de gewone maat, hoogstens een derde groter',()=>{
 assert.equal(GEWONE_LETTER,17);assert.equal(GROOTSTE_FACTOR,1.3);
 // De standen van een iPhone, van de kleinste tot de grootste, en wat er bij een onleesbare maat gebeurt.
 assert.deepEqual([14,15,16,17,19,21,23,28,53].map(px=>letterFactor(px)),[1,1,1,1,1.12,1.24,1.3,1.3,1.3]);
 assert.deepEqual([NaN,undefined,0,-3].map(px=>letterFactor(px)),[1,1,1,1]);
 // Het stukje in de kop: gemeten met de letter van Apple, gezet voor de pagina getekend wordt, en opnieuw bij terugkeer.
 const draai=(px,{kent=true}={})=>{
  const stijl=new Map(),gehoord={};let gemaakt=0;
  const h={style:{setProperty:(k,v)=>stijl.set(k,v),removeProperty:k=>stijl.delete(k)},appendChild:()=>{gemaakt++;},removeChild:()=>{gemaakt--;}};
  const wereld={maat:px};
  const document={documentElement:h,visibilityState:'visible',createElement:()=>({style:{}}),addEventListener:(naam,fn)=>{gehoord[naam]=fn;}};
  const CSS={supports:(a,b)=>kent&&a==='font'&&b==='-apple-system-body'};
  new Function('document','window','CSS','getComputedStyle','addEventListener',letterScript())(document,{CSS},CSS,()=>({fontSize:`${wereld.maat}px`}),(naam,fn)=>{gehoord[naam]=fn;});
  assert.equal(gemaakt,0,'het meetvakje is weer weg');
  return {stijl,gehoord,wereld};
 };
 assert.equal(draai(17).stijl.size,0,'gewone stand: niets gezet');
 assert.equal(draai(21).stijl.get('-webkit-text-size-adjust'),'124%');
 assert.equal(draai(53).stijl.get('-webkit-text-size-adjust'),'130%');
 assert.equal(draai(21,{kent:false}).stijl.size,0,'een andere browser: niets gezet');
 const terug=draai(23);terug.wereld.maat=17;terug.gehoord.visibilitychange();
 assert.equal(terug.stijl.size,0,'de klant zette zijn letters weer gewoon');
 terug.wereld.maat=19;terug.gehoord.pageshow();assert.equal(terug.stijl.get('-webkit-text-size-adjust'),'112%');
 // In de kop van elke klantpagina en van het inlogscherm; opnieuw draaien verandert niets.
 for(const naam of klantPaginas())assert.ok(pagina(naam).includes(`<script>${letterScript()}</script>`),naam);
 assert.deepEqual(LETTER_PAGINAS,['login.html']);
 const login=pagina('login.html');assert.ok(login.includes(letterBlok()));assert.equal(zetLetters(login),login);
 assert.throws(()=>zetLetters('<head></head>'),/ontbreekt/);
});

test('de kop: lettertypes en gedeelde scripts vooraf, en de overgang alleen zonder verzoek om minder beweging',()=>{
 const kop=kopBlok();
 for(const pad of LETTERTYPES){assert.ok(existsSync(new URL(`..${pad}`,import.meta.url)),pad);assert.ok(kop.includes(`<link rel="preload" href="${pad}" as="font" type="font/woff2" crossorigin>`),pad);}
 // Alleen scripts die elke klantpagina echt laadt: bereikbaar via vaste imports vanuit de diensten of de schil.
 const bereikt=new Set(),wachtrij=['/assets/services/index.js','/assets/ui/shell.js'];
 while(wachtrij.length){
  const pad=wachtrij.pop();if(bereikt.has(pad))continue;bereikt.add(pad);
  for(const [,doel] of lees(pad.slice(1)).matchAll(/^\s*(?:import|export)\b[^'"]*from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm).map(m=>[0,m[1]||m[2]]))wachtrij.push(new URL(doel,`https://x${pad}`).pathname);
 }
 for(const pad of VOORAF){assert.ok(bereikt.has(pad),`${pad} wordt niet door elke klantpagina geladen`);assert.ok(kop.includes(`<link rel="modulepreload" href="${pad}">`),pad);}
 assert.ok(kop.includes('<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>'));
 assert.doesNotMatch(kop,/https?:\/\//,'niets van buiten de eigen app');
 const css=lees('assets/stijl.css');
 assert.match(css,/\n\.mdk-shell--client \.mdk-brandbar\{view-transition-name:mdk-balk\}\n\.mdk-shell--client \.mdk-navigation\{view-transition-name:mdk-menu\}\n/);
 assert.doesNotMatch(css,/@view-transition/,'de overgang staat alleen in de klantpagina\'s, niet in het stijlblad dat de coach deelt');
});

test('lettertypes en logo komen eerst uit de cache van de service worker, al de rest blijft netwerk eerst',()=>{
 const origin='https://staging.mdk.test',verzoek=(pad,extra={})=>({url:new URL(pad,origin).href,method:'GET',mode:'cors',headers:new Headers(),...extra});
 for(const pad of ['/assets/fonts/hanken-grotesk-variable.woff2','/assets/fonts/bebas-neue.ttf','/assets/icons/logo-mdk.png','/assets/icons/icon.svg'])assert.equal(isUnchangingAsset(verzoek(pad),origin),true,pad);
 for(const pad of ['/assets/stijl.css','/assets/ui/shell.js','/assets/services/core.js','/data/voedingsmiddelen.json','/runtime-config.json','/app/','/api/v2/vraag/chat','/assets/fonts/x.woff2?v=2'])assert.equal(isUnchangingAsset(verzoek(pad),origin),false,pad);
 assert.equal(isUnchangingAsset(verzoek('/assets/fonts/x.woff2',{method:'POST'}),origin),false);
 assert.equal(isUnchangingAsset(verzoek('https://elders.example/assets/fonts/x.woff2'),origin),false);
 assert.equal(canCacheRequest(verzoek('/assets/fonts/hanken-grotesk-variable.woff2'),origin),true);
 const sw=lees('sw.js');
 assert.match(sw,/if\(isUnchangingAsset\(request,origin\)\)\{const kept=await cache\.match\(path\);if\(kept\)return kept;\}\n  try\{\n(?:   \/\/[^\n]*\n)*   const response=await fetch\(request,\{cache:'no-cache'\}\);/,'alleen die bestanden slaan het netwerk over');
 // Al de rest vraagt de server elke keer of het bestand veranderd is (no-cache), zonder het opnieuw te downloaden als
 // dat niet zo is. De pagina's zelf en de eerste vulling van de cache komen altijd volledig vers (no-store).
 assert.equal(sw.match(/cache:'no-cache'/g).length,1,'alleen de statische bestanden hervalideren');
 assert.match(sw,/if\(shouldHandleNavigation\(request,origin\)\)\{\n  event\.respondWith\(\(async\(\)=>\{\n   const cache=await caches\.open\(CACHE_NAME\);\n   const path=new URL\(request\.url\)\.pathname;\n   try\{\n    const response=await fetch\(request,\{cache:'no-store'\}\);/,'een pagina komt altijd volledig vers');
 assert.match(sw,/fetch\(new Request\(new URL\(path,origin\),\{method:'GET',credentials:'omit',cache:'no-store',redirect:'error'\}\)\)/);
});

// De app op het beginscherm van een telefoon (19/11/2026). Het manifest stond alleen in de pagina na het inloggen
// (het script van de schil zette het erbij). Wie de app vanop het inlogscherm op zijn beginscherm zette, kreeg een
// bladwijzer met de adresbalk en de knoppen van de browser. Nu staat het vast in de kop van elke klantpagina.
test('elke klantpagina en de voordeur zeggen in hun kop dat dit een app is: manifest, melding aan iOS en Android, pictogram',()=>{
 const alle=[...readdirSync(new URL('../app/',import.meta.url)).filter(naam=>naam.endsWith('.html')).map(naam=>`app/${naam}`),'index.html'];
 assert.equal(alle.length,20);
 for(const pad of alle){
  const html=lees(pad),kop=html.slice(0,html.indexOf('</head>'));
  assert.ok(kop.includes(APP_KOP),`${pad}: de app-kop staat in de kop`);
  assert.equal(html.split('rel="manifest"').length,2,`${pad}: één manifest`);
  assert.equal(html.split('apple-mobile-web-app-capable').length,2,pad);
 }
 assert.match(APP_KOP,/<link rel="manifest" href="\/manifest\.json">/);
 assert.match(APP_KOP,/<meta name="apple-mobile-web-app-capable" content="yes">/);
 assert.match(APP_KOP,/<meta name="mobile-web-app-capable" content="yes">/);
 assert.match(APP_KOP,/<link rel="apple-touch-icon" href="\/assets\/icons\/apple-touch-icon\.png">/);
 // De kleur van de statusbalk blijft wat ze was: geen meta die de app onder de statusbalk laat doorlopen.
 assert.doesNotMatch(APP_KOP,/status-bar-style/);
 // De pagina's zonder schil en de voordeur dragen een eigen blok; opnieuw draaien verandert niets.
 const los=appKopPaginas().map(pad=>pad.split('/').slice(-2).join('/'));
 assert.deepEqual(los.map(pad=>pad.endsWith('/index.html')?'index.html':pad),['app/login.html','app/offline.html','index.html']);
 for(const pad of appKopPaginas()){const html=readFileSync(pad,'utf8');assert.equal(zetAppKop(html),html,pad);assert.ok(html.includes(`${appKopBlok()}</head>`),pad);}
 assert.equal(zetAppKop('<head><title>x</title></head>'),`<head><title>x</title>${appKopBlok()}</head>`);
 assert.throws(()=>zetAppKop('<p>geen kop</p>'),/ontbreekt/);
 // De pictogrammen bestaan en zijn PNG van de juiste maat; het manifest noemt ze, naast de SVG.
 const maat=pad=>{const b=readFileSync(new URL(`../${pad}`,import.meta.url));assert.equal(b.subarray(1,4).toString(),'PNG',pad);return [b.readUInt32BE(16),b.readUInt32BE(20)];};
 assert.deepEqual(maat('assets/icons/apple-touch-icon.png'),[180,180]);
 assert.deepEqual(maat('assets/icons/icon-192.png'),[192,192]);assert.deepEqual(maat('assets/icons/icon-512.png'),[512,512]);
 const manifest=JSON.parse(lees('manifest.json'));
 assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/app/');assert.equal(manifest.scope,'/');
 assert.deepEqual(manifest.icons.map(i=>i.src),['/assets/icons/icon-192.png','/assets/icons/icon-512.png','/assets/icons/icon.svg','/assets/icons/icon-maskable.svg']);
 // Het script van de schil zet het manifest er niet nog eens bij als het er al staat.
 assert.match(lees('assets/ui/pwa.js'),/if\(!document\.querySelector\('link\[rel="manifest"\]'\)\)/);
});

// Sneller laden (19/11/2026). Meting op live: de scripts kwamen in zes tot negen golven binnen, de configuratie werd
// twee keer na elkaar opgehaald, en pas daarna gingen de aanmelding, het profiel en de gegevens elk apart naar de
// databank.
test('sneller laden: de kop haalt de configuratie vroeg op, opent de verbinding met de databank en kondigt alle vaste scripts van de pagina aan',()=>{
 // Het vroege script: één verzoek, het adres van de databank komt uit het antwoord, en een fout blijft stil.
 assert.ok(kopBlok().includes(`<script>${VROEG_SCRIPT}${INVOER_SCRIPT}</script>`));
 // Het tweede deel van dat script onthoudt welke velden aangeraakt zijn tot de taalknop geladen is.
 assert.match(INVOER_SCRIPT,/^window\.__mdkInvoer=\[\];/);assert.match(INVOER_SCRIPT,/addEventListener\('input',n,true\);addEventListener\('change',n,true\);addEventListener\('mdk:bewaard',/);
 assert.match(VROEG_SCRIPT,/^window\.__mdkConfig=fetch\('\/runtime-config\.json',\{cache:'no-store'\}\)/);
 assert.match(VROEG_SCRIPT,/l\.rel='preconnect';l\.href=new URL\(c\.supabaseUrl\)\.origin;l\.crossOrigin='anonymous'/);
 assert.match(VROEG_SCRIPT,/window\.__mdkConfig\.catch\(function\(\)\{\}\);$/);
 assert.doesNotMatch(VROEG_SCRIPT,/https?:\/\/|supabase\.co|sb_|eyJ/,'geen adres en geen sleutel in de pagina zelf');
 // Wie het antwoord gebruikt, valt terug op een eigen verzoek als het er niet is.
 const kern=lees('assets/supabase.js');
 assert.match(kern,/config = await Promise\.resolve\(globalThis\.__mdkConfig\)\.catch\(\(\) => null\);\n  if \(!config \|\| typeof config !== 'object'\) \{\n    const response = await fetch\('\/runtime-config\.json', \{ cache: 'no-store' \}\);/);
 assert.match(kern,/export const runtime = validateRuntime\(config\);/,'het antwoord wordt nog altijd nagekeken');
 assert.match(lees('assets/ui/shell.js'),/const vroeg=await Promise\.resolve\(globalThis\.__mdkConfig\)\.catch\(\(\)=>null\);let c=vroeg&&typeof vroeg==='object'\?vroeg:null;if\(!c\)\{const r=await fetch\('\/runtime-config\.json',\{cache:'no-store'\}\);/);
 assert.equal(lees('assets/supabase.js').split("fetch('/runtime-config.json'").length,2);

 // De vaste imports van een script: ook over meerdere regels en als export; geen import op vraag, geen tekst.
 assert.deepEqual(vasteImports(`import a from './a.js';\nimport {\n b,\n c\n} from "../b.js";\nexport {d} from './d.js';\nimport './e.js';\nconst f=await import('./f.js');\nconst tekst="import x from './g.js'";\n// zie ook './h.js'\n`),['./a.js','../b.js','./d.js','./e.js']);
 // De scripts van een pagina: het eigen script, wat het vast laadt, en zo verder; elk één keer, in de volgorde van ontdekken.
 const bestanden={'/assets/p.js':"import './q.js';import {x} from '/assets/diep/r.js';",'/assets/q.js':"import '/assets/diep/r.js';const later=()=>import('./op-vraag.js');",'/assets/diep/r.js':"import '../q.js';import '/assets/ontbreekt.js';import 'https://elders.example/x.js';",'/assets/op-vraag.js':''};
 const proefpagina='<script>var gewoon=1</script><script type="module" src="/assets/p.js?v=2"></script><script type="module">import {y} from \'/assets/q.js\';import \'./lokaal.css\';</script>';
 assert.deepEqual(scriptsVan(proefpagina,{lees:pad=>bestanden[pad]??null}),['/assets/p.js?v=2','/assets/q.js','/assets/diep/r.js']);
 assert.deepEqual(scriptsVan('<p>geen scripts</p>'),[]);

 for(const naam of klantPaginas()){
  const html=pagina(naam),lijst=voorafVan(html);
  // De gedeelde scripts eerst, daarna de eigen scripts van de pagina; niets dubbel, alles bestaat, alles van de app zelf.
  assert.deepEqual(lijst.slice(0,VOORAF.length),VOORAF,naam);
  assert.equal(new Set(lijst).size,lijst.length,naam);
  // De korte pagina Weekreflectie heeft enkel de schil en de taal nodig (22/12/2026).
  assert.ok(lijst.length>VOORAF.length+(naam==='weeklog.html'?0:5),`${naam}: slechts ${lijst.length} scripts`);
  for(const pad of lijst){assert.match(pad,/^\/assets\/[^?]+\.m?js(\?[^"]*)?$/,`${naam}: ${pad}`);assert.ok(existsSync(new URL(`..${pad.split('?')[0]}`,import.meta.url)),`${naam}: ${pad} bestaat niet`);}
  // Wat alleen op vraag geladen wordt, staat er niet bij: de woordenboeken (alleen bij Engels) en de taalknop.
  assert.equal(lijst.some(pad=>pad.startsWith('/assets/i18n/')),false,`${naam}: een woordenboek wordt alleen bij Engels opgehaald`);
  // Elk script staat één keer als modulepreload in de kop, en de pagina loopt gelijk met het script.
  const links=[...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m=>m[1]);
  assert.deepEqual(links,lijst,naam);
 }
 // Het beginscherm en de voedingspagina: het eigen script en wat diep in de keten zit.
 const thuis=voorafVan(pagina('index.html')),voeding=voorafVan(pagina('voeding.html'));
 for(const pad of ['/assets/features/client/today.js','/assets/features/client/today-model.js','/assets/ui/mdktje.js','/assets/ui/pwa.js'])assert.ok(thuis.includes(pad),pad);
 for(const pad of ['/assets/features/client/vaste-tekst.js','/assets/features/client/food-search.js','/assets/services/kookboek.js'])assert.ok(voeding.includes(pad),pad);
 assert.ok(voeding.length>40,`de voedingspagina kondigt ${voeding.length} scripts aan`);
 // De pagina's zonder schil en de coach-kant krijgen dit niet.
 for(const naam of ZONDER_SCHIL)assert.doesNotMatch(pagina(naam),/__mdkConfig|modulepreload/,naam);
 assert.doesNotMatch(lees('coach/index.html'),/__mdkConfig|modulepreload/);
});
