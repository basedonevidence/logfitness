// Het rapportscherm van de coach, duidelijker (28/12/2026, op vraag van Max). Wat hier bewaakt wordt:
// een verschil hangt niet af van één logdag, een oefening is die van de periode, ook zonder gewicht,
// en het scherm draagt geen uitlegzinnen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { beschikbareGrafieken, oefeningenInPeriode, kernResultaten } from '../assets/features/coach/report-model.js';
import { buildClientProgress } from '../assets/features/coach/client-progress-model.js';
import { bouwRapportVoorKlant } from '../lib/server/report-model-server.mjs';
import { samenvattingsRegel } from '../lib/server/report-charts.mjs';

const periode = { van: '2026-11-02', tot: '2026-12-27', dagen: 56 };
const dag = n => { const d = new Date('2026-11-02T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let nummer = 0;
const rij = (log_date, data) => ({ id: ++nummer, log_date, data, updated_at: `${log_date}T20:00:00Z` });

/** Een testklant die acht weken elke dag 2.000 kcal en 8.000 stappen logt, met één uitschieter op de
 *  eerste dag en één slechte logdag op de laatste. */
function bronnen() {
  const daily = [], nutrition = [], workouts = [];
  for (let i = 0; i < 56; i++) {
    daily.push(rij(dag(i), { stappen: i === 0 ? 14000 : i === 55 ? 5000 : 8000 }));
    nutrition.push(rij(dag(i), { items: [{ kcal: i === 0 ? 1998 : i === 55 ? 678 : 2000, eiwit: 150 }] }));
  }
  // Zes trainingen met een squat zonder gewicht, drie met een halter, en een Back Squat van voor de periode.
  [0, 7, 14, 21, 28, 35].forEach((i, n) => workouts.push(rij(dag(i), { sets: [
    { exercise_id: 'bw', exercise_name: 'Bodyweight Squat', set_num: 1, reps: 12 + n },
    { exercise_id: 'bw', exercise_name: 'Bodyweight Squat', set_num: 2, reps: 10 + n, weight_kg: 0 },
    ...(n < 3 ? [{ exercise_id: 'rij', exercise_name: 'Dumbbell Row', set_num: 1, reps: 8, weight_kg: 20 + n * 2 }] : []),
  ] })));
  workouts.push(rij('2026-09-10', { sets: [{ exercise_id: 'back', exercise_name: 'Back Squat', set_num: 1, reps: 5, weight_kg: 80 }] }));
  return { daily, weekly: [], metrics: [], workouts, nutrition };
}
const voortgang = () => buildClientProgress(bronnen(), {}, '2026-12-28');
const kaart = opties => Object.fromEntries(beschikbareGrafieken(voortgang(), periode, opties).map(g => [g.key, g]));

test('één slechte logdag bepaalt het verschil niet: de eerste week staat tegenover de laatste', () => {
  const { kcal, steps } = kaart();
  assert.equal(kcal.vergelijking.perWeek, true);
  // Eerste week: zes dagen 2.000 en één van 1.998. Laatste week: zes dagen 2.000 en één van 678.
  assert.equal(kcal.vergelijking.start.waarde, 2000);
  assert.equal(kcal.vergelijking.eind.waarde, 1811);
  assert.equal(kcal.vergelijking.verschil, -189);
  // Voordien: 678 - 1998 = -1320, het verschil tussen twee losse dagen.
  assert.notEqual(kcal.vergelijking.verschil, -1320);
  assert.equal(steps.vergelijking.start.waarde, 8857);
  assert.equal(steps.vergelijking.eind.waarde, 7571);
  assert.equal(steps.vergelijking.richting, 'omlaag');
});

test('een week met één gelogde dag telt niet als begin of einde zolang er vollere weken zijn', () => {
  const b = bronnen();
  // De laatste week: enkel de slechte dag blijft over.
  b.nutrition = b.nutrition.filter(r => r.log_date < dag(49) || r.log_date === dag(55));
  const lijst = beschikbareGrafieken(buildClientProgress(b, {}, '2026-12-28'), periode);
  const kcal = lijst.find(g => g.key === 'kcal');
  assert.equal(kcal.vergelijking.eind.week, 'W7');
  assert.equal(kcal.vergelijking.eind.waarde, 2000);
});

test('in de PDF klopt het woord weekgemiddelden met de cijfers, en het kerncijfer zegt dat het een weekgemiddelde is', () => {
  const lijst = beschikbareGrafieken(voortgang(), periode);
  const kcal = lijst.find(g => g.key === 'kcal');
  assert.equal(samenvattingsRegel({ ...kcal, punten: kcal.perWeek }), '2000 naar 1811 kcal / weekgemiddelden');
  const kern = kernResultaten(lijst, ['kcal', 'steps', 'strength']);
  assert.deepEqual(kern[0], { key: 'kcal', getal: '-189 kcal', bijschrift: 'GELOGDE CALORIEËN · WEEKGEMIDDELDE' });
  assert.match(kern[1].bijschrift, /^-14,5% · STAPPEN · WEEKGEMIDDELDE$/);
  // Losse trainingen zijn geen weekgemiddelde.
  assert.deepEqual(kern[2], { key: 'strength', getal: '+5', bijschrift: '+41,7% · HERHALINGEN BODYWEIGHT SQUAT' });
});

test('de keuze van de oefening: enkel wat de klant in de periode deed, de meest gelogde eerst', () => {
  const lijst = oefeningenInPeriode(voortgang(), periode);
  assert.deepEqual(lijst.map(o => [o.name, o.sessies]), [['Bodyweight Squat', 6], ['Dumbbell Row', 3]]);
  // Back Squat is ooit gelogd, maar niet in deze periode: hij staat er niet bij.
  assert.ok(voortgang().exercises.some(o => o.name === 'Back Squat'));
  const { strength, e1rm } = kaart();
  assert.equal(strength.oefening.name, 'Bodyweight Squat');
  assert.deepEqual(strength.oefeningen.map(o => o.id), ['bw', 'rij']);
  assert.equal(e1rm.oefeningen.length, 2);
  // Een keuze van buiten de periode valt terug op de meest gelogde oefening.
  assert.equal(kaart({ oefeningId: 'back' }).strength.oefening.id, 'bw');
  assert.equal(kaart({ oefeningId: 'rij' }).strength.oefening.id, 'rij');
});

test('een oefening zonder gewicht toont de meeste herhalingen in één set, een oefening met gewicht de top-set', () => {
  const zonder = kaart().strength;
  assert.equal(zonder.beschikbaar, true);
  assert.equal(zonder.eenheid, 'herhalingen');
  assert.equal(zonder.detail, 'BODYWEIGHT SQUAT / MEESTE HERHALINGEN IN ÉÉN SET');
  assert.deepEqual(zonder.punten.map(p => p.value), [12, 13, 14, 15, 16, 17]);
  assert.equal(zonder.vergelijking.verschil, 5);
  // Zonder gewicht valt er geen maximum te schatten: die grafiek wordt niet aangeboden.
  assert.equal(kaart().e1rm.beschikbaar, false);
  const met = kaart({ oefeningId: 'rij' }).strength;
  assert.equal(met.eenheid, 'kg');
  assert.deepEqual(met.punten.map(p => p.value), [20, 22, 24]);
  assert.match(met.detail, /DUMBBELL ROW \/ TOP-SET \/ KG \/ 8 HERH\./);
});

test('de server bouwt hetzelfde rapport: herhalingen voor de oefening zonder gewicht', () => {
  const keuze = { periode, template: 'highlights', selectie: ['strength', 'kcal'], oefeningId: null, toelichtingen: {}, boodschap: '', focus: '', mailBericht: '' };
  const rapport = bouwRapportVoorKlant({ keuze, bronnen: bronnen(), fouten: {}, vandaag: '2026-12-28', klant: { voornaam: 'Testklant', email: 'testklant@mdk.example.test' }, coach: { voornaam: 'Testcoach' } });
  assert.equal(rapport.grafieken[0].label, 'Bodyweight Squat');
  assert.equal(rapport.grafieken[0].eenheid, 'herhalingen');
  assert.equal(rapport.grafieken[1].vergelijking.start.waarde, 2000);
  // Een Back Squat van voor de periode kan niet gekozen worden: het rapport toont de oefening van de periode.
  const metOud = bouwRapportVoorKlant({ keuze: { ...keuze, oefeningId: 'back' }, bronnen: bronnen(), fouten: {}, vandaag: '2026-12-28', klant: { voornaam: 'Testklant' }, coach: {} });
  assert.equal(metOud.grafieken[0].label, 'Bodyweight Squat');
});

test('het rapportscherm draagt geen uitlegzinnen, geen voorbeeldteksten en geen onderstreepte linkjes', async () => {
  const script = await readFile(new URL('../assets/features/coach/report.js', import.meta.url), 'utf8');
  const pagina = await readFile(new URL('../coach/rapport.html', import.meta.url), 'utf8');
  for (const zin of [
    'Beide datums tellen mee', 'Alleen echte registraties', 'Vink aan, sleep', 'Dit is het bestand zelf',
    'Een aanvaard rapport betekent', 'Geen doel of fase vastgelegd', 'metingen in deze periode', 'Rapport voor',
    'Nog geen voorvertoning', 'Laatste 28 dagen',
  ]) assert.ok(!script.includes(zin), `"${zin}" staat nog op het scherm`);
  assert.ok(!pagina.includes('Rapport samenstellen'));
  assert.ok(!/placeholder=/.test(script), 'geen voorbeeldtekst in een invulvak');
  assert.ok(!/class="action-link/.test(script), 'elke actie is een knop');
  // Een tegel zegt wat er vergeleken wordt en telt één keer.
  assert.match(script, /eerste week → laatste week/);
  assert.equal(script.match(/telwoord\(g, aantalPunten\(g\)\)/g).length, 1);
  // De keuzes voor de periode zijn knoppen.
  assert.match(script, /\[4, 8, 12\]\.map/);
});
