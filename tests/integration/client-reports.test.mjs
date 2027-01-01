import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { localSettings } from '../../scripts/local-db.mjs';
import { createReportHandler } from '../../lib/server/report-handler.mjs';

const settings = localSettings();
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(settings.url, settings.serverKey, options);
const check = r => { if (r.error) throw Error(r.error.message); return r.data; };

const MAIL_ENV = {
  MDK_SMTP_HOST: 'smtp.example.test', MDK_SMTP_PORT: '465', MDK_SMTP_USER: 'test@mdk.example.test',
  MDK_SMTP_PASS: 'geheim', MDK_MAIL_FROM: 'MDK <test@mdk.example.test>',
};

// De server rekent het rapport zelf uit de logs; de browser stuurt alleen keuzes. Deze
// registraties zijn dus de echte bron van de cijfers in de PDF.
const WEGINGEN = [
  ['2026-08-24', 82.4], ['2026-08-27', 82.1], ['2026-08-31', 81.8], ['2026-09-03', 81.6],
  ['2026-09-07', 81.4], ['2026-09-10', 81.2], ['2026-09-14', 81.0], ['2026-09-17', 80.8],
];
async function logsVoor(klantId) {
  check(await admin.from('daily_logs').insert(WEGINGEN.map(([datum, gewicht]) => ({
    user_id: klantId, log_date: datum,
    data: { type: 'daglog', datum, gewicht: String(gewicht), slaap: '7.5', stappen: '8500', energie: '8' },
  }))));
}
const verzoek = (klantId, extra = {}) => ({
  client: klantId, template: 'highlights',
  periode: { van: '2026-08-21', tot: '2026-09-17' },
  selectie: ['weight'], boodschap: 'Je blijft opdagen.', focus: 'Ritme vasthouden.', ...extra,
});

