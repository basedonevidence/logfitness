// Serverroutes voor het voortgangsrapport.
//
//   POST /api/v2/coach/report/download bouwt de PDF en geeft hem terug, zonder iets te bewaren
//   POST /api/v2/coach/report/preview  bouwt een nieuwe rapportversie en bewaart de PDF
//   POST /api/v2/coach/report/approve  bevriest die versie met ontvanger en onderwerp
//   POST /api/v2/coach/report/send     verstuurt de goedgekeurde versie, precies één keer
//   GET  /api/v2/coach/report/pdf      geeft de bewaarde PDF terug
//   GET  /api/v2/coach/report/history  de rapportgeschiedenis van een klant
//   GET  /api/v2/coach/report/draft    het actieve concept van een klant, om te hervatten
//   GET  /api/v2/coach/report/status   of de mailinstellingen en de rapporttabel klaarstaan
//
// Elke route controleert opnieuw dat de aangemelde coach bij déze klant hoort. Alleen
// ingelogd zijn is niet genoeg: het klant-id komt uit het verzoek en is dus niet te
// vertrouwen. De koppeling klant-ontvanger wordt eveneens op de server nagekeken.

import { createHash } from 'node:crypto';
import { maakRapportPdf, rapportBestandsnaam } from './report-pdf.mjs';
import { periodeTekst } from './report-draw.mjs';
import { verstuurRapport, mailInstellingen, MailNietGeconfigureerd, MailOnzeker } from './report-mail.mjs';
import { controleerRapportKeuze, bouwRapportVoorKlant, RapportFout } from './report-model-server.mjs';
import { vandaagBrussel } from '../../assets/features/coach/report-model.js';
import { leesAlleRijen } from './report-lezen.mjs';
import {tweedeFactorOk,MFA_BOODSCHAP} from './tweede-factor.mjs';

const LICHAAM_LIMIET = 262144; // ruim voor een rapportspecificatie met toelichtingen
const BUCKET = 'client-reports';
// De eerste zaak is die van MDK: voor haar en voor een coach zonder zaak blijft het rapport zoals het was. Ze wordt op
// naam herkend, niet op haar slug: krijgt ze in een eigen versie een andere naam, dan volgt het rapport vanzelf.
const EERSTE_ZAAK = 'Meer Dan Krachttraining';
const fout = (status, code, boodschap) => { throw new RapportFout(status, code, boodschap); };

function antwoord(res, status, lichaam) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(lichaam));
}
const uitkomst = (respons, boodschap) => { if (respons?.error) fout(502, 'SERVICE_ERROR', boodschap); return respons?.data; };

