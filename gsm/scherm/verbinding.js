// Het deel van de telefoonversie dat in de schermen zelf draait.
//
// De databank zit in de service worker (gsm/dienst). Een scherm stuurt zijn verzoeken daarnaartoe. Enkel wat
// naar buiten moet (een merkproduct opzoeken, AI met een eigen sleutel) loopt in het scherm: daar bewaakt de browser met
// het beleid in de pagina dat er nergens anders iets naartoe gaat.
import { CONFIG, TOESTEL, VOOR } from '../config.js';
import { nietHier } from '../dienst/handler.js';
import { toonAi, zetAiSleutel } from './sleutel.js';

const echt = globalThis.fetch.bind(globalThis), GEVRAAGD = 'logfit-opslag-gevraagd', HERLADEN = 'logfit-herladen';
// Een venster in een andere app (Instagram, Facebook) laat op iPhone geen service worker toe. Zonder kan de app niets bewaren.
const geenDienst = oorzaak => Object.assign(new Error('Open deze app in een gewoon venster van Safari of Chrome.', { cause: oorzaak }), { code: 'GEEN_DIENST' });
// Bij het eerste bezoek zet de service worker alles klaar. Lukt dat niet, dan gooit de browser hem weg, zonder te zeggen
// waarom. Is de telefoon vol, dan meldt de service worker dat zelf (dienst.js); anders viel het internet weg. Wie opnieuw
// probeert, gaat verder waar het gebleven was.
const wachtOp = (sw, werker) => new Promise((goed, fout) => {
  let reden = 'Het klaarzetten brak af. Kijk je internet na en probeer het opnieuw.';
  sw.addEventListener('message', ({ data }) => { if (data?.vol) reden = 'Er is geen plaats meer op dit toestel.'; });
  // Dat bericht kan net na de nieuwe toestand aankomen.
  const kijk = () => { if (werker?.state === 'activated') goed(); else if (!werker || werker.state === 'redundant') setTimeout(() => fout(new Error(reden)), 100); };
  werker?.addEventListener('statechange', kijk); kijk();
});
// Een haperende verbinding geeft dezelfde fout als een venster dat geen service worker toelaat. Komt het bestand zelf wel
// binnen en lukt het dan nog niet, dan ligt het aan het venster.
async function registreer(sw) {
  const probeer = () => sw.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  try { return await probeer(); } catch { /* hieronder */ }
  if (!await echt('/sw.js', { cache: 'no-store' }).then(er => er.ok, () => false)) throw new Error('Geen internet. Probeer het opnieuw.');
  return probeer().catch(fout => { throw geenDienst(fout); });
}
const hoogstens = (ms, belofte) => { let klok; return Promise.race([belofte, new Promise(verder => { klok = setTimeout(verder, ms); })]).finally(() => clearTimeout(klok)); };
let klaar = null, aanmelding = null;
// Gaat een scherm weg net als de service worker start, dan blijft hij in Safari voorgoed hangen. Wie een scherm herlaadt
// waarop de aanmelding loopt, wacht dus eerst hierop. Niet te lang: op een traag net is het bestand dan nog niet binnen, en
// dan kan het geen kwaad.
export const magWeg = (ms = 4000) => hoogstens(ms, Promise.resolve(aanmelding).catch(() => {}));
// Een scherm dat opgevraagd werd net voor de service worker actief werd, neemt Safari nooit meer over. Opnieuw laden helpt
// wel. Nooit eindeloos: na drie keer zegt het scherm het. De teller gaat pas weg als een scherm wel bediend wordt, anders
// zou de volgende vraag van hetzelfde scherm opnieuw beginnen.
async function laadOpnieuw() {
  const keer = Number(sessionStorage.getItem(HERLADEN));
  if (keer >= 3) throw new Error('Dit duurt lang. Sluit de app en open ze opnieuw.');
  sessionStorage.setItem(HERLADEN, keer + 1); location.reload(); await new Promise(() => {});
}
// Stond er vroeger een andere app op dit adres, dan is haar service worker hier misschien nog de baas.
const vreemd = werker => Boolean(werker?.scriptURL) && new URL(werker.scriptURL).pathname !== '/sw.js';
// Wachten tot de service worker dit scherm bedient.
export function dienstKlaar() {
  klaar ||= (async () => {
    const sw = navigator.serviceWorker;
    if (!sw) throw geenDienst();
    if (vreemd(sw.controller)) { await (await sw.getRegistration())?.unregister(); await laadOpnieuw(); }
    if (!sw.controller) {
      const bediend = new Promise(verder => sw.addEventListener('controllerchange', verder, { once: true }));
      const registratie = await (aanmelding = registreer(sw));
      // Staat die andere app nog open in een tabblad, dan wacht de service worker van LogFitness tot dat dicht is.
      if (!registratie.active || vreemd(registratie.active)) await wachtOp(sw, registratie.installing || registratie.waiting);
      registratie.active?.postMessage('neem-over');
      if (!sw.controller) await hoogstens(3000, bediend);
      if (!sw.controller) await laadOpnieuw();
    }
    sessionStorage.removeItem(HERLADEN);
  })().catch(fout => { klaar = null; throw fout; });
  return klaar;
}
// Hetzelfde, voor iemand die staat te wachten: komt er zo lang niets meer bij, dan zegt het scherm dat (`traag`). Blijft het
// klaarzetten steken, dan helpt enkel de app sluiten en opnieuw openen.
export async function wachtOpDienst(traag, na = 25000) {
  let klok; const opnieuw = () => { clearTimeout(klok); klok = setTimeout(traag, na); };
  navigator.serviceWorker?.addEventListener('message', opnieuw); opnieuw();
  try { await dienstKlaar(); } finally { clearTimeout(klok); navigator.serviceWorker?.removeEventListener('message', opnieuw); }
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
// Zonder service worker is er hier nog nooit begonnen. Dan hoeft niemand te wachten tot alles binnen is: elk scherm gaat naar
// het startscherm, en dat zegt wat je moet doen.
const sessie = async () => navigator.serviceWorker?.controller || (await navigator.serviceWorker?.getRegistration())?.active ? vraag('/sessie') : null;
export const toestel = {
  gebruiker: async () => (await sessie())?.user || null,
  begin: gegevens => vraag('/begin', gegevens),
  terugzetten: bestand => vraag('/terugzetten', bestand),
};

let client = null;
export function maakLokaleClient(createClient, storageKey) {
  toonAi();
  client = createClient(TOESTEL, CONFIG.supabasePublishableKey, {
    // De aanmelddienst van supabase-js leest haar sessie uit de databank in plaats van uit localStorage.
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storageKey, storage: {
      async getItem() { const wie = await sessie(); return wie ? JSON.stringify(wie) : null; },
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
  if (globalThis.document && location.pathname !== '/app/start.html') setTimeout(() => {
    navigator.serviceWorker?.ready.then(r => r.active?.postMessage('haal-oefeningen')).catch(() => {});
    // Chrome zegt soms pas ja als je de app vaker gebruikt of op je beginscherm zette. Daarom één keer per bezoek opnieuw.
    try { if (!sessionStorage.getItem(GEVRAAGD)) { sessionStorage.setItem(GEVRAAGD, 'ja'); void vraagBlijvendeOpslag(); } } catch { /* dan een volgende keer */ }
  }, 3000);
  return client;
}
// Vraag de browser om de gegevens niet zelf op te ruimen als het toestel vol raakt.
export async function vraagBlijvendeOpslag() {
  try { return await navigator.storage?.persisted?.() || await navigator.storage?.persist?.() || false; } catch { return false; }
}
