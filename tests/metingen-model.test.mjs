// Een meting (22/12/2026, nummer 21): eerst enkel het gewicht, de rest achter een tik, en alles mag leeg blijven.
import test from 'node:test';
import assert from 'node:assert/strict';
import { controleerLog } from '../assets/services/log-regels.js';
import { VELDEN as PROGRESSIE } from '../assets/features/client/progressie-model.js';
import { gebruikTaal } from '../assets/ui/taal.js';
import { GEWICHT, TAILLE, VELDEN, WEEGSCHAAL, conceptTekst, heeftMeting, inVak, laatsteVan, leesConcept, metingMet, toonWaarde, vorigeKeer, waardeVan, weegschaalZin } from '../assets/features/client/metingen-model.js';

const DAG = '2026-12-22';
const naServer = data => controleerLog('body_metrics', data, { nieuw: true, log_date: DAG, vandaag: DAG });
const inEngels = async werk => { await gebruikTaal('en'); try { return await werk(); } finally { await gebruikTaal('nl'); } };

test('het scherm en de server hebben dezelfde grenzen, voor elk veld', () => {
  for (const veld of VELDEN) {
    const stap = veld.min < 1 && veld.min > 0 ? 0.1 : 1;
    for (const goed of [veld.min, veld.max]) {
      const uit = metingMet(null, { [veld.veld]: String(goed).replace('.', ',') }, DAG);
      assert.deepEqual(uit, { data: { [veld.veld]: goed, type: 'tanita', datum: DAG } }, `${veld.veld}: ${goed}`);
      assert.doesNotThrow(() => naServer(uit.data), `de server neemt ${veld.veld} ${goed} aan`);
    }
    for (const fout of [veld.min - stap, veld.max + stap]) {
      assert.deepEqual(metingMet(null, { [veld.veld]: String(fout) }, DAG), { fouten: { [veld.veld]: veld.fout } }, `${veld.veld}: ${fout}`);
      assert.throws(() => naServer({ [veld.veld]: fout }), { code: 'VALIDATION', veld: veld.veld }, `de server weigert ${veld.veld} ${fout}`);
    }
  }
});

test('een fout zegt wat je moet typen, met een voorbeeld dat zelf klopt', () => {
  assert.equal(GEWICHT.fout, 'Typ je gewicht in kg, bijvoorbeeld 81,3.');
  assert.equal(GEWICHT.voorbeeld, 'bv. 76,5');
  for (const veld of VELDEN) {
    assert.match(veld.voorbeeld, /^bv\. \d+(,\d+)?$/, `${veld.veld}: een voorbeeld is geen echt cijfer`);
    assert.match(veld.fout, /^Typ .*, bijvoorbeeld \d+(,\d+)?\.$/, veld.veld);
    for (const voorbeeld of [veld.voorbeeld.slice(4), veld.fout.match(/bijvoorbeeld (.*)\.$/)[1]]) assert.ok(metingMet(null, { [veld.veld]: voorbeeld }, DAG).data, `${veld.veld}: ${voorbeeld}`);
  }
  for (const tekst of ['abc', '81 kg', '8', '81,3,2', '-81', '813']) assert.deepEqual(metingMet(null, { weight: tekst }, DAG).fouten, { weight: GEWICHT.fout }, tekst);
  // Elk veld dat niet klopt krijgt zijn eigen melding.
  assert.deepEqual(Object.keys(metingMet(null, { weight: 'x', fat_pct: '99', muscle: '38,2' }, DAG).fouten), ['weight', 'fat_pct']);
});

test('je gewicht mag leeg blijven: enkel een taille, of enkel een vetpercentage, is ook een meting', () => {
  assert.deepEqual(metingMet(null, { waist_cm: '88,5' }, DAG).data, { waist_cm: 88.5, type: 'tanita', datum: DAG });
  assert.deepEqual(metingMet(null, { weight: '', fat_pct: '18,5' }, DAG).data, { fat_pct: 18.5, type: 'tanita', datum: DAG });
  for (const niets of [{}, { weight: '' }, { weight: '  ', waist_cm: '' }]) assert.deepEqual(metingMet(null, niets, DAG), { leeg: true });
  assert.doesNotThrow(() => naServer(metingMet(null, { waist_cm: '88,5' }, DAG).data));
});

test('opnieuw bewaren raakt enkel wat je typte: de rest van die dag blijft staan, ook wat deze pagina niet kent', () => {
  const bestaand = { type: 'tanita', datum: DAG, tanitaGewicht: '82,4', fat_pct: 19, huidplooien: { buik: 14 }, bron: 'virtuagym' };
  assert.deepEqual(metingMet(bestaand, { weight: '81,3' }, DAG).data, { type: 'tanita', datum: DAG, fat_pct: 19, huidplooien: { buik: 14 }, bron: 'virtuagym', weight: 81.3 }, 'geen tweede, oudere waarde onder een naam van vroeger');
  assert.deepEqual(metingMet(bestaand, { fat_pct: '' }, DAG).data, { type: 'tanita', datum: DAG, tanitaGewicht: '82,4', huidplooien: { buik: 14 }, bron: 'virtuagym' }, 'een leeg vak wist het veld');
  assert.deepEqual(metingMet({ weight: 82 }, { weight: '' }, DAG), { leeg: true });
  assert.equal(bestaand.tanitaGewicht, '82,4', 'de bestaande rij zelf verandert niet');
});

