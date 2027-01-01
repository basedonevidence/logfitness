import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reportPeriod, controleerPeriode, weekBuckets, weeklyAverage, weeklyCount,
  vergelijk, duiding, beschikbareGrafieken, kiesHoogtepunten, pasSelectieAan,
  kernResultaten, bouwRapport, TEMPLATES, templateVan, herhalingenBewaakt, bestandsnaamUitKop,
} from '../assets/features/coach/report-model.js';
import { bouwRapportVoorKlant, controleerRapportKeuze } from '../lib/server/report-model-server.mjs';

const punt = (date, value) => ({ date, value, source: 'metrics' });

test('de standaardperiode is de laatste 28 volledig afgeronde dagen, vandaag telt niet mee', () => {
  const p = reportPeriod('2026-09-18');
  assert.deepEqual(p, { van: '2026-08-21', tot: '2026-09-17', dagen: 28 });
  // Beide grenzen zijn inbegrepen: 21 augustus tot en met 17 september is precies 28 dagen.
  assert.equal(Math.round((Date.parse('2026-09-17T12:00:00Z') - Date.parse('2026-08-21T12:00:00Z')) / 86400000) + 1, 28);
  // Over een maandgrens en over een schrikkeldag heen blijft het 28 dagen.
  assert.deepEqual(reportPeriod('2026-01-01'), { van: '2025-12-04', tot: '2025-12-31', dagen: 28 });
  assert.deepEqual(reportPeriod('2024-03-01'), { van: '2024-02-02', tot: '2024-02-29', dagen: 28 });
  // Een andere lengte mag ook.
  assert.equal(reportPeriod('2026-09-18', 7).van, '2026-09-11');
  for (const slecht of ['', '2026-13-01', '2026-02-30', null, 20260918]) assert.throws(() => reportPeriod(slecht), /geldige dag/);
  for (const slecht of [0, -1, 400, 1.5]) assert.throws(() => reportPeriod('2026-09-18', slecht), /tussen 1 en 366/);
});

test('een zelfgekozen periode wordt gecontroleerd zonder de pagina te breken', () => {
  assert.deepEqual(controleerPeriode({ van: '2026-08-21', tot: '2026-09-17', vandaag: '2026-09-18' }), { geldig: true, van: '2026-08-21', tot: '2026-09-17', dagen: 28 });
  assert.match(controleerPeriode({ van: '2026-09-17', tot: '2026-08-21', vandaag: '2026-09-18' }).reden, /na de einddatum/);
  // Vandaag is nog niet voorbij en mag dus niet als einddatum.
  assert.match(controleerPeriode({ van: '2026-09-01', tot: '2026-09-18', vandaag: '2026-09-18' }).reden, /al helemaal voorbij/);
  assert.match(controleerPeriode({ van: '2026-09-01', tot: '2026-09-19', vandaag: '2026-09-18' }).reden, /al helemaal voorbij/);
  assert.match(controleerPeriode({ van: 'gisteren', tot: '2026-09-17', vandaag: '2026-09-18' }).reden, /begin- en einddatum/);
  assert.match(controleerPeriode({ van: '2024-01-01', tot: '2026-09-17', vandaag: '2026-09-18' }).reden, /hoogstens 366/);
  // Eén dag mag.
  assert.equal(controleerPeriode({ van: '2026-09-17', tot: '2026-09-17', vandaag: '2026-09-18' }).dagen, 1);
});