test('een coach maakt, keurt goed en verstuurt een rapport, precies één keer', { timeout: 120000 }, async () => {
  const users = []; let server; const verzonden = [];
  try {
    async function account(naam, rol = 'client', coachId = null) {
      const email = `rapport-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`;
      const user = check(await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { synthetic: true, voornaam: naam } })).user;
      users.push(user);
      const velden = { voornaam: naam, ...(rol !== 'client' ? { role: rol } : {}), ...(coachId ? { coach_id: coachId } : {}) };
      check(await admin.from('profiles').update(velden).eq('id', user.id));
      const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email }));
      const db = createClient(settings.url, settings.publicKey, options);
      const sessie = check(await db.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })).session;
      return { user, email, token: sessie.access_token };
    }
    const coach = await account('Maxime', 'coach');
    const andereCoach = await account('Andere', 'coach');
    const klant = await account('Sam', 'client', coach.user.id);
    await logsVoor(klant.user.id);
    const vreemdeKlant = await account('Vreemde', 'client', andereCoach.user.id);

    const handler = createReportHandler({
      serverClient: admin,
      userClientForToken: token => createClient(settings.url, settings.publicKey, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } }),
      env: MAIL_ENV,
      // Een verzender die niets verstuurt maar wel vastlegt wat hij zou versturen.
      verzender: async payload => { verzonden.push(payload); return { messageId: `<test-${verzonden.length}@mdk.example.test>`, aanvaard: [payload.ontvanger] }; },
    });
    server = http.createServer(handler);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const basis = `http://127.0.0.1:${server.address().port}/api/v2/coach/report`;
    const roep = async (actie, { methode = 'POST', body = null, token = coach.token, query = '' } = {}) => {
      const antwoord = await fetch(`${basis}/${actie}${query}`, {
        method: methode,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const type = antwoord.headers.get('content-type') || '';
      return { status: antwoord.status, body: type.includes('json') ? await antwoord.json() : await antwoord.arrayBuffer(), type };
    };

    // Alleen een ingelogde coach komt erbij.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id), token: null })).status, 401);
    assert.equal((await roep('preview', { body: verzoek(klant.user.id), token: klant.token })).status, 403);
    // Een coach kan geen rapport maken voor de klant van iemand anders.
    const gestolen = await roep('preview', { body: verzoek(vreemdeKlant.user.id) });
    assert.equal(gestolen.status, 403);
    assert.equal(gestolen.body.error.code, 'FORBIDDEN');

    // Validatie van het verzoek.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { template: 'onzin' }) })).body.error.code, 'TEMPLATE_INVALID');
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { periode: { van: '2026-09-17', tot: '2026-08-21' } }) })).body.error.code, 'PERIOD_INVALID');
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { selectie: [] }) })).body.error.code, 'CHARTS_MISSING');
    // Een sjabloon van drie draagt geen vijf grafieken.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { selectie: ['weight', 'sleep', 'steps', 'energy', 'kcal'] }) })).body.error.code, 'CHARTS_OVER_TEMPLATE');
    // Een grafiek zonder enkele meting hoort niet in een rapport. Vetpercentage is nergens
    // gelogd voor deze klant, dus die kan niet gekozen worden.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { selectie: ['fatPct'] }) })).body.error.code, 'CHART_EMPTY');
    // Een grafiek die niet bestaat evenmin.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { selectie: ['verzonnen'] }) })).body.error.code, 'CHART_UNKNOWN');
    // Dezelfde grafiek twee keer is geen rapport van twee grafieken.
    assert.equal((await roep('preview', { body: verzoek(klant.user.id, { selectie: ['weight', 'weight'] }) })).body.error.code, 'CHART_DUPLICATE');

    // De cijfers komen uit de logs, niet uit het verzoek: meegestuurde getallen worden genegeerd.
    const gelogen = await roep('preview', { body: verzoek(klant.user.id, {
      grafieken: [{ key: 'weight', punten: [{ date: '2026-08-24', waarde: 999 }] }],
      kern: [{ getal: '-40 KG', bijschrift: 'VERZONNEN' }],
    }) });
    assert.equal(gelogen.status, 200, JSON.stringify(gelogen.body));
    const gelogenRij = check(await admin.from('client_reports').select('spec').eq('id', gelogen.body.data.id).single());
    const gewicht = gelogenRij.spec.grafieken.find(g => g.key === 'weight');
    assert.ok(gewicht.punten.every(p => p.waarde === null || p.waarde < 100), 'de verzonnen 999 staat nergens in het rapport');
    assert.ok(!JSON.stringify(gelogenRij.spec.kern).includes('VERZONNEN'), 'de verzonnen kernbalk is genegeerd');

    // De voorvertoning maakt een echte PDF en bewaart die.
    const voorvertoning = await roep('preview', { body: verzoek(klant.user.id) });
    assert.equal(voorvertoning.status, 200, JSON.stringify(voorvertoning.body));
    const rapportId = voorvertoning.body.data.id;
    assert.equal(voorvertoning.body.data.paginas, 1);
    assert.match(voorvertoning.body.data.bestandsnaam, /^mdk-voortgangsrapport-sam-2026-08-21-tot-2026-09-17\.pdf$/);
    assert.match(voorvertoning.body.data.sha256, /^[0-9a-f]{64}$/);
    assert.equal(voorvertoning.body.data.mail.klaar, true);

    // Het concept is te hervatten: de volledige specificatie komt terug, alleen voor de eigen coach.
    const concept = await roep('draft', { methode: 'GET', query: `?client=${klant.user.id}` });
    assert.equal(concept.status, 200);
    assert.equal(concept.body.data.concept.id, rapportId);
    assert.equal(concept.body.data.concept.template, 'highlights');
    assert.ok(Array.isArray(concept.body.data.concept.spec.grafieken));
    assert.equal((await roep('draft', { methode: 'GET', query: `?client=${klant.user.id}`, token: andereCoach.token })).status, 403);

    // De bewaarde PDF komt terug en is exact die uit de voorvertoning.
    const pdf = await roep('pdf', { methode: 'GET', query: `?report=${rapportId}` });
    assert.equal(pdf.status, 200);
    assert.ok(pdf.type.includes('application/pdf'));
    const bytes = Buffer.from(pdf.body);
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), voorvertoning.body.data.sha256);

    // Een andere coach kan die PDF niet opvragen.
    assert.equal((await roep('pdf', { methode: 'GET', query: `?report=${rapportId}`, token: andereCoach.token })).status, 403);

    // Een andere coach kan dit rapport ook niet goedkeuren of versturen. Alleen lezen was
    // afgedekt; schrijven niet, en juist daar zit de schade.
    const vreemdGoedkeuren = await roep('approve', { body: { report: rapportId, bericht: 'Niet van mij.' }, token: andereCoach.token });
    assert.equal(vreemdGoedkeuren.status, 403);
    assert.equal(vreemdGoedkeuren.body.error.code, 'FORBIDDEN');
    const voorVreemd = verzonden.length;
    const vreemdVersturen = await roep('send', { body: { report: rapportId }, token: andereCoach.token });
    assert.equal(vreemdVersturen.status, 403);
    assert.equal(verzonden.length, voorVreemd, 'een vreemde coach kreeg geen mail verstuurd');

    // Versturen kan pas na goedkeuring.
    assert.equal((await roep('send', { body: { report: rapportId } })).body.error.code, 'REPORT_NOT_APPROVED');

    const goedgekeurd = await roep('approve', { body: { report: rapportId, bericht: 'Hierbij je rapport.' } });
    assert.equal(goedgekeurd.status, 200, JSON.stringify(goedgekeurd.body));
    assert.equal(goedgekeurd.body.data.ontvanger, klant.email);
    assert.match(goedgekeurd.body.data.onderwerp, /^Jouw MDK-voortgangsrapport \| 21 aug - 17 sep 2026$/);

    // Twee verzendverzoeken tegelijk mogen samen maar één mail opleveren.
    const [a, b] = await Promise.all([roep('send', { body: { report: rapportId } }), roep('send', { body: { report: rapportId } })]);
    const gelukt = [a, b].filter(r => r.status === 200 && r.body.data?.status === 'geaccepteerd');
    const geweigerd = [a, b].filter(r => r.status === 409);
    assert.equal(gelukt.length, 1, 'precies één verzoek mag versturen');
    assert.equal(geweigerd.length, 1, 'het tweede verzoek wordt geweigerd');
    assert.equal(verzonden.length, 1, 'er is precies één mail vertrokken');
    assert.equal(verzonden[0].ontvanger, klant.email);
    assert.ok(Buffer.isBuffer(verzonden[0].pdf), 'de bijlage is een echte PDF');
    assert.equal(createHash('sha256').update(verzonden[0].pdf).digest('hex'), voorvertoning.body.data.sha256, 'de bijlage is exact de PDF uit de voorvertoning');

    // Nog eens versturen doet niets nieuws.
    const nogmaals = await roep('send', { body: { report: rapportId } });
    assert.equal(nogmaals.status, 200);
    assert.equal(nogmaals.body.data.alVerstuurd, true);
    assert.equal(verzonden.length, 1);

    // Na goedkeuring is er geen actief concept meer om te hervatten.
    assert.equal((await roep('draft', { methode: 'GET', query: `?client=${klant.user.id}` })).body.data.concept, null);

    // De geschiedenis toont het rapport met zijn stand.
    const geschiedenis = await roep('history', { methode: 'GET', query: `?client=${klant.user.id}` });
    assert.equal(geschiedenis.status, 200);
    const gevonden = geschiedenis.body.data.rapporten.find(r => r.id === rapportId);
    assert.equal(gevonden.status, 'geaccepteerd');
    assert.equal(gevonden.template, 'highlights');
    assert.equal(gevonden.recipient, klant.email);
    // Een andere coach ziet die geschiedenis niet.
    assert.equal((await roep('history', { methode: 'GET', query: `?client=${klant.user.id}`, token: andereCoach.token })).status, 403);
  } finally {
    if (server) await new Promise(r => server.close(r));
    for (const user of users.reverse()) { try { await admin.auth.admin.deleteUser(user.id); } catch { /* al opgeruimd */ } }
  }
});

