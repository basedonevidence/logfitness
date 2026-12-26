// De kopie op het toestel (08/12/2026): het schema en de trainingsgeschiedenis blijven te zien zonder verbinding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AppError } from '../assets/services/core.js';
import { createSessionReader } from '../assets/services/session-core.js';
import { sleutelVoorLijst, lijstBinnenGrenzen, geheugenKopie, veiligeKopie, maakLeeslaag, maakSessieKopie, maakVerbindingsproef, sessieKopieVan, gebruikerInAanmelding, GEEN_KOPIE, SESSIEKOPIE_SLEUTEL, SESSIEKOPIE_MAX_MS } from '../assets/services/kopie.js';
import { isAppSleutel, blijftNaVerlopen } from '../assets/services/opslag-wissen.js';

const klant = (extra = {}) => ({ session: { access_token: 't' }, user: { id: 'klant-1', user_metadata: {} }, email: 'a@mdk.example.test', role: 'client', aal: 'aal1', profile: { id: 'klant-1', email: 'a@mdk.example.test', voornaam: 'Test', role: 'client', coach_id: 'coach-1' }, ...extra });
const opslag = (begin = {}) => { const rijen = new Map(Object.entries(begin)); return { getItem: k => rijen.has(k) ? rijen.get(k) : null, setItem: (k, v) => rijen.set(k, String(v)), removeItem: k => rijen.delete(k), rijen }; };
const AUTH = 'mdk-v2-test-auth';

test('leeslaag: met verbinding komt het antwoord van de server en wordt de kopie ververst', async () => {
  const kopie = geheugenKopie(); let gemeld = 0, keer = 0;
  const metKopie = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => false, nu: () => 5000, meld: () => { gemeld++; } });
  const lees = metKopie(async () => [{ id: ++keer }], () => 'programs');
  assert.deepEqual(await lees(), [{ id: 1 }]);
  assert.deepEqual(await lees(), [{ id: 2 }]);
  assert.deepEqual(await kopie.lees('klant-1|programs'), { op: 5000, data: [{ id: 2 }] });
  assert.equal(gemeld, 0, 'geen balk zolang de server antwoordt');
});

test('leeslaag: valt de verbinding weg, dan komt de kopie en hoort de balk van wanneer ze is', async () => {
  const kopie = geheugenKopie(); const gemeld = []; let stuk = false;
  const metKopie = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => true, nu: () => 7000, meld: op => gemeld.push(op) });
  const lees = metKopie(async () => { if (stuk) throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.', 'SERVICE_ERROR'); return ['schema']; }, () => 'programs');
  await lees(); stuk = true;
  assert.deepEqual(await lees(), ['schema']);
  assert.deepEqual(gemeld, [7000]);
});

test('leeslaag: een storing met verbinding blijft een fout, en een nee van de server ook zonder verbinding', async () => {
  const kopie = geheugenKopie(); await kopie.bewaar('klant-1|programs', { op: 1, data: ['oud'] });
  const online = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => false });
  await assert.rejects(() => online(async () => { throw new AppError('Stuk.', 'SERVICE_ERROR'); }, () => 'programs')(), { code: 'SERVICE_ERROR' });
  const offline = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => { throw new Error('de proef mag hier niet lopen'); } });
  for (const code of ['42501', 'VALIDATION', 'FORBIDDEN', 'AUTH_REQUIRED']) await assert.rejects(() => offline(async () => { throw new AppError('Nee.', code); }, () => 'programs')(), { code });
});

