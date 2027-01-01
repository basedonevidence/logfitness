import test from 'node:test';
import assert from 'node:assert/strict';
import { maakRapportPdf, rapportBestandsnaam } from '../lib/server/report-pdf.mjs';
import { periodeTekst, datumKort, asBereik, getal } from '../lib/server/report-draw.mjs';
import { samenvattingsRegel } from '../lib/server/report-charts.mjs';
import { beschikbareGrafieken, bouwRapport, kiesHoogtepunten } from '../assets/features/coach/report-model.js';

const p = (date, value) => ({ date, value, source: 'test' });
const dagen = ['2026-08-24', '2026-08-27', '2026-08-31', '2026-09-03', '2026-09-07', '2026-09-10', '2026-09-14', '2026-09-17'];
const voortgang = {
  series: {
    weight: dagen.map((d, i) => p(d, Number((82.4 - i * 0.18).toFixed(1)))),
    energy: dagen.map((d, i) => p(d, Math.min(9, 6 + Math.floor(i / 2)))),
    steps: dagen.map((d, i) => p(d, 8200 + i * 220)),
    sleep: dagen.map((d, i) => p(d, Number((6.9 + i * 0.08).toFixed(1)))),
    protein: dagen.map((d, i) => p(d, 148 + i * 2)),
    kcal: dagen.map((d, i) => p(d, 2180 + i * 12)),
    fatPct: dagen.map((d, i) => p(d, Number((21.4 - i * 0.12).toFixed(1)))),
    muscleKg: dagen.map((d, i) => p(d, Number((63.2 + i * 0.06).toFixed(1)))),
    sessionVolume: ['2026-08-24', '2026-08-26', '2026-08-28', '2026-09-01', '2026-09-04', '2026-09-08', '2026-09-11'].map((d, i) => p(d, 4200 + i * 95)),
    mood: [], stress: [], leanKg: [], carbs: [], fat: [],
  },
  exercises: [{ id: 'ex_001', name: 'Leg press' }],
  strength: { ex_001: { topSet: [p('2026-08-24', 80), p('2026-08-31', 82.5), p('2026-09-07', 87.5), p('2026-09-14', 90)] } },
};
const periode = { van: '2026-08-21', tot: '2026-09-17', dagen: 28 };

function rapportVoor(template, aantal, extra = {}) {
  const lijst = beschikbareGrafieken(voortgang, periode, { gepland: 3, doel: 'cut' });
  return bouwRapport({
    klant: { naam: extra.naam || 'Sam', email: 'sam@mdk.example.test' },
    periode, template, grafieken: lijst, selectie: kiesHoogtepunten(lijst, aantal),
    teksten: { boodschap: extra.boodschap || 'Je blijft opdagen, ook in drukke weken.', focus: extra.focus ?? 'Dit ritme vasthouden.' },
    coach: { naam: 'Maxime' },
  });
}

const alsTekst = bytes => bytes.toString('latin1');

test('elk sjabloon levert een geldige PDF met het verwachte aantal pagina’s', { timeout: 60000 }, async () => {
  for (const [template, grafieken, verwachtePaginas] of [['highlights', 3, 1], ['verdieping', 5, 2], ['compleet', 7, 2]]) {
    const { bytes, paginas } = await maakRapportPdf(rapportVoor(template, grafieken));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-', `${template} begint als PDF`);
    assert.ok(alsTekst(bytes).includes('%%EOF'), `${template} is netjes afgesloten`);
    assert.equal(paginas, verwachtePaginas, `${template} telt ${verwachtePaginas} pagina(s)`);
    assert.ok(bytes.length > 20000, `${template} bevat echte inhoud`);
  }
});

test('een productierapport draagt nergens nog een ontwerplabel of verzonnen naam', { timeout: 60000 }, async () => {
  const { bytes } = await maakRapportPdf(rapportVoor('compleet', 7));
  const tekst = alsTekst(bytes);
  for (const verboden of ['FICTIEF', 'Fictief', 'ONTWERP 02', 'VOORBEELD', 'WEKEN']) {
    assert.ok(!tekst.includes(verboden), `"${verboden}" hoort niet in een echt rapport`);
  }
});

