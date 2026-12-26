// De beveiligingskop voor scripts (doorlichting M2, 27/11/2026): geen scriptblok en geen handler meer in een
// pagina, op de twee vaste stukjes in de kop van de klantpagina's na, en die staan met hun vingerafdruk in
// vercel.json. De meldroute bewaart niets en laat geen zoekdeel van een adres door.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Readable} from 'node:stream';
import {paginas,scriptblokken,handlers,vingerafdruk,vingerafdrukken,scriptSrc,meldbeleid,zetMeldkop,MELDKOP,MELDADRES} from '../scripts/sync-csp.mjs';
import {VROEG_SCRIPT,INVOER_SCRIPT,LETTER_PAGINAS,klantPaginas} from '../scripts/sync-klant-schil.mjs';
import {letterScript} from '../assets/ui/letters.js';
import {createCspMeldingHandler,leesMeldingen,zonderZoekdeel} from '../lib/server/csp-melding.mjs';
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const vercel=JSON.parse(lees('vercel.json')),koppen=Object.fromEntries(vercel.headers.find(h=>h.source==='/(.*)').headers.map(h=>[h.key,h.value]));

test('geen pagina heeft nog een eigen scriptblok of een handler in de opmaak; alleen de drie vaste stukjes in de kop van de klantpagina\'s, waarvan één ook op het inlogscherm',()=>{
 assert.ok(paginas().length>=33,`${paginas().length} pagina's`);
 const klant=new Set(klantPaginas().map(naam=>`app/${naam}`)),letters=new Set(LETTER_PAGINAS.map(naam=>`app/${naam}`));
 for(const pad of paginas()){
  const html=lees(pad),blokken=scriptblokken(html);
  assert.deepEqual(handlers(html),[],`${pad}: een handler in de opmaak`);
  assert.doesNotMatch(html,/href\s*=\s*["']\s*javascript:/i,pad);
  // 22/12/2026: het inlogscherm draagt alleen het stukje dat de letters de telefoon laat volgen.
  if(letters.has(pad)){assert.deepEqual(blokken,[letterScript()],pad);continue;}
  if(!klant.has(pad)){assert.equal(blokken.length,0,`${pad}: een scriptblok in de pagina`);continue;}
  assert.equal(blokken.length,3,`${pad}: ${blokken.length} scriptblokken`);
  assert.equal(blokken[0],`${VROEG_SCRIPT}${INVOER_SCRIPT}`,pad);
  assert.equal(blokken[1],letterScript(),pad);
  assert.match(blokken[2],/overgangSoort/,pad);
 }
 assert.equal(vingerafdrukken().length,3,'elke klantpagina heeft dezelfde drie');
});
test('ook de code zelf zet geen script of handler in een pagina',()=>{
 const loop=map=>readdirSync(new URL(`../${map}/`,import.meta.url),{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==='vendor'?[]:loop(`${map}/${e.name}`)):/\.js$/.test(e.name)?[`${map}/${e.name}`]:[]);
 for(const pad of loop('assets')){
  const bron=lees(pad);
  assert.doesNotMatch(bron,/\son(?:click|change|input|submit|load|error|keydown|keyup|focus|blur|touchstart|pointerdown)\s*=\s*\\?["']/,`${pad}: een handler in opmaak die de code bouwt`);
  assert.doesNotMatch(bron,/createElement\(\s*['"]script['"]\s*\)|\bnew Function\(|\beval\(|document\.write\(/,pad);
 }
});
test('vercel.json: de strenge regel staat in meldmodus, met de vingerafdrukken van vandaag; de echte kop is nog niet gewijzigd',()=>{
 assert.equal(koppen[MELDKOP],meldbeleid(),'draai node scripts/sync-csp.mjs');
 assert.deepEqual(JSON.parse(JSON.stringify(zetMeldkop(structuredClone(vercel)))),vercel,'opnieuw draaien verandert niets');
 const src=scriptSrc().split(' ');
 assert.deepEqual(src.slice(0,2),["'self'","'wasm-unsafe-eval'"]);
 assert.ok(!src.includes("'unsafe-inline'")&&!src.includes("'unsafe-eval'")&&!src.some(w=>/^https?:|^\*$|^data:|^blob:/.test(w)));
 assert.ok(src.slice(2).every(w=>/^'sha256-[A-Za-z0-9+/]{43}='$/.test(w)));
 assert.ok(koppen[MELDKOP].endsWith(`; report-uri ${MELDADRES}`));
 assert.equal(vingerafdruk('a'),"'sha256-ypeBEsobvcr6wjGzmiPcTaeG7/gUfE5yuYB3ha/uSLs='");
 // Fase 2 vervangt deze regel: dan staat dezelfde script-src in de echte kop.
 assert.match(koppen['Content-Security-Policy'],/script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval';/);
 assert.ok(lees('api/v2/csp-melding.js').includes('createCspMeldingHandler'));
});
test('de testen en de lokale server gebruiken dezelfde regel als echte kop',()=>{
 assert.match(lees('playwright.config.mjs'),/import '\.\/tests\/helpers\/csp-streng\.mjs';/);
 assert.match(lees('tests/helpers/csp-streng.mjs'),/res\.setHeader\('Content-Security-Policy',STRENGE_KOP\)/);
 assert.match(lees('scripts/serve.mjs'),/res\.setHeader\('Content-Security-Policy',`script-src \$\{scriptSrc\(\)\}`\);/);
});
test('de meldroute: alleen POST, begrensd, één korte regel zonder zoekdeel, niets terug',async()=>{
 assert.equal(zonderZoekdeel('https://loggen.example/coach/klant.html?id=geheim#x'),'https://loggen.example/coach/klant.html');
 assert.equal(zonderZoekdeel('inline'),'inline');assert.equal(zonderZoekdeel(null),'');
 const melding={'csp-report':{'document-uri':'https://a.test/app/voeding.html?dag=1','blocked-uri':'inline','effective-directive':'script-src-elem','source-file':'https://a.test/app/voeding.html?dag=1','line-number':12,'script-sample':'geheim()'}};
 assert.deepEqual(leesMeldingen(JSON.stringify(melding)),[{pagina:'https://a.test/app/voeding.html',geweigerd:'inline',regel:'script-src-elem',bron:'https://a.test/app/voeding.html',lijn:12}]);
 assert.deepEqual(leesMeldingen(JSON.stringify([{type:'csp-violation',body:{documentURL:'https://a.test/x?y',blockedURL:'https://kwaad.test/s.js?t=1',effectiveDirective:'script-src-elem'}}])),[{pagina:'https://a.test/x',geweigerd:'https://kwaad.test/s.js',regel:'script-src-elem',bron:'',lijn:null}]);
 assert.deepEqual(leesMeldingen('geen json'),[]);assert.deepEqual(leesMeldingen('{"iets":1}'),[]);
 assert.equal(leesMeldingen(JSON.stringify(Array.from({length:40},()=>({body:{}})))).length,5,'hoogstens vijf per bericht');
 const regels=[],meld=createCspMeldingHandler({log:r=>regels.push(r)});
 const vraag=async(method,body)=>{const req=Readable.from(body===undefined?[]:[Buffer.from(body)]);req.method=method;req.headers={};let status,kop,tekst='';
  await meld(req,{writeHead:(s,k)=>{status=s;kop=k;},end:t=>{tekst=t||'';}});return {status,kop,tekst};};
 assert.equal((await vraag('GET')).status,405);
 const goed=await vraag('POST',JSON.stringify(melding));
 assert.deepEqual([goed.status,goed.tekst,goed.kop['Cache-Control']],[204,'','no-store']);
 assert.equal(regels.length,1);assert.match(regels[0],/^csp-melding \{/);assert.doesNotMatch(regels[0],/geheim|dag=1/);
 assert.equal((await vraag('POST','x'.repeat(9000))).status,413);
 assert.equal((await vraag('POST','rommel')).status,204);assert.equal(regels.length,1,'rommel wordt niet gelogd');
});