test('leeslaag: een aanmelding zonder verbinding leest alleen de kopie, en zegt het als er geen is', async () => {
  const kopie = geheugenKopie(); await kopie.bewaar('klant-1|workout_logs', { op: 9, data: [{ log_date: '2026-12-01' }, { log_date: '2026-12-09' }] });
  let geroepen = 0;
  const metKopie = maakLeeslaag({ opslag: kopie, getSession: async () => klant({ offline: true, session: null }), zonderVerbinding: async () => true });
  const historie = metKopie(async () => { geroepen++; return []; }, () => 'workout_logs', (rijen, [, opties]) => rijen.filter(rij => rij.log_date <= opties.to));
  assert.deepEqual(await historie('workout_logs', { to: '2026-12-08' }), [{ log_date: '2026-12-01' }]);
  assert.equal(geroepen, 0, 'zonder verbinding gaat er geen verzoek naar de server');
  await assert.rejects(() => metKopie(async () => [], () => 'programs')(), { code: 'OFFLINE', message: GEEN_KOPIE });
});

test('leeslaag: een coach, een andere klant en een oproep zonder sleutel krijgen nooit een kopie', async () => {
  const kopie = geheugenKopie(); let keer = 0;
  const alsCoach = maakLeeslaag({ opslag: kopie, getSession: async () => klant({ role: 'coach' }), zonderVerbinding: async () => true });
  await alsCoach(async () => ++keer, () => 'programs')();
  const alsKlant = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => true });
  await alsKlant(async () => ++keer, () => null)();
  assert.equal(await kopie.lees('klant-1|programs'), null);
  // De sleutel draagt het id van de gebruiker: de kopie van klant-1 is voor klant-2 onvindbaar.
  await kopie.bewaar('klant-1|programs', { op: 1, data: ['van klant-1'] });
  const ander = maakLeeslaag({ opslag: kopie, getSession: async () => klant({ user: { id: 'klant-2' }, offline: true }), zonderVerbinding: async () => true });
  await assert.rejects(() => ander(async () => [], () => 'programs')(), { code: 'OFFLINE' });
});

