// De "server" van de telefoonversie.
//
// Hij draait in de service worker (dienst.js), niet in de schermen zelf. Dat moet: Safari zet een scherm dat je
// verlaat op pauze, en een scherm op pauze dat de databank nog vast had, hield elk volgend scherm voor altijd tegen
// (nagespeeld op 26/12/2026). De service worker wordt daar niet mee gepauzeerd, en maakt een wijziging af ook als je
// al op een ander scherm bent, zoals een echte server.
//
// Elk verzoek naar de databank, de aanmelddienst en /api/v2/log komt hier aan. Het loggen loopt door dezelfde code als
// bij MDK (lib/server/log-handler.mjs): dezelfde controles, dezelfde uitkomst.
import { TOESTEL, VOOR } from '../config.js';
import { DatabankFout } from './databank.js';
import { json, nietHier, viaHandler } from './handler.js';
import { maakMedia } from './media.js';

const TIEN_JAAR = 10 * 365 * 24 * 60 * 60, FOTO = /^\/storage\/v1\/object\/(?:authenticated\/)?nutrition-photos\/([0-9a-f-]+\/[0-9a-f-]+\.(?:jpg|png|webp))$/i;
const base64url = waarde => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(waarde)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

// `fotos` bewaart maaltijdfoto's: { zet(pad, blob), haal(pad), wis(pad) }. `schoon` tekent een foto opnieuw als JPEG.
export function maakServer({ databank, laadLogHandler, fotos = null, schoon = null, nu = () => Date.now() }) {
  let client = null, logHandler = null;
  const media = fotos && schoon ? maakMedia({ databank, fotos, schoon }) : null;

  // --- De aanmelding: één vaste gebruiker, zonder wachtwoord en zonder geheim. ---
  const alsUser = wie => ({ id: wie.id, aud: 'authenticated', role: 'authenticated', email: 'Op dit toestel', app_metadata: {}, user_metadata: wie.metadata || {}, created_at: wie.gemaakt });
  function sessieVan(wie) {
    const seconden = Math.floor(nu() / 1000);
    const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: wie.id, role: 'authenticated', aal: 'aal1', amr: [], session_id: wie.id, exp: seconden + TIEN_JAAR })}.toestel`;
    return { access_token: token, refresh_token: 'toestel', token_type: 'bearer', expires_in: TIEN_JAAR, expires_at: seconden + TIEN_JAAR, user: alsUser(wie) };
  }
  async function aanmelding(methode, pad, body) {
    const wie = await databank.gebruiker();
    if (!wie) return json(401, { code: 'session_not_found', message: 'Geen gebruiker op dit toestel.' });
    if (pad === '/auth/v1/user') return json(200, alsUser(methode === 'PUT' ? await databank.zetMetadata(body?.data || {}) : wie));
    if (pad === '/auth/v1/token') return json(200, sessieVan(wie));
    if (pad === '/auth/v1/logout') return json(204, null);
    return json(404, { message: 'Bestaat niet op het toestel.' });
  }
  // --- Wat enkel de versie op het toestel kent. ---
  const EIGEN = {
    '/sessie': async () => { const wie = await databank.gebruiker(); return wie ? sessieVan(wie) : null; },
    '/begin': async body => databank.begin(body || {}),
    '/terugzetten': async body => databank.terugzetten(body),
  };
  async function eigenServer(url, methode, headers, tekst) {
    const [, , , groep, actie] = url.pathname.split('/');
    if (groep === 'log') { logHandler ||= laadLogHandler(async () => client); return viaHandler(await logHandler, url, methode, headers, await tekst()); }
    if (groep === 'media' && media) return media(actie, methode, JSON.parse(await tekst() || '{}'));
    if (groep === 'account' && actie === 'export') return json(200, { ok: true, data: await databank.backup() });
    if (groep === 'account' && actie === 'verwijder') {
      if (JSON.parse(await tekst() || '{}').bevestig !== 'VERWIJDER') return json(400, { ok: false, error: { code: 'ACCOUNT_BEVESTIG', message: 'Typ VERWIJDER om te bevestigen.' } });
      await databank.wisAlles(); await fotos?.wisAlles?.(); return json(200, { ok: true, data: { verwijderd: true } });
    }
    return nietHier('Dit zit niet in de versie op je toestel.');
  }
  async function foto(methode, pad, verzoek) {
    if (!fotos) return json(404, { message: 'Object not found' });
    if (methode === 'POST' || methode === 'PUT') { await fotos.zet(pad, await verzoek.blob()); return json(200, { Key: `nutrition-photos/${pad}`, Id: pad }); }
    if (methode === 'DELETE') { await fotos.wis(pad); return json(200, [{ name: pad }]); }
    return await fotos.haal(pad) || json(404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
  }

  // Eén verzoek beantwoorden. `verzoek` is een gewone Request, van een scherm of van de client hieronder.
  async function antwoord(verzoek) {
    // De app vraagt altijd met fetch. Een bezoek komt van een link of een formulier, misschien op een andere site: wie
    // daarop tikt, mag hier niets mee wissen of wijzigen.
    if (verzoek.mode === 'navigate') return json(404, { message: 'Bestaat niet op het toestel.' });
    const url = new URL(verzoek.url), methode = verzoek.method.toUpperCase();
    const pad = url.origin !== TOESTEL && url.pathname.startsWith(`${VOOR}/`) ? url.pathname.slice(VOOR.length) : url.pathname;
    const tekst = async () => methode === 'GET' || methode === 'HEAD' ? null : verzoek.text();
    try {
      if (pad.startsWith('/api/v2/')) return await eigenServer(url, methode, verzoek.headers, tekst);
      const beeld = FOTO.exec(pad); if (beeld) return await foto(methode, beeld[1], verzoek);
      const ruw = await tekst(), body = ruw ? JSON.parse(ruw) : null;
      if (Object.hasOwn(EIGEN, pad)) return json(200, await EIGEN[pad](body));
      if (pad.startsWith('/auth/v1/')) return await aanmelding(methode, pad, body);
      const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(pad), tabel = /^\/rest\/v1\/([a-z_]+)$/.exec(pad);
      const uit = rpc ? await databank.functie(rpc[1], body)
        : tabel ? await databank.tabel({ methode, naam: tabel[1], vraag: url.searchParams, body, voorkeur: verzoek.headers.get('prefer') || '', enkel: /vnd\.pgrst\.object/.test(verzoek.headers.get('accept') || '') })
          : { status: 404, body: { message: 'Bestaat niet op het toestel.' } };
      return json(uit.status, uit.body);
    } catch (fout) {
      if (fout instanceof DatabankFout) return json(fout.status, { code: fout.code, message: fout.message, details: fout.details, hint: null });
      return json(500, { code: 'TOESTEL', message: String(fout?.message || fout), details: null, hint: null });
    }
  }
  // De handlers praten met de databank langs een gewone Supabase-client; die komt met deze fetch weer hier uit.
  return { antwoord, fetch: (invoer, opties) => antwoord(new Request(invoer, opties)), gebruikClient: nieuw => { client = nieuw; } };
}
