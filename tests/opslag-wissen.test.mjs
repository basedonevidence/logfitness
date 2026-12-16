// Wat er op het toestel blijft staan als een sessie verlopen is (27/11/2026, doorlichting M3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wisNaVerlopenSessie, blijftNaVerlopen, isAppSleutel } from '../assets/services/opslag-wissen.js';
import { createSessionReader, sessieIsWeg } from '../assets/services/session-core.js';

// Een opslag zoals die van de browser: de sleutels zijn eigen eigenschappen, zodat Object.keys ze geeft.
function opslag(inhoud = {}) {
  const o = Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
  return Object.assign(o, inhoud);
}
const U = '11111111-1111-4111-8111-111111111111';

test('wat de app opnieuw kan ophalen, gaat weg', () => {
  const lokaal = opslag({
    [`mdk2-vraag-${U}`]: 'chat', [`mdk2-voeding-${U}-2026-11-27`]: 'eten', [`mdk2-kompas-section-${U}-voeding`]: 'x', [`mdk2-kompas-advice-${U}`]: 'x',
    'mdk2-kookboek-recepten': 'x', [`mdk2-coach-spierkaart-${U}`]: 'x', 'mdk2-nieuw-en-onbekend': 'x',
  });
  const sessie = opslag({ [`mdk2-coach-roster-cache-${U}`]: 'klantenlijst', [`mdk2-coach-roster-vuil-${U}`]: '1', 'mdk2-workout-records': '[]' });
  assert.equal(wisNaVerlopenSessie([lokaal, sessie]), 10);
  assert.deepEqual(Object.keys(lokaal), []);
  assert.deepEqual(Object.keys(sessie), []);
});

test('niet-verstuurde invoer, de aanmelding en voorkeuren blijven', () => {
  const blijft = {
    'mdk-v2-127.0.0.1:54321-auth': 'sessie', [`mdk2-pending-${U}-abc`]: 'wachtrij', [`mdk2-daglog-concept-${U}-2026-11-27`]: 'c', [`mdk2-weeklog-concept-${U}-2026-W48`]: 'c',
    [`mdk2:metingen:concept:${U}:2026-11-27`]: 'c', [`mdk2-maaltijdtekst-${U}`]: 't', [`mdk2-photo-${U}-draft`]: 'f', [`mdk2-wo-${U}-p-w-2026-11-27`]: 'training',
    'mdk2-login-wacht': 'code onderweg', 'mdk2-shared-meal': 'm', 'mdk-vorige': '/app/', 'mdk2-taal': 'en', 'mdk2-taal-wacht': 'en',
    'mdk2-coach-roster-density': '2', 'mdk2-coach-roster-view': 'lijst', [`mdk2-mdktje-gezien-${U}`]: '[]', 'mdk2-mdktje-beurt': '1', 'mdk2-spierkaart-lichaam': 'vrouw',
  };
  const lokaal = opslag(blijft);
  assert.equal(wisNaVerlopenSessie([lokaal]), 0);
  assert.deepEqual(Object.keys(lokaal).sort(), Object.keys(blijft).sort());
  // De handoff na een training lijkt op de sleutel van een lopende training, maar is het niet.
  assert.equal(blijftNaVerlopen('mdk2-workout-records'), false);
});

test('sleutels van iets anders dan de app blijven af', () => {
  const lokaal = opslag({ 'andere-app': 'x', 'sb-iets': 'x', [`mdk2-vraag-${U}`]: 'chat' });
  assert.equal(wisNaVerlopenSessie([lokaal]), 1);
  assert.deepEqual(Object.keys(lokaal).sort(), ['andere-app', 'sb-iets']);
  assert.equal(isAppSleutel('mdk2:metingen:concept:x'), true);
  assert.equal(isAppSleutel(null), false);
});

test('een geblokkeerde of ontbrekende opslag houdt de weg naar het inlogscherm niet tegen', () => {
  const dicht = new Proxy({}, { ownKeys() { throw new Error('SecurityError'); } });
  const halfDicht = opslag({ [`mdk2-vraag-${U}`]: 'chat' });
  Object.getPrototypeOf(halfDicht).removeItem = () => { throw new Error('SecurityError'); };
  assert.equal(wisNaVerlopenSessie([null, undefined, dicht, halfDicht]), 0);
  assert.equal(wisNaVerlopenSessie(), 0);
});

test('uitloggen wist ook de concepten van metingen', () => {
  assert.match(readFileSync(new URL('../assets/services/core.js', import.meta.url), 'utf8'), /key\.startsWith\('mdk2:'\)/);
});

test('een pagina zonder sessie wist eerst en gaat dan naar het inlogscherm', () => {
  const bron = readFileSync(new URL('../assets/supabase.js', import.meta.url), 'utf8');
  assert.match(bron, /if \(!session\) \{ wisNaVerlopenSessie\(\[veiligeOpslag\('localStorage'\), veiligeOpslag\('sessionStorage'\)\]\); await Promise\.race\(\[kopieOpslag\.wisAlles\(\), new Promise\(klaar => setTimeout\(klaar, 800\)\)\]\); location\.href = loginAdres\(/);
});

// De aanmelddienst geeft bij een verlopen sessie een fout bij het laden zelf (het vernieuwen mislukt). Dat is
// "niet aangemeld": de klant hoort het inlogscherm te zien, geen foutmelding.
function client({ laadFout = null } = {}) {
  return { auth: { getSession: async () => ({ data: { session: null }, error: laadFout }), getUser: async () => { throw new Error('mag niet gevraagd worden'); } }, from() { throw new Error('mag niet gevraagd worden'); } };
}
test('een verlopen of ingetrokken sessie is "niet aangemeld", geen storing', async () => {
  for (const code of ['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used']) {
    assert.equal(await createSessionReader(client({ laadFout: { name: 'AuthApiError', status: 400, code } }))(), null, code);
  }
  assert.equal(await createSessionReader(client({ laadFout: { name: 'AuthSessionMissingError' } }))(), null);
  assert.equal(sessieIsWeg(null), false);
  assert.equal(sessieIsWeg({ code: 'over_request_rate_limit' }), false);
});
test('een echte storing bij het laden blijft een fout', async () => {
  await assert.rejects(() => createSessionReader(client({ laadFout: { name: 'AuthApiError', status: 500, code: 'unexpected_failure' } }))(), { code: 'unexpected_failure' });
  await assert.rejects(() => createSessionReader(client({ laadFout: { name: 'AuthRetryableFetchError', status: 0 } }))(), { code: 'SERVICE_ERROR' });
});
