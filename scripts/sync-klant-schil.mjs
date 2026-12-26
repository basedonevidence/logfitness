#!/usr/bin/env node
// Zet in elke klantpagina wat er moet staan voor de scripts geladen zijn, zodat een pagina in één keer op het
// scherm komt in plaats van in stappen:
//   - de balk bovenaan en het menu onderaan (dezelfde tekst als assets/ui/shell.js opbouwt);
//   - de klasse en het id van <main>, die de schil anders pas achteraf zet;
//   - in de kop: de twee lettertypes en de zwaarste gedeelde scripts vooraf laten ophalen, en de zachte
//     overgang tussen twee klantpagina's (alleen als het toestel niet om minder beweging vraagt);
//   - ook in de kop (13/11): het stijlblad met de vloeiende overgangen (assets/ui/vloei.css), het script dat de
//     richting van de paginawissel bepaalt voor de pagina getekend wordt (assets/ui/overgang.js), en het script
//     dat nieuwe inhoud zacht laat verschijnen (assets/ui/vloei.js), voor het script van de pagina zelf;
//   - ook in de kop (22/12): het stukje dat de letters de instelling van de telefoon laat volgen (assets/ui/letters.js),
//     ook op het inlogscherm.
// Na een wijziging aan het menu of de balk in shell.js:  node scripts/sync-klant-schil.mjs
// tests/klant-schil.test.mjs faalt zolang de pagina's en dit script niet gelijk lopen.
import {readFileSync,writeFileSync,readdirSync,realpathSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {brandbarHtml,navigatieHtml} from '../assets/ui/shell.js';
import {kopScript} from '../assets/ui/overgang.js';
import {letterScript} from '../assets/ui/letters.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const APP_MAP=join(root,'app');
// Het inlogscherm en de offlinepagina hebben geen schil.
export const ZONDER_SCHIL=['login.html','offline.html'];
export const LETTERTYPES=['/assets/fonts/hanken-grotesk-variable.woff2','/assets/fonts/bebas-neue.ttf'];
// Scripts die elke klantpagina laadt. Vooraf ophalen bespaart de rondes waarin de browser ze één voor één ontdekt.
// taal.js hoort er sinds de taalkeuze (18/11/2026) bij: de schil laadt het op elke pagina, ook in het Nederlands.
export const VOORAF=['/assets/vendor/supabase-js.mjs','/assets/services/index.js','/assets/services/core.js','/assets/supabase.js','/assets/services/session-core.js','/assets/ui/shell.js','/assets/ui/taal.js'];

// De vloeiende overgangen van de klant-app: een eigen stijlblad en een script dat nieuwe inhoud zacht toont.
export const VLOEI_STIJL='/assets/ui/vloei.css',VLOEI_SCRIPT='/assets/ui/vloei.js';

export const klantPaginas=()=>readdirSync(APP_MAP).filter(naam=>naam.endsWith('.html')&&!ZONDER_SCHIL.includes(naam)).sort();

// De tab die de pagina zelf aan de schil doorgeeft: in haar eigen script of in de module die ze laadt.
export function actieveTab(html,leesModule=pad=>readFileSync(join(root,pad),'utf8')){
 const zoek=tekst=>tekst.match(/mountShell\(\{[^)]*active:'([a-z]+)'/)?.[1];
 const direct=zoek(html);if(direct)return direct;
 for(const [,pad] of html.matchAll(/<script type="module" src="(\/assets\/[^"]+\.js)"/g)){const tab=zoek(leesModule(pad));if(tab)return tab;}
 throw new Error('geen mountShell met een actieve tab gevonden');
}

// De app op het beginscherm van een telefoon (19/11/2026). Tot dan zette alleen het script van de schil het
// manifest in de pagina, dus pas na het inloggen. Wie de app vanop het inlogscherm op zijn beginscherm zette,
// kreeg een gewone bladwijzer: de adresbalk en de knoppen van de browser bleven staan. Daarom staat dit nu vast in
// de kop van elke klantpagina, ook van het inlogscherm, de offlinepagina en de voordeur (/index.html):
// het manifest, de melding aan iOS en Android dat dit een app is, en een PNG-pictogram voor het beginscherm
// (iOS gebruikt de SVG-pictogrammen van het manifest niet).
export const APP_KOP='<link rel="manifest" href="/manifest.json"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="MDK"><link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">';
export const appKopBlok=()=>`<!--app-kop-->${APP_KOP}<!--/app-kop-->`;
// De pagina's met een schil dragen de app-kop in het blok van de schil (kopBlok). De pagina's zonder schil en de
// voordeur krijgen hem als eigen blok vlak voor </head>.
export const appKopPaginas=()=>[...ZONDER_SCHIL.map(naam=>join(APP_MAP,naam)),join(root,'index.html')];
export function zetAppKop(html){
 const bestaand=/<!--app-kop-->[\s\S]*?<!--\/app-kop-->/;
 if(bestaand.test(html))return html.replace(bestaand,()=>appKopBlok());
 const i=html.indexOf('</head>');if(i<0)throw new Error('</head> ontbreekt');
 return html.slice(0,i)+appKopBlok()+html.slice(i);
}

// Het inlogscherm heeft geen schil, maar zijn letters volgen de telefoon ook (assets/ui/letters.js).
export const LETTER_PAGINAS=['login.html'];
export const letterBlok=()=>`<!--letters--><script>${letterScript()}</script><!--/letters-->`;
export function zetLetters(html){
 const bestaand=/<!--letters-->[\s\S]*?<!--\/letters-->/;
 if(bestaand.test(html))return html.replace(bestaand,()=>letterBlok());
 const i=html.indexOf('<!--app-kop-->');if(i<0)throw new Error('de app-kop ontbreekt');
 return html.slice(0,i)+letterBlok()+html.slice(i);
}

const blok=(naam,inhoud)=>`<!--klant-schil:${naam}-->${inhoud}<!--/klant-schil:${naam}-->`;
// Sneller laden (19/11/2026, meting op live: de scripts kwamen in zes tot negen golven binnen, de configuratie werd
// twee keer na elkaar opgehaald en pas daarna ging het eerste verzoek naar de databank).
// 1. VROEG_SCRIPT haalt de publieke configuratie op zodra de kop gelezen is, in plaats van nadat de scripts geladen
//    zijn, en opent meteen de verbinding met de databank. assets/supabase.js en de schil gebruiken dat ene antwoord.
//    Lukt het niet, dan halen ze de configuratie zelf op zoals voorheen.
// 2. scriptsVan() volgt de vaste imports van een pagina tot het einde, zodat de kop ze allemaal vooraf laat
//    ophalen: één golf in plaats van een nieuwe ronde per laag imports. Alleen vaste imports: wat een pagina pas
//    op vraag laadt (een woordenboek, een venster) blijft op vraag.
export const VROEG_SCRIPT="window.__mdkConfig=fetch('/runtime-config.json',{cache:'no-store'}).then(function(r){if(!r.ok)throw Error('config');return r.json()}).then(function(c){try{var l=document.createElement('link');l.rel='preconnect';l.href=new URL(c.supabaseUrl).origin;l.crossOrigin='anonymous';document.head.appendChild(l)}catch(e){}return c});window.__mdkConfig.catch(function(){});";
// 3. INVOER_SCRIPT onthoudt vanaf de kop welke velden de klant aanraakt. De taalknop komt pas later in de pagina
//    (de schil laadt hem op vraag) en neemt die lijst dan over: wie meteen na het laden typt en van taal wisselt,
//    krijgt zo toch de waarschuwing dat zijn invoer verloren gaat.
export const INVOER_SCRIPT="window.__mdkInvoer=[];(function(){function n(e){var l=window.__mdkInvoer;if(l&&e&&e.target)l.push(e.target)}addEventListener('input',n,true);addEventListener('change',n,true);addEventListener('mdk:bewaard',function(){if(window.__mdkInvoer)window.__mdkInvoer.length=0},true)})();";
const VASTE_IMPORT=/^[ \t]*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^[ \t]*import\s*['"]([^'"]+)['"]/gm;
export const vasteImports=bron=>[...String(bron).matchAll(VASTE_IMPORT)].map(m=>m[1]||m[2]);
const leesBron=pad=>{try{return readFileSync(join(root,pad.replace(/^\//,'')),'utf8');}catch{return null;}};
// Alle scripts die een pagina via vaste imports laadt, in de volgorde waarin ze ontdekt worden. `pagina` is het
// adres van de pagina (voor imports met een relatief pad in haar eigen script).
export function scriptsVan(html,{pagina='/app/pagina.html',lees=leesBron}={}){
 const gezien=new Set(),wachtrij=[];
 const zet=(doel,basis)=>{const u=new URL(doel,`https://app.invalid${basis}`);if(u.host==='app.invalid'&&/\.m?js$/.test(u.pathname))wachtrij.push(u.pathname+u.search);};
 for(const m of String(html).matchAll(/<script\b[^>]*\btype="module"[^>]*>([\s\S]*?)<\/script>/g)){
  const src=m[0].match(/^<script\b[^>]*\bsrc="([^"]+)"/)?.[1];
  if(src)zet(src,pagina);else for(const doel of vasteImports(m[1]))zet(doel,pagina);
 }
 for(let i=0;i<wachtrij.length;i++){
  const adres=wachtrij[i];if(gezien.has(adres))continue;
  const bron=lees(adres.split('?')[0]);if(bron===null)continue;
  gezien.add(adres);
  for(const doel of vasteImports(bron))zet(doel,adres.split('?')[0]);
 }
 return [...gezien];
}
// De scripts voor de kop van een pagina: eerst de gedeelde (VOORAF), dan wat de pagina zelf nog laadt.
export const voorafVan=html=>[...new Set([...VOORAF,...scriptsVan(html)])];
export const kopBlok=(scripts=VOORAF)=>blok('kop',`${APP_KOP}<script>${VROEG_SCRIPT}${INVOER_SCRIPT}</script><script>${letterScript()}</script>${LETTERTYPES.map(pad=>`<link rel="preload" href="${pad}" as="font" type="font/woff2" crossorigin>`).join('')}${scripts.map(pad=>`<link rel="modulepreload" href="${pad}">`).join('')}<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style><link rel="stylesheet" href="${VLOEI_STIJL}"><script>${kopScript()}</script><script type="module" src="${VLOEI_SCRIPT}"></script>`);
export const balkBlok=()=>blok('balk',`<header class="mdk-brandbar" data-statisch>${brandbarHtml(false)}</header>`);
export const menuBlok=tab=>blok('menu',`<nav class="mdk-navigation" aria-label="Hoofdnavigatie" data-statisch>${navigatieHtml(false,tab)}</nav>`);

// Zet een blok op zijn plaats, of vervangt het als het er al staat.
function plaats(html,naam,tekst,{voor=null,na=null}){
 const bestaand=new RegExp(`<!--klant-schil:${naam}-->[\\s\\S]*?<!--/klant-schil:${naam}-->`);
 if(bestaand.test(html))return html.replace(bestaand,()=>tekst);
 if(voor){const i=html.lastIndexOf(voor);if(i<0)throw new Error(`${voor} ontbreekt`);return html.slice(0,i)+tekst+html.slice(i);}
 const m=html.match(na);if(!m)throw new Error(`${na} ontbreekt`);
 return html.slice(0,m.index+m[0].length)+tekst+html.slice(m.index+m[0].length);
}
function main(html){
 const tags=html.match(/<main\b[^>]*>/g);
 if(tags?.length!==1)throw new Error('precies één <main> verwacht');
 let tag=tags[0];
 if(!/\bmdk-main\b/.test(tag))tag=/\bclass="/.test(tag)?tag.replace('class="','class="mdk-main '):tag.replace('<main','<main class="mdk-main"');
 if(!/\bid="/.test(tag))tag=tag.replace('<main','<main id="main-content"');
 return html.replace(tags[0],()=>tag);
}
export function zetSchil(html,tab){
 let uit=plaats(html,'kop',kopBlok(voorafVan(html)),{voor:'</head>'});
 uit=plaats(uit,'balk',balkBlok(),{na:/<body\b[^>]*>/});
 uit=plaats(uit,'menu',menuBlok(tab),{voor:'</body>'});
 return main(uit);
}

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 let gewijzigd=0;
 for(const naam of klantPaginas()){
  const pad=join(APP_MAP,naam),html=readFileSync(pad,'utf8'),nieuw=zetSchil(html,actieveTab(html));
  if(nieuw!==html){writeFileSync(pad,nieuw);gewijzigd++;}
 }
 console.log(`${klantPaginas().length} klantpagina's nagelopen, ${gewijzigd} bijgewerkt.`);
 let koppen=0;
 for(const pad of appKopPaginas()){const html=readFileSync(pad,'utf8'),nieuw=zetAppKop(html);if(nieuw!==html){writeFileSync(pad,nieuw);koppen++;}}
 console.log(`${appKopPaginas().length} pagina's zonder schil met de app-kop nagelopen, ${koppen} bijgewerkt.`);
 for(const naam of LETTER_PAGINAS){const pad=join(APP_MAP,naam),html=readFileSync(pad,'utf8'),nieuw=zetLetters(html);if(nieuw!==html){writeFileSync(pad,nieuw);console.log(`${naam}: het stukje voor de letters bijgewerkt.`);}}
 // De vaste scripts in de kop staan met hun vingerafdruk in de beveiligingskop (scripts/sync-csp.mjs).
 const {syncCsp}=await import('./sync-csp.mjs');
 console.log(`Beveiligingskop in vercel.json ${syncCsp()?'bijgewerkt':'liep al gelijk'}.`);
}
