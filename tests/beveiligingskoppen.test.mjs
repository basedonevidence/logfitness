// De serverfuncties in Dublin (dicht bij de databank in Ierland, gegevens in de EU) en de beveiligingskoppen
// van de app (26/11/2026, register van verwerkingen tabel B).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const v=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
const koppen=Object.fromEntries(v.headers.find(h=>h.source==='/(.*)').headers.map(h=>[h.key,h.value]));
test('de serverfuncties draaien in Dublin',()=>{assert.deepEqual(v.regions,['dub1']);});
test('de Content-Security-Policy: alleen de eigen site en de eigen Supabase, geen inbedden, geen objecten',()=>{
 const csp=Object.fromEntries(koppen['Content-Security-Policy'].split(';').map(d=>d.trim().split(/\s+/)).map(([k,...w])=>[k,w]));
 assert.deepEqual(csp['default-src'],["'self'"]);
 assert.deepEqual(csp['connect-src'],["'self'",'https://*.supabase.co','wss://*.supabase.co']);
 assert.deepEqual(csp['object-src'],["'none'"]);assert.deepEqual(csp['frame-ancestors'],["'none'"]);
 assert.deepEqual(csp['base-uri'],["'self'"]);assert.deepEqual(csp['form-action'],["'self'"]);
 assert.ok(csp['script-src'].includes("'wasm-unsafe-eval'"),'de streepjescodelezer (wasm) blijft werken');
 assert.ok(!csp['script-src'].some(w=>w.startsWith('http')),'geen scripts van andere sites');
});
test('de andere beveiligingskoppen blijven',()=>{
 assert.equal(koppen['X-Frame-Options'],'DENY');assert.equal(koppen['X-Content-Type-Options'],'nosniff');
 // De Permissions-Policy verschilt sinds 28/12/2026 per pagina (de microfoon): tests/inspreken.test.mjs.
});
