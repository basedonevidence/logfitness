// Het deel van de telefoonversie dat in de schermen zelf draait.
//
// De databank zit in de service worker (gsm/dienst). Een scherm stuurt zijn verzoeken daarnaartoe. Enkel wat
// naar buiten moet (een merkproduct opzoeken, AI met een eigen sleutel) loopt in het scherm: daar bewaakt de browser met
// het beleid in de pagina dat er nergens anders iets naartoe gaat.
import { CONFIG, TOESTEL, VOOR } from '../config.js';
import { nietHier } from '../dienst/handler.js';
import { toonAi, zetAiSleutel } from './sleutel.js';

const echt = globalThis.fetch.bind(globalThis);
// Een venster in een andere app (Instagram, Facebook) laat op iPhone geen service worker toe. Zonder kan de app niets bewaren.
const geenDienst = oorzaak => Object.assign(new Error('Open deze app in een gewoon venster van Safari of Chrome.', { cause: oorzaak }), { code: 'GEEN_DIENST' });
let klaar = null;
// Wachten tot de service worker dit scherm bedient. Bij het eerste bezoek is hij nog bezig met alles klaarzetten.
export function dienstKlaar() {
  klaar ||= (async () => {
    const sw = navigator.serviceWorker;
    if (!sw) throw geenDienst();
    if (sw.controller) return;
    const bediend = new Promise(verder => sw.addEventListener('controllerchange', verder, { once: true }));
    try { await sw.register('/sw.js', { scope: '/', updateViaCache: 'none' }); }
    catch (fout) { throw navigator.onLine === false ? new Error('Geen internet. Probeer het opnieuw.') : geenDienst(fout); }
    (await sw.ready).active?.postMessage('neem-over');
    if (!sw.controller) await bediend;
  })().catch(fout => { klaar = null; throw fout; });
  return klaar;
}
// Een verzoek van de Supabase-client: hetzelfde pad, maar dan bij de service worker van deze site.
async function viaDienst(invoer, opties) {
  await dienstKlaar();
  const url = new URL(invoer instanceof Request ? invoer.url : invoer), pad = VOOR + url.pathname + url.search;
  return invoer instanceof Request ? echt(new Request(pad, invoer), opties) : echt(pad, opties);
}
async function vraag(pad, body) {
  await dienstKlaar();
  const antwoord = await echt(VOOR + pad, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), tekst = await antwoord.text(), uit = tekst ? JSON.parse(tekst) : null;
  if (!antwoord.ok) throw new Error(uit?.message || 'Dit lukte niet.');
  return uit;
}
export const toestel = {
  // Zonder service worker is er hier nog nooit begonnen; dan hoeft het startscherm niet te wachten.
  async gebruiker() { return navigator.serviceWorker?.controller || (await navigator.serviceWorker?.getRegistration())?.active ? (await vraag('/sessie'))?.user || null : null; },
  begin: gegevens => vraag('/begin', gegevens),
  terugzetten: bestand => vraag('/terugzetten', bestand),
};

let client = null;
export function maakLokaleClient(createClient, storageKey) {
  toonAi();
  client = createClient(TOESTEL, CONFIG.supabasePublishableKey, {
    // De aanmelddienst van supabase-js leest haar sessie uit de databank in plaats van uit localStorage.
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey, storage: {
      async getItem() {
        // Zonder service worker is er geen sessie: elk scherm gaat dan naar het startscherm, en dat zegt wat je moet doen.
        const sessie = await vraag('/sessie').catch(fout => { if (fout.code === 'GEEN_DIENST') return null; throw fout; });
        return sessie ? JSON.stringify(sessie) : null;
      },
      async setItem() { /* de gebruiker staat al in de databank */ },
      async removeItem() { /* uitloggen bestaat niet op het toestel */ },
    } },
    global: { fetch: viaDienst },
  });
  globalThis.fetch = async (invoer, opties = {}) => {
    const url = new URL(invoer instanceof Request ? invoer.url : invoer, location.href), groep = url.origin === location.origin && /^\/api\/v2\/([a-z]+)/.exec(url.pathname)?.[1];
    if (!groep) return echt(invoer, opties);
    if (['food', 'ai', 'vraag'].includes(groep)) return (await import('./buiten.js')).naarBuiten({ groep, url, opties, client, haal: echt });
    if (!['log', 'account', 'media'].includes(groep)) return nietHier('Dit zit niet in de versie op je toestel.');
    await dienstKlaar(); const antwoord = await echt(invoer, opties);
    if (antwoord.ok && url.pathname === '/api/v2/account/verwijder') zetAiSleutel('');
    return antwoord;
  };
  // De tekeningen van de oefeningen komen op de achtergrond binnen, pas als het scherm er al even staat. Niet op het
  // startscherm: op een iPhone begin je onder het icoon, en dat heeft een eigen opslag. Dan kwamen ze twee keer binnen.
  if (globalThis.document && location.pathname !== '/app/start.html') setTimeout(() => navigator.serviceWorker?.ready.then(r => r.active?.postMessage('haal-oefeningen')).catch(() => {}), 3000);
  return client;
}
// Vraag de browser om de gegevens niet zelf op te ruimen als het toestel vol raakt.
export async function vraagBlijvendeOpslag() {
  try { return await navigator.storage?.persist?.() ?? null; } catch { return null; }
}