test('weken volgen de kalender en gedeeltelijke weken worden als zodanig gemarkeerd', () => {
  const weken = weekBuckets('2026-08-21', '2026-09-17');
  assert.equal(weken.length, 5);
  // 21 augustus 2026 is een vrijdag: de eerste week loopt maar drie dagen mee.
  assert.deepEqual({ van: weken[0].van, tot: weken[0].tot, dagen: weken[0].dagen, gedeeltelijk: weken[0].gedeeltelijk }, { van: '2026-08-21', tot: '2026-08-23', dagen: 3, gedeeltelijk: true });
  assert.equal(weken[1].dagen, 7);
  assert.equal(weken[1].gedeeltelijk, false);
  assert.equal(weken.at(-1).tot, '2026-09-17');
  assert.equal(weken.at(-1).gedeeltelijk, true);
  assert.deepEqual(weken.map(w => w.label), ['W1', 'W2', 'W3', 'W4', 'W5']);
  // Een periode die exact op maandag begint en op zondag eindigt heeft geen gedeeltelijke weken.
  assert.deepEqual(weekBuckets('2026-08-24', '2026-09-06').map(w => w.gedeeltelijk), [false, false]);
  assert.throws(() => weekBuckets('2026-09-17', '2026-08-21'), /geldige periode/);
});

test('weekgemiddelden tellen alleen echte metingen en overbruggen geen lege weken', () => {
  const weken = weekBuckets('2026-08-24', '2026-09-20');
  const punten = [punt('2026-08-24', 82.4), punt('2026-08-26', 82.0), punt('2026-09-01', 81.6), punt('2026-09-15', 81.2)];
  const gemiddeld = weeklyAverage(punten, weken);
  assert.deepEqual(gemiddeld.map(w => w.waarde), [82.2, 81.6, null, 81.2]);
  assert.deepEqual(gemiddeld.map(w => w.metingen), [2, 1, 0, 1]);
  // Een week zonder meting is gedeeltelijk: er valt niets te middelen.
  assert.deepEqual(gemiddeld.map(w => w.gedeeltelijk), [false, false, true, false]);
  // Niet-numerieke waarden tellen niet mee en maken de som niet stuk.
  const rommel = [{ date: '2026-08-24', value: null }, { date: '2026-08-25', value: 'acht uur' }, punt('2026-08-26', 80)];
  assert.deepEqual(weeklyAverage(rommel, weken)[0], { ...weken[0], waarde: 80, metingen: 1, gedeeltelijk: false });
  assert.deepEqual(weeklyAverage([], weken).map(w => w.waarde), [null, null, null, null]);
});

test('sessies per week tellen rijen, en een week zonder training is een echte nul', () => {
  const weken = weekBuckets('2026-08-24', '2026-09-20');
  const geteld = weeklyCount(['2026-08-24', '2026-08-26', '2026-08-28', '2026-09-02', '2026-09-16', '2026-09-17', '2026-09-18'], weken);
  assert.deepEqual(geteld.map(w => w.aantal), [3, 1, 0, 3]);
  // Datums buiten de periode tellen niet mee.
  assert.deepEqual(weeklyCount(['2026-07-01', '2026-10-01'], weken).map(w => w.aantal), [0, 0, 0, 0]);
});

test('een vergelijking gebruikt begin en einde, nooit de uitersten', () => {
  const weken = weekBuckets('2026-08-24', '2026-09-20');
  // Een piek in het midden mag het resultaat niet groter laten lijken.
  const punten = [punt('2026-08-24', 80), punt('2026-08-31', 95), punt('2026-09-07', 82), punt('2026-09-14', 84)];
  const uitkomst = vergelijk(punten, 'strength', { weken });
  assert.equal(uitkomst.betrouwbaar, true);
  assert.deepEqual({ start: uitkomst.start.waarde, eind: uitkomst.eind.waarde, verschil: uitkomst.verschil }, { start: 80, eind: 84, verschil: 4 });
  assert.equal(uitkomst.procent, 5);
  assert.equal(uitkomst.richting, 'omhoog');
  // Dalen geeft een negatief verschil en de juiste richting.
  const omlaag = vergelijk([punt('2026-08-24', 84), punt('2026-08-31', 83), punt('2026-09-07', 80)], 'strength', { weken });
  assert.deepEqual({ verschil: omlaag.verschil, richting: omlaag.richting }, { verschil: -4, richting: 'omlaag' });
  // Gelijk blijven is gelijk, niet omhoog.
  assert.equal(vergelijk([punt('2026-08-24', 80), punt('2026-08-31', 80), punt('2026-09-07', 80)], 'strength', { weken }).richting, 'gelijk');
});

