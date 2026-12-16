// Verzending van het voortgangsrapport als echte PDF-bijlage, over SMTP.
//
// Waarom SMTP en geen aparte maildienst: Maxime verstuurt de inlogcodes al via SMTP op zijn
// eigen domein. Dezelfde gegevens hergebruiken betekent geen nieuwe dienst, geen nieuw
// domein om te verifiëren en geen tweede afzender waar klanten aan moeten wennen.
//
// Zonder configuratie doet deze module niets en zegt ze dat ook. Een geslaagde verzending
// tonen terwijl er niets vertrok, is het ergste wat hier kan gebeuren.

export class MailNietGeconfigureerd extends Error {
  constructor(ontbreekt) {
    super('De mailinstellingen ontbreken, dus er is niets verstuurd.');
    this.code = 'MAIL_CONFIG_REQUIRED';
    this.ontbreekt = ontbreekt;
  }
}
export class MailOnzeker extends Error {
  constructor(boodschap) {
    super(boodschap);
    this.code = 'MAIL_UNCERTAIN';
  }
}

export const MAIL_VARIABELEN = [
  { naam: 'MDK_SMTP_HOST', uitleg: 'Bijvoorbeeld smtp.gmail.com' },
  { naam: 'MDK_SMTP_PORT', uitleg: '465 voor TLS, 587 voor STARTTLS', optioneel: true },
  { naam: 'MDK_SMTP_USER', uitleg: 'Het e-mailadres waarmee je aanmeldt' },
  { naam: 'MDK_SMTP_PASS', uitleg: 'Het app-wachtwoord, niet je gewone wachtwoord' },
  { naam: 'MDK_MAIL_FROM', uitleg: 'Afzender, bijvoorbeeld MDK Personal Coaching <info@example.com>' },
  { naam: 'MDK_MAIL_REPLY_TO', uitleg: 'Waar antwoorden heen gaan', optioneel: true },
];

/** Leest de instellingen. Geeft `klaar: false` met de ontbrekende namen in plaats van te gooien,
 *  zodat de werkruimte eerlijk kan tonen wat er nog moet gebeuren. */
export function mailInstellingen(env = process.env) {
  const ontbreekt = MAIL_VARIABELEN.filter(v => !v.optioneel && !String(env[v.naam] || '').trim()).map(v => v.naam);
  if (ontbreekt.length) return { klaar: false, ontbreekt };
  const poort = Number(env.MDK_SMTP_PORT || 465);
  return {
    klaar: true,
    ontbreekt: [],
    host: String(env.MDK_SMTP_HOST).trim(),
    port: Number.isInteger(poort) && poort > 0 && poort < 65536 ? poort : 465,
    secure: (Number(env.MDK_SMTP_PORT || 465)) === 465,
    user: String(env.MDK_SMTP_USER).trim(),
    pass: String(env.MDK_SMTP_PASS),
    from: String(env.MDK_MAIL_FROM).trim(),
    replyTo: String(env.MDK_MAIL_REPLY_TO || '').trim() || null,
  };
}

