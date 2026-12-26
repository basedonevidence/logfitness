// De browserkant van de schrijfweg voor logs (lib/server/log-handler.mjs, 10/12/2026).
//
// De datalaag (core.js) stuurt daglog, voeding, workout en meting hierlangs naar de server in
// plaats van ze zelf in de databank te schrijven. De server controleert de inhoud en schrijft.
// Geen DOM en geen vaste imports: `haalToken` en `fetchImpl` komen van buiten, zodat dit in Node
// te testen is.
import { AppError } from './core.js';

const GEEN_VERBINDING = 'De verbinding met de database is mislukt. Probeer opnieuw.';

/**
 * @param haalToken  geeft het toegangstoken van de aangemelde gebruiker, of null
 * @param fetchImpl  fetch
 * @returns {{ save(tabel, rij): Promise<object>, remove(tabel, id, userId): Promise<object>, lees(actie, vraag): Promise<object>, dagboek(datum, velden, opties): Promise<object> }}
 *
 * `lees` (11/12/2026) vraagt een uitgerekende stand op (bv. `doelen`): de server rekent, de pagina toont.
 * `dagboek` (22/12/2026) bewaart losse antwoorden van één dag: al de rest van die dag blijft staan.
 *
 * Alle gooien een AppError. Code `ROUTE_ONTBREEKT` betekent: de server heeft deze route (nog) niet
 * of ze is niet ingesteld. De datalaag valt dan terug op de vroegere schrijfweg, zodat een
 * publicatie waarbij de route ontbreekt het loggen niet stillegt. Die terugval verdwijnt wanneer
 * de rechtstreekse schrijftoegang in de databank gesloten wordt.
 */
export function createLogApi({ haalToken, fetchImpl = (...args) => fetch(...args), basis = '/api/v2/log' }) {
  async function stuur(actie, body, vraag = null) {
    // De datalaag heeft de aanmelding al bevestigd voor ze hier komt. Is er dan toch geen token, dan
    // kon het niet ververst worden: er is geen verbinding. De server weigert een echt ongeldig token zelf.
    let token = null;
    try { token = await haalToken(); } catch { token = null; }
    if (!token) throw new AppError(GEEN_VERBINDING, 'SERVICE_ERROR');
    let antwoord, inhoud = null;
    try {
      const zoek = vraag ? new URLSearchParams(Object.entries(vraag).filter(([, waarde]) => waarde !== undefined && waarde !== null && waarde !== '')).toString() : '';
      antwoord = await fetchImpl(`${basis}/${actie}${zoek ? `?${zoek}` : ''}`, vraag ? {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(20000),
      } : {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(20000),
      });
    } catch { throw new AppError(GEEN_VERBINDING, 'SERVICE_ERROR'); }
    try { inhoud = await antwoord.json(); } catch { inhoud = null; }
    if (antwoord.ok && inhoud?.ok === true && inhoud.data) return inhoud.data;
    // 404 of 503 zonder een antwoord van onze eigen handler, of de handler die zegt dat hij niet
    // ingesteld is: de route is er niet. Een 404 mét een code van de handler is een echte fout.
    if ((antwoord.status === 404 && !inhoud?.error?.code) || (antwoord.status === 503 && (!inhoud?.error?.code || inhoud.error.code === 'LOG_UIT'))) throw new AppError(GEEN_VERBINDING, 'ROUTE_ONTBREEKT');
    const fout = inhoud?.error;
    if (!fout?.message) throw new AppError(GEEN_VERBINDING, 'SERVICE_ERROR');
    const error = new AppError(fout.message, String(fout.code || 'SERVICE_ERROR'));
    if (fout.veld) error.field = fout.veld;
    throw error;
  }
  return {
    save: (tabel, rij) => stuur('save', { table: tabel, row: rij }),
    remove: (tabel, id, userId) => stuur('delete', { table: tabel, id, user_id: userId }),
    lees: (actie, vraag = {}) => stuur(actie, null, vraag),
    dagboek: (datum, velden, { userId, taal } = {}) => stuur('dagboek', { log_date: datum, velden, user_id: userId, taal }),
  };
}