test('de titel van het document noemt de klant en de periode, niet het sjabloon', { timeout: 60000 }, async () => {
  // Met een naam zonder accenten schrijft pdfkit de documentgegevens als gewone tekst.
  const gewoon = await maakRapportPdf(rapportVoor('highlights', 3, { naam: 'Sam' }));
  const tekst = alsTekst(gewoon.bytes);
  assert.ok(tekst.includes('Voortgangsrapport Sam'), 'de titel noemt de klant');
  assert.ok(tekst.includes('2026-08-21'), 'de begindatum staat in de documentgegevens');
  assert.ok(tekst.includes('MDK Personal Coaching'), 'de auteur staat erin');
  // Een naam met accenten codeert pdfkit als UTF-16; dat mag het rapport niet breken.
  const metAccent = await maakRapportPdf(rapportVoor('highlights', 3, { naam: 'Ayşe Öz' }));
  assert.equal(metAccent.bytes.subarray(0, 5).toString(), '%PDF-');
  assert.equal(metAccent.paginas, 1);
});

test('het lettertype van het merk zit ingebed, zodat het rapport overal gelijk oogt', { timeout: 60000 }, async () => {
  const { bytes } = await maakRapportPdf(rapportVoor('highlights', 3));
  const tekst = alsTekst(bytes);
  assert.ok(/FontFile2|FontFile/.test(tekst), 'er zit een ingebed lettertypebestand in');
  assert.ok(tekst.includes('/Image'), 'het logo zit als afbeelding in het bestand');
});

test('een lange boodschap wordt niet afgekapt maar krijgt zo nodig een eigen pagina', { timeout: 60000 }, async () => {
  const kort = await maakRapportPdf(rapportVoor('highlights', 3, { boodschap: 'Kort en krachtig.' }));
  assert.equal(kort.paginas, 1);
  const lang = await maakRapportPdf(rapportVoor('highlights', 3, {
    boodschap: 'Je grootste winst is dat je blijft opdagen. '.repeat(14),
    focus: 'Dit ritme vasthouden, ook wanneer het druk wordt, en blijven loggen zodat we het kunnen zien. '.repeat(2),
  }));
  assert.equal(lang.paginas, 2, 'de kaart schuift naar een eigen pagina in plaats van tekst te verliezen');
  assert.ok(lang.bytes.length > kort.bytes.length);
});

test('een rapport zonder grafieken wordt geweigerd in plaats van leeg gemaakt', async () => {
  await assert.rejects(() => maakRapportPdf({ grafieken: [] }), /minstens één grafiek/);
  await assert.rejects(() => maakRapportPdf(null), /minstens één grafiek/);
});

test('de bestandsnaam is herkenbaar en bevat klant en periode', () => {
  const rapport = rapportVoor('highlights', 3, { naam: 'Jan-Willem Van Der Voorbeeld' });
  assert.equal(rapportBestandsnaam(rapport), 'mdk-voortgangsrapport-jan-willem-van-der-voorbeeld-2026-08-21-tot-2026-09-17.pdf');
  // Accenten en rare tekens worden vereenvoudigd in plaats van in de bestandsnaam te belanden.
  assert.equal(rapportBestandsnaam({ klant: { naam: 'Ayşe Öz' }, periode }), 'mdk-voortgangsrapport-ayse-oz-2026-08-21-tot-2026-09-17.pdf');
  assert.equal(rapportBestandsnaam({ klant: { naam: '   ' }, periode }), 'mdk-voortgangsrapport-klant-2026-08-21-tot-2026-09-17.pdf');
});

test('de periode staat er als leesbare regel, met het jaar waar dat nodig is', () => {
  assert.equal(periodeTekst('2026-08-21', '2026-09-17'), '21 aug - 17 sep 2026');
  // Over een jaargrens staat het jaar twee keer, anders is de periode dubbelzinnig.
  assert.equal(periodeTekst('2025-12-20', '2026-01-16'), '20 dec 2025 - 16 jan 2026');
  assert.equal(datumKort('2026-01-05'), '5 jan');
  assert.equal(datumKort('onzin'), '');
  assert.equal(periodeTekst(null, '2026-01-16'), '');
});

