import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {handlers,scriptblokken,vingerafdruk} from '../scripts/sync-csp.mjs';
import {BOVENAAN,bouwGsm,root,VERVANGERS,videoReeks} from '../gsm/bouw.mjs';
import {EIGEN_ENGELS,ENGELS,TEKSTEN} from '../gsm/teksten.js';
import {maakVervanger,STUKKEN} from '../gsm/vervangen.mjs';
import {sleutelsUitPagina,sleutelsUitScript} from './helpers/taal-sleutels.mjs';

const BRONCODE='https://github.com/testklant/testklant.github.io',map=mkdtempSync(path.join(tmpdir(),'gsm-bouw-')),doel=path.join(map,'uit');
const lees=pad=>readFileSync(path.join(root,pad),'utf8'),gebouwd=pad=>readFileSync(path.join(doel,pad),'utf8');
const eigen=soort=>['gsm','gsm/dienst','gsm/scherm','gsm/vervang'].flatMap(dir=>readdirSync(path.join(root,dir)).filter(naam=>soort.test(naam)).map(naam=>`${dir}/${naam}`));
let uit,paginas;

// Eén keer bouwen (enkele seconden), zonder de video's. Past een regel uit gsm/vervangen.mjs, gsm/teksten.js of
// gsm/hulp.json niet meer op de app, dan stopt de bouw hier en zegt de fout welke regel het is.
// Zonder aanbieder, ook als er in deze kopie een gsm/aanbieder.json staat (tests/gsm-aanbieder.test.mjs).
before(async()=>{uit=await bouwGsm({doel,broncode:BRONCODE,videos:false,aanbieder:path.join(map,'geen-aanbieder.json')});paginas=uit.kern.filter(pad=>pad.endsWith('.html'));});
after(()=>rmSync(map,{recursive:true,force:true}));