// Sinds 22/12/2026 (de kaart van het Dagboek): een kopie per dag en één van de laatste kaart.
test('leeslaag: een antwoord onder meer namen, en zonder verbinding telt de eerste kopie die past', async () => {
  const kopie = geheugenKopie(), gemeld = []; let weg = false;
  const metKopie = maakLeeslaag({ opslag: kopie, getSession: async () => klant(), zonderVerbinding: async () => weg, nu: () => 8000, meld: op => gemeld.push(op) });
  const lees = metKopie(async dag => { if (weg) throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.', 'SERVICE_ERROR'); return { dag }; },
    ([dag]) => [`kaart|${dag}`, null, 'kaart'], (data, [dag], naam) => naam === 'kaart' && data.dag === 'zondag' ? undefined : { ...data, gevraagd: dag, naam });
  await lees('maandag'); await lees('dinsdag'); weg = true;
  assert.deepEqual(await lees('maandag'), { dag: 'maandag', gevraagd: 'maandag', naam: 'kaart|maandag' });
  assert.deepEqual(await lees('vrijdag'), { dag: 'dinsdag', gevraagd: 'vrijdag', naam: 'kaart' });
  assert.deepEqual(gemeld, [8000, 8000], 'de balk hoort één keer per antwoord van wanneer het is');
  // Past geen enkele kopie, dan is het alsof er geen is.
  await kopie.bewaar('klant-1|kaart', { op: 1, data: { dag: 'zondag' } });
  await assert.rejects(() => lees('vrijdag'), { code: 'SERVICE_ERROR' });
  assert.equal(gemeld.length, 2);
});

test('opslag die niets mag bewaren: lezen geeft niets, bewaren en wissen gooien niet', async () => {
  const stuk = veiligeKopie({ lees: async () => { throw new Error('geblokkeerd'); }, bewaar: async () => { throw new Error('vol'); }, wisAlles: async () => { throw new Error('geblokkeerd'); } });
  assert.equal(await stuk.lees('x'), null);
  assert.equal(await stuk.bewaar('x', 1), false);
  await stuk.wisAlles();
});

test('sessiekopie: alleen van een klant, zonder token, en alleen bruikbaar zolang dezelfde aanmelding op het toestel staat', () => {
  assert.equal(sessieKopieVan(klant({ role: 'coach' }), 1), null);
  const bewaard = sessieKopieVan(klant(), 1000);
  assert.equal(JSON.stringify(bewaard).includes('access_token'), false, 'geen token in de kopie');
  assert.equal(gebruikerInAanmelding('{"user":{"id":"klant-1"}}'), 'klant-1');
  assert.equal(gebruikerInAanmelding('kapot'), null);
  let klok = 1000, gewisseld = 0;
  const winkel = opslag({ [AUTH]: '{"user":{"id":"klant-1"}}' });
  const sk = maakSessieKopie({ opslag: winkel, authSleutel: AUTH, nu: () => klok, bijWissel: () => { gewisseld++; } });
  assert.equal(sk.lees(), null, 'nog nooit bevestigd');
  sk.bewaar(klant());
  const terug = sk.lees();
  assert.equal(terug.offline, true); assert.equal(terug.user.id, 'klant-1'); assert.equal(terug.role, 'client'); assert.equal(terug.session, null);
  klok = 1000 + SESSIEKOPIE_MAX_MS + 1; assert.equal(sk.lees(), null, 'te oud');
  klok = 2000; winkel.removeItem(AUTH); assert.equal(sk.lees(), null, 'uitgelogd of door de server geweigerd');
  winkel.setItem(AUTH, '{"user":{"id":"klant-2"}}'); assert.equal(sk.lees(), null, 'een ander account');
  // Een ander account meldt zich aan: de kopie van het vorige gaat weg. Een coach laat geen sessiekopie achter.
  sk.bewaar(klant({ user: { id: 'klant-2' }, profile: { id: 'klant-2', role: 'client' } })); assert.equal(gewisseld, 1);
  sk.bewaar(klant({ user: { id: 'coach-1' }, role: 'coach' })); assert.equal(gewisseld, 2); assert.equal(winkel.getItem(SESSIEKOPIE_SLEUTEL), null);
});

test('de sessiekopie en elke nieuwe sleutel verdwijnen bij een verlopen sessie', () => {
  assert.equal(isAppSleutel(SESSIEKOPIE_SLEUTEL), true);
  assert.equal(blijftNaVerlopen(SESSIEKOPIE_SLEUTEL), false);
});

test('verbindingsproef: geen netwerk, een fout, een trage of een weigerende server tellen als geen verbinding', async () => {
  assert.equal(await maakVerbindingsproef({ haal: async () => ({ ok: true }), isOnline: () => false })(), true);
  assert.equal(await maakVerbindingsproef({ haal: async () => ({ ok: true }) })(), false);
  assert.equal(await maakVerbindingsproef({ haal: async () => { throw new TypeError('Load failed'); } })(), true);
  assert.equal(await maakVerbindingsproef({ haal: async () => ({ ok: false }) })(), true);
  assert.equal(await maakVerbindingsproef({ haal: () => new Promise(() => {}), wachtMs: 10 })(), true);
  // Wordt de pagina verlaten, dan breekt de browser alles af: dat is geen verbindingsverlies en er komt geen proef.
  assert.equal(await maakVerbindingsproef({ haal: async () => { throw new Error('geen proef bij het verlaten'); }, isOnline: () => false, vertrekt: () => true })(), false);
});

// --- De sessielezer met een terugval. ---
function client({ faalt = null, traag = false, sessieWeg = false } = {}) {
  return {
    auth: {
      getSession: async () => sessieWeg ? { data: { session: null }, error: { code: 'session_not_found' } } : traag ? new Promise(() => {}) : faalt ? { data: { session: null }, error: faalt } : { data: { session: { user: { id: 'klant-1' } } }, error: null },
      getUser: async () => ({ data: { user: { id: 'klant-1', email: 'a@mdk.example.test', user_metadata: {} } }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' }, error: null }) },
    },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'klant-1', email: 'a@mdk.example.test', voornaam: 'Test', role: 'client', coach_id: 'coach-1' }, error: null }) }) }) }),
  };
}
const terugval = { session: null, user: { id: 'klant-1' }, role: 'client', aal: 'aal1', offline: true };

