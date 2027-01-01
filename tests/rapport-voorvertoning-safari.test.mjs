// De voorvertoning van het rapport in een Safari ouder dan 18 (28/12/2026, melding van Max: "undefined is not a function").
// pdf.js vraagt Promise.withResolvers (Safari 17.4) en URL.parse (Safari 18); de app vult ze aan voor pdf.js laadt,
// in de pagina en in de werker. En lukt het tekenen toch niet, dan staat er geen ruwe fouttekst op het scherm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const lees = pad => readFile(new URL(`../${pad}`, import.meta.url), 'utf8');

test('de aanvulling geeft een browser zonder Promise.withResolvers en URL.parse beide, en laat een browser met beide ongemoeid', async () => {
  const eigen = { met: Promise.withResolvers, parse: URL.parse };
  try {
    delete Promise.withResolvers; delete URL.parse;
    assert.equal(typeof Promise.withResolvers, 'undefined');
    await import('../assets/features/coach/pdf-aanvulling.js?zonder');
    const { promise, resolve, reject } = Promise.withResolvers();
    assert.ok(promise instanceof Promise);
    resolve(7); assert.equal(await promise, 7);
    const tweede = Promise.withResolvers(); tweede.reject(new Error('nee'));
    await assert.rejects(tweede.promise, /nee/);
    assert.equal(typeof reject, 'function');
    assert.equal(URL.parse('/assets/x.mjs', 'https://voorbeeld.test/coach/').href, 'https://voorbeeld.test/assets/x.mjs');
    assert.equal(URL.parse('geen adres'), null);
    // Een tweede keer laden vervangt niets.
    const aangevuld = Promise.withResolvers;
    await import('../assets/features/coach/pdf-aanvulling.js?nogeens');
    assert.equal(Promise.withResolvers, aangevuld);
  } finally { Promise.withResolvers = eigen.met; URL.parse = eigen.parse; }
  await import('../assets/features/coach/pdf-aanvulling.js?met');
  assert.equal(Promise.withResolvers, eigen.met);
  assert.equal(URL.parse, eigen.parse);
});

test('pdf.js laadt pas na de aanvulling, in de pagina en in de werker', async () => {
  const viewer = await lees('assets/features/coach/pdf-viewer.js'), werker = await lees('assets/features/coach/pdf-werker.mjs');
  assert.ok(viewer.indexOf("import('./pdf-aanvulling.js')") > 0 && viewer.indexOf("import('./pdf-aanvulling.js')") < viewer.indexOf("import('/assets/vendor/pdfjs.mjs')"));
  assert.match(viewer, /workerSrc = '\/assets\/features\/coach\/pdf-werker\.mjs'/);
  assert.ok(!viewer.includes("workerSrc = '/assets/vendor/"), 'de werker van pdf.js wordt niet meer rechtstreeks geladen');
  const regels = werker.split('\n').filter(regel => /^(import|export) /.test(regel));
  assert.deepEqual(regels, ["import './pdf-aanvulling.js';", "export * from '/assets/vendor/pdfjs.worker.mjs';"]);
  // Alles wat pdf.js nog vraagt en Safari 17.3 mist, staat in de aanvulling. Komt er bij een nieuwe versie van pdf.js
  // iets bij, dan valt deze test en hoort het in pdf-aanvulling.js.
  const aanvulling = await lees('assets/features/coach/pdf-aanvulling.js');
  // Deze vult pdf.js zelf aan als ze ontbreken.
  const zelfGedekt = ['Promise.try', 'Math.sumPrecise', 'Uint8Array.fromBase64', 'Uint8Array.prototype.toBase64', 'Uint8Array.prototype.toHex'];
  for (const bestand of ['assets/vendor/pdfjs.mjs', 'assets/vendor/pdfjs.worker.mjs']) {
    const bron = await lees(bestand);
    for (const naam of ['Promise.withResolvers', 'URL.parse']) if (bron.includes(naam)) assert.ok(aanvulling.includes(`${naam} = `), `${naam} ontbreekt in de aanvulling`);
    for (const naam of ['Array.fromAsync', 'Math.sumPrecise', 'Object.groupBy', 'Map.groupBy', '.getOrInsertComputed(', 'Iterator.from', 'RegExp.escape', 'Error.isError', 'Promise.withResolvers', 'URL.parse', ...zelfGedekt]) {
      if (!bron.includes(naam)) continue;
      assert.ok(zelfGedekt.includes(naam) || aanvulling.includes(`${naam} = `), `${bestand} vraagt ${naam}; dat staat niet in pdf-aanvulling.js`);
    }
  }
});

test('lukt het tekenen niet, dan krijgt de coach een rustige regel en blijft de knop "In nieuw tabblad"', async () => {
  const script = await lees('assets/features/coach/report.js');
  assert.ok(!/rapport-pdf-laden">[^<]*\$\{e\(probleem\.message\)\}/.test(script), 'geen ruwe fouttekst op het scherm');
  assert.ok(!script.includes('kon niet in de pagina worden getekend'));
  assert.match(script, /De voorvertoning kan hier niet getoond worden/);
  assert.match(script, /target="_blank" rel="noopener">In nieuw tabblad</);
});

test('kan versturen niet, dan staat er één waarschuwing: waarom, en dat de coach de PDF zelf kan mailen', async () => {
  const script = await lees('assets/features/coach/report.js');
  assert.equal(script.match(/id="niet-versturen"/g).length, 1);
  for (const oud of ['Het rapport maken en downloaden werkt gewoon', 'Bekijken, opslaan en downloaden werkt wel', 'Deze PDF is niet bewaard en er is niets verstuurd', 'Wat hier staat is dus niet meer wat je zou versturen'])
    assert.ok(!script.includes(oud), `"${oud}" staat er nog`);
  assert.match(script, /Versturen kan nog niet: \$\{redenen\.join\(' en '\)\}\./);
  assert.match(script, /Download de PDF en mail hem zelf/);
});