test('elk scherm staat er, met alles waar het naar verwijst',()=>{
 for(const naam of ['start','index','programma','workout','voeding','maaltijden','metingen','daglog','dagboek','progressie','kompas','meer','account','vraag','foto','ai'])assert.ok(paginas.includes(`/app/${naam}.html`),naam);
 for(const naam of ['login','feedback','kookboek','weeklog','offline'])assert.ok(naam==='login'||!existsSync(path.join(doel,`app/${naam}.html`)),`${naam} vraagt een server`);
 for(const pad of [...uit.kern,...uit.pakken])assert.ok(existsSync(path.join(doel,pad)),pad);
 for(const pagina of paginas)for(const [,pad] of gebouwd(pagina).matchAll(/<(?:script|link|img)\b[^>]*?(?:src|href)="(\/[^"?#]+)/g))assert.ok(existsSync(path.join(doel,pad)),`${pagina} verwijst naar ${pad}`);
 assert.ok(uit.beelden>1000);assert.equal(existsSync(path.join(doel,'coach')),false,'de coach-kant gaat niet mee');
});

test('een telefoon vindt de app installeerbaar: het manifest wijst naar iconen die er zijn, ook zonder internet',()=>{
 const manifest=JSON.parse(gebouwd('/manifest.json')),png=pad=>{const b=readFileSync(path.join(doel,pad));return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;};
 assert.equal(manifest.display,'standalone');assert.ok(paginas.includes(`${manifest.start_url}index.html`));
 for(const {src} of manifest.icons)assert.ok(uit.kern.includes(src)&&existsSync(path.join(doel,src)),src);
 // Chrome op Android vraagt een icoon van 192 en een van 512 beeldpunten (web.dev/articles/install-criteria).
 for(const maat of ['192x192','512x512'])assert.ok(manifest.icons.some(({src,sizes,type})=>type==='image/png'&&sizes===maat&&png(src)===maat),maat);
});

test('de browser weigert elke verbinding behalve met Open Food Facts en Claude, en elk vreemd script',()=>{
 for(const pagina of paginas.filter(pad=>!['/index.html','/app/login.html'].includes(pad))){
  const html=gebouwd(pagina),beleid=html.match(/<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(beleid,`${pagina}: het beleid staat vooraan in de kop`);
  assert.equal(beleid.match(/connect-src ([^;]+)/)[1],"'self' https://search.openfoodfacts.org https://world.openfoodfacts.org https://api.anthropic.com");
  const scripts=beleid.match(/script-src ([^;]+)/)[1];assert.doesNotMatch(scripts,/unsafe-inline|'unsafe-eval'|https?:/);
  for(const blok of scriptblokken(html))assert.ok(scripts.includes(vingerafdruk(blok)),`${pagina}: elk vast stukje heeft zijn vingerafdruk`);
  assert.deepEqual(handlers(html),[],pagina);assert.match(html,/<html[^>]* data-modus="toestel">/,pagina);
 }
});

test('de service worker krijgt van elk bestand de vingerafdruk mee, en de schermen van de app melden hem zelf niet aan',()=>{
 const werker=gebouwd('/sw.js'),{kern,versie}=JSON.parse(werker.slice(werker.indexOf('=')+1,werker.indexOf(';\n')));
 assert.equal(versie,uit.versie);assert.deepEqual(Object.keys(kern),uit.kern);
 for(const [pad,afdruk] of Object.entries(kern))assert.equal(afdruk,`sha256-${createHash('sha256').update(readFileSync(path.join(doel,pad))).digest('base64')}`,pad);
 const aanmeldingen=readdirSync(path.join(doel,'b')).filter(naam=>naam.endsWith('.js')).flatMap(naam=>[...gebouwd(`/b/${naam}`).matchAll(/\.register\("\/sw\.js",(\{[^}]*\})\)/g)].map(m=>m[1]));
 assert.deepEqual(aanmeldingen,['{scope:"/",updateViaCache:"none"}'],'enkel gsm/scherm/verbinding.js');
});

// De gebouwde service worker, echt gedraaid in een nagemaakte browser. `net` geeft een bestand (en krijgt ook het volledige
// adres), `vol` maakt de telefoon vol.
function dienst({net=pad=>new Response(readFileSync(path.join(doel,pad))),kasten=new Map(),registratie={},werker=gebouwd('/sw.js')}={}){
 const d={kasten,registratie,berichten:[],overgenomen:0,vol:false},luister={},padVan=wat=>new URL(wat.url||wat,'https://jij.github.io').pathname;
 const maakKast=(inhoud=new Map())=>({inhoud,keys:async()=>[...inhoud.keys()].map(pad=>({url:`https://jij.github.io${pad}`})),match:async wat=>inhoud.get(padVan(wat))?.clone(),put:async(wat,antwoord)=>{if(d.vol)throw new DOMException('Quota exceeded.','QuotaExceededError');inhoud.set(padVan(wat),antwoord);}});
 const caches={open:async naam=>kasten.get(naam)||kasten.set(naam,maakKast()).get(naam),keys:async()=>[...kasten.keys()],delete:async naam=>kasten.delete(naam),match:async wat=>{for(const kast of kasten.values()){const er=await kast.match(wat);if(er)return er;}}};
 const self={location:{origin:'https://jij.github.io'},registration:registratie,addEventListener:(soort,werk)=>{luister[soort]=werk;},clients:{matchAll:async()=>[{postMessage:bericht=>d.berichten.push(bericht)}],claim:async()=>{d.overgenomen++;}}};
 new Function('self','caches','fetch',werker)(self,caches,async wat=>net(padVan(wat),String(wat.url||wat)));
 d.gebeurt=async(soort,data)=>{const wacht=[];let antwoord;luister[soort]({data,request:data,waitUntil:werk=>wacht.push(werk),respondWith:werk=>{antwoord=werk;}});await Promise.all(wacht);return antwoord;};
 return d;
}

test('de service worker zet alles klaar, en daarna opent de app zonder internet',async()=>{
 let internet=true;const d=dienst({net:pad=>{if(!internet)throw new TypeError('Failed to fetch');return new Response(readFileSync(path.join(doel,pad)));}});
 await d.gebeurt('install');assert.deepEqual([...d.kasten.keys()],[`logfit-kern-${uit.versie}`]);assert.deepEqual([...d.kasten.values()][0].inhoud.size,uit.kern.length);
 const delen=d.berichten.map(bericht=>bericht.klaarzetten);assert.ok(delen.length>10&&delen.every((deel,i)=>deel>(delen[i-1]||0)&&deel<=1),'het scherm kan tonen hoe ver het is');
 internet=false;for(const pad of ['/app/','/app/workout.html','/data/exercises.json'])assert.equal(await (await d.gebeurt('fetch',new Request(`https://jij.github.io${pad}`))).text(),readFileSync(path.join(doel,pad.endsWith('/')?`${pad}index.html`:pad),'utf8'),pad);
});

test('is de telefoon vol tijdens het klaarzetten, dan zegt de service worker dat aan het scherm',async()=>{
 const d=dienst();d.vol=true;await assert.rejects(d.gebeurt('install'),{name:'QuotaExceededError'});assert.deepEqual(d.berichten,[{vol:true}]);
});

test('de service worker ruimt een vorige versie op, bij het starten en ook later, en neemt een scherm over dat het vraagt',async()=>{
 const oud=()=>new Map([['logfit-kern-oud',{}],['logfit-beeld-oud',{}],['logfit-video',{}],['logfit-fotos',{}],['van-een-andere-app',{}]]),blijft=['logfit-fotos','van-een-andere-app'];
 const nieuw=dienst({kasten:oud()});await nieuw.gebeurt('activate');assert.deepEqual([...nieuw.kasten.keys()],blijft);assert.equal(nieuw.overgenomen,1);
 // Safari slaat `activate` soms over. Dan gebeurt het als er een scherm open staat.
 const later=dienst({kasten:oud(),net:()=>new Response('',{status:503})});await later.gebeurt('message','haal-oefeningen');assert.deepEqual([...later.kasten.keys()].filter(naam=>!naam.startsWith('logfit-beeld-')),blijft);assert.equal(later.kasten.has('logfit-beeld-oud'),false);
 await later.gebeurt('message','neem-over');assert.equal(later.overgenomen,1);
});

// Tot 31/12/2026 bleef een bekeken video voorgoed op het toestel staan. Werd ze opnieuw gemaakt onder dezelfde naam, dan
// zag je ook na een bijwerking nog de vorige.
test('is er een video opnieuw gemaakt, dan toont een telefoon die de vorige al bekeek na de bijwerking de nieuwe',async()=>{
 const vraag=()=>new Request('https://jij.github.io/data/exercise-video/uitleg-hoog/mdk-leg-lift.mp4'),kijk=async d=>(await d.gebeurt('fetch',vraag())).text();
 const gevraagd=new Set(['/data/exercise-video/uitleg-hoog/mdk-leg-lift.mp4']);
 const vorige=dienst({werker:gebouwd('/sw.js').replace(`"video":"${uit.video}"`,'"video":"vorigereeks"'),net:(pad,adres)=>{gevraagd.add(adres);return new Response('vorige opname');}});
 assert.equal(await kijk(vorige),'vorige opname');
 // De browser en de servers tussen de website en de telefoon onthouden een bestand ook nog even (op GitHub Pages tien
 // minuten). Wie net keek, zijn app bijwerkt en opnieuw kijkt, krijgt op hetzelfde adres dus de vorige.
 const nu=dienst({kasten:vorige.kasten,net:(pad,adres)=>new Response(gevraagd.has(adres)?'vorige opname':'nieuwe opname')});await nu.gebeurt('activate');
 assert.equal(await kijk(nu),'nieuwe opname');
 // Kwam er een nieuwe versie zonder andere video's, dan blijft een bekeken video staan, ook zonder internet.
 const later=dienst({kasten:nu.kasten,werker:gebouwd('/sw.js').replace(`"versie":"${uit.versie}"`,'"versie":"volgende"'),net:()=>{throw new TypeError('Failed to fetch');}});await later.gebeurt('activate');
 assert.equal(await kijk(later),'nieuwe opname');
});

test('de reeks video’s krijgt een andere vingerafdruk zodra er één wijzigt, bij komt of weggaat',()=>{
 const map=mkdtempSync(path.join(tmpdir(),'logfit-video-')),zet=(naam,inhoud)=>{mkdirSync(path.dirname(path.join(map,naam)),{recursive:true});writeFileSync(path.join(map,naam),inhoud);};
 try{
  zet('a.mp4','een');zet('uitleg/a.mp4','twee');const eerst=videoReeks(map);assert.equal(videoReeks(map),eerst);
  zet('index.json','{}');assert.equal(videoReeks(map),eerst,'enkel de video’s tellen: de lijst gaat al mee met de versie');
  zet('uitleg/a.mp4','drie');const gewijzigd=videoReeks(map);assert.notEqual(gewijzigd,eerst);
  zet('uitleg-hoog/a.mp4','drie');const erbij=videoReeks(map);assert.notEqual(erbij,gewijzigd);
  rmSync(path.join(map,'uitleg-hoog/a.mp4'));assert.equal(videoReeks(map),gewijzigd);
 }finally{rmSync(map,{recursive:true,force:true});}
 assert.equal(uit.video,videoReeks(path.join(root,'data/exercise-video')));
});

test('een uitlegvideo die je rechtop bekeek, speelt zonder internet ook met de telefoon gekanteld',async()=>{
 let internet=true;const d=dienst({net:pad=>{if(!internet)throw new TypeError('Failed to fetch');return new Response(pad);}});
 const vraag=(vorm,opties)=>d.gebeurt('fetch',new Request(`https://jij.github.io/data/exercise-video/${vorm}mdk-leg-lift.mp4`,opties)),tekst=async vorm=>(await vraag(vorm)).text();
 assert.equal(await tekst('uitleg-hoog/'),'/data/exercise-video/uitleg-hoog/mdk-leg-lift.mp4');
 // Met internet krijgt elke stand haar eigen vorm, en komt de korte video nooit in de plaats.
 assert.equal((await vraag('uitleg/',{method:'HEAD'})).status,200);internet=false;
 assert.equal(await tekst('uitleg/'),'/data/exercise-video/uitleg-hoog/mdk-leg-lift.mp4');await assert.rejects(tekst(''));
 // Draait iemand de telefoon terug, dan vraagt het scherm eerst met HEAD of die vorm er is (oefenvideo.js).
 assert.equal((await vraag('uitleg-hoog/',{method:'HEAD'})).status,200);await assert.rejects(vraag('uitleg/',{method:'HEAD'}));
 internet=true;assert.equal(await tekst('uitleg/'),'/data/exercise-video/uitleg/mdk-leg-lift.mp4');
});

test('het beginscherm: van taal wisselen en beginnen lopen nooit door elkaar, en wie lang wacht krijgt een melding',()=>{
 const start=lees('gsm/scherm/start.js');
 assert.match(start,/herlaad: \(\) => \{ \$\('stap-begin'\)\.inert = true; void magWeg\(\)\.then\(\(\) => location\.reload\(\)\); \}/);
 assert.match(start,/talen\.inert = true;[^}]*await wachtOpDienst\(\(\) => meld\(t\('Dit duurt lang\. Sluit de app en open ze opnieuw\.'\)\)\)/);assert.match(start,/catch \(fout\) \{[^\n]*talen\.inert = false;/);
 // Is de browser de app vergeten maar staan de gegevens er nog, dan kijkt dit scherm opnieuw zodra de app klaarstaat. Tikte
 // iemand intussen op Beginnen, dan gaat dat voor.
 assert.match(start,/const klaarzetten = \(\) => \{ dienstKlaar\(\)\.then\(async \(\) => \{ if \(await toestel\.gebruiker\(\) && !\$\('knop-begin'\)\.disabled\) location\.replace\('\/app\/'\); \}\)\.catch\(/);
 // Koos iemand net dan zijn back-up, dan zegt de databank dat er al gegevens staan. Ook dan gaat het scherm naar de app.
 assert.match(start,/catch \(fout\) \{ if \(await toestel\.gebruiker\(\)\.catch\(\(\) => null\)\) return location\.replace\('\/app\/'\);/);
 // Safari zegt niets als iemand hetzelfde bestand nog eens kiest. Het veld is dus altijd leeg voor de kiezer opengaat.
 assert.match(start,/\$\('knop-terugzetten'\)\.onclick = \(\) => \{ \$\('bestand'\)\.value = ''; \$\('bestand'\)\.click\(\); \};/);
});

test('er zit geen adres of sleutel van een echte dienst in, en ook geen mailadres',()=>{
 assert.equal(uit.aanbieder,false);
 const bestanden=uit.kern.filter(pad=>/\.(js|css|html|json)$/.test(pad)&&!pad.startsWith('/data/')).concat('/sw.js');
 for(const pad of bestanden){
  const tekst=gebouwd(pad);
  for(const sleutel of [/\b[a-z0-9]{20}\.supabase\.co/,/sk-ant-api\d/,/sb_secret_\w{8}/,/eyJhbGciOi/])assert.equal(sleutel.test(tekst),false,`${pad}: ${sleutel}`);
  // Voorbeelden in een invulveld (jouw@email.be) mogen. Enkel tellen: een echt adres hoort ook niet in de uitvoer van een test.
  const adressen=(tekst.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z]{2,})+/gi)||[]).filter(adres=>!/@(?:email\.(?:be|com)|example\.com|mdk\.example\.test)$/i.test(adres));
  assert.equal(adressen.length,0,`${pad}: ${adressen.length} mailadressen`);
 }
});

test('wie de app gebruikt, vindt de broncode en de licenties',()=>{
 const over=gebouwd('/licenties.txt');
 assert.match(over,/CC BY-SA 4\.0/);assert.match(over,/met vermelding van "MDK Personal Coaching"/);
 assert.ok(over.includes(BRONCODE));assert.ok(over.includes('GNU AFFERO GENERAL PUBLIC LICENSE'));
 for(const naam of ['@supabase/supabase-js','@anthropic-ai/sdk','zxing-wasm','zxing-cpp','Bebas Neue','Hanken Grotesk','De tekeningen van de oefeningen'])assert.ok(over.includes(naam),naam);
 for(const pagina of ['/privacy.html','/privacy-en.html']){const html=gebouwd(pagina);assert.ok(html.includes(BRONCODE),pagina);assert.ok(html.includes('/licenties.txt'),pagina);assert.doesNotMatch(html,/__BRONCODE__/);}
 assert.ok(readdirSync(path.join(doel,'b')).some(naam=>naam.endsWith('.js')&&gebouwd(`/b/${naam}`).includes(BRONCODE)),'de rij Broncode op de pagina Meer');
});

test('een bestand dat een ander vervangt, heeft dezelfde uitvoer',()=>{
 const namen=bron=>[...bron.matchAll(/^export (?:const|let|async function|function|class) ([A-Za-z_$][\w$]*)/gm)].map(m=>m[1]).sort();
 for(const [oud,nieuw] of Object.entries(VERVANGERS)){
  const bron=lees(nieuw);if(/^export default/m.test(lees(oud))){assert.match(bron,/^export default/m,nieuw);continue;}
  if(bron.includes(`export * from '/${oud}'`))continue;
  assert.deepEqual(namen(bron),namen(lees(oud)),nieuw);
 }
});

test('past een regel niet meer op de app, dan zegt de bouw welke',()=>{
 const [regel]=STUKKEN,vervanger=maakVervanger();
 assert.throws(()=>vervanger.script(regel.bestand,'// iets anders'),new RegExp(`past niet meer: staat 0 keer in ${regel.bestand}`));
 assert.throws(()=>vervanger.script(regel.bestand,regel.oud+regel.oud),/staat 2 keer/);
 assert.equal(vervanger.ongebruikt().filter(naam=>naam.startsWith('gsm/teksten.js')).length,TEKSTEN.length);
});

test('elke tekst van de telefoonversie is er ook in het Engels',async()=>{
 const app=Object.assign({},...await Promise.all(readdirSync(path.join(root,'assets/i18n')).map(naam=>import(`../assets/i18n/${naam}`).then(m=>m.default))));
 const gebruikt=[...eigen(/\.js$/).flatMap(pad=>sleutelsUitScript(lees(pad))),...eigen(/\.html$/).flatMap(pad=>sleutelsUitPagina(lees(pad)))];
 assert.ok(gebruikt.length>40);
 assert.deepEqual([...new Set(gebruikt)].filter(tekst=>!(tekst in ENGELS)&&!(tekst in app)),[]);
 // Een tekst die ook in een ander deel van het woordenboek staat, moet daar hetzelfde Engels hebben: het laatste deel wint.
 for(const naam of readdirSync(path.join(root,'assets/i18n')).filter(naam=>naam!=='en-gedeeld.js')){const {default:deel}=await import(`../assets/i18n/${naam}`);for(const [tekst,engels] of Object.entries(ENGELS))if(tekst in deel)assert.equal(deel[tekst],engels,`${naam}: ${tekst}`);}
 for(const {nl,en} of [...Object.values(JSON.parse(lees('gsm/hulp.json')).anders),...JSON.parse(lees('gsm/hulp.json')).erbij])assert.ok(nl.v&&nl.a&&en.v&&en.a);
});

test('de toestemming voor de AI noemt geen coach: die is er op de telefoon niet, en wat je leest is ook wat er bewaard wordt',async()=>{
 const pad='assets/features/client/consent-model.js',bron=maakVervanger().script(pad,lees(pad));
 const {AI_SCOPES,aiKeuze}=await import(`data:text/javascript,${encodeURIComponent(bron)}`),{title}=AI_SCOPES.find(scope=>scope.key==='ai_vraag');
 assert.equal(title,'MDK’tje en AI-advies gebruiken mijn logboek (Anthropic, VS)');
 assert.equal(ENGELS[title],'MDK’tje and AI advice use my logbook (Anthropic, US)');
 assert.deepEqual(aiKeuze('ai_vraag',true,'proef').scope_text,{ai_vraag:title});
 for(const scope of AI_SCOPES)assert.doesNotMatch(scope.title,/coach/i,scope.key);
});

test('de teksten zijn gewone taal: geen lange streepjes en geen emoji, en geen knop zonder tekst',()=>{
 const alles=[...TEKSTEN.flatMap(([,nl,en])=>[nl,en]),...Object.entries(EIGEN_ENGELS).flat(),lees('gsm/hulp.json'),...eigen(/\.html$/).map(lees)];
 for(const tekst of alles)assert.doesNotMatch(tekst,/\u2014|\p{Extended_Pictographic}/u,tekst.slice(0,80));
 for(const pad of eigen(/\.html$/)){assert.deepEqual(handlers(lees(pad)),[],pad);assert.deepEqual(scriptblokken(lees(pad)),[],pad);}
});

test('de uitleg op GitHub noemt de stappen zoals ze heten, en de publicatie kan nooit vanzelf vertrekken',()=>{
 const stap=lees('.github/workflows/gsm.yml'),naam=stap.match(/^name: (.+)$/m)[1];
 for(const pad of ['README.md','README.nl.md']){const uitleg=lees(pad);const plaatsen=['[Actions](../../actions)','[Pages](../../settings/pages)',`[${naam}](../../actions/workflows/gsm.yml)`].map(link=>uitleg.indexOf(link));assert.ok(plaatsen[0]>0&&plaatsen[0]<plaatsen[1]&&plaatsen[1]<plaatsen[2],`${pad}: ${plaatsen}`);for(const [,beeld] of uitleg.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g))assert.ok(existsSync(path.join(root,beeld)),beeld);}
 assert.ok(lees('README.nl.md').includes('"Meer", "Mijn gegevens",\n  "Back-up bewaren"'));assert.ok(lees('README.md').includes('"More", "My data", "Save a\n  back-up"'));
 assert.equal(ENGELS['Back-up bewaren'],'Save a back-up');assert.equal(ENGELS['Mijn gegevens'],'My data');assert.equal(ENGELS['Back-up terugzetten'],'Restore a back-up');
 assert.match(stap,/^on:\n {2}workflow_dispatch:\n\n/m);assert.match(stap,/if: github\.repository != 'basedonevidence\/logfitness'/);
 assert.ok(JSON.parse(lees('package.json')).scripts['build:gsm']);assert.match(stap,/run: npm run build:gsm/);
});

test('de bouw overschrijft nooit een map die hij niet zelf maakte',async()=>{
 const vreemd=path.join(map,'vreemd');mkdirSync(vreemd);writeFileSync(path.join(vreemd,'van-iemand.txt'),'x');
 await assert.rejects(bouwGsm({doel:path.join(root,'app')}),/buiten de repo/);await assert.rejects(bouwGsm({doel:path.dirname(root)}),/buiten de repo/);
 await assert.rejects(bouwGsm({doel:vreemd}),/niet leeg/);assert.deepEqual(readdirSync(vreemd),['van-iemand.txt']);
 // Ook in een map van een vorige bouw blijft staan wat iemand er zelf bij zette, bijvoorbeeld een CNAME of een .git.
 assert.deepEqual(readdirSync(doel).filter(naam=>!BOVENAAN.includes(naam)),[]);
 writeFileSync(path.join(doel,'CNAME'),'x');await assert.rejects(bouwGsm({doel}),/niet van deze bouw is: CNAME/);
 assert.ok(existsSync(path.join(doel,'sw.js')));rmSync(path.join(doel,'CNAME'));
});