test('zonder mailinstellingen wordt niets verstuurd en wordt dat ook gezegd', { timeout: 120000 }, async () => {
  const users = []; let server; let pogingen = 0;
  try {
    const email = `rapport-config-${randomUUID()}@mdk.example.test`;
    const coachUser = check(await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { synthetic: true, voornaam: 'Maxime' } })).user;
    users.push(coachUser);
    check(await admin.from('profiles').update({ role: 'coach', voornaam: 'Maxime' }).eq('id', coachUser.id));
    const klantEmail = `rapport-klant-${randomUUID()}@mdk.example.test`;
    const klantUser = check(await admin.auth.admin.createUser({ email: klantEmail, email_confirm: true, user_metadata: { synthetic: true, voornaam: 'Sam' } })).user;
    users.push(klantUser);
    check(await admin.from('profiles').update({ coach_id: coachUser.id, voornaam: 'Sam' }).eq('id', klantUser.id));
    await logsVoor(klantUser.id);
    const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email }));
    const db = createClient(settings.url, settings.publicKey, options);
    const token = check(await db.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })).session.access_token;

    const handler = createReportHandler({
      serverClient: admin,
      userClientForToken: t => createClient(settings.url, settings.publicKey, { ...options, global: { headers: { Authorization: `Bearer ${t}` } } }),
      env: { MDK_SMTP_HOST: 'smtp.example.test' }, // de rest ontbreekt met opzet
      verzender: async () => { pogingen += 1; return { messageId: 'x' }; },
    });
    server = http.createServer(handler);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const basis = `http://127.0.0.1:${server.address().port}/api/v2/coach/report`;
    const roep = async (actie, body, methode = 'POST') => {
      const a = await fetch(`${basis}/${actie}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
      return { status: a.status, body: await a.json() };
    };

    // De stand vertelt de coach eerlijk wat er ontbreekt, maar zegt niets tegen een vreemde:
    // welke omgevingsvariabelen ontbreken is infrastructuur, geen publieke informatie.
    assert.equal((await fetch(`${basis}/status`)).status, 401);
    const stand = await roep('status', null, 'GET');
    assert.equal(stand.status, 200);
    assert.equal(stand.body.data.mail.klaar, false);
    assert.ok(stand.body.data.mail.ontbreekt.includes('MDK_SMTP_USER'));

    // Een voorvertoning maken kan wel: bekijken en opslaan verstuurt nooit een mail.
    const voorvertoning = await roep('preview', verzoek(klantUser.id));
    assert.equal(voorvertoning.status, 200, JSON.stringify(voorvertoning.body));
    assert.equal(voorvertoning.body.data.mail.klaar, false);
    assert.equal(pogingen, 0, 'een voorvertoning verstuurt nooit een mail');

    await roep('approve', { report: voorvertoning.body.data.id });
    const verstuurd = await roep('send', { report: voorvertoning.body.data.id });
    assert.equal(verstuurd.status, 503);
    assert.equal(verstuurd.body.error.code, 'MAIL_CONFIG_REQUIRED');
    assert.ok(verstuurd.body.error.ontbreekt.includes('MDK_SMTP_PASS'));
    assert.equal(pogingen, 0, 'er is geen poging gedaan');
    // Het rapport blijft bruikbaar: de status is niet stilletjes op mislukt gezet.
    const rij = check(await admin.from('client_reports').select('status').eq('id', voorvertoning.body.data.id).single());
    assert.equal(rij.status, 'concept');
  } finally {
    if (server) await new Promise(r => server.close(r));
    for (const user of users.reverse()) { try { await admin.auth.admin.deleteUser(user.id); } catch { /* al opgeruimd */ } }
  }
});

test('een mislukte verzending is herstelbaar en een onzekere niet blind herhaalbaar', { timeout: 120000 }, async () => {
  const users = []; let server; let gedrag = 'fout'; const verzonden = [];
  try {
    const email = `rapport-fout-${randomUUID()}@mdk.example.test`;
    const coachUser = check(await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { synthetic: true, voornaam: 'Maxime' } })).user;
    users.push(coachUser);
    check(await admin.from('profiles').update({ role: 'coach', voornaam: 'Maxime' }).eq('id', coachUser.id));
    const klantEmail = `rapport-fout-klant-${randomUUID()}@mdk.example.test`;
    const klantUser = check(await admin.auth.admin.createUser({ email: klantEmail, email_confirm: true, user_metadata: { synthetic: true, voornaam: 'Sam' } })).user;
    users.push(klantUser);
    check(await admin.from('profiles').update({ coach_id: coachUser.id, voornaam: 'Sam' }).eq('id', klantUser.id));
    await logsVoor(klantUser.id);
    const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email }));
    const db = createClient(settings.url, settings.publicKey, options);
    const token = check(await db.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })).session.access_token;

    const { MailOnzeker } = await import('../../lib/server/report-mail.mjs');
    const handler = createReportHandler({
      serverClient: admin,
      userClientForToken: t => createClient(settings.url, settings.publicKey, { ...options, global: { headers: { Authorization: `Bearer ${t}` } } }),
      env: MAIL_ENV,
      verzender: async payload => {
        if (gedrag === 'fout') throw new Error('De mailserver weigerde het bericht.');
        if (gedrag === 'onzeker') throw new MailOnzeker('De verbinding viel weg terwijl het bericht onderweg kon zijn.');
        verzonden.push(payload); return { messageId: '<ok@mdk.example.test>' };
      },
    });
    server = http.createServer(handler);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const basis = `http://127.0.0.1:${server.address().port}/api/v2/coach/report`;
    const roep = async (actie, body) => {
      const a = await fetch(`${basis}/${actie}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      return { status: a.status, body: await a.json() };
    };
    const stand = async id => check(await admin.from('client_reports').select('status,send_error,pdf_sha256').eq('id', id).single());

    const voorvertoning = await roep('preview', verzoek(klantUser.id));
    const id = voorvertoning.body.data.id;
    await roep('approve', { report: id });

    // Een echte fout: herstelbaar, en de goedgekeurde versie blijft bewaard.
    const mislukt = await roep('send', { report: id });
    assert.equal(mislukt.status, 502);
    assert.equal(mislukt.body.error.code, 'MAIL_FAILED');
    assert.equal(mislukt.body.error.retryable, true);
    const naFout = await stand(id);
    assert.equal(naFout.status, 'mislukt');
    assert.match(naFout.send_error, /weigerde/);
    assert.equal(naFout.pdf_sha256, voorvertoning.body.data.sha256, 'de goedgekeurde PDF is niet vervangen');

    // Opnieuw proberen lukt, en stuurt exact dezelfde bijlage.
    gedrag = 'goed';
    const tweede = await roep('send', { report: id });
    assert.equal(tweede.status, 200);
    assert.equal(verzonden.length, 1);
    assert.equal(createHash('sha256').update(verzonden[0].pdf).digest('hex'), voorvertoning.body.data.sha256);

    // Een onzekere uitkomst mag niet blind herhaald worden.
    gedrag = 'onzeker';
    const tweedeVoorvertoning = await roep('preview', verzoek(klantUser.id));
    const id2 = tweedeVoorvertoning.body.data.id;
    await roep('approve', { report: id2 });
    const onzeker = await roep('send', { report: id2 });
    assert.equal(onzeker.status, 202);
    assert.equal(onzeker.body.error.code, 'MAIL_UNCERTAIN');
    assert.equal(onzeker.body.error.retryable, false);
    assert.equal((await stand(id2)).status, 'onzeker');
    const herhaling = await roep('send', { report: id2 });
    assert.equal(herhaling.status, 409);
    assert.equal(herhaling.body.error.code, 'REPORT_UNCERTAIN');
    assert.equal(verzonden.length, 1, 'er is niets extra vertrokken');

    // De melding raadt een nieuwe voorvertoning aan. Die weg moet ook echt open zijn.
    assert.match(herhaling.body.error.message, /nieuwe voorvertoning/);
    gedrag = 'goed';
    const id3 = (await roep('preview', verzoek(klantUser.id))).body.data.id;
    await roep('approve', { report: id3 });
    assert.equal((await roep('send', { report: id3 })).status, 200);
    assert.equal(verzonden.length, 2);
  } finally {
    if (server) await new Promise(r => server.close(r));
    for (const user of users.reverse()) { try { await admin.auth.admin.deleteUser(user.id); } catch { /* al opgeruimd */ } }
  }
});

test('de rechtstreekse download maakt een PDF zonder iets te bewaren of te versturen', { timeout: 120000 }, async () => {
  const users = []; let server; const verzonden = [];
  try {
    const maak = async (naam, rol, coachId) => {
      const email = `rapport-dl-${naam}-${randomUUID()}@mdk.example.test`;
      const user = check(await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { synthetic: true, voornaam: naam } })).user;
      users.push(user);
      check(await admin.from('profiles').update({ voornaam: naam, ...(rol !== 'client' ? { role: rol } : {}), ...(coachId ? { coach_id: coachId } : {}) }).eq('id', user.id));
      const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email }));
      const db = createClient(settings.url, settings.publicKey, options);
      return { user, email, token: check(await db.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })).session.access_token };
    };
    const coach = await maak('maxime', 'coach', null);
    const andere = await maak('andere', 'coach', null);
    const klant = await maak('sam', 'client', coach.user.id);
    await logsVoor(klant.user.id);
    const vreemde = await maak('vreemde', 'client', andere.user.id);

    const handler = createReportHandler({
      serverClient: admin,
      userClientForToken: t => createClient(settings.url, settings.publicKey, { ...options, global: { headers: { Authorization: `Bearer ${t}` } } }),
      env: {}, // bewust geen mailinstellingen: downloaden hoort daar niet van af te hangen
      verzender: async p => { verzonden.push(p); return { messageId: 'x' }; },
    });
    server = http.createServer(handler);
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const basis = `http://127.0.0.1:${server.address().port}/api/v2/coach/report`;
    const roep = async (body, token = coach.token) => {
      const a = await fetch(`${basis}/download`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      return { status: a.status, type: a.headers.get('content-type') || '', disposition: a.headers.get('content-disposition') || '', buffer: Buffer.from(await a.arrayBuffer()) };
    };

    const voor = check(await admin.from('client_reports').select('id')).length;
    const pdf = await roep(verzoek(klant.user.id));
    assert.equal(pdf.status, 200);
    assert.ok(pdf.type.includes('application/pdf'));
    assert.match(pdf.disposition, /attachment; filename="mdk-voortgangsrapport-sam-2026-08-21-tot-2026-09-17\.pdf"/);
    assert.equal(pdf.buffer.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.buffer.length > 20000);
    // Niets bewaard en niets verstuurd.
    assert.equal(check(await admin.from('client_reports').select('id')).length, voor, 'er is geen rapportversie bijgekomen');
    assert.equal(verzonden.length, 0, 'er is geen mail vertrokken');

    // Dezelfde grenzen als de rest: aanmelding, rol en de juiste klant.
    assert.equal((await roep(verzoek(klant.user.id), null)).status, 401);
    assert.equal((await roep(verzoek(vreemde.user.id))).status, 403);
    // En dezelfde validatie.
    const leeg = await fetch(`${basis}/download`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coach.token}` }, body: JSON.stringify(verzoek(klant.user.id, { selectie: [] })) });
    assert.equal(leeg.status, 400);
    assert.equal((await leeg.json()).error.code, 'CHARTS_MISSING');
  } finally {
    if (server) await new Promise(r => server.close(r));
    for (const user of users.reverse()) { try { await admin.auth.admin.deleteUser(user.id); } catch { /* al opgeruimd */ } }
  }
});
