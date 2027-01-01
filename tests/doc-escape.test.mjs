// De kleine escaper van het klantdocument (coach/doc.html, assets/features/coach/doc.js),
// 22/12/2026. doc.js importeert de datalaag van de browser en laadt dus niet in Node; de test leest de
// regel met de escaper uit de bron en voert alleen die uit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const bron=readFileSync(new URL('../assets/features/coach/doc.js',import.meta.url),'utf8');
const regel=bron.match(/const esc = (\(s\) => [^\n]+);/);

test('doc.js: de escaper zet alle vijf de gevaarlijke tekens om',()=>{
 assert.ok(regel,'de escaper staat nog op één regel in doc.js');
 const esc=(0,eval)(regel[1]);
 assert.equal(esc(`<img src=x onerror="a('b')">&`),'&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
 assert.equal(esc('Gewone tekst, 80 kg'),'Gewone tekst, 80 kg');
 assert.equal(esc(42),'42','ook een getal wordt tekst');
});