test('de namen van vroeger tellen mee, en geen enkele die Progressie kent ontbreekt', () => {
  assert.equal(waardeVan({ tanitaVet: '21,5' }, WEEGSCHAAL[0]), 21.5);
  assert.equal(waardeVan({ weight: 81, gewicht: '79' }, GEWICHT), 81);
  assert.equal(waardeVan({ gewicht: 'veel' }, GEWICHT), null);
  // Leest Progressie een waarde onder een naam, dan moet deze pagina die naam ook kennen: anders blijft bij het bewaren een
  // oudere waarde naast de nieuwe staan.
  for (const [soort, veld] of [['gewicht', GEWICHT], ['vet', WEEGSCHAAL[0]], ['spier', WEEGSCHAAL[1]]]) for (const naam of PROGRESSIE[soort].sleutels) assert.ok([veld.veld, ...veld.oud].includes(naam), `${soort}: ${naam}`);
  assert.equal(heeftMeting({ type: 'tanita', datum: DAG, huidplooien: {} }), false);
  assert.equal(heeftMeting({ visceral: 0 }), true);
});

test('de vorige keer: de laatste waarde voor deze dag, uit een meting of uit het Dagboek', () => {
  const rijen = [{ log_date: '2026-12-22', data: { weight: 81.3 } }, { log_date: '2026-12-20', data: { waist_cm: 88 } }, { log_date: '2026-12-15', data: { gewicht: '81,6' } }, { log_date: '2026-12-01', data: { weight: 83 } }];
  assert.deepEqual(vorigeKeer(rijen, GEWICHT, DAG), { datum: '2026-12-15', waarde: 81.6 });
  assert.deepEqual(vorigeKeer(rijen, TAILLE, DAG), { datum: '2026-12-20', waarde: 88 });
  assert.equal(vorigeKeer(rijen, GEWICHT, '2026-12-01'), null);
  assert.equal(vorigeKeer(null, GEWICHT, DAG), null);
  const meting = { datum: '2026-12-15', waarde: 81.6 }, dagboek = { datum: '2026-12-18', waarde: 81.9 };
  assert.equal(laatsteVan(meting, dagboek), dagboek); assert.equal(laatsteVan(dagboek, meting), dagboek);
  assert.equal(laatsteVan(meting, null), meting); assert.equal(laatsteVan(null, dagboek), dagboek); assert.equal(laatsteVan(null, null), null);
});

test('cijfers staan er zoals je ze zelf typt, met een komma in het Nederlands en een punt in het Engels', async () => {
  assert.equal(inVak(81.3), '81,3'); assert.equal(inVak(1750), '1750'); assert.equal(inVak(null), ''); assert.equal(inVak(0), '0');
  assert.equal(toonWaarde(88.5, TAILLE), '88,5 cm'); assert.equal(toonWaarde(1750, WEEGSCHAAL[4]), '1.750 kcal'); assert.equal(toonWaarde(18.5, WEEGSCHAAL[0]), '18,5 %'); assert.equal(toonWaarde(6, WEEGSCHAAL[3]), '6');
  assert.equal(weegschaalZin({ weight: 81, fat_pct: 18.5, muscle: 38.2, water_pct: 55 }), 'Vet 18,5 %, spiermassa 38,2 kg, water 55 %');
  assert.equal(weegschaalZin({ weight: 81 }), '');
  await inEngels(() => {
    assert.equal(inVak(81.3), '81.3');
    assert.equal(weegschaalZin({ fat_pct: 18.5, bmr: 1750 }), 'Fat 18.5%, energy use at rest 1,750 kcal');
    assert.deepEqual(metingMet(null, { weight: '8' }, DAG).fouten, { weight: 'Enter your weight in kg, for example 81.3.' });
    assert.equal(metingMet(null, { weight: '81.3' }, DAG).data.weight, 81.3);
  });
});

test('wat je typte en niet bewaarde blijft staan, tot er na het typen bewaard is', () => {
  const op = Date.parse('2026-12-22T08:00:00Z'), tekst = conceptTekst({ weight: '81,3', fat_pct: '' }, op);
  assert.deepEqual(leesConcept(tekst), { weight: '81,3', fat_pct: '' });
  assert.deepEqual(leesConcept(tekst, '2026-12-22T07:00:00Z'), { weight: '81,3', fat_pct: '' });
  assert.deepEqual(leesConcept(tekst, '2026-12-22T09:00:00Z'), {}, 'op een ander toestel bewaard: dat telt');
  // De vorm van voor 22/12/2026: alle vakken, ook de lege. Staat er al een meting, dan was die leidend.
  const oud = JSON.stringify({ gewicht: '81,3', vet: '', spier: ' 38 ', water: '', visceraal: '', bmr: '', metleeftijd: '', botmassa: '' });
  assert.deepEqual(leesConcept(oud), { weight: '81,3', muscle: '38' });
  assert.deepEqual(leesConcept(oud, '2026-12-22T07:00:00Z'), {});
  for (const stuk of ['', 'geen json', 'null', '[]', '"x"', '{"op":1,"getypt":{"iets":"1","weight":81}}']) assert.deepEqual(leesConcept(stuk), {}, stuk);
});
