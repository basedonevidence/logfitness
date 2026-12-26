import { AppError, resultData } from './core.js';
function emailAddress(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Vul een geldig e-mailadres in.', 'VALIDATION');
  return email;
}
function otpCode(value) {
  const code = String(value || '').trim();
  if (!/^\d{6,8}$/.test(code)) throw new AppError( 'Vul de code uit je mail in (6 tot 8 cijfers).', 'VALIDATION');
  return code;
}
// Wachtwoord als tweede weg naast de mailcode (24/11/2026), voor klanten bij wie de code niet aankomt. Een tijdelijk
// wachtwoord zet de beheerder; user_metadata.wachtwoord_tijdelijk vraagt dan bij de eerste aanmelding een eigen
// keuze (assets/features/auth/login.js en vereisSessie in assets/supabase.js). De databank eist zelf minstens 6
// tekens; een eigen wachtwoord moet er hier 8 hebben. Boven 72 tekens kapt de versleuteling af.
export const WACHTWOORD_MIN = 8, WACHTWOORD_MAX = 72;
export function nieuwWachtwoordFout(nieuw, herhaal) {
  const wachtwoord = String(nieuw ?? '');
  if (wachtwoord.length < WACHTWOORD_MIN) return 'TE_KORT';
  if (wachtwoord.length > WACHTWOORD_MAX) return 'TE_LANG';
  if (wachtwoord !== String(herhaal ?? '')) return 'NIET_GELIJK';
  return null;
}
export function createAuth(client) {
  const auth = () => { if (!client) throw new AppError('De testomgeving is nog niet geconfigureerd.', 'CONFIG_REQUIRED'); return client.auth; };
  async function logInMetWachtwoord(value, valueWachtwoord) {
    const email = emailAddress(value); const password = String(valueWachtwoord ?? '');
    if (!password) throw new AppError('Vul je wachtwoord in.', 'WACHTWOORD_LEEG');
    const result = await auth().signInWithPassword({ email, password });
    if (result.error?.status === 429 || result.error?.code === 'over_request_rate_limit') throw new AppError('Te veel pogingen. Wacht even en probeer opnieuw.', 'RATE_LIMIT');
    // Een onbekend adres, een account zonder wachtwoord en een fout wachtwoord geven dezelfde melding: of een
    // account bestaat, blijft privé.
    if (result.error?.code === 'invalid_credentials' || result.error?.status === 400) throw new AppError('E-mailadres of wachtwoord klopt niet.', 'INVALID_CREDENTIALS');
    if (result.error) throw new AppError('Inloggen is mislukt. Probeer opnieuw.', 'LOGIN_FAILED');
    const session = result.data?.session;
    if (!session) throw new AppError('Inloggen werd niet bevestigd. Probeer opnieuw.', 'AUTH_UNCONFIRMED');
    return { ok: true, user: session.user, tijdelijk: session.user?.user_metadata?.wachtwoord_tijdelijk === true };
  }
  // Voor wie al aangemeld is: een eigen wachtwoord kiezen of het wijzigen. Het merkteken van het tijdelijke
  // wachtwoord gaat in dezelfde beweging weg.
  async function kiesWachtwoord(nieuw, herhaal) {
    const fout = nieuwWachtwoordFout(nieuw, herhaal);
    if (fout) throw new AppError({ TE_KORT: 'Kies een wachtwoord van minstens 8 tekens.', TE_LANG: 'Kies een wachtwoord van hoogstens 72 tekens.', NIET_GELIJK: 'De twee wachtwoorden zijn niet gelijk.' }[fout], fout);
    // wachtwoord_gekozen: een coach die nog nooit een wachtwoord koos, moet dat eerst doen (coach/login.html).
    const result = await auth().updateUser({ password: String(nieuw), data: { wachtwoord_tijdelijk: false, wachtwoord_gekozen: true } });
    if (result.error?.code === 'same_password') throw new AppError('Kies een ander wachtwoord dan je huidige.', 'SAME_PASSWORD');
    if (result.error?.code === 'weak_password') throw new AppError('Dit wachtwoord is te zwak. Kies een langer wachtwoord.', 'WEAK_PASSWORD');
    if (result.error?.code === 'reauthentication_needed') throw new AppError('Log eerst opnieuw in en probeer het dan nog eens.', 'REAUTH');
    if (result.error || !result.data?.user) throw new AppError('Je wachtwoord kon niet worden bewaard. Probeer opnieuw.', 'SAVE_FAILED');
    return { ok: true };
  }
  async function vraagCode(value) {
    const email = emailAddress(value);
    let result;
    try { result = await auth().signInWithOtp({ email, options: { shouldCreateUser: false } }); }
    catch (error) { if (error instanceof AppError) throw error; throw new AppError('De mailservice is niet bereikbaar. Probeer opnieuw.', 'NETWORK_ERROR'); }
    // Eén code per minuut per adres ("... after 43 seconds"): de vorige is dan net verstuurd. Dat antwoord komt enkel voor een
    // bekend adres; `onderweg` laat het inlogscherm van de klant hetzelfde tonen als bij een onbekend adres.
    if (result.error?.code === 'over_email_send_rate_limit' && /after \d+ seconds?/i.test(result.error.message || '')) throw Object.assign(new AppError('Te veel pogingen. Wacht even en probeer opnieuw.', 'RATE_LIMIT'), { onderweg: true });
    if (result.error?.status === 429 || ['over_email_send_rate_limit', 'over_request_rate_limit'].includes(result.error?.code)) throw new AppError('Te veel pogingen. Wacht even en probeer opnieuw.', 'RATE_LIMIT');
    if (result.error?.code === 'signup_disabled') throw new AppError('Open eerst de uitnodigingsmail om je account te activeren. Geen uitnodiging ontvangen? Neem contact op met je beheerder.', 'INVITATION_REQUIRED');
    if (result.error?.status >= 500) throw new AppError('De mailservice kan je code nu niet versturen. Probeer later opnieuw of neem contact op met je beheerder.', 'MAIL_UNAVAILABLE');
    // Account existence stays private; transport/configuration errors stay visible. Een adres zonder account geeft
    // `otp_disabled` (422, "Signups not allowed for otp"), want we vragen nooit om een account aan te maken; een oudere
    // aanmeldserver gaf `user_not_found`.
    if (!['user_not_found', 'otp_disabled'].includes(result.error?.code)) resultData(result, 'De inlogcode kon niet worden aangevraagd. Probeer opnieuw.');
    return { ok: true };
  }
  async function verifieerCode(value, valueCode) {
    const email = emailAddress(value); const token = otpCode(valueCode);
    const data = resultData(await auth().verifyOtp({ email, token, type: 'email' }), 'Code onjuist of verlopen. Vraag zo nodig een nieuwe code aan.');
    if (!data?.session) throw new AppError('Inloggen werd niet bevestigd. Probeer opnieuw.', 'AUTH_UNCONFIRMED');
    return { ok: true, user: data.session.user };
  }
  const api = { vraagCode, verifieerCode, logInMetWachtwoord, kiesWachtwoord };
  return Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, async (...args) => {
    try { return await fn(...args); }
    catch (error) { if (error instanceof AppError) throw error; throw new AppError('De inlogservice is niet bereikbaar. Probeer opnieuw.', 'NETWORK_ERROR'); }
  }]));
}
