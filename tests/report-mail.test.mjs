// De mail bij een voortgangsrapport: de coach die ze verstuurt, ondertekent ze (27/12/2026).
//
// De route, het bericht en de verzending zijn echt. Nagebootst zijn enkel de databank, de opslag en de mailserver, dus
// er vertrekt nooit een mail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createReportHandler } from '../lib/server/report-handler.mjs';
import { verstuurRapport } from '../lib/server/report-mail.mjs';

const COACH = '11111111-1111-4111-8111-111111111111';
const KLANT = '33333333-3333-4333-8333-333333333333';
const RAPPORT = '66666666-6666-4666-8666-666666666666';
const SMTP = { MDK_SMTP_HOST: 'smtp.test', MDK_SMTP_USER: 'hello@x.test', MDK_SMTP_PASS: 'geheim', MDK_MAIL_FROM: 'MDK <hello@x.test>' };
const b64 = inhoud => Buffer.from(JSON.stringify(inhoud)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256' })}.${b64({ sub: COACH, aal: 'aal2' })}.handtekening`;

const ZAAK = '00000000-0000-4000-8000-0000000000aa';
const PERIODE = '2026-08-21-tot-2026-09-17';

/** Een databank in het geheugen. Geeft, zoals de echte, enkel de kolommen waar de route om vraagt. */
function nepDatabank(rijen, stuk = []) {
  return tabel => {
    const eisen = [];
    let kolommen = '*', wijziging = null, nieuw = null;
    const kies = rij => (kolommen === '*' ? rij : Object.fromEntries(kolommen.split(',').map(kolom => [kolom, rij[kolom]])));
    const voer = () => {
      if (stuk.includes(tabel)) return { data: null, error: { message: 'stuk' } };
      if (nieuw) { (rijen[tabel] ||= []).push(nieuw); return { data: [kies(nieuw)], error: null }; }
      const gevonden = (rijen[tabel] || []).filter(rij => eisen.every(eis => eis(rij)));
      if (wijziging) for (const rij of gevonden) Object.assign(rij, wijziging);
      return { data: gevonden.map(kies), error: null };
    };
    const een = async () => { const { data, error } = voer(); return { data: data?.[0] ?? null, error }; };
    const vraag = {
      select: lijst => { kolommen = lijst; return vraag; },
      eq: (veld, waarde) => { eisen.push(rij => rij[veld] === waarde); return vraag; },
      is: (veld, waarde) => { eisen.push(rij => (rij[veld] ?? null) === waarde); return vraag; },
      gt: (veld, waarde) => { eisen.push(rij => rij[veld] > waarde); return vraag; },
      gte: (veld, waarde) => { eisen.push(rij => rij[veld] >= waarde); return vraag; },
      lte: (veld, waarde) => { eisen.push(rij => rij[veld] === undefined || rij[veld] <= waarde); return vraag; },
      order: () => vraag,
      limit: () => vraag,
      update: waarden => { wijziging = waarden; return vraag; },
      insert: waarden => { nieuw = { id: '77777777-7777-4777-8777-777777777777', ...waarden }; return vraag; },
      maybeSingle: een,
      single: een,
      then: (klaar, mis) => Promise.resolve(voer()).then(klaar, mis),
    };
    return vraag;
  };
}

/** Een coach met dit naamveld in het profiel, die bij de zaak met deze naam hoort (`zaak` weglaten = geen zaak).
 *  Er staat een rapport klaar dat Maxime goedkeurde. `roep` stuurt een verzoek door de echte route. */
function opstelling({ naamveld = 'Maxime — coach', zaak = null, env = SMTP, stuk = [] } = {}) {
  const rijen = {
    zaken: zaak === null ? [] : [{ id: ZAAK, naam: zaak }],
    profiles: [
      { id: COACH, role: 'coach', voornaam: naamveld, email: 'testcoach@mdk.example.test', ...(zaak === null ? {} : { zaak_id: ZAAK }) },
      { id: KLANT, role: 'client', voornaam: 'Testklant Sam', email: 'testklant-sam@mdk.example.test' },
    ],
    client_reports: [{
      id: RAPPORT, user_id: KLANT, status: 'concept', approved_at: '2026-09-18T08:00:00Z',
      period_from: '2026-08-21', period_to: '2026-09-17', pdf_path: `${KLANT}/${RAPPORT}.pdf`, pdf_sha256: null,
      recipient: 'testklant-sam@mdk.example.test', subject: 'Jouw MDK-voortgangsrapport | 21 aug - 17 sep 2026',
      spec: {
        klant: { naam: 'Testklant Sam' }, periode: { van: '2026-08-21', tot: '2026-09-17' },
        coach: { naam: 'Maxime', initiaal: 'M' }, mailBericht: 'Hierbij je rapport.',
      },
    }],
    body_metrics: ['2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14'].map((dag, i) => ({ id: i + 1, user_id: KLANT, log_date: dag, data: { gewicht: 82 - i * 0.3 } })),
  };
  const from = nepDatabank(rijen, stuk);
  const mails = [], oproepen = [];
  const maakTransport = async () => ({
    sendMail: async mail => { mails.push(mail); return { messageId: 'test-1', accepted: [mail.to] }; },
    close() {},
  });
  const handler = createReportHandler({
    env,
    userClientForToken: async () => ({ from, auth: { getUser: async () => ({ data: { user: { id: COACH } }, error: null }) } }),
    serverClient: {
      from,
      rpc: async naam => { oproepen.push(naam); return { data: naam === 'report_claim_send' ? true : null, error: null }; },
      storage: { from: () => ({ upload: async () => ({ error: null }), download: async () => ({ data: new Blob(['%PDF-1.4 testrapport']), error: null }) }) },
    },
    verzender: (rapport, opties) => verstuurRapport(rapport, { ...opties, maakTransport }),
  });
  async function roep(methode, pad, lichaam) {
    const stukken = lichaam ? [Buffer.from(JSON.stringify(lichaam))] : [];
    const verzoek = Object.assign(Readable.from(stukken), {
      method: methode, url: `/api/v2/coach/report/${pad}`,
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    });
    const koppen = {};
    const antwoord = { setHeader(naam, waarde) { koppen[naam] = waarde; }, end(inhoud) { this.inhoud = inhoud; } };
    await handler(verzoek, antwoord);
    const json = String(koppen['Content-Type']).startsWith('application/json') ? JSON.parse(antwoord.inhoud) : null;
    return { status: antwoord.statusCode, inhoud: antwoord.inhoud, koppen, data: json?.data, fout: json?.error };
  }
  return { roep, mails, oproepen, rijen };
}

/** Verstuurt het goedgekeurde rapport en geeft de mail terug zoals ze bij de mailserver aankomt. */
async function mailVan(naamveld, opties = {}) {
  const { roep, mails } = opstelling({ naamveld, ...opties });
  const antwoord = await roep('POST', 'send', { report: RAPPORT });
  assert.equal(antwoord.status, 200, antwoord.inhoud);
  assert.equal(mails.length, 1);
  return mails[0];
}

/** Zoals in de app: eerst goedkeuren, dan versturen. */
async function keurGoedEnVerstuur(opties) {
  const stel = opstelling(opties);
  stel.rijen.client_reports[0].approved_at = null;
  const goed = await stel.roep('POST', 'approve', { report: RAPPORT, bericht: 'Hierbij je rapport.' });
  assert.equal(goed.status, 200, goed.inhoud);
  const weg = await stel.roep('POST', 'send', { report: RAPPORT });
  assert.equal(weg.status, 200, weg.inhoud);
  assert.equal(stel.mails.length, 1);
  return { onderwerp: goed.data.onderwerp, mail: stel.mails[0] };
}

/** De keuzes die de browser stuurt om een PDF te laten bouwen. */
const KEUZE = { client: KLANT, template: 'highlights', periode: { van: '2026-08-21', tot: '2026-09-17' }, selectie: ['weight'] };

/** De bestandsnaam bij de drie wegen waarlangs de coach de PDF krijgt. */
async function bestandsnamen(opties) {
  const stel = opstelling(opties);
  const download = await stel.roep('POST', 'download', KEUZE);
  assert.equal(download.status, 200, download.inhoud);
  const bewaard = await stel.roep('GET', `pdf?report=${RAPPORT}`);
  assert.equal(bewaard.status, 200, bewaard.inhoud);
  const voorvertoning = await stel.roep('POST', 'preview', KEUZE);
  assert.equal(voorvertoning.status, 200, voorvertoning.inhoud);
  return [download.koppen['Content-Disposition'], bewaard.koppen['Content-Disposition'], voorvertoning.data.bestandsnaam];
}
/** De naam onder de mail: eerst in de tekstversie, dan in de HTML. */
const ondertekening = ({ text, html }) => [text.split('Tot binnenkort,\n')[1], html.split('Tot binnenkort,<br>')[1].split('</p>')[0]];

test('de coach die het rapport verstuurt, ondertekent de mail, ook als iemand anders het rapport klaarzette', async () => {
  assert.deepEqual(ondertekening(await mailVan('Lotte')), ['Lotte', 'Lotte']);
});

test('voor Maxime blijft de mail letter voor letter dezelfde', async () => {
  // In het profiel van Maxime staat meer dan een voornaam.
  const mail = await mailVan('Maxime — coach');
  assert.equal(mail.text, `Dag Testklant Sam,

Hierbij je rapport.

Periode: 21 aug - 17 sep 2026
Bijlage: mdk-voortgangsrapport-testklant-sam-2026-08-21-tot-2026-09-17.pdf

Tot binnenkort,
Maxime`);
  assert.equal(mail.html, `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Jouw MDK-voortgangsrapport | 21 aug - 17 sep 2026</title></head>
<body style="margin:0;padding:24px;background:#0a0b0b;color:#f5f2e9;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;">
<div style="max-width:560px;margin:0 auto;">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;color:#c8aa67;text-transform:uppercase;">MDK Personal Coaching</p>
<p style="margin:0 0 24px;font-size:11px;letter-spacing:1px;color:#aaa9a2;text-transform:uppercase;">Meer dan krachttraining</p>
<p style="margin:0 0 16px;">Dag Testklant Sam,</p>
<p style="margin:0 0 16px;">Hierbij je rapport.</p>
<p style="margin:24px 0 6px;color:#aaa9a2;font-size:13px;">Periode: 21 aug - 17 sep 2026</p>
<p style="margin:0 0 24px;color:#aaa9a2;font-size:13px;">Je rapport zit als PDF in bijlage: mdk-voortgangsrapport-testklant-sam-2026-08-21-tot-2026-09-17.pdf</p>
<p style="margin:0;">Tot binnenkort,<br>Maxime</p>
</div></body></html>`);
  assert.deepEqual([mail.from, mail.to, mail.subject], ['MDK <hello@x.test>', 'testklant-sam@mdk.example.test', 'Jouw MDK-voortgangsrapport | 21 aug - 17 sep 2026']);
});

test('onder de mail staat enkel de voornaam: het eerste woord van het naamveld', async () => {
  for (const [naamveld, voornaam] of [['Lotte Testcoach', 'Lotte'], ['  Lotte  ', 'Lotte'], ['Jan-Willem Testcoach', 'Jan-Willem'], ['Lotte\nBcc: iemand', 'Lotte']]) {
    assert.deepEqual(ondertekening(await mailVan(naamveld)), [voornaam, voornaam], JSON.stringify(naamveld));
  }
});

test('zonder naam in het profiel ondertekent "Je coach", nooit de naam van een andere coach', async () => {
  for (const naamveld of [null, '', '   ']) {
    assert.deepEqual(ondertekening(await mailVan(naamveld)), ['Je coach', 'Je coach'], JSON.stringify(naamveld));
  }
});

test('een naam met HTML-tekens blijft gewone tekst in de mail', async () => {
  assert.deepEqual(ondertekening(await mailVan('<b>Lotte</b>')), ['<b>Lotte</b>', '&lt;b&gt;Lotte&lt;/b&gt;']);
});

// --- de zaak van de coach (27/12/2026) --------------------------------------------------------------------------------

test('een coach van een andere zaak: haar naam in de kop, niets van MDK, en antwoorden gaan naar die coach', async () => {
  const env = { ...SMTP, MDK_MAIL_REPLY_TO: 'antwoord@x.test' };
  const { onderwerp, mail } = await keurGoedEnVerstuur({ naamveld: 'Lotte', zaak: 'Testgym Noord', env });
  assert.equal(onderwerp, 'Jouw voortgangsrapport | 21 aug - 17 sep 2026');
  assert.equal(mail.subject, 'Jouw voortgangsrapport | 21 aug - 17 sep 2026');
  assert.equal(mail.replyTo, 'testcoach@mdk.example.test');
  assert.equal(mail.attachments[0].filename, `voortgangsrapport-testklant-sam-${PERIODE}.pdf`);
  assert.match(mail.html, /text-transform:uppercase;[^"]*">Testgym Noord<\/p>\n<p [^>]+>Meer dan krachttraining<\/p>/);
  assert.doesNotMatch([mail.subject, mail.text, mail.html, mail.attachments[0].filename].join('\n'), /mdk/i);
});

test('voor Meer Dan Krachttraining blijft alles letter voor letter, ook het antwoordadres', async () => {
  const env = { ...SMTP, MDK_MAIL_REPLY_TO: 'antwoord@x.test' };
  const zonderZaak = await keurGoedEnVerstuur({ env });
  const eersteZaak = await keurGoedEnVerstuur({ env, zaak: 'Meer Dan Krachttraining' });
  assert.equal(eersteZaak.onderwerp, 'Jouw MDK-voortgangsrapport | 21 aug - 17 sep 2026');
  assert.equal(eersteZaak.mail.replyTo, 'antwoord@x.test');
  assert.equal(eersteZaak.mail.attachments[0].filename, `mdk-voortgangsrapport-testklant-sam-${PERIODE}.pdf`);
  assert.deepEqual(eersteZaak.mail, zonderZaak.mail);
});

test('de eerste zaak wordt op haar naam herkend: heet ze anders, dan staat die naam in de mail', async () => {
  const mail = await mailVan('Lotte', { zaak: 'Testpraktijk Zuid' });
  assert.ok(mail.html.includes('>Testpraktijk Zuid</p>'));
  assert.ok(!mail.html.includes('MDK Personal Coaching'));
});

test('een zaaknaam met HTML-tekens blijft gewone tekst in de mail', async () => {
  const mail = await mailVan('Lotte', { zaak: 'Kracht & <b>Co</b>' });
  assert.ok(mail.html.includes('>Kracht &amp; &lt;b&gt;Co&lt;/b&gt;</p>'));
});

test('de bestandsnaam van de PDF is zonder MDK voor een andere zaak, en blijft voor MDK zoals ze was', { timeout: 60000 }, async () => {
  const naam = `voortgangsrapport-testklant-sam-${PERIODE}.pdf`;
  assert.deepEqual(await bestandsnamen({ zaak: 'Testgym Noord' }), [`attachment; filename="${naam}"`, `inline; filename="${naam}"`, naam]);
  for (const zaak of [null, 'Meer Dan Krachttraining']) {
    assert.deepEqual(await bestandsnamen({ zaak }), [`attachment; filename="mdk-${naam}"`, `inline; filename="mdk-${naam}"`, `mdk-${naam}`], String(zaak));
  }
});

test('kan de zaak niet gelezen worden, dan vertrekt er niets en blijft het rapport niet op "verzenden" hangen', async () => {
  const stel = opstelling({ naamveld: 'Lotte', zaak: 'Testgym Noord', stuk: ['zaken'] });
  const antwoord = await stel.roep('POST', 'send', { report: RAPPORT });
  assert.equal(antwoord.status, 502, antwoord.inhoud);
  assert.deepEqual([stel.mails.length, stel.oproepen], [0, []]);
});

test('de afzender heet zoals de zaak, met het mailadres uit de eigen instellingen; voor MDK blijft hij letter voor letter', async () => {
  for (const ingesteld of ['MDK Personal Coaching <post@eigen.example.test>', 'post@eigen.example.test', '<post@eigen.example.test>']) {
    const env = { ...SMTP, MDK_MAIL_FROM: ingesteld };
    assert.deepEqual((await mailVan('Lotte', { zaak: 'Testgym Noord', env })).from, { name: 'Testgym Noord', address: 'post@eigen.example.test' }, ingesteld);
    for (const zaak of [null, 'Meer Dan Krachttraining']) assert.equal((await mailVan('Lotte', { zaak, env })).from, ingesteld);
  }
});

test('een zaaknaam met leestekens kan geen ander afzenderadres of extra ontvanger in de mail zetten', async () => {
  const { default: nodemailer } = await import('nodemailer');
  const { from } = await mailVan('Lotte', { zaak: 'Kracht, "Co" <vals@x.test>\r\nBcc: iemand@x.test' });
  const { envelope, message } = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail({ from, to: 'testklant-sam@mdk.example.test', subject: 'proef', text: 'proef' });
  assert.deepEqual(envelope, { from: 'hello@x.test', to: ['testklant-sam@mdk.example.test'] });
  assert.doesNotMatch(message.toString(), /^Bcc:/im);
});
