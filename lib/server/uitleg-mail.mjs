// Uitlegmails (bouwplan stap 4, 26/11/2026):
// - klant: welkom, wie je coach is, hoe je inlogt (mailcode) en hoe je de app op je beginscherm zet;
// - coach: welkom, hoe je de eerste keer inlogt (mailcode, wachtwoord kiezen, QR-code scannen).
// Verstuurd met dezelfde SMTP-instellingen als het voortgangsrapport (report-mail.mjs). Ontbreken die, dan vertrekt er
// niets en zegt de server dat ook: een geslaagde verzending tonen terwijl er niets vertrok, is het ergste wat kan gebeuren.
// De klantmail is zwart-geel zoals de klant-app, de coachmail zwart-goud zoals de coachomgeving. Het logo is een
// afbeelding, nooit tekst. Antwoorden op een klantmail gaan naar zijn coach.
import { mailInstellingen, MailNietGeconfigureerd, MailOnzeker } from './report-mail.mjs';

export const STANDAARD_APP_URL = 'https://app.example.com';
export const appUrl = (env = process.env) => {
  const ruw = String(env.MDK_APP_URL || '').trim().replace(/\/+$/, '');
  try { const u = new URL(ruw); if (u.protocol === 'https:' && !u.search && !u.hash) return u.origin + u.pathname.replace(/\/+$/, ''); } catch { /* standaard */ }
  return STANDAARD_APP_URL;
};
const ontsnap = waarde => String(waarde ?? '').replace(/[&<>"']/g, teken => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[teken]));
// Een naam komt in een onderwerpregel en een aanhef: geen regelovergangen of stuurtekens.
const schoon = waarde => String(waarde ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

const KLEUR = {
  klant: { achter: '#0f0f0f', vlak: '#181818', tekst: '#f5f2e9', zacht: '#aaa9a2', accent: '#f9d441', knopTekst: '#0f0f0f' },
  coach: { achter: '#0a0b0b', vlak: '#141515', tekst: '#f5f2e9', zacht: '#aaa9a2', accent: '#c8aa67', knopTekst: '#0a0b0b' },
};

// Eén opbouw voor beide mails: logo, aanhef, alinea's, een knop, genummerde stappen, slot.
function opmaak({ soort, url, onderwerp, aanhef, alineas, knop, blokken, slot }) {
  const k = KLEUR[soort];
  const p = tekst => `<p style="margin:0 0 16px;">${tekst}</p>`;
  const blokHtml = blokken.map(({ titel, stappen }) => `<div style="margin:24px 0 0;padding:18px 20px;background:${k.vlak};border-radius:12px;">`
    + `<p style="margin:0 0 10px;font-size:12px;letter-spacing:1.5px;color:${k.accent};text-transform:uppercase;font-weight:bold;">${ontsnap(titel)}</p>`
    + `<ol style="margin:0;padding:0 0 0 20px;">${stappen.map(s => `<li style="margin:0 0 6px;">${ontsnap(s)}</li>`).join('')}</ol></div>`).join('');
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${ontsnap(onderwerp)}</title></head>
<body style="margin:0;padding:24px 16px;background:${k.achter};color:${k.tekst};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;">
<div style="max-width:560px;margin:0 auto;">
<img src="${ontsnap(url)}/assets/icons/logo-mdk.png" width="112" height="80" alt="MDK" style="display:block;margin:0 0 20px;border:0;">
<p style="margin:0 0 24px;font-size:11px;letter-spacing:2px;color:${k.zacht};text-transform:uppercase;">Meer Dan Krachttraining</p>
${p(ontsnap(aanhef))}
${alineas.map(a => p(ontsnap(a))).join('\n')}
<p style="margin:24px 0 8px;"><a href="${ontsnap(knop.href)}" style="display:inline-block;padding:14px 26px;background:${k.accent};color:${k.knopTekst};border-radius:10px;text-decoration:none;font-weight:bold;letter-spacing:1px;text-transform:uppercase;font-size:13px;">${ontsnap(knop.tekst)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:${k.zacht};">${ontsnap(knop.href)}</p>
${blokHtml}
<p style="margin:28px 0 0;">${slot.map(ontsnap).join('<br>')}</p>
</div></body></html>`;
  const tekst = [aanhef, '', ...alineas.flatMap(a => [a, '']), `${knop.tekst}: ${knop.href}`, '',
    ...blokken.flatMap(({ titel, stappen }) => [titel.toUpperCase(), ...stappen.map((s, i) => `${i + 1}. ${s}`), '']), ...slot].join('\n');
  return { onderwerp, tekst, html };
}

export function bouwKlantUitleg({ voornaam, coachNaam, zaakNaam, env = process.env }) {
  const url = appUrl(env), naam = schoon(voornaam), coach = schoon(coachNaam) || 'je coach', zaak = schoon(zaakNaam);
  return opmaak({
    soort: 'klant', url, onderwerp: 'Welkom bij Meer Dan Krachttraining',
    aanhef: naam ? `Dag ${naam},` : 'Dag,',
    alineas: [
      `Welkom! ${coach}${zaak && zaak !== 'Meer Dan Krachttraining' ? ` van ${zaak}` : ''} is je coach. In de app log je je dag, je voeding en je trainingen, en ziet je coach hoe het gaat.`,
      'Je hebt geen wachtwoord nodig: je logt in met een code die je per mail krijgt.',
    ],
    knop: { tekst: 'Open de app', href: `${url}/app/login.html` },
    blokken: [
      { titel: 'Zo log je in', stappen: ['Open de app met de knop hierboven.', 'Vul dit e-mailadres in en tik op Doorgaan.', 'Je krijgt een mail met een code van 6 cijfers. Vul die in.'] },
      { titel: 'Op je iPhone', stappen: ['Open de app in Safari.', 'Tik op het deelicoon (vierkant met pijl).', 'Kies "Zet op beginscherm" en tik op Voeg toe.', 'Open de app voortaan via het icoon en log daar één keer in.'] },
      { titel: 'Op Android', stappen: ['Open de app in Chrome.', 'Tik op ⋮ rechtsboven.', 'Kies "App installeren" of "Toevoegen aan startscherm".'] },
    ],
    slot: ['Vragen? Antwoord gewoon op deze mail.', '', `Tot snel,`, coach],
  });
}

export function bouwCoachWelkom({ voornaam, zaakNaam, door, env = process.env }) {
  const url = appUrl(env), naam = schoon(voornaam), zaak = schoon(zaakNaam), afzender = schoon(door) || 'Meer Dan Krachttraining';
  return opmaak({
    soort: 'coach', url, onderwerp: 'Je coachaccount bij Meer Dan Krachttraining',
    aanhef: naam ? `Dag ${naam},` : 'Dag,',
    alineas: [
      `Je bent toegevoegd als coach${zaak && zaak !== 'Meer Dan Krachttraining' ? ` bij ${zaak}` : ''} in de app van Meer Dan Krachttraining. Daar volg je je klanten op: hun logboek, voeding, trainingen en voortgang.`,
      'De eerste keer inloggen duurt twee minuten. Hou je telefoon bij de hand.',
    ],
    knop: { tekst: 'Naar de coachomgeving', href: `${url}/coach/login.html` },
    blokken: [
      { titel: 'De eerste keer', stappen: ['Open de coachomgeving met de knop hierboven.', 'Vul dit e-mailadres in en kies "Inloggen met mailcode".', 'Vul de code uit je mail in.', 'Kies een wachtwoord van minstens 8 tekens.', 'Scan de QR-code met Apple Wachtwoorden, Google Authenticator of 1Password, en vul de 6 cijfers in.'] },
      { titel: 'Daarna', stappen: ['E-mailadres en wachtwoord.', 'De 6 cijfers die op dat moment in je app staan.'] },
    ],
    slot: ['Telefoon kwijt? Laat het je beheerder weten: die wist je code en je scant een nieuwe.', '', 'Welkom,', afzender],
  });
}

/**
 * Verstuurt één bericht. Gooit MailNietGeconfigureerd zonder instellingen, en MailOnzeker wanneer de verbinding
 * wegvalt nadat het bericht al onderweg kon zijn (dan niet blind opnieuw proberen).
 */
export async function verstuurMail({ ontvanger, onderwerp, tekst, html, antwoordAan = null }, { env = process.env, maakTransport = null, tijdslimiet = 30000 } = {}) {
  const instellingen = mailInstellingen(env);
  if (!instellingen.klaar) throw new MailNietGeconfigureerd(instellingen.ontbreekt);
  const bouwer = maakTransport || (async () => {
    const { default: nodemailer } = await import('nodemailer');
    return nodemailer.createTransport({ host: instellingen.host, port: instellingen.port, secure: instellingen.secure, auth: { user: instellingen.user, pass: instellingen.pass }, connectionTimeout: tijdslimiet, greetingTimeout: tijdslimiet, socketTimeout: tijdslimiet });
  });
  const transport = await bouwer(instellingen);
  try {
    const uit = await transport.sendMail({ from: instellingen.from, to: ontvanger, replyTo: antwoordAan || instellingen.replyTo || undefined, subject: onderwerp, text: tekst, html });
    return { messageId: uit?.messageId || null, aanvaard: uit?.accepted || [] };
  } catch (fout) {
    const code = String(fout?.code || '');
    if (['ETIMEDOUT', 'ESOCKET', 'ECONNRESET'].includes(code) || /timeout|timed out/i.test(String(fout?.message))) throw new MailOnzeker('De verbinding met de mailserver viel weg terwijl de mail onderweg kon zijn.');
    throw fout;
  } finally {
    try { transport.close?.(); } catch { /* sluiten mag mislukken */ }
  }
}

// Wat er met de mail gebeurde, als één woord voor de browser. Een mislukte mail laat het aanmaken van het account
// nooit mislukken: het account bestaat, de mail kan opnieuw.
export async function probeerMail(stuur, bericht) {
  try { await stuur(bericht); return 'verstuurd'; }
  catch (fout) {
    if (fout instanceof MailNietGeconfigureerd || fout?.code === 'MAIL_CONFIG_REQUIRED') return 'niet_ingesteld';
    if (fout instanceof MailOnzeker || fout?.code === 'MAIL_UNCERTAIN') return 'onzeker';
    return 'mislukt';
  }
}
export const MAIL_MELDING = Object.freeze({
  verstuurd: 'De uitlegmail is verstuurd.',
  niet_ingesteld: 'De mail is niet verstuurd: de mailinstellingen ontbreken nog.',
  onzeker: 'Het is niet zeker of de mail vertrok. Kijk je verzonden items na voor je opnieuw stuurt.',
  mislukt: 'De mail kon niet vertrekken. Probeer het later opnieuw.',
  uit: null,
});
