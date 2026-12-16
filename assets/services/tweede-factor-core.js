import { AppError } from './core.js';
// Tweede stap bij het aanmelden van coaches en beheerders (26/11/2026, beslissing Maxime): na het wachtwoord of de
// mailcode een code van 6 cijfers uit een app op de telefoon (TOTP: Apple Wachtwoorden, Google Authenticator,
// 1Password). Supabase geeft de sessie daarna niveau aal2; de databank kan dat eisen.
// - stand(): op welk niveau de sessie staat en of er al een ingestelde code is.
// - startInstellen(): een nieuwe code klaarzetten (QR-code + geheim). Halve pogingen van eerder worden eerst gewist.
// - bevestig(factorId, code): de code uit de app nakijken. Lukt dat, dan staat de sessie op aal2.
export const UITGEVER = 'Meer Dan Krachttraining';
const zesCijfers = waarde => {
  const code = String(waarde ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) throw new AppError('Vul de 6 cijfers uit je app in.', 'CODE_VORM');
  return code;
};
export function createTweedeFactor(client) {
  const mfa = () => { if (!client?.auth?.mfa) throw new AppError('De testomgeving is nog niet geconfigureerd.', 'CONFIG_REQUIRED'); return client.auth.mfa; };
  async function stand() {
    const niveau = await mfa().getAuthenticatorAssuranceLevel();
    if (niveau?.error || !niveau?.data) throw new AppError('Je beveiligingsstatus kon niet worden gecontroleerd. Probeer opnieuw.', 'STAND_ONBEKEND');
    const lijst = await mfa().listFactors();
    if (lijst?.error) throw new AppError('Je beveiligingsstatus kon niet worden gecontroleerd. Probeer opnieuw.', 'STAND_ONBEKEND');
    const totp = (Array.isArray(lijst?.data?.all) ? lijst.data.all : []).filter(f => f?.factor_type === 'totp');
    return {
      niveau: niveau.data.currentLevel,
      actief: totp.find(f => f.status === 'verified') || null,
      onaf: totp.filter(f => f.status !== 'verified'),
    };
  }
  async function startInstellen() {
    const huidig = await stand();
    if (huidig.actief) throw new AppError('Je hebt al een code ingesteld. Vul de code uit je app in.', 'AL_INGESTELD');
    for (const oud of huidig.onaf) await mfa().unenroll({ factorId: oud.id });
    const uit = await mfa().enroll({ factorType: 'totp', friendlyName: `Coach ${new Date().toISOString().slice(0, 10)}`, issuer: UITGEVER });
    if (uit?.error?.status === 429) throw new AppError('Te veel pogingen. Wacht even en probeer opnieuw.', 'RATE_LIMIT');
    const totp = uit?.data?.totp;
    if (uit?.error || !uit?.data?.id || !totp?.qr_code || !totp?.secret) throw new AppError('De code kon niet worden klaargezet. Probeer opnieuw.', 'INSTELLEN_MISLUKT');
    return { factorId: uit.data.id, qr: totp.qr_code, geheim: totp.secret };
  }
  async function bevestig(factorId, waarde) {
    const code = zesCijfers(waarde);
    if (!factorId) throw new AppError('Begin opnieuw met inloggen.', 'GEEN_FACTOR');
    const uit = await mfa().challengeAndVerify({ factorId: String(factorId), code });
    if (uit?.error?.status === 429 || uit?.error?.code === 'over_request_rate_limit') throw new AppError('Te veel pogingen. Wacht even en probeer opnieuw.', 'RATE_LIMIT');
    if (uit?.error?.code === 'mfa_verification_failed' || uit?.error?.code === 'mfa_challenge_expired' || uit?.error?.status === 422) throw new AppError('Deze code klopt niet. Vul de code in die nu in je app staat.', 'CODE_FOUT');
    if (uit?.error || !uit?.data) throw new AppError('De code kon niet worden nagekeken. Probeer opnieuw.', 'BEVESTIGEN_MISLUKT');
    return { ok: true };
  }
  const api = { stand, startInstellen, bevestig };
  return Object.fromEntries(Object.entries(api).map(([naam, fn]) => [naam, async (...args) => {
    try { return await fn(...args); }
    catch (error) { if (error instanceof AppError) throw error; throw new AppError('De inlogservice is niet bereikbaar. Probeer opnieuw.', 'NETWORK_ERROR'); }
  }]));
}