test('een te dunne reeks geeft een reden in plaats van een getal', () => {
  const weken = weekBuckets('2026-08-24', '2026-09-20');
  // Gewicht vraagt vier metingen; drie is niet genoeg.
  const teDun = vergelijk([punt('2026-08-24', 82), punt('2026-08-31', 81), punt('2026-09-07', 80)], 'weight', { weken });
  assert.equal(teDun.betrouwbaar, false);
  assert.match(teDun.reden, /3 van de 4/);
  assert.equal(teDun.verschil, undefined);
  // Genoeg metingen maar allemaal in één week: ook dat is geen vergelijking.
  const eenWeek = vergelijk([punt('2026-08-24', 82), punt('2026-08-25', 82), punt('2026-08-26', 81), punt('2026-08-27', 80)], 'weight', { weken });
  assert.equal(eenWeek.betrouwbaar, false);
  assert.match(eenWeek.reden, /1 week/);
  // Een lege reeks klaagt netjes.
  assert.equal(vergelijk([], 'weight', { weken }).betrouwbaar, false);
  // Bij een score op tien heeft een percentage geen betekenis en blijft het weg.
  const energie = vergelijk(['2026-08-24,6', '2026-08-26,7', '2026-09-01,7', '2026-09-08,8', '2026-09-15,8'].map(s => punt(s.split(',')[0], Number(s.split(',')[1]))), 'energy', { weken });
  assert.equal(energie.betrouwbaar, true);
  assert.equal(energie.procent, null);
  assert.equal(energie.verschil, 2);
});

test('richting wordt alleen geduid als het doel van de klant vastligt', () => {
  const omlaag = { betrouwbaar: true, verschil: -1.2 };
  // Zonder doel spreekt het rapport zich niet uit: afvallen is niet voor iedereen winst.
  assert.deepEqual(duiding('weight', omlaag, null).oordeel, 'neutraal');
  assert.deepEqual(duiding('weight', omlaag, 'cut').oordeel, 'volgens plan');
  assert.deepEqual(duiding('weight', omlaag, 'surplus').oordeel, 'tegen de richting in');
  assert.deepEqual(duiding('weight', { betrouwbaar: true, verschil: 1.5 }, 'surplus').oordeel, 'volgens plan');
  // Een meetwaarde zonder richting blijft neutraal, ook met een doel.
  assert.equal(duiding('sleep', omlaag, 'cut').oordeel, 'neutraal');
  // Onbetrouwbaar blijft onbekend.
  assert.equal(duiding('weight', { betrouwbaar: false }, 'cut').oordeel, 'onbekend');
  assert.equal(duiding('weight', { betrouwbaar: true, verschil: 0 }, 'cut').oordeel, 'gelijk');
});

const voortgang = () => ({
  series: {
    weight: [punt('2026-08-24', 82.4), punt('2026-08-27', 82.1), punt('2026-09-03', 81.6), punt('2026-09-10', 81.4), punt('2026-09-16', 81.2)],
    energy: [punt('2026-08-25', 6), punt('2026-09-01', 7), punt('2026-09-08', 7), punt('2026-09-12', 8), punt('2026-09-16', 8)],
    sessionVolume: [punt('2026-08-24', 4200), punt('2026-08-26', 4400), punt('2026-09-02', 4600), punt('2026-09-09', 4800), punt('2026-09-16', 5000)],
    sleep: [], steps: [], fatPct: [], muscleKg: [], protein: [], kcal: [], mood: [], stress: [], leanKg: [], carbs: [], fat: [],
  },
  exercises: [{ id: 'ex_001', name: 'Leg press' }],
  strength: { ex_001: { topSet: [punt('2026-08-24', 80), punt('2026-08-31', 82.5), punt('2026-09-07', 87.5), punt('2026-09-14', 90)] } },
});

