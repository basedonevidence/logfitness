// Voeding zonder verbinding (09/12/2026): wachtende maaltijden in de dag en de laatste dagen op het toestel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wachtRijen, isWachtRij, wachtSleutelVan, dagenVan, perDag, standBijwerken } from '../assets/features/client/voeding-offline-model.js';

const wacht = (key, dag, extra = {}) => ({ key, table: 'nutrition_logs', createdAt: '2026-12-09T10:00:00Z', row: { user_id: 'k', log_date: dag, request_id: `r-${key}`, data: { maaltijd: 'lunch', items: [{ name: 'Rijst', kcal: 200 }] } }, ...extra });

test('een maaltijd die wacht, staat in haar dag als een rij met een eigen merk', () => {
  const rijen = wachtRijen([wacht('a', '2026-12-09'), wacht('b', '2026-12-08')], '2026-12-09');
  assert.equal(rijen.length, 1);
  assert.deepEqual(rijen[0], { id: 'wacht:a', log_date: '2026-12-09', request_id: 'r-a', data: { maaltijd: 'lunch', items: [{ name: 'Rijst', kcal: 200 }] }, wacht: true });
  assert.equal(isWachtRij(rijen[0].id), true); assert.equal(wachtSleutelVan(rijen[0].id), 'a');
  assert.equal(isWachtRij(42), false); assert.equal(isWachtRij('42'), false); assert.equal(wachtSleutelVan(42), null);
});

test('wat niet meetelt: al bevestigd, onleesbaar, een training, of een registratie die de server al heeft', () => {
  const lijst = [wacht('a', '2026-12-09', { saved: { id: 7 } }), { key: 'stuk', invalid: true }, { ...wacht('w', '2026-12-09'), table: 'workout_logs' }, wacht('d', '2026-12-09'), null];
  assert.deepEqual(wachtRijen(lijst, '2026-12-09').map(r => r.id), ['wacht:d']);
  assert.deepEqual(wachtRijen(lijst, '2026-12-09', [{ id: 9, request_id: 'r-d' }]), []);
  assert.deepEqual(wachtRijen(null, '2026-12-09'), []);
});

test('wachtende maaltijden staan in de volgorde waarin ze gelogd zijn', () => {
  const lijst = [wacht('laat', '2026-12-09', { createdAt: '2026-12-09T12:00:00Z' }), wacht('vroeg', '2026-12-09', { createdAt: '2026-12-09T08:00:00Z' })];
  assert.deepEqual(wachtRijen(lijst, '2026-12-09').map(r => r.id), ['wacht:vroeg', 'wacht:laat']);
});

test('de dagen van een venster, over een maandgrens, en niets bij een onleesbare of omgekeerde vraag', () => {
  assert.deepEqual(dagenVan('2026-11-29', '2026-12-02'), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  assert.deepEqual(dagenVan('2026-12-09', '2026-12-09'), ['2026-12-09']);
  assert.deepEqual(dagenVan('2026-12-10', '2026-12-09'), []);
  assert.deepEqual(dagenVan('gisteren', '2026-12-09'), []);
  assert.deepEqual(dagenVan('2026-01-01', '2026-12-09'), []);
});

test('een venster van de server per dag: oudste eerst, een dag zonder rijen is een lege lijst, andere dagen vallen weg', () => {
  const rijen = [{ id: 5, log_date: '2026-12-09' }, { id: 4, log_date: '2026-12-09' }, { id: 3, log_date: '2026-12-07' }, { id: 1, log_date: '2026-11-01' }];
  const uit = perDag(rijen, ['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(Object.keys(uit), ['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(uit['2026-12-09'].map(r => r.id), [4, 5]);
  assert.deepEqual(uit['2026-12-08'], []);
  assert.deepEqual(uit['2026-12-07'].map(r => r.id), [3]);
});

test('van wanneer de kopie van een dag is: nieuwe dagen krijgen het tijdstip, oude dagen vallen eruit', () => {
  assert.deepEqual(standBijwerken({ '2026-11-30': 1, '2026-12-08': 2, rommel: 3, '2026-12-09': 'x' }, ['2026-12-09'], 50, '2026-12-03'), { '2026-12-08': 2, '2026-12-09': 50 });
  assert.deepEqual(standBijwerken(null, ['2026-12-09'], 50, '2026-12-03'), { '2026-12-09': 50 });
});

test('de datalaag: doelen, eigen voedingsmiddelen en Mijn maaltijden krijgen een kopie', () => {
  const index = readFileSync(new URL('../assets/services/index.js', import.meta.url), 'utf8');
  assert.match(index, /export const getTargets = metVertaling\(metKopie\(services\.getTargets, \(\[userId\], sessie\) => eigen\(userId, sessie\) \? 'targets' : null\)\)/);
  assert.match(index, /export const listCustomFoods = metVertaling\(metKopie\(services\.listCustomFoods, \(\) => 'custom-foods'\)\)/);
  const meals = readFileSync(new URL('../assets/services/meals.js', import.meta.url), 'utf8');
  assert.match(meals, /export const listPersonalMeals=metVertaling\(metKopie\(async function listPersonalMeals\(\)/);
  assert.match(meals, /\(\)=>'personal-meals'\)\)/);
});