const ontsnap = waarde => String(waarde ?? '').replace(/[&<>"']/g, teken => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[teken]));

/** Het bericht dat de klant leest. Kort, in MDK-stijl, met een tekstversie naast de HTML.
 *  De PDF is de bijlage; de tekst verwijst ernaar zonder hem samen te vatten. */
export function bouwBericht({ naam, periode, onderwerp, bericht, bestandsnaam }) {
  const aanhef = naam ? `Dag ${naam},` : 'Dag,';
  const kern = String(bericht || '').trim() || 'Hierbij je voortgangsrapport. Je vindt het als PDF in bijlage.';
  const slot = 'Tot binnenkort,\nMaxime';
  const tekst = [aanhef, '', kern, '', `Periode: ${periode}`, `Bijlage: ${bestandsnaam}`, '', slot].join('\n');
  const alinea = kern.split(/\n{2,}/).map(deel => `<p style="margin:0 0 16px;">${ontsnap(deel).replace(/\n/g, '<br>')}</p>`).join('');
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>${ontsnap(onderwerp)}</title></head>
<body style="margin:0;padding:24px;background:#0a0b0b;color:#f5f2e9;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;">
<div style="max-width:560px;margin:0 auto;">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;color:#c8aa67;text-transform:uppercase;">MDK Personal Coaching</p>
<p style="margin:0 0 24px;font-size:11px;letter-spacing:1px;color:#aaa9a2;text-transform:uppercase;">Meer dan krachttraining</p>
<p style="margin:0 0 16px;">${ontsnap(aanhef)}</p>
${alinea}
<p style="margin:24px 0 6px;color:#aaa9a2;font-size:13px;">Periode: ${ontsnap(periode)}</p>
<p style="margin:0 0 24px;color:#aaa9a2;font-size:13px;">Je rapport zit als PDF in bijlage: ${ontsnap(bestandsnaam)}</p>
<p style="margin:0;">Tot binnenkort,<br>Maxime</p>
</div></body></html>`;
  return { tekst, html };
}

/**
 * Verstuurt het rapport. Gooit MailNietGeconfigureerd wanneer de instellingen ontbreken en
 * MailOnzeker wanneer de verbinding wegvalt nadat het bericht al onderweg kon zijn.
 * @returns {Promise<{messageId: string|null, aanvaard: string[]}>}
 */
export async function verstuurRapport({ ontvanger, onderwerp, bericht, naam, periode, bestandsnaam, pdf }, {
  env = process.env, maakTransport = null, tijdslimiet = 30000,
} = {}) {
  const instellingen = mailInstellingen(env);
  if (!instellingen.klaar) throw new MailNietGeconfigureerd(instellingen.ontbreekt);
  if (!Buffer.isBuffer(pdf) || !pdf.length) throw new Error('De bijlage ontbreekt; er is niets verstuurd.');

  const bouwer = maakTransport || (async () => {
    const { default: nodemailer } = await import('nodemailer');
    return nodemailer.createTransport({
      host: instellingen.host, port: instellingen.port, secure: instellingen.secure,
      auth: { user: instellingen.user, pass: instellingen.pass },
      connectionTimeout: tijdslimiet, greetingTimeout: tijdslimiet, socketTimeout: tijdslimiet,
    });
  });
  const transport = await bouwer(instellingen);
  const { tekst, html } = bouwBericht({ naam, periode, onderwerp, bericht, bestandsnaam });
  try {
    const uitkomst = await transport.sendMail({
      from: instellingen.from,
      to: ontvanger,
      replyTo: instellingen.replyTo || undefined,
      subject: onderwerp,
      text: tekst,
      html,
      attachments: [{ filename: bestandsnaam, content: pdf, contentType: 'application/pdf' }],
    });
    return { messageId: uitkomst?.messageId || null, aanvaard: uitkomst?.accepted || [] };
  } catch (fout) {
    // Een time-out of afgebroken verbinding betekent niet dat er niets vertrok. De server
    // kan het bericht al aanvaard hebben; blind opnieuw proberen zou dan dubbel sturen.
    const code = String(fout?.code || '');
    // EENVELOPE hoort hier bewust NIET bij: die code komt juist wanneer de mailserver de
    // envelop definitief weigerde (onbekende ontvanger bijvoorbeeld). Er is dan zeker niets
    // aangenomen, dus dat is een gewone mislukking die opnieuw geprobeerd mag worden.
    if (['ETIMEDOUT', 'ESOCKET', 'ECONNRESET'].includes(code) || /timeout|timed out/i.test(String(fout?.message))) {
      throw new MailOnzeker('De verbinding met de mailserver viel weg terwijl het bericht onderweg kon zijn. Controleer je verzonden items voor je opnieuw probeert.');
    }
    throw fout;
  } finally {
    try { transport.close?.(); } catch { /* sluiten mag mislukken */ }
  }
}
