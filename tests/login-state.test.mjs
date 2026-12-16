import test from 'node:test';
import assert from 'node:assert/strict';
import { MELDINGEN, ICOON_TIP, toonIcoonTip, WACHT_SLEUTEL, opslagWerkt, leesVeilig, bewaarWachtendeCode, markeerTerug, leesWachtendeCode, wisWachtendeCode, linkFoutUitHash, redenZonderSessie, loginAdres, meldingVoorReden } from '../assets/services/login-state.js';

function geheugen() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
}
// Zo gedraagt Safari zich bij "Blokkeer alle cookies": elke toegang gooit.
const geblokkeerd = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
// Sommige browsers aanvaarden schrijven maar houden niets bij.
const vergeetachtig = { getItem: () => null, setItem() {}, removeItem() {} };

test('opslag die gooit, ontbreekt of niets bijhoudt telt als niet werkend', () => {
  assert.equal(opslagWerkt(geheugen()), true);
  assert.equal(opslagWerkt(geblokkeerd), false);
  assert.equal(opslagWerkt(vergeetachtig), false);
  assert.equal(opslagWerkt(null), false);
  const o = geheugen(); opslagWerkt(o); assert.equal(o.data.size, 0, 'de proefsleutel blijft niet achter');
});

test('lezen, bewaren en wissen gooien nooit, ook niet bij geblokkeerde opslag', () => {
  assert.equal(leesVeilig(geblokkeerd, 'x'), null);
  assert.equal(leesVeilig(null, 'x'), null);
  assert.doesNotThrow(() => bewaarWachtendeCode(geblokkeerd, 'a@b.test'));
  assert.equal(leesWachtendeCode(geblokkeerd), null);
  assert.doesNotThrow(() => wisWachtendeCode(geblokkeerd));
  assert.doesNotThrow(() => bewaarWachtendeCode(null, 'a@b.test'));
});

test('een aangevraagde code blijft een kwartier bewaard, met alleen het e-mailadres', () => {
  const o = geheugen();
  bewaarWachtendeCode(o, 'klant@mdk.example.test', 1000);
  assert.deepEqual(JSON.parse(o.getItem(WACHT_SLEUTEL)), { email: 'klant@mdk.example.test', op: 1000 });
  assert.deepEqual(leesWachtendeCode(o, 1000 + 60_000), { email: 'klant@mdk.example.test', op: 1000, terug: false });
  assert.equal(leesWachtendeCode(o, 500), null, 'een tijdstip in de toekomst telt niet');
  assert.equal(leesWachtendeCode(o, 1000 + 15 * 60_000), null, 'na vijftien minuten vervalt de stap');
  assert.equal(o.getItem(WACHT_SLEUTEL), null, 'een vervallen stap wordt meteen opgeruimd');
  bewaarWachtendeCode(o, 'klant@mdk.example.test', 1000);
  wisWachtendeCode(o);
  assert.equal(leesWachtendeCode(o, 1000), null);
  assert.ok(WACHT_SLEUTEL.startsWith('mdk2-'), 'uitloggen wist mdk2-sleutels al');
});

test('terug naar het e-mailveld houdt de code bruikbaar maar zet de codestap niet meer terug', () => {
  const o = geheugen();
  markeerTerug(o);
  assert.equal(o.getItem(WACHT_SLEUTEL), null, 'zonder wachtende code verandert er niets');
  bewaarWachtendeCode(o, 'klant@mdk.example.test', 1000);
  markeerTerug(o);
  assert.deepEqual(leesWachtendeCode(o, 2000), { email: 'klant@mdk.example.test', op: 1000, terug: true });
  assert.doesNotThrow(() => markeerTerug(geblokkeerd));
  bewaarWachtendeCode(o, 'klant@mdk.example.test', 1000);
  assert.equal(leesWachtendeCode(o, 2000).terug, false, 'opnieuw bewaren maakt de stap weer actief');
});

test('de icoontip verschijnt alleen op een iPhone of iPad buiten de beginscherm-app', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  assert.equal(toonIcoonTip({ userAgent: iphone }), true);
  assert.equal(toonIcoonTip({ userAgent: iphone, standalone: true }), false);
  assert.equal(toonIcoonTip({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true, 'iPadOS doet zich voor als Mac');
  assert.equal(toonIcoonTip({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(toonIcoonTip({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' }), false);
  assert.equal(toonIcoonTip(), false);
  assert.ok(!ICOON_TIP.includes('\u2014'));
});

test('kapotte of vreemde inhoud wordt genegeerd', () => {
  for (const waarde of ['{', '"tekst"', '{"email":"","op":1}', '{"email":"a@b.test"}', '{"email":5,"op":1}', 'null']) {
    const o = geheugen(); o.setItem(WACHT_SLEUTEL, waarde);
    assert.equal(leesWachtendeCode(o, 2), null, waarde);
  }
});

test('een mislukte inloglink wordt herkend aan de foutparameters in de hash', () => {
  assert.equal(linkFoutUitHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'), 'link');
  assert.equal(linkFoutUitHash('#access_token=abc&refresh_token=def'), null);
  assert.equal(linkFoutUitHash(''), null);
  assert.equal(linkFoutUitHash(undefined), null);
});

test('de reden waarom iemand zonder sessie terugvalt', () => {
  assert.equal(redenZonderSessie({ hash: '#error_code=otp_expired', search: '' }), 'link');
  assert.equal(redenZonderSessie({ hash: '', search: '?na=login' }), 'sessie');
  assert.equal(redenZonderSessie({ hash: '#error=access_denied', search: '?na=login' }), 'link');
  assert.equal(redenZonderSessie({ hash: '', search: '' }), null, 'gewoon uitgelogd geeft geen melding');
  assert.equal(redenZonderSessie(), null);
});

test('het inlogadres draagt alleen gekende redenen mee', () => {
  assert.equal(loginAdres('/app/login.html', 'link'), '/app/login.html?reden=link');
  assert.equal(loginAdres('/coach/login.html', 'sessie'), '/coach/login.html?reden=sessie');
  assert.equal(loginAdres('/app/login.html', null), '/app/login.html');
  assert.equal(loginAdres('/app/login.html', 'onbekend'), '/app/login.html');
});

test('de melding hoort bij de reden, onbekende of geërfde namen geven niets', () => {
  assert.equal(meldingVoorReden('?reden=link'), MELDINGEN.link);
  assert.equal(meldingVoorReden('?reden=sessie'), MELDINGEN.sessie);
  assert.equal(meldingVoorReden('?reden=opslag'), MELDINGEN.opslag);
  assert.equal(meldingVoorReden('?reden=toString'), null);
  assert.equal(meldingVoorReden('?reden=__proto__'), null);
  assert.equal(meldingVoorReden(''), null);
});

test('klantcopy volgt de merkregels: geen em-dash, geen emoji', () => {
  for (const tekst of Object.values(MELDINGEN)) {
    assert.ok(!tekst.includes('—'), tekst);
    assert.ok(!/\p{Extended_Pictographic}/u.test(tekst), tekst);
  }
  assert.match(MELDINGEN.opslag, /Blokkeer alle cookies/);
});