test('alleen grafieken met echte punten worden aangeboden, met een reden bij de rest', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3, doel: 'cut' });
  const kaart = Object.fromEntries(lijst.map(item => [item.key, item]));
  assert.equal(kaart.weight.beschikbaar, true);
  assert.equal(kaart.strength.beschikbaar, true);
  assert.equal(kaart.strength.label, 'Leg press');
  assert.match(kaart.strength.detail, /LEG PRESS/);
  // Slaap is nooit gelogd: geen grafiek, wel een uitleg waarom niet.
  assert.equal(kaart.sleep.beschikbaar, false);
  assert.match(kaart.sleep.reden, /Geen daglogs/);
  assert.equal(kaart.sleep.punten.filter(p => typeof p.value === 'number').length, 0);
  // Sessies tellen per week en dragen de geplande frequentie als toelichting.
  assert.equal(kaart.sessies.beschikbaar, true);
  assert.match(kaart.sessies.detail, /3 trainingen per week/);
  assert.deepEqual(kaart.sessies.punten.map(p => p.value), [2, 1, 1, 1]);
  // Zonder vastgelegde frequentie wordt niets verzonnen.
  const zonderPlan = beschikbareGrafieken(voortgang(), periode, {});
  assert.match(zonderPlan.find(i => i.key === 'sessies').detail, /Geen geplande frequentie/);
  // Gewicht krijgt weekgemiddelden, kracht niet.
  assert.ok(Array.isArray(kaart.weight.perWeek));
  assert.equal(kaart.strength.perWeek, null);
  // Het doel van de klant kleurt de duiding van gewicht.
  assert.equal(kaart.weight.duiding.oordeel, 'volgens plan');
});

test('de eerste voorstelling zet de drie uit het ontwerp vooraan en vult daarna op sterkte aan', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3 });
  assert.deepEqual(kiesHoogtepunten(lijst, 3), ['strength', 'weight', 'sessies']);
  const vijf = kiesHoogtepunten(lijst, 5);
  assert.deepEqual(vijf.slice(0, 3), ['strength', 'weight', 'sessies']);
  assert.equal(vijf.length, 5);
  // Er worden nooit meer grafieken voorgesteld dan er bruikbaar zijn.
  assert.equal(kiesHoogtepunten(lijst, 7).length, lijst.filter(i => i.beschikbaar).length);
  // Onbeschikbare grafieken komen er niet in.
  assert.ok(!kiesHoogtepunten(lijst, 7).includes('sleep'));
});

test('bij het wisselen van sjabloon blijft de keuze staan en wordt nooit stil geschrapt', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3 });
  // Groter: de bestaande keuze blijft en wordt aangevuld.
  const groter = pasSelectieAan(['weight', 'sessies'], lijst, 4);
  assert.deepEqual(groter.selectie.slice(0, 2), ['weight', 'sessies']);
  assert.equal(groter.selectie.length, 4);
  assert.deepEqual(groter.vervalt, []);
  assert.equal(groter.aanvulling.length, 2);
  // Kleiner: de hele keuze blijft staan; de coach ziet hoeveel er te veel zijn en welke er
  // nu buiten vallen, en beslist zelf wat hij uitvinkt.
  const kleiner = pasSelectieAan(['strength', 'weight', 'sessies', 'energy'], lijst, 3);
  assert.deepEqual(kleiner.selectie, ['strength', 'weight', 'sessies', 'energy']);
  assert.deepEqual(kleiner.vervalt, ['energy']);
  assert.equal(kleiner.teveel, 1);
  assert.equal(groter.teveel, 0);
  // Een keuze die niet meer bruikbaar is, valt weg en wordt vervangen.
  const metOnbruikbare = pasSelectieAan(['sleep', 'weight'], lijst, 2);
  assert.ok(!metOnbruikbare.selectie.includes('sleep'));
  assert.equal(metOnbruikbare.selectie.length, 2);
});