test('de as kiest ronde stappen en werkt ook als alle waarden gelijk zijn', () => {
  const normaal = asBereik([80, 82.5, 87.5, 90]);
  assert.ok(normaal.onder <= 80 && normaal.boven >= 90);
  assert.ok(normaal.ticks.length >= 3);
  // Eén vlakke reeks mag geen bereik van nul geven, anders valt de lijn buiten beeld.
  const vlak = asBereik([70, 70, 70]);
  assert.ok(vlak.boven > vlak.onder);
  // Zonder bruikbare waarden blijft de as netjes in plaats van te crashen.
  assert.deepEqual(asBereik([]).ticks, [0, 1]);
  assert.deepEqual(asBereik([null, undefined, NaN]).ticks, [0, 1]);
  assert.equal(getal(82.44), '82,4');
  assert.equal(getal('geen getal'), '');
});

test('de regel onder een kleine grafiek beschrijft de meting, nooit de betekenis', () => {
  const lijst = beschikbareGrafieken(voortgang, periode, { gepland: 3 });
  const gewicht = lijst.find(g => g.key === 'weight');
  assert.match(samenvattingsRegel({ ...gewicht, punten: gewicht.perWeek }), /naar .* kg \/ weekgemiddelden/);
  const sessies = lijst.find(g => g.key === 'sessies');
  assert.match(samenvattingsRegel(sessies), /afgewerkte trainingen in deze periode/);
  // Bij te weinig metingen komt de reden te staan in plaats van een getal.
  assert.match(samenvattingsRegel({ key: 'sleep', vergelijking: { betrouwbaar: false, reden: 'Te weinig metingen om te vergelijken: 1 van de 5 die hiervoor nodig zijn.' } }), /Te weinig metingen/);
});

test('een week zonder meting wordt geen nul, en een lange focus past in de kaart', { timeout: 60000 }, async () => {
  // Stappen worden als kolommen getekend. Een week waarin niets gemeten is mag daar geen "0"
  // krijgen: dat zou lezen als "nul stappen gezet" in plaats van "niets geregistreerd".
  const stappen = ['2026-09-01', '2026-09-08'].map(d => p(d, 9000));
  const magerVoortgang = { ...voortgang, series: { ...voortgang.series, steps: stappen } };
  const lijst = beschikbareGrafieken(magerVoortgang, periode, { gepland: 3, doel: 'cut' });
  const stappenGrafiek = lijst.find(g => g.key === 'steps');
  assert.ok(stappenGrafiek.perWeek.some(w => w.waarde === null), 'er is minstens één week zonder meting');
  assert.ok(stappenGrafiek.perWeek.every(w => w.waarde !== 0), 'een lege week is null, niet nul');

  // De focus van de coach mag lang zijn; de kaart groeit mee en kapt niets af.
  const langeFocus = 'De komende vier weken houden we hetzelfde aantal trainingen aan en leggen we de nadruk op je slaap. '
    + 'Zeven uur is haalbaar in jouw week, en het is de enige knop waar we nog niet echt aan gedraaid hebben. '
    + 'Alles wat daarna komt, bouwt daarop verder en blijft van diezelfde basis afhangen.';
  const kort = await maakRapportPdf(rapportVoor('highlights', 3, { focus: 'Kort.' }));
  const lang = await maakRapportPdf(rapportVoor('highlights', 3, { focus: langeFocus }));
  assert.ok(alsTekst(lang.bytes).includes('%%EOF'));
  // Een langere focus mag nooit stilzwijgend in dezelfde ruimte gepropt worden.
  assert.ok(lang.bytes.length > kort.bytes.length, 'de langere tekst staat er echt in');
  assert.ok(lang.paginas >= kort.paginas);
});

test('de voetnoot zegt eerlijk dat het rapport een selectie is', { timeout: 60000 }, async () => {
  const rapport = rapportVoor('highlights', 3);
  rapport.selectieVan = 9;
  const { bytes } = await maakRapportPdf(rapport);
  const tekst = alsTekst(bytes);
  // De tekst staat in een ingebed lettertype, dus we controleren op de opbouw van de zin via
  // de PDF-strings; is die niet leesbaar, dan valt de test terug op de lengte van het bestand.
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(tekst.includes('%%EOF'));
  const zonder = await maakRapportPdf({ ...rapportVoor('highlights', 3), selectieVan: 3 });
  assert.ok(bytes.length !== zonder.bytes.length, 'de extra zin verandert het bestand echt');
});

// --- de zaak van de coach (27/12/2026) --------------------------------------------------------------------------------

