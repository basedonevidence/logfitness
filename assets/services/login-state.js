// Wat het inlogscherm moet onthouden en uitleggen, los van de DOM zodat het testbaar blijft.
//
// Een klant die zijn code correct intypt en toch op het inlogscherm terugvalt, kreeg vroeger
// geen enkele uitleg. Dat gebeurt in drie gevallen: de browser bewaart geen gegevens (op iPhone
// "Blokkeer alle cookies" in de Safari-instellingen), een inloglink was al gebruikt of verlopen,
// of iOS herstartte de beginscherm-app terwijl de klant zijn mail opende. Elke opslagtoegang
// staat in try/catch: in de eerste situatie gooit Safari al bij het lezen een fout.

export const WACHT_SLEUTEL = 'mdk2-login-wacht';
export const WACHT_GELDIG_MS = 15 * 60 * 1000;

export const MELDINGEN = Object.freeze({
  opslag: 'Je browser bewaart niets voor deze site, daardoor blijf je niet ingelogd. Op iPhone: open Instellingen > Apps > Safari > Geavanceerd (zie je geen Apps, tik dan meteen op Safari) en zet "Blokkeer alle cookies" uit. Sluit daarna de app, open ze opnieuw en log in.',
  link: 'Deze link uit je mail is al gebruikt of verlopen. Vraag hierboven een inlogcode aan.',
  code: 'Vul de code uit je app in om verder te gaan.',
  sessie: 'Je code klopte, maar je bleef niet ingelogd. Sluit de app, open ze opnieuw en vraag een nieuwe code aan. Lukt het dan nog altijd niet, laat het je coach weten.',
});

// Safari en de app op het beginscherm onthouden een inlog los van elkaar. Wie in Safari inlogt
// en daarna het icoon opent, staat daar opnieuw voor het inlogscherm.
export const ICOON_TIP = 'Gebruik je MDK via het icoon op je beginscherm? Log dan daar in. Safari en het icoon onthouden je inlog los van elkaar.';
export function toonIcoonTip({ userAgent = '', platform = '', maxTouchPoints = 0, standalone = false } = {}) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return ios && !standalone;
}

export function opslagWerkt(opslag) {
  try {
    if (!opslag) return false;
    const proef = 'mdk2-opslagproef';
    opslag.setItem(proef, '1');
    const terug = opslag.getItem(proef);
    opslag.removeItem(proef);
    return terug === '1';
  } catch { return false; }
}

export function leesVeilig(opslag, sleutel) {
  try { return opslag ? opslag.getItem(sleutel) : null; } catch { return null; }
}

export function bewaarWachtendeCode(opslag, email, nu = Date.now()) {
  try { opslag?.setItem(WACHT_SLEUTEL, JSON.stringify({ email, op: nu })); } catch { /* opslag geblokkeerd */ }
}

// Terug naar het e-mailveld: de code blijft geldig, dus een te snelle nieuwe aanvraag mag hem nog
// gebruiken. Alleen het automatisch terugzetten van de codestap valt weg.
export function markeerTerug(opslag) {
  try {
    const waarde = JSON.parse(opslag?.getItem(WACHT_SLEUTEL) || 'null');
    if (waarde && typeof waarde === 'object') opslag.setItem(WACHT_SLEUTEL, JSON.stringify({ ...waarde, terug: true }));
  } catch { /* opslag geblokkeerd of onleesbaar */ }
}

export function leesWachtendeCode(opslag, nu = Date.now(), geldigMs = WACHT_GELDIG_MS) {
  try {
    const waarde = JSON.parse(opslag?.getItem(WACHT_SLEUTEL) || 'null');
    if (!waarde || typeof waarde.email !== 'string' || !waarde.email || typeof waarde.op !== 'number') return null;
    if (nu - waarde.op < 0 || nu - waarde.op >= geldigMs) { wisWachtendeCode(opslag); return null; }
    return { email: waarde.email, op: waarde.op, terug: waarde.terug === true };
  } catch { return null; }
}

export function wisWachtendeCode(opslag) {
  try { opslag?.removeItem(WACHT_SLEUTEL); } catch { /* opslag geblokkeerd */ }
}

// Supabase zet een mislukte link als #error=...&error_code=... achter het adres.
export function linkFoutUitHash(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  return params.get('error_code') || params.get('error') ? 'link' : null;
}

// Waarom stuurt een pagina zonder sessie naar het inlogscherm? Geen reden = gewoon uitgelogd.
export function redenZonderSessie({ hash = '', search = '' } = {}) {
  if (linkFoutUitHash(hash)) return 'link';
  if (new URLSearchParams(String(search).replace(/^\?/, '')).get('na') === 'login') return 'sessie';
  return null;
}

export function loginAdres(basis, reden) {
  return reden && MELDINGEN[reden] ? `${basis}?reden=${reden}` : basis;
}

export function meldingVoorReden(search) {
  const reden = new URLSearchParams(String(search || '').replace(/^\?/, '')).get('reden');
  // Geen Object.hasOwn: dat ontbreekt op iPhones met iOS ouder dan 15.4.
  return reden && Object.prototype.hasOwnProperty.call(MELDINGEN, reden) ? MELDINGEN[reden] : null;
}
