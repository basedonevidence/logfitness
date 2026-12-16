import { AppError, resultData } from './core.js';
export function validateRuntime(input) {
  if (!input || !['local', 'staging'].includes(input.mode) || typeof input.configured !== 'boolean') throw new AppError('De ontwikkelconfiguratie is ongeldig.', 'CONFIG_INVALID');
  let url;
  try { url = new URL(input.supabaseUrl); } catch { throw new AppError('Het databaseadres ontbreekt of is ongeldig.', 'CONFIG_INVALID'); }
  const host = url.hostname;
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash || host === 'geblokkeerdeproductie.supabase.co' || (input.mode === 'local' && !['localhost', '127.0.0.1', '[::1]'].includes(host)) || (input.mode === 'staging' && url.protocol !== 'https:')) throw new AppError('Onveilige ontwikkelconfiguratie geblokkeerd.', 'CONFIG_UNSAFE');
  const key = input.supabasePublishableKey;
  if (input.configured) {
    let publicKey = typeof key === 'string' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
    if (!publicKey && typeof key === 'string') {
      try {
        const parts = key.split('.');
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        publicKey = parts.length === 3 && payload.role === 'anon';
      } catch { /* Only public browser keys are accepted. */ }
    }
    if (!publicKey) throw new AppError('Alleen een publieke databasesleutel is toegestaan.', 'CONFIG_UNSAFE');
  }
  return Object.freeze({ mode: input.mode, configured: input.configured, supabaseUrl: url.origin, supabasePublishableKey: input.configured ? key : '' });
}
// De antwoorden waarmee de aanmelddienst zegt dat een sessie niet meer bestaat: uitgelogd op een ander toestel,
// ingetrokken, of verlopen door de ingestelde sessieduur.
const SESSIE_WEG = ['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used'];
export const sessieIsWeg = fout => Boolean(fout) && (SESSIE_WEG.includes(fout.code) || fout.name === 'AuthSessionMissingError');
// offline (08/12/2026): { lees, bewaar, zonderVerbinding, wachtMs } uit assets/services/kopie.js. Staat er op het toestel
// een eerder bevestigde aanmelding van een klant en is de server niet bereikbaar, dan geeft de lezer die terug met
// offline: true, zodat de klant zijn schema uit de kopie kan zien. Zegt de server zelf nee, dan geldt dat altijd.
const TE_TRAAG = Symbol('te traag');
const binnenTijd = (belofte, ms) => { let klok; return Promise.race([belofte, new Promise((_, mis) => { klok = setTimeout(() => mis(TE_TRAAG), ms); })]).finally(() => clearTimeout(klok)); };
const SERVER_ZEI_NEE = ['AUTH_UNCONFIRMED', 'FORBIDDEN', '42501', 'CONFIG_REQUIRED'];
export function createSessionReader(client, { geldigMs = 30000, nu = () => Date.now(), offline = null } = {}) {
  async function getSession() {
    if (!client) return null;
    // Is de sessie verlopen of ingetrokken, dan mislukt het vernieuwen hier al en geeft de aanmelddienst een fout in
    // plaats van een lege sessie (nagemeten op 27/11/2026). Dat is "niet aangemeld", geen storing: zonder deze regel
    // kreeg de klant een foutmelding en pas na herladen het inlogscherm.
    const geladen = await client.auth.getSession();
    if (sessieIsWeg(geladen?.error)) return null;
    const data = resultData(geladen, 'Je sessie kon niet worden geladen. Probeer opnieuw.');
    if (!data?.session) return null;
    // Het profiel wordt tegelijk met de bevestiging opgevraagd (19/11/2026, sneller laden): één ronde naar de
    // databank minder per pagina. De databank geeft een profiel alleen aan wie er recht op heeft, en het antwoord
    // wordt pas gebruikt nadat de bevestiging geslaagd is en dezelfde gebruiker noemt. De volgorde van de
    // controles en van de fouten is die van voorheen.
    const profielVraag = Promise.resolve().then(() => client.from('profiles').select('id,email,voornaam,role,coach_id').eq('id', data.session.user.id).single()).then(antwoord => ({ antwoord }), fout => ({ fout }));
    const verified = await client.auth.getUser();
    if (sessieIsWeg(verified.error)) return null;
    const user = resultData(verified, 'Je sessie kon niet worden bevestigd. Log zo nodig opnieuw in.')?.user;
    if (!user || user.id !== data.session.user.id) throw new AppError('Je sessie kon niet worden bevestigd. Log opnieuw in.', 'AUTH_UNCONFIRMED');
    const gelezen = await profielVraag;
    if (gelezen.fout) throw gelezen.fout;
    const profile = resultData(gelezen.antwoord, 'Je toegangsprofiel kon niet geladen worden.');
    const role = profile?.role === 'klant' ? 'client' : profile?.role;
    if (!['client', 'coach', 'admin'].includes(role)) throw new AppError('Je account heeft geen geldige toegangsrol.', 'FORBIDDEN');
    const assurance = resultData(await client.auth.mfa.getAuthenticatorAssuranceLevel(), 'Je beveiligingsstatus kon niet worden gecontroleerd.');
    if (!['aal1', 'aal2'].includes(assurance?.currentLevel)) throw new AppError('Je beveiligingsstatus ontbreekt. Log opnieuw in.', 'AUTH_UNCONFIRMED');
    return { session: data.session, user, email: user.email, role, aal: assurance.currentLevel, profile };
  }
  // Elke query begint met een sessiecontrole, en die kost twee netwerkcalls: auth.getUser
  // en het profiel. Het coachdashboard doet er honderden kort na elkaar, dus betaalde het
  // die prijs per query. Een bevestigde sessie blijft daarom kort geldig en gelijktijdige
  // aanvragen delen dezelfde verificatie. Een fout of een ontbrekende sessie wordt nooit
  // bewaard: die eerste is goedkoop (geen netwerkcall) en de tweede moet opnieuw proberen.
  const lees = async () => {
    let terugval = null;
    try { terugval = offline?.lees?.() || null; } catch { terugval = null; }
    try {
      // Met een terugval op zak wacht de klant niet eindeloos op een verbinding die er half is.
      const sessie = await (terugval ? binnenTijd(getSession(), offline.wachtMs ?? 8000) : getSession());
      if (sessie) { try { offline?.bewaar?.(sessie); } catch { /* geen kopie, de sessie zelf is goed */ } }
      return sessie;
    }
    catch (error) {
      if (terugval && !(error instanceof AppError && SERVER_ZEI_NEE.includes(error.code))) {
        let weg = error === TE_TRAAG;
        if (!weg) { try { weg = await offline.zonderVerbinding(); } catch { weg = false; } }
        if (weg) return terugval;
      }
      if (error instanceof AppError) throw error;
      throw new AppError('Je sessie kon niet worden gecontroleerd. Controleer je verbinding en probeer opnieuw.', 'NETWORK_ERROR');
    }
  };
  let bewaard = null, lopend = null, ronde = 0;
  const lezer = async () => {
    if (bewaard && nu() - bewaard.op < geldigMs) return bewaard.sessie;
    if (lopend) return lopend;
    const mijn = ronde;
    lopend = lees().then(sessie => {
      // Werd de sessie tijdens deze lezing vergeten, bijvoorbeeld door uitloggen, dan
      // gaat dit antwoord over een sessie die niet meer geldt en mag het niet alsnog
      // in de cache belanden.
      if (mijn === ronde && sessie) bewaard = { op: nu(), sessie };
      return sessie;
    }).finally(() => { if (mijn === ronde) lopend = null; });
    return lopend;
  };
  lezer.vergeet = () => { ronde++; bewaard = null; lopend = null; };
  return lezer;
}
