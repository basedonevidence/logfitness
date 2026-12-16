import { createClient } from './vendor/supabase-js.mjs';
import { AppError } from './services/core.js';
import { validateRuntime, createSessionReader } from './services/session-core.js';
import { loginAdres, redenZonderSessie } from './services/login-state.js';
import { wisNaVerlopenSessie } from './services/opslag-wissen.js';
import { maakSessieKopie, maakVerbindingsproef, indexedKopie, geheugenKopie, veiligeKopie } from './services/kopie.js';
// Geen sessie (meer): wat de app op het toestel bewaarde en opnieuw kan ophalen, gaat weg zoals bij uitloggen.
const veiligeOpslag = naam => { try { return globalThis[naam]; } catch { return null; } };
let config;
try {
  // De kop van een klantpagina haalt de configuratie al op voor de scripts geladen zijn (19/11/2026, sneller
  // laden). Staat dat antwoord klaar, dan komt er geen tweede verzoek; anders gaat het zoals voorheen.
  config = await Promise.resolve(globalThis.__mdkConfig).catch(() => null);
  if (!config || typeof config !== 'object') {
    const response = await fetch('/runtime-config.json', { cache: 'no-store' });
    if (!response.ok) throw new AppError('De inloginstellingen konden niet worden geladen. Herlaad de pagina en probeer opnieuw.', 'CONFIG_REQUIRED');
    config = await response.json();
  }
} catch (error) {
  if (error instanceof AppError) throw error;
  throw new AppError('De ontwikkelconfiguratie kon niet worden geladen. Controleer je verbinding.', 'CONFIG_REQUIRED');
}
export const runtime = validateRuntime(config);
export const SUPABASE_URL = runtime.supabaseUrl;
export const supabase = runtime.configured ? createClient(SUPABASE_URL, runtime.supabasePublishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: `mdk-v2-${new URL(SUPABASE_URL).host}-auth` }
}) : null;
// De kopie op het toestel (08/12/2026, assets/services/kopie.js): het schema en de vorige trainingen blijven te zien
// zonder verbinding. Hier staan de echte stukken; de datalaag (services/index.js) gebruikt dezelfde.
const AUTH_SLEUTEL = `mdk-v2-${new URL(SUPABASE_URL).host}-auth`;
const fabriek = (() => { try { return globalThis.indexedDB || null; } catch { return null; } })();
export const kopieOpslag = veiligeKopie(fabriek ? indexedKopie(fabriek) : geheugenKopie());
let paginaVertrekt = false;
for (const soort of ['beforeunload', 'pagehide']) globalThis.addEventListener?.(soort, () => { paginaVertrekt = true; });
globalThis.addEventListener?.('pageshow', () => { paginaVertrekt = false; });
export const zonderVerbinding = maakVerbindingsproef({ haal: (adres, opties) => fetch(adres, opties), isOnline: () => globalThis.navigator?.onLine, vertrekt: () => paginaVertrekt });
const sessieKopie = maakSessieKopie({ opslag: veiligeOpslag('localStorage'), authSleutel: AUTH_SLEUTEL, bijWissel: () => { kopieOpslag.wisAlles(); } });
export const huidigeSessie = createSessionReader(supabase, { offline: { lees: sessieKopie.lees, bewaar: sessieKopie.bewaar, zonderVerbinding } });
export async function vereisSessie({ coach = false, admin = false } = {}) {
  const session = await huidigeSessie();
  // Zeg op het inlogscherm waarom iemand daar terugkomt, anders lijkt een geldige code gewoon niet te werken.
  if (!session) { wisNaVerlopenSessie([veiligeOpslag('localStorage'), veiligeOpslag('sessionStorage')]); await Promise.race([kopieOpslag.wisAlles(), new Promise(klaar => setTimeout(klaar, 800))]); location.href = loginAdres(coach || admin ? '/coach/login.html' : '/app/login.html', redenZonderSessie(location)); return null; }
  // Wie met een tijdelijk wachtwoord binnenkwam, kiest eerst een eigen wachtwoord op het inlogscherm (24/11/2026).
  if (!coach && !admin && session.user?.user_metadata?.wachtwoord_tijdelijk === true) { location.href = '/app/login.html?wachtwoord=kiezen'; return null; }
  if (new URLSearchParams(location.search).has('na')) {
    const schoon = new URL(location.href); schoon.searchParams.delete('na');
    try { history.replaceState(history.state, '', schoon.pathname + schoon.search + schoon.hash); } catch { /* adres blijft gewoon staan */ }
  }
  if ((coach || admin) && !['coach', 'admin'].includes(session.role)) { location.href = '/app/'; return null; }
  // Coaches en beheerders loggen in met wachtwoord en een code uit hun app (26/11/2026). Zonder die tweede stap
  // (sessie op aal1) gaat het eerst terug naar het inlogscherm, dat de code vraagt of laat instellen.
  if ((coach || admin) && session.aal !== 'aal2') { location.href = loginAdres('/coach/login.html', 'code'); return null; }
  if (admin && session.role !== 'admin') { location.href = '/coach/'; return null; }
  return session;
}