test('de kerncijfers vullen nooit een leeg vakje op', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3 });
  const kern = kernResultaten(lijst, ['strength', 'sessies', 'weight']);
  assert.equal(kern.length, 3);
  // De absolute verandering is het hoofdgetal; het percentage staat erbij, niet in de plaats.
  assert.equal(kern[0].getal, '+10 kg');
  assert.match(kern[0].bijschrift, /^\+12,5% · STERKER IN LEG PRESS/);
  // Sessies tonen het totaal aantal afgewerkte trainingen, geen verschil.
  assert.equal(kern[1].getal, '5');
  assert.equal(kern[1].bijschrift, 'TRAININGEN AFGEWERKT');
  // Gewicht: het gemiddelde van de eerste week (82,3) tegen dat van de laatste (81,2), niet twee losse wegingen.
  assert.equal(kern[2].getal, '-1,1 kg');
  assert.equal(kern[2].bijschrift, 'GEWICHT · WEEKGEMIDDELDE');
  // Een selectie zonder betrouwbare vergelijking levert minder cijfers, geen verzonnen vakjes.
  const mager = kernResultaten(lijst.map(i => ({ ...i, vergelijking: { betrouwbaar: false } })), ['strength', 'weight']);
  assert.deepEqual(mager, []);
});

test('het rapport bundelt alles in een vaste vorm voor de PDF', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3 });
  const rapport = bouwRapport({
    klant: { naam: 'Sam', email: 'sam@mdk.example.test' },
    periode, template: 'highlights', grafieken: lijst, selectie: ['strength', 'weight', 'sessies'],
    teksten: { boodschap: 'Je blijft opdagen.', focus: 'Ritme vasthouden.', perGrafiek: { weight: 'Mooie daling.' } },
    coach: { naam: 'Maxime' },
  });
  assert.equal(rapport.template, 'highlights');
  assert.equal(rapport.klant.naam, 'Sam');
  assert.deepEqual(rapport.grafieken.map(g => g.volgnummer), ['01', '02', '03']);
  assert.equal(rapport.grafieken[1].toelichting, 'Mooie daling.');
  assert.equal(rapport.grafieken[0].toelichting, null);
  assert.equal(rapport.coach.initiaal, 'M');
  assert.equal(rapport.kern.length, 3);
  // Gewicht reist als weekgemiddelde mee, kracht als losse metingen.
  assert.equal(rapport.grafieken[1].vorm, 'weekgemiddelde');
  assert.equal(rapport.grafieken[0].vorm, 'oefening');
  assert.throws(() => bouwRapport({ klant: {}, periode, template: 'bestaatniet', grafieken: lijst, selectie: ['weight'] }), /bekend sjabloon/);
  assert.throws(() => bouwRapport({ klant: {}, periode, template: 'highlights', grafieken: lijst, selectie: [] }), /minstens één grafiek/);
});

test('het rapport noemt de coach, en zonder naam "Je coach": nooit de naam van een andere coach', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const lijst = beschikbareGrafieken(voortgang(), periode, { gepland: 3 });
  const coachIn = coach => bouwRapport({ klant: { naam: 'Testklant Sam' }, periode, template: 'highlights', grafieken: lijst, selectie: ['weight'], coach }).coach;
  assert.deepEqual(coachIn({ naam: 'Lotte' }), { naam: 'Lotte', initiaal: 'L' });
  for (const coach of [undefined, {}, { naam: '' }, { naam: '   ' }]) assert.deepEqual(coachIn(coach), { naam: 'Je coach', initiaal: 'J' }, JSON.stringify(coach));
});

