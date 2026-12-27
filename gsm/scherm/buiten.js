// De verzoeken die de telefoon verlaten. Ze lopen in het scherm zelf, want daar weigert
// de browser elke verbinding die niet in het beleid van de pagina staat.
import { json, viaHandler } from '../dienst/handler.js';
import { aiSleutel } from './sleutel.js';

let food = null, ai = null, aiVoor = null;
export async function naarBuiten({ groep, url, opties, client, haal }) {
  const methode = (opties.method || 'GET').toUpperCase(), headers = new Headers(opties.headers || {});
  // Merkproducten staan bij Open Food Facts. Alleen de zoekterm of de streepjescode gaat naar buiten, en alleen na een tik.
  if (groep === 'food') {
    food ||= import('../../lib/server/food-handler.mjs').then(m => m.createFoodHandler({ userClientForToken: async () => client, fetchImpl: (adres, { signal }) => haal(adres, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }) }));
    return viaHandler(await food, url, methode, headers, opties.body);
  }
  // De AI gaat rechtstreeks naar Claude, met de sleutel van de gebruiker. Zonder sleutel zegt de handler zelf dat ze uit staat.
  const apiKey = aiSleutel();
  if (!ai || aiVoor !== apiKey) { aiVoor = apiKey; ai = import('./ai.js').then(m => m.maakAi({ client, apiKey, haal })); }
  const dienst = await ai; dienst.begin();
  const antwoord = await viaHandler(dienst[groep], url, methode, headers, opties.body), melding = antwoord.ok ? null : dienst.probleem();
  return melding ? json(antwoord.status, { ok: false, error: { code: 'AI_ACCOUNT', message: melding, retryable: false } }) : antwoord;
}
