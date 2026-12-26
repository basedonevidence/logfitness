// Metingen zonder verbinding (10/12/2026): een meting wacht in de wachtrij en staat al in de lijst.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOutbox } from '../assets/services/outbox.js';
import { wachtSleutelVoorMeting, wachtendeMetingen, metWachtende } from '../assets/features/client/metingen-offline-model.js';
import { verstuurWachtende, wachtenden } from '../assets/features/client/wachtrij.js';

const opslag = () => Object.create({ getItem(k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
const wacht = (dag, gewicht, extra = {}) => ({ key: `mdk2-pending-k-metingen-${dag}`, table: 'body_metrics', row: { user_id: 'k', log_date: dag, request_id: 'r', data: { type: 'tanita', datum: dag, weight: gewicht } }, ...extra });

test('een wachtende meting vervangt de rij van dezelfde dag en staat op haar plaats in de lijst', () => {
  const server = [{ log_date: '2026-12-09', data: { weight: 82 } }, { log_date: '2026-12-01', data: { weight: 83 } }];
  const lijst = metWachtende(server, [wacht('2026-12-10', 81.4), wacht('2026-12-01', 83.5)]);
  assert.deepEqual(lijst.map(r => [r.log_date, r.data.weight, r.wacht === true]), [['2026-12-10', 81.4, true], ['2026-12-09', 82, false], ['2026-12-01', 83.5, true]]);
  assert.deepEqual(metWachtende(server, []), server);
  assert.deepEqual(metWachtende(null, null), []);
});

test('wat niet meetelt: al bevestigd, onleesbaar, een andere tabel, een rij zonder dag', () => {
  const lijst = [wacht('2026-12-10', 81, { saved: { id: 1 } }), { key: 'x', invalid: true }, { ...wacht('2026-12-10', 81), table: 'nutrition_logs' }, { key: 'y', table: 'body_metrics', row: { data: {} } }, null];
  assert.deepEqual(wachtendeMetingen(lijst), []);
  assert.equal(wachtSleutelVoorMeting('2026-12-10'), 'metingen-2026-12-10');
});

test('de wachtrij neemt een meting aan, bewaart ze bij een mislukte poging en verstuurt ze later één keer', async () => {
  let stuk = true; const verstuurd = [];
  const queue = createOutbox({ storage: opslag(), randomUUID: () => '11111111-1111-4111-8111-111111111111', saveRecord: async (tabel, rij) => { if (stuk) throw new Error('geen verbinding'); verstuurd.push([tabel, rij.log_date, rij.data.weight]); return { id: 5, ...rij }; } });
  const rij = { user_id: 'k', log_date: '2026-12-10', data: { type: 'tanita', datum: '2026-12-10', weight: 81.4 } };
  await assert.rejects(() => queue.submit('body_metrics', rij, wachtSleutelVoorMeting('2026-12-10')));
  assert.equal(wachtenden(queue, 'k', { tabel: 'body_metrics' }).length, 1);
  assert.deepEqual(metWachtende([], queue.pending('k')).map(r => r.data.weight), [81.4]);
  stuk = false;
  const { klaar, open } = await verstuurWachtende(queue, 'k', { tabel: 'body_metrics' });
  assert.equal(klaar.length, 1); assert.equal(open.length, 0);
  assert.deepEqual(verstuurd, [['body_metrics', '2026-12-10', 81.4]]);
  // Na het versturen is de plaats van die dag weer vrij: een verbetering van dezelfde dag kan er meteen in.
  assert.deepEqual(queue.pending('k'), []);
});

test('een andere tabel dan voeding, training of metingen komt de wachtrij niet in', async () => {
  const queue = createOutbox({ storage: opslag(), saveRecord: async () => ({ id: 1 }) });
  await assert.rejects(() => queue.submit('daily_logs', { user_id: 'k', log_date: '2026-12-10', data: {} }, 'x'), { code: 'VALIDATION' });
});

test('de metingenpagina: lijst via de datalaag met kopie, bewaren via de wachtrij, opnieuw versturen bij openen en bij verbinding', () => {
  const pagina = readFileSync(new URL('../assets/features/client/pagina-metingen.js', import.meta.url), 'utf8');
  assert.match(pagina, /await listAllRecords\('body_metrics', \{ userId: sessie\.user\.id \}\)/);
  assert.doesNotMatch(pagina, /supabase\.from\('body_metrics'\)/);
  assert.match(pagina, /outbox\.submit\('body_metrics', rij, sleutel\)/);
  assert.match(pagina, /addEventListener\('online', \(\) => \{ if \(wachtend\(\)\.length\) werkWachtrijBij\(\); \}\);/);
  // Sinds 22/12/2026 geen apart blok met een knop meer: de regel onder "Bewaren" zegt dat de meting op het toestel staat en
  // vanzelf vertrekt. Een storing bij de server proberen we zelf opnieuw.
  assert.match(readFileSync(new URL('../app/metingen.html', import.meta.url), 'utf8'), /<p class="dk-stand" id="melding" role="status"><\/p>/);
  assert.match(pagina, /toestel:\(\)=>t\('Bewaard op je toestel\. Vertrekt vanzelf als je weer verbinding hebt\.'\)/);
  assert.match(pagina, /if\(!weg\)\{clearTimeout\(opnieuwTimer\);opnieuwTimer=setTimeout\(werkWachtrijBij,OPNIEUW_MS\);\}/);
});