test('ook het rapport van de server noemt de coach uit het profiel, en zonder naam "Je coach"', () => {
  const vandaag = '2026-09-21';
  const keuze = controleerRapportKeuze({ periode: { van: '2026-08-24', tot: '2026-09-20' }, template: 'highlights', selectie: ['weight'] }, { vandaag });
  const metrics = [['2026-08-25', 84], ['2026-09-01', 83.5], ['2026-09-08', 83.1], ['2026-09-15', 82.6]].map(([log_date, gewicht_kg], id) => ({ id, log_date, data: { gewicht_kg } }));
  const coachVan = voornaam => bouwRapportVoorKlant({ keuze, bronnen: { metrics }, vandaag, klant: { voornaam: 'Testklant Sam' }, coach: { voornaam } }).coach;
  assert.deepEqual(coachVan('Lotte'), { naam: 'Lotte', initiaal: 'L' });
  for (const voornaam of [null, '', '   ']) assert.deepEqual(coachVan(voornaam), { naam: 'Je coach', initiaal: 'J' }, JSON.stringify(voornaam));
});

test('de drie sjablonen zijn beschreven zoals de werkruimte ze toont', () => {
  assert.deepEqual(TEMPLATES.map(t => t.key), ['highlights', 'verdieping', 'compleet']);
  assert.deepEqual(TEMPLATES.map(t => t.grafieken), [3, 5, 7]);
  assert.deepEqual(TEMPLATES.map(t => t.paginas), ['1', '2', '2 tot 3']);
  assert.equal(templateVan('verdieping').naam, 'Verdieping');
  assert.equal(templateVan('onzin'), null);
});

test('meer gewicht bij minder herhalingen wordt niet als krachttoename gebracht', () => {
  const weken = weekBuckets('2026-08-24', '2026-09-20');
  const metReps = (date, value, reps) => ({ ...punt(date, value), reps });
  const eerlijk = [metReps('2026-08-24', 80, 10), metReps('2026-08-31', 82.5, 10), metReps('2026-09-07', 87.5, 10)];
  const uitkomst = herhalingenBewaakt('strength', eerlijk, vergelijk(eerlijk, 'strength', { weken }));
  assert.equal(uitkomst.betrouwbaar, true);
  assert.deepEqual(uitkomst.herhalingen, { start: 10, eind: 10 });
  const oneerlijk = [metReps('2026-08-24', 80, 10), metReps('2026-08-31', 85, 8), metReps('2026-09-07', 90, 5)];
  const geweigerd = herhalingenBewaakt('strength', oneerlijk, vergelijk(oneerlijk, 'strength', { weken }));
  assert.equal(geweigerd.betrouwbaar, false);
  assert.match(geweigerd.reden, /10 naar 5/);
  // Zonder herhalingen valt er niets te bewaken; de vergelijking blijft zoals ze was.
  const onbekend = [punt('2026-08-24', 80), punt('2026-08-31', 85), punt('2026-09-07', 90)];
  assert.equal(herhalingenBewaakt('strength', onbekend, vergelijk(onbekend, 'strength', { weken })).betrouwbaar, true);
  // Andere meetwaarden raakt de bewaking niet.
  assert.equal(herhalingenBewaakt('weight', oneerlijk, vergelijk(oneerlijk, 'weight', { weken })).betrouwbaar, false);
});

test('de geschatte 1RM staat als aparte, duidelijk gemarkeerde schatting naast de top-set', () => {
  const periode = { van: '2026-08-24', tot: '2026-09-20', dagen: 28 };
  const bron = voortgang();
  bron.strength.ex_001.e1rm = [punt('2026-08-24', 106.7), punt('2026-08-31', 110), punt('2026-09-07', 116.7), punt('2026-09-14', 120)];
  bron.strength.ex_001.topSet = bron.strength.ex_001.topSet.map((p, i) => ({ ...p, reps: 10 }));
  const lijst = beschikbareGrafieken(bron, periode, { gepland: 3 });
  const kaart = Object.fromEntries(lijst.map(g => [g.key, g]));
  assert.equal(kaart.e1rm.beschikbaar, true);
  assert.match(kaart.e1rm.detail, /SCHATTING/);
  assert.match(kaart.e1rm.label, /geschatte 1RM/);
  assert.match(kaart.strength.detail, /10 HERH\./);
  const kern = kernResultaten(lijst, ['e1rm']);
  assert.match(kern[0].bijschrift, /GESCHATTE 1RM LEG PRESS/);
  // De schatting staat niet in de standaardkeuze van drie.
  assert.ok(!kiesHoogtepunten(lijst, 3).includes('e1rm'));
});