test('sessielezer: met verbinding de echte sessie, en ze wordt bewaard voor later', async () => {
  const bewaard = [];
  const sessie = await createSessionReader(client(), { offline: { lees: () => terugval, bewaar: s => bewaard.push(s.user.id), zonderVerbinding: async () => true } })();
  assert.equal(sessie.offline, undefined); assert.deepEqual(bewaard, ['klant-1']);
});

test('sessielezer: zonder verbinding de bewaarde aanmelding, met verbinding blijft de fout een fout', async () => {
  const netfout = { name: 'AuthRetryableFetchError', status: 0 };
  assert.equal((await createSessionReader(client({ faalt: netfout }), { offline: { lees: () => terugval, bewaar() {}, zonderVerbinding: async () => true } })()).offline, true);
  await assert.rejects(() => createSessionReader(client({ faalt: netfout }), { offline: { lees: () => terugval, bewaar() {}, zonderVerbinding: async () => false } })(), AppError);
  await assert.rejects(() => createSessionReader(client({ faalt: netfout }), { offline: { lees: () => null, bewaar() {}, zonderVerbinding: async () => true } })(), AppError, 'zonder bewaarde aanmelding geen terugval');
  await assert.rejects(() => createSessionReader(client({ faalt: netfout }))(), AppError, 'zonder kopielaag gaat het zoals voorheen');
});

test('sessielezer: een verbinding die blijft hangen telt na de wachttijd als geen verbinding', async () => {
  const sessie = await createSessionReader(client({ traag: true }), { offline: { lees: () => terugval, bewaar() {}, wachtMs: 10, zonderVerbinding: async () => { throw new Error('geen proef nodig'); } } })();
  assert.equal(sessie.offline, true);
});

test('sessielezer: zegt de server dat de sessie weg is, dan is er geen terugval', async () => {
  let gevraagd = 0;
  const sessie = await createSessionReader(client({ sessieWeg: true }), { offline: { lees: () => terugval, bewaar() {}, zonderVerbinding: async () => { gevraagd++; return true; } } })();
  assert.equal(sessie, null); assert.equal(gevraagd, 0);
});