export function createReportHandler({ serverClient, userClientForToken, env = process.env, verzender = verstuurRapport }) {
  if (typeof userClientForToken !== 'function' || !serverClient) throw new Error('Report handler dependencies are required.');

  async function aanmelder(req) {
    const koptekst = String(req.headers.authorization || '');
    const match = koptekst.match(/^Bearer ([^\s]{1,8192})$/);
    if (!match) fout(401, 'UNAUTHENTICATED', 'Log opnieuw in.');
    const client = await userClientForToken(match[1]);
    const auth = await client.auth.getUser(match[1]);
    if (auth?.error || !auth?.data?.user?.id) fout(401, 'UNAUTHENTICATED', 'Log opnieuw in.');
    const profiel = uitkomst(await client.from('profiles').select('id,role,voornaam,email,zaak_id').eq('id', auth.data.user.id).maybeSingle(), 'Je toegangsprofiel kon niet worden gecontroleerd.');
    if (!profiel || !['coach', 'admin'].includes(profiel.role)) fout(403, 'FORBIDDEN', 'Alleen een coach kan rapporten maken.');
    if (!await tweedeFactorOk({ token: match[1], userId: profiel.id, role: profiel.role, serverClient })) fout(403, 'MFA_REQUIRED', MFA_BOODSCHAP);
    // De sessie van de coach reist mee (niet opsombaar): klantVan vraagt er de databank mee of deze coach de klant ziet.
    Object.defineProperty(profiel, 'sessie', { value: client, enumerable: false });
    return profiel;
  }

  /** De naam die in plaats van MDK in het rapport komt: die van de zaak van deze coach, of null voor MDK zelf.
   *  Lukt het lezen niet, dan stopt het verzoek: nooit stil terugvallen op de naam van een andere zaak. */
  async function zaakVan(coach) {
    if (!coach.zaak_id) return null;
    const zaak = uitkomst(await serverClient.from('zaken').select('naam').eq('id', coach.zaak_id).maybeSingle(), 'De zaak kon niet worden gelezen.');
    // De naam komt in een PDF en in de kop van een mail: geen regelovergangen of stuurtekens.
    const naam = String(zaak?.naam || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return naam && naam !== EERSTE_ZAAK ? naam : null;
  }

  /** De klant ophalen én controleren dat deze coach erbij mag. Gebeurt bij élke route opnieuw. */
  async function klantVan(coach, klantId) {
    if (typeof klantId !== 'string' || !/^[0-9a-f-]{36}$/i.test(klantId)) fout(400, 'CLIENT_INVALID', 'Kies een klant.');
    const klant = uitkomst(await serverClient.from('profiles').select('id,email,voornaam,role,coach_id').eq('id', klantId).maybeSingle(), 'De klant kon niet worden opgezocht.');
    if (!klant) fout(404, 'CLIENT_NOT_FOUND', 'Deze klant bestaat niet.');
    if (klant.role !== 'client') fout(403, 'FORBIDDEN', 'Deze klant hoort niet bij jou.');
    // Wie de klant mag zien, beslist de databank (private.can_manage): de eigen coach, een extra coach, de
    // zaakbeheerder van de zaak of een platformbeheerder. Gelezen met de sessie van de coach; geen rij is geen toegang.
    const zicht = uitkomst(await coach.sessie.from('profiles').select('id,role').eq('id', klantId).maybeSingle(), 'De klant kon niet worden opgezocht.');
    if (!zicht || zicht.id !== klant.id) fout(403, 'FORBIDDEN', 'Deze klant hoort niet bij jou.');
    return klant;
  }

  /** Een rapport ophalen én controleren dat deze coach erbij mag. */
  async function rapportVan(coach, rapportId) {
    if (typeof rapportId !== 'string' || !/^[0-9a-f-]{36}$/i.test(rapportId)) fout(400, 'REPORT_INVALID', 'Kies een rapport.');
    const rij = uitkomst(await serverClient.from('client_reports').select('*').eq('id', rapportId).maybeSingle(), 'Het rapport kon niet worden opgezocht.');
    if (!rij) fout(404, 'REPORT_NOT_FOUND', 'Dit rapport bestaat niet.');
    await klantVan(coach, rij.user_id);
    return rij;
  }

  async function lees(req) {
    if (!/^application\/json(?:;|$)/i.test(String(req.headers['content-type'] || ''))) fout(415, 'UNSUPPORTED_MEDIA_TYPE', 'Gebruik een JSON-verzoek.');
    let grootte = 0; const stukken = [];
    for await (const stuk of req) {
      const bytes = Buffer.from(stuk); grootte += bytes.length;
      if (grootte > LICHAAM_LIMIET) fout(413, 'REQUEST_TOO_LARGE', 'Het verzoek is te groot.');
      stukken.push(bytes);
    }
    try { return JSON.parse(Buffer.concat(stukken).toString('utf8')); }
    catch { fout(400, 'INVALID_JSON', 'Het verzoek bevat geen geldige JSON.'); }
  }

  // --- de rapportspecificatie, uit de logs van de klant ---------------------------------
  // De browser stuurt keuzes, de server haalt de cijfers. Zo kan een aangepast verzoek wel een
  // andere grafiek kiezen, maar geen andere getallen in het rapport zetten.
  const LOGTABELLEN = { daily: 'daily_logs', weekly: 'weekly_summaries', metrics: 'body_metrics', workouts: 'workout_logs', nutrition: 'nutrition_logs' };
  async function specVan(coach, lichaam) {
    const klant = await klantVan(coach, lichaam?.client);
    const vandaag = vandaagBrussel();
    const keuze = controleerRapportKeuze(lichaam, { vandaag });
    const bronnen = {}, fouten = {};
    // Alleen de gekozen periode ophalen. De grafieken kijken toch niet buiten die grenzen, en
    // de weekrijen dragen hun eigen einddatum, dus die lezen we zonder ondergrens.
    // Bladerend lezen (zie report-lezen.mjs): nooit stil op een deel van de data rekenen.
    await Promise.all(Object.entries(LOGTABELLEN).map(async ([sleutel, tabel]) => {
      const { rijen, fout } = await leesAlleRijen(serverClient, tabel, klant.id, sleutel === 'weekly' ? {} : { van: keuze.periode.van, tot: keuze.periode.tot });
      if (fout) fouten[sleutel] = fout;
      bronnen[sleutel] = rijen;
    }));
    const doelen = await serverClient.from('targets').select('valid_from,data').eq('user_id', klant.id).lte('valid_from', keuze.periode.tot).limit(200);
    const schemas = await serverClient.from('programs').select('data').eq('user_id', klant.id).limit(200);
    const spec = bouwRapportVoorKlant({
      keuze, bronnen, fouten, vandaag,
      targets: doelen?.error ? [] : (doelen?.data || []),
      programmas: schemas?.error ? [] : (schemas?.data || []),
      klant, coach,
    });
    return { klant, keuze, spec };
  }

  // --- voorvertoning -------------------------------------------------------------------
  // Elke voorvertoning is een nieuwe versie met een eigen PDF. Zo hangt de goedkeuring straks
  // aan exact het bestand dat de coach zag, en kan een latere log die bijlage niet wijzigen.
  async function preview(req, res, coach) {
    const lichaam = await lees(req);
    const { klant, spec } = await specVan(coach, lichaam);
    const zaak = await zaakVan(coach);
    const { bytes, paginas } = await maakRapportPdf(spec, { zaak });
    const sha = createHash('sha256').update(bytes).digest('hex');

    // Het vorige concept blijft bewaard als geschiedenis, maar is niet meer het actieve.
    uitkomst(await serverClient.from('client_reports').update({ superseded_at: new Date().toISOString() })
      .eq('user_id', klant.id).eq('status', 'concept').is('superseded_at', null), 'Het vorige concept kon niet worden vervangen.');

    const rij = uitkomst(await serverClient.from('client_reports').insert({
      user_id: klant.id, coach_id: coach.id,
      period_from: spec.periode.van, period_to: spec.periode.tot,
      template: spec.template, status: 'concept', spec,
      pdf_bytes: bytes.length, pdf_sha256: sha, paginas,
    }).select('id,created_at').single(), 'Het rapport kon niet worden bewaard.');

    const pad = `${klant.id}/${rij.id}.pdf`;
    const opslag = await serverClient.storage.from(BUCKET).upload(pad, bytes, { contentType: 'application/pdf', upsert: true });
    if (opslag?.error) fout(502, 'SERVICE_ERROR', 'De PDF kon niet worden bewaard.');
    uitkomst(await serverClient.from('client_reports').update({ pdf_path: pad }).eq('id', rij.id), 'Het pad van de PDF kon niet worden bewaard.');

    return antwoord(res, 200, { ok: true, data: {
      id: rij.id, paginas, bytes: bytes.length, sha256: sha,
      bestandsnaam: rapportBestandsnaam(spec, { zaak }),
      mail: mailInstellingen(env).klaar ? { klaar: true } : { klaar: false, ontbreekt: mailInstellingen(env).ontbreekt },
    } });
  }

  // --- rechtstreeks downloaden -----------------------------------------------------------
  // Bouwt de PDF en geeft hem meteen terug. Raakt de database en de opslag niet aan, dus dit
  // werkt ook voor er een rapporttabel is. Bedoeld voor een coach die het bestand zelf wil
  // versturen; er wordt dus ook niets goedgekeurd en niets gemaild.
  async function download(req, res, coach) {
    const lichaam = await lees(req);
    const { spec } = await specVan(coach, lichaam);
    const zaak = await zaakVan(coach);
    const { bytes } = await maakRapportPdf(spec, { zaak });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${rapportBestandsnaam(spec, { zaak })}"`);
    res.end(bytes);
  }

  // --- goedkeuren ----------------------------------------------------------------------
  async function approve(req, res, coach) {
    const lichaam = await lees(req);
    const rij = await rapportVan(coach, lichaam?.report);
    if (rij.status !== 'concept') fout(409, 'REPORT_NOT_DRAFT', 'Dit rapport is al goedgekeurd.');
    if (rij.superseded_at) fout(409, 'REPORT_STALE', 'Er is intussen een nieuwere voorvertoning. Bekijk die eerst.');
    const klant = uitkomst(await serverClient.from('profiles').select('id,email,voornaam').eq('id', rij.user_id).maybeSingle(), 'De klant kon niet worden opgezocht.');
    // De ontvanger komt uit het klantprofiel, nooit uit het verzoek.
    const adres = String(klant?.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adres)) fout(409, 'CLIENT_EMAIL_INVALID', 'Deze klant heeft geen bruikbaar e-mailadres. Vul dat eerst aan in het klantprofiel.');
    const onderwerp = `Jouw ${await zaakVan(coach) ? '' : 'MDK-'}voortgangsrapport | ${periodeTekst(rij.period_from, rij.period_to)}`;
    const bericht = typeof lichaam?.bericht === 'string' ? lichaam.bericht.slice(0, 2000) : '';
    uitkomst(await serverClient.from('client_reports').update({
      approved_at: new Date().toISOString(), approved_by: coach.id,
      recipient: adres, subject: onderwerp,
      spec: { ...rij.spec, mailBericht: bericht },
    }).eq('id', rij.id).eq('status', 'concept'), 'Het rapport kon niet worden goedgekeurd.');
    return antwoord(res, 200, { ok: true, data: { id: rij.id, ontvanger: adres, onderwerp } });
  }

  // --- versturen -----------------------------------------------------------------------
  // De grendel zit in de database: report_claim_send zet de status in één stap op 'verzenden'
  // en geeft alleen de eerste oproep 'true'. Dubbelklikken, twee tabbladen of een herhaling
  // na een time-out kunnen zo geen tweede mail veroorzaken.
  async function send(req, res, coach) {
    const lichaam = await lees(req);
    const rij = await rapportVan(coach, lichaam?.report);
    if (!rij.approved_at) fout(409, 'REPORT_NOT_APPROVED', 'Keur het rapport eerst goed.');
    if (rij.status === 'geaccepteerd') return antwoord(res, 200, { ok: true, data: { id: rij.id, status: 'geaccepteerd', alVerstuurd: true } });
    if (rij.status === 'verzenden') fout(409, 'REPORT_SENDING', 'Dit rapport wordt al verstuurd.');
    if (rij.status === 'onzeker') fout(409, 'REPORT_UNCERTAIN', 'Van de vorige mail is niet zeker of ze vertrok. Kijk in je verzonden items. Staat ze daar niet, maak dan een nieuwe voorvertoning en verstuur die.');

    const instellingen = mailInstellingen(env);
    if (!instellingen.klaar) {
      return antwoord(res, 503, { ok: false, error: { code: 'MAIL_CONFIG_REQUIRED', message: 'De mailinstellingen ontbreken, dus er is niets verstuurd.', ontbreekt: instellingen.ontbreekt, retryable: false } });
    }

    // Voor het slot op het rapport: kan de zaak niet gelezen worden, dan blijft het niet op 'verzenden' hangen.
    const zaak = await zaakVan(coach);
    const gewonnen = uitkomst(await serverClient.rpc('report_claim_send', { p_report: rij.id }), 'De verzending kon niet worden vastgezet.');
    if (gewonnen !== true) fout(409, 'REPORT_SENDING', 'Dit rapport wordt al verstuurd.');

    // De bewaarde bytes gaan mee, niet een nieuw gebouwde PDF. Zo krijgt de klant exact
    // wat de coach goedkeurde, ook als er intussen nieuwe logs binnenkwamen.
    const bestand = await serverClient.storage.from(BUCKET).download(rij.pdf_path);
    if (bestand?.error || !bestand?.data) {
      await serverClient.rpc('report_settle_send', { p_report: rij.id, p_status: 'mislukt', p_error: 'De bewaarde PDF kon niet worden gelezen.' });
      fout(502, 'SERVICE_ERROR', 'De bewaarde PDF kon niet worden gelezen.');
    }
    const pdf = Buffer.from(await bestand.data.arrayBuffer());
    const sha = createHash('sha256').update(pdf).digest('hex');
    if (rij.pdf_sha256 && sha !== rij.pdf_sha256) {
      await serverClient.rpc('report_settle_send', { p_report: rij.id, p_status: 'mislukt', p_error: 'De bewaarde PDF komt niet overeen met de goedgekeurde versie.' });
      fout(409, 'REPORT_CHANGED', 'De bewaarde PDF komt niet overeen met de goedgekeurde versie. Maak een nieuwe voorvertoning.');
    }

    try {
      const verstuurd = await verzender({
        ontvanger: rij.recipient, onderwerp: rij.subject, bericht: rij.spec?.mailBericht,
        naam: rij.spec?.klant?.naam, coachNaam: coach.voornaam, periode: periodeTekst(rij.period_from, rij.period_to),
        bestandsnaam: rapportBestandsnaam(rij.spec, { zaak }), pdf,
        // Antwoorden van een klant van een andere zaak horen bij die coach, niet op het vaste adres van MDK.
        zaakNaam: zaak, antwoordAan: zaak ? coach.email : null,
      }, { env });
      await serverClient.rpc('report_settle_send', { p_report: rij.id, p_status: 'geaccepteerd', p_message_id: verstuurd?.messageId || null });
      return antwoord(res, 200, { ok: true, data: { id: rij.id, status: 'geaccepteerd', ontvanger: rij.recipient, messageId: verstuurd?.messageId || null } });
    } catch (probleem) {
      const onzeker = probleem instanceof MailOnzeker;
      const configWeg = probleem instanceof MailNietGeconfigureerd;
      await serverClient.rpc('report_settle_send', { p_report: rij.id, p_status: onzeker ? 'onzeker' : 'mislukt', p_error: String(probleem.message).slice(0, 400) });
      return antwoord(res, onzeker ? 202 : configWeg ? 503 : 502, { ok: false, error: {
        code: onzeker ? 'MAIL_UNCERTAIN' : configWeg ? 'MAIL_CONFIG_REQUIRED' : 'MAIL_FAILED',
        message: probleem.message,
        retryable: !onzeker && !configWeg,
      } });
    }
  }

  // --- de PDF teruggeven ----------------------------------------------------------------
  async function pdf(req, res, coach, url) {
    const rij = await rapportVan(coach, url.searchParams.get('report'));
    if (!rij.pdf_path) fout(404, 'REPORT_NO_PDF', 'Bij dit rapport staat geen PDF.');
    const bestand = await serverClient.storage.from(BUCKET).download(rij.pdf_path);
    if (bestand?.error || !bestand?.data) fout(502, 'SERVICE_ERROR', 'De PDF kon niet worden gelezen.');
    const bytes = Buffer.from(await bestand.data.arrayBuffer());
    const zaak = await zaakVan(coach);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${rapportBestandsnaam(rij.spec, { zaak })}"`);
    res.end(bytes);
  }

  // --- geschiedenis ---------------------------------------------------------------------
  async function history(req, res, coach, url) {
    const klant = await klantVan(coach, url.searchParams.get('client'));
    const rijen = uitkomst(await serverClient.from('client_reports')
      .select('id,period_from,period_to,template,status,paginas,pdf_bytes,recipient,approved_at,send_settled_at,send_error,superseded_at,created_at')
      .eq('user_id', klant.id).order('created_at', { ascending: false }).limit(50), 'De rapportgeschiedenis kon niet worden geladen.');
    return antwoord(res, 200, { ok: true, data: { rapporten: rijen } });
  }

  // --- concept hervatten ------------------------------------------------------------------
  // Het actieve concept (niet vervangen, niet goedgekeurd) met zijn volledige specificatie,
  // zodat de werkruimte periode, sjabloon, grafieken en teksten kan terugzetten.
  async function draft(req, res, coach, url) {
    const klant = await klantVan(coach, url.searchParams.get('client'));
    const rij = uitkomst(await serverClient.from('client_reports')
      .select('id,period_from,period_to,template,status,spec,paginas,pdf_bytes,pdf_sha256,created_at')
      .eq('user_id', klant.id).eq('status', 'concept').is('superseded_at', null).is('approved_at', null)
      .order('created_at', { ascending: false }).limit(1).maybeSingle(), 'Het concept kon niet worden geladen.');
    return antwoord(res, 200, { ok: true, data: { concept: rij || null } });
  }

  // --- stand van de omgeving -------------------------------------------------------------
  // Vertelt of de mail klaarstaat en of de rapporttabel er al is. Zonder die tabel zou de
  // werkruimte een raadselachtige serverfout geven; nu staat er wat er moet gebeuren.
  // Vraagt een aangemelde coach, net als elke andere route: wat hier ontbreekt is
  // infrastructuur, en dat hoort een willekeurige bezoeker niet te kunnen uitlezen.
  async function status(req, res) {
    const instellingen = mailInstellingen(env);
    let database = { klaar: true, reden: null };
    const proef = await serverClient.from('client_reports').select('id').limit(1);
    if (proef?.error) {
      database = {
        klaar: false,
        reden: /schema cache|does not exist|PGRST205/i.test(String(proef.error.message))
          ? 'De rapporttabel staat nog niet in de database. De migratiebatch moet nog in de SQL Editor geplakt worden.'
          : 'De rapporttabel is niet bereikbaar.',
      };
    }
    return antwoord(res, 200, { ok: true, data: { mail: { klaar: instellingen.klaar, ontbreekt: instellingen.ontbreekt }, database } });
  }

  const ROUTES = {
    'POST/download': download, 'POST/preview': preview, 'POST/approve': approve, 'POST/send': send,
    'GET/pdf': pdf, 'GET/history': history, 'GET/draft': draft, 'GET/status': status,
  };

  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      const actie = url.pathname.replace(/.*\/report\/?/, '').replace(/\/+$/, '');
      const route = ROUTES[`${req.method}/${actie}`];
      if (!route) fout(405, 'METHOD_NOT_ALLOWED', 'Deze actie bestaat niet op dit adres.');
      const coach = await aanmelder(req);
      await route(req, res, coach, url);
    } catch (probleem) {
      const bekend = probleem instanceof RapportFout;
      const status = bekend ? probleem.status : 500;
      // Geen rapportinhoud of klantgegevens in een technische foutmelding.
      antwoord(res, status, { ok: false, error: {
        code: bekend ? probleem.code : 'SERVER_ERROR',
        message: bekend ? probleem.message : 'Het rapport kon niet worden verwerkt. Probeer het zo opnieuw.',
        retryable: status >= 500,
      } });
    }
  };
}