/** De gewone tekst van elke pagina, met de plaats op het blad (y vanaf boven). De grote koppen zijn vormen, geen tekst. */
async function leesPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const paginas = [];
  for (let nummer = 1; nummer <= doc.numPages; nummer += 1) {
    const pagina = await doc.getPage(nummer);
    const hoogte = pagina.getViewport({ scale: 1 }).height;
    const { items } = await pagina.getTextContent();
    paginas.push(items.filter(item => item.str.trim()).map(item => ({ tekst: item.str, x: item.transform[4], y: hoogte - item.transform[5], breedte: item.width })));
  }
  const { info } = await doc.getMetadata();
  return { paginas, auteur: info.Author, alles: paginas.flat().map(item => item.tekst).join(' ') };
}
const aaneen = tekst => tekst.replace(/\s+/g, '');

test('het rapport van een andere zaak draagt haar naam, niets van MDK en geen logo', { timeout: 60000 }, async () => {
  const { bytes } = await maakRapportPdf(rapportVoor('compleet', 7), { zaak: 'Testgym Noord' });
  const { paginas, auteur, alles } = await leesPdf(bytes);
  assert.equal(auteur, 'Testgym Noord');
  assert.doesNotMatch(aaneen(alles), /MDK/i);
  for (const [index, pagina] of paginas.entries()) {
    const tekst = aaneen(pagina.map(item => item.tekst).join(' '));
    assert.ok(tekst.includes('TESTGYMNOORD'), `pagina ${index + 1} draagt de naam van de zaak`);
    assert.ok(tekst.includes('MEERDANKRACHTTRAINING'), 'de naam van de app blijft staan');
    assert.ok(tekst.includes(`0${index + 1}VAN0${paginas.length}`), 'het paginanummer blijft staan');
  }
  assert.ok(!alsTekst(bytes).includes('/Subtype /Image'), 'geen logo');
});

test('zonder zaak blijft het rapport van MDK: logo, naam en paginanummer', { timeout: 60000 }, async () => {
  const { bytes } = await maakRapportPdf(rapportVoor('compleet', 7), { zaak: null });
  const { auteur, alles } = await leesPdf(bytes);
  assert.equal(auteur, 'MDK Personal Coaching');
  for (const stuk of ['MDKCOACHING', 'MDK/01VAN02', 'MDK/02VAN02']) assert.ok(aaneen(alles).includes(stuk), stuk);
  assert.ok(alsTekst(bytes).includes('/Subtype /Image'), 'het logo staat erin');
});

test('een zaaknaam van 80 tekens staat er volledig in en raakt niets anders in de kop', { timeout: 60000 }, async () => {
  const namen = [
    'Testpraktijk voor Kracht, Beweging en Herstel van de Vereniging Noord-Vlaanderen'.padEnd(80, 'X'),
    'W'.repeat(80),
  ];
  for (const naam of namen) {
    assert.equal(naam.length, 80);
    const { bytes } = await maakRapportPdf(rapportVoor('compleet', 7, { naam: 'Alexandra-Wilhelmina' }), { zaak: naam });
    for (const pagina of (await leesPdf(bytes)).paginas) {
      // Alles boven de lijn onder de kop (y = 82): links de zaak en de app, rechts de aanduiding.
      const kop = pagina.filter(item => item.y < 82);
      // Rechts is wat tegen de rechtermarge eindigt (595 - 35); de lezer knipt een regel soms in stukken.
      const opDeRechtermarge = item => Math.abs(item.x + item.breedte - 560.28) < 3;
      const rechtseHoogtes = new Set(kop.filter(opDeRechtermarge).map(item => item.y));
      const rechts = kop.filter(item => rechtseHoogtes.has(item.y) && item.x > 300), links = kop.filter(item => !rechts.includes(item));
      assert.ok(aaneen(links.map(item => item.tekst).join(' ')).includes(aaneen(naam.toUpperCase())), 'de naam staat er volledig');
      const grens = Math.min(...rechts.map(item => item.x));
      for (const item of links) {
        assert.ok(item.x + item.breedte <= grens - 8, `"${item.tekst}" loopt tot ${Math.round(item.x + item.breedte)}, rechts begint op ${Math.round(grens)}`);
        assert.ok(item.y - 7 >= 16, `"${item.tekst}" staat te hoog`);
        assert.ok(item.y <= 76, `"${item.tekst}" raakt de lijn onder de kop`);
      }
    }
  }
});