// --- de geschiedenis in het klantprofiel ---------------------------------------------------
test('de rapportgeschiedenis toont per stand het juiste label en de juiste knoppen', async () => {
  const { historyHtml, STATUS_LABEL } = await import('../assets/features/coach/report-history.js');
  const basis = { period_from: '2026-08-21', period_to: '2026-09-17', template: 'highlights', created_at: '2026-09-18T10:00:00Z', pdf_bytes: 1024 };
  const html = historyHtml([
    { ...basis, id: 'r1', status: 'concept', superseded_at: null, approved_at: null },
    { ...basis, id: 'r2', status: 'concept', superseded_at: '2026-09-18T11:00:00Z', approved_at: null },
    { ...basis, id: 'r3', status: 'geaccepteerd', approved_at: '2026-09-18T12:00:00Z', recipient: 'sam@mdk.example.test' },
    { ...basis, id: 'r4', status: 'mislukt', approved_at: '2026-09-18T12:00:00Z', send_error: 'De mailserver weigerde de ontvanger.' },
  ], { klantId: 'klant-1' });

  // Een lopend concept kan hervat worden; een vervangen concept niet, want dat is geschiedenis.
  assert.match(html, /hervat=r1/);
  assert.ok(!html.includes('hervat=r2'), 'een vervangen concept biedt geen hervatknop');
  assert.match(html, /Concept \(vervangen\)/);
  // Een verstuurd rapport toont de stand van de mailserver, niet "bezorgd".
  assert.match(html, new RegExp(STATUS_LABEL.geaccepteerd));
  assert.ok(!/bezorgd/i.test(html), 'zonder bezorgbevestiging staat er nergens dat het bezorgd is');
  // Een mislukking is zichtbaar en leesbaar, met de reden erbij.
  assert.match(html, /De mailserver weigerde de ontvanger\./);
  // Elke versie met een bewaarde PDF heeft een knop om die te openen.
  assert.equal((html.match(/data-rapport-pdf=/g) || []).length, 4);
  // En zonder rapporten blijft het bij een nette lege melding.
  assert.match(historyHtml([], { klantId: 'klant-1' }), /Nog geen rapport voor deze klant\./);
});

test('het coachscherm neemt de bestandsnaam van de server over, ook die zonder MDK', () => {
  const naam = 'voortgangsrapport-sam-2026-08-21-tot-2026-09-17.pdf';
  for (const kop of [`attachment; filename="${naam}"`, `inline; filename="${naam}"`]) assert.equal(bestandsnaamUitKop(kop), naam, kop);
  assert.equal(bestandsnaamUitKop(`attachment; filename="mdk-${naam}"`), `mdk-${naam}`);
  // Zonder bruikbare kop een neutrale naam: het scherm kent de zaak niet en mag dus geen MDK verzinnen.
  for (const kop of [null, '', 'attachment']) assert.equal(bestandsnaamUitKop(kop), 'voortgangsrapport.pdf', String(kop));
});

test('het coachscherm verzint nergens zelf een bestandsnaam met MDK', async () => {
  const { readFile } = await import('node:fs/promises');
  const scherm = await readFile(new URL('../assets/features/coach/report.js', import.meta.url), 'utf8');
  assert.doesNotMatch(scherm, /mdk-voortgangsrapport/);
});
