// De staafjes in de PDF bij een lange periode (28/12/2026): onder de staven lopen de datums niet in elkaar en een getal
// staat enkel in de staven als elk getal erin past. Getekend op een nagebootst blad dat elke tekst met haar plaats onthoudt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { kolomGrafiek } from '../lib/server/report-charts.mjs';

function blad() {
  const teksten = []; let grootte = 10;
  const doc = new Proxy({}, { get: (_, naam) => {
    if (naam === 'teksten') return teksten;
    if (naam === 'fontSize') return waarde => { grootte = waarde; return doc; };
    if (naam === 'widthOfString') return tekst => String(tekst).length * grootte * 0.5;
    if (naam === 'currentLineHeight') return () => grootte * 1.2;
    if (naam === 'linearGradient') return () => ({ stop() { return this; } });
    if (naam === 'text') return (tekst, x, y) => { teksten.push({ tekst, x, y, breedte: String(tekst).length * grootte * 0.5 }); return doc; };
    return () => doc;
  } });
  return doc;
}
const weken = (aantal, waarde) => Array.from({ length: aantal }, (_, i) => {
  const d = new Date('2026-10-05T12:00:00Z'); d.setUTCDate(d.getUTCDate() + i * 7);
  return { date: d.toISOString().slice(0, 10), value: waarde(i) };
});
const maat = { x: 60, top: 100, breedte: 200, hoogte: 60 };
// De labels staan op één lijn onder de staven; de getallen in de staven en op de as staan hoger.
const onder = doc => doc.teksten.filter(t => t.y > maat.top + maat.hoogte).sort((a, b) => a.x - b.x);
const overlapt = lijst => lijst.some((t, i) => i > 0 && lijst[i - 1].x + lijst[i - 1].breedte > t.x);

test('bij 4 weken staat onder elke staaf een datum en in elke staaf haar getal', () => {
  const doc = blad();
  kolomGrafiek(doc, weken(4, i => 3 - (i % 2)), maat);
  assert.equal(onder(doc).length, 4);
  assert.equal(overlapt(onder(doc)), false);
  assert.equal(doc.teksten.filter(t => ['3', '2'].includes(t.tekst) && t.x > maat.x).length, 4);
});

test('bij 12 weken lopen de datums onder de staven niet in elkaar, en de laatste week staat er altijd', () => {
  const doc = blad(), punten = weken(12, i => 3 - (i % 2));
  kolomGrafiek(doc, punten, maat);
  const labels = onder(doc);
  assert.ok(labels.length >= 2 && labels.length < 12, `${labels.length} labels`);
  assert.equal(overlapt(labels), false);
  // De laatste staaf houdt haar datum.
  const laatsteMidden = maat.x + (11.5) * (maat.breedte / 12);
  assert.ok(Math.abs(labels.at(-1).x + labels.at(-1).breedte / 2 - laatsteMidden) < 0.01);
});

test('een getal dat niet in zijn staaf past, staat in geen enkele staaf', () => {
  const smal = blad(), breed = blad();
  kolomGrafiek(smal, weken(12, i => 8200 + i * 150), { ...maat, vorm: 'weekgemiddelde' });
  kolomGrafiek(breed, weken(4, i => 8200 + i * 150), { ...maat, vorm: 'weekgemiddelde' });
  const inStaaf = doc => doc.teksten.filter(t => /^\d{4}$/.test(String(t.tekst).replace(/\D/g, '')) && t.x > maat.x && t.y <= maat.top + maat.hoogte).length;
  assert.equal(inStaaf(smal), 0);
  assert.equal(inStaaf(breed), 4);
});