test('de datalaag: schema, eigen oefeningen en de volledige trainingsgeschiedenis krijgen een kopie, uitloggen wist ze', () => {
  const index = readFileSync(new URL('../assets/services/index.js', import.meta.url), 'utf8');
  for (const naam of ['listPrograms', 'listCustomExercises', 'listAllRecords']) assert.match(index, new RegExp(`export const ${naam} = metVertaling\\(metKopie\\(services\\.${naam},`));
  assert.match(index, /eigen\(opties\.userId, sessie\) \? sleutelVoorLijst\(naam, opties, vandaag\(\)\) : null/);
  for (const naam of ['getClientOverview', 'getKompasAccess']) assert.match(index, new RegExp(`export const ${naam} = metVertaling\\(metKopie\\(services\\.${naam}, \\(\\[userId\\], sessie\\) => eigen\\(userId, sessie\\) \\?`));
  assert.match(index, /export const signOut = metVertaling\(async \(\.\.\.args\) => \{ await Promise\.race\(\[kopieOpslag\.wisAlles\(\),/);
});

// 09/12/2026: het beginscherm en Progressie zonder verbinding.
test('welke lijst een kopie krijgt: de hele lijst onder de naam van de tabel, een venster tot vandaag onder zijn lengte', () => {
  const vandaag = '2026-12-09';
  assert.equal(sleutelVoorLijst('workout_logs', { userId: 'k', to: vandaag }, vandaag), 'workout_logs');
  assert.equal(sleutelVoorLijst('feedback', { userId: 'k' }, vandaag), 'feedback');
  assert.equal(sleutelVoorLijst('daily_logs', { from: '2026-09-11', to: vandaag }, vandaag), 'daily_logs|89d');
  assert.equal(sleutelVoorLijst('body_metrics', { from: '2026-09-11' }, vandaag), 'body_metrics|89d');
  // Dezelfde vraag een dag later krijgt dezelfde sleutel; een korter venster een andere, zodat het de lange kopie niet overschrijft.
  assert.equal(sleutelVoorLijst('daily_logs', { from: '2026-09-12', to: '2026-12-10' }, '2026-12-10'), 'daily_logs|89d');
  assert.equal(sleutelVoorLijst('daily_logs', { from: '2026-11-10', to: vandaag }, vandaag), 'daily_logs|29d');
  // Geen kopie: een venster in het verleden, een deel van een lijst, een andere tabel, een onleesbare datum.
  assert.equal(sleutelVoorLijst('daily_logs', { from: '2026-09-01', to: '2026-09-30' }, vandaag), null);
  assert.equal(sleutelVoorLijst('daily_logs', { from: '2026-12-10' }, vandaag), null);
  assert.equal(sleutelVoorLijst('daily_logs', { from: 'gisteren' }, vandaag), null);
  assert.equal(sleutelVoorLijst('workout_logs', { limit: 40 }, vandaag), null);
  assert.equal(sleutelVoorLijst('workout_logs', { offset: 0 }, vandaag), null);
  assert.equal(sleutelVoorLijst('nutrition_logs', {}, vandaag), null);
  assert.equal(sleutelVoorLijst('programs', {}, vandaag), null);
});

test('de grenzen van de vraag gelden ook op de kopie: een kopie van gisteren toont geen dag buiten het venster', () => {
  const rijen = [{ log_date: '2026-09-11' }, { log_date: '2026-10-01' }, { log_date: '2026-12-09' }, { log_date: '2026-12-10' }];
  assert.deepEqual(lijstBinnenGrenzen(rijen, { from: '2026-09-12', to: '2026-12-09' }).map(r => r.log_date), ['2026-10-01', '2026-12-09']);
  assert.deepEqual(lijstBinnenGrenzen(rijen, { to: '2026-10-01T23:00:00' }).map(r => r.log_date), ['2026-09-11', '2026-10-01']);
  assert.equal(lijstBinnenGrenzen(rijen, {}), rijen);
  // Feedback heeft geen dag en wordt nooit met grenzen gevraagd.
  assert.deepEqual(lijstBinnenGrenzen([{ id: 1 }], {}), [{ id: 1 }]);
});

test('het venster van Progressie: met verbinding bewaard, een dag later zonder verbinding uit de kopie en binnen het nieuwe venster', async () => {
  const kopie = geheugenKopie(); let dag = '2026-12-09', weg = false;
  const sessie = () => klant(weg ? { offline: true, session: null } : {});
  const metKopie = maakLeeslaag({ opslag: kopie, getSession: async () => sessie(), zonderVerbinding: async () => weg });
  const lijst = metKopie(async () => [{ log_date: '2026-09-11', data: { gewicht: 80 } }, { log_date: '2026-12-09', data: { gewicht: 78 } }],
    ([naam, opties]) => sleutelVoorLijst(naam, opties, dag), (rijen, [, opties]) => lijstBinnenGrenzen(rijen, opties));
  assert.equal((await lijst('body_metrics', { from: '2026-09-11', to: '2026-12-09' })).length, 2);
  await new Promise(klaar => setTimeout(klaar, 0));
  weg = true; dag = '2026-12-10';
  assert.deepEqual((await lijst('body_metrics', { from: '2026-09-12', to: '2026-12-10' })).map(r => r.log_date), ['2026-12-09']);
  // Een ander venster heeft geen kopie: dan zegt de app dat, in plaats van een halve lijst te tonen.
  await assert.rejects(() => lijst('body_metrics', { from: '2026-11-11', to: '2026-12-10' }), { code: 'OFFLINE' });
});
