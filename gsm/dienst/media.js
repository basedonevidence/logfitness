// De maaltijdfoto's op de telefoon. Dezelfde acties en antwoorden als
// lib/server/media-handler.mjs, maar de foto blijft in de voorraad van de app op het toestel staan.
//
// Elke foto wordt opnieuw getekend voor ze blijft staan: kleiner, altijd JPEG, en zonder de gegevens die een camera erin
// zet, zoals de plaats waar ze genomen is.
import { DatabankFout } from './databank.js';
import { json } from './handler.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, SOORTEN = ['image/jpeg', 'image/png', 'image/webp'], MAX = 10 * 1024 * 1024;
const fail = (...args) => { throw new DatabankFout(...args); };

// `fotos` is de voorraad { zet, haal, wis }, `schoon` tekent een foto opnieuw en geeft een JPEG terug.
export function maakMedia({ databank, fotos, schoon, nu = () => new Date(), uuid = () => crypto.randomUUID() }) {
  const tijd = () => nu().toISOString();
  const vind = (stand, id) => stand.rijen('media_assets').find(rij => rij.id === id) || fail(404, 'MEDIA_NOT_FOUND', 'De foto bestaat niet of je hebt geen toegang.');
  const zet = (stand, rij, deel) => { const nieuw = { ...rij, ...deel, updated_at: tijd() }; stand.zet('media_assets', rij.id, nieuw); return nieuw; };
  const maaltijd = (stand, id) => stand.rijen('nutrition_logs').find(rij => String(rij.id) === String(id)) || fail(404, 'MEAL_NOT_FOUND', 'De maaltijd bestaat niet of is niet van jou.');
  const klaar = rij => ['ready', 'attached'].includes(rij.state) && Boolean(rij.verified_at);
  const lees = id => databank.media(stand => vind(stand, id));

  const ACTIES = {
    reserve({ request_id, content_type, byte_size }) {
      if (!UUID.test(request_id || '') || !SOORTEN.includes(content_type) || !Number.isSafeInteger(byte_size) || byte_size < 1 || byte_size > MAX) fail(400, 'INVALID_REQUEST', 'Kies een JPEG-, PNG- of WebP-foto van maximaal 10 MiB.');
      return databank.media((stand, wie) => {
        const oud = stand.rijen('media_assets').find(rij => rij.request_id === request_id);
        if (oud) return oud.declared_bytes === byte_size ? oud : fail(409, 'MEDIA_REQUEST_CONFLICT', 'Deze uploadaanvraag hoort bij een andere foto. Kies de foto opnieuw.');
        const id = uuid(), rij = { id, user_id: wie, owner_id: wie, request_id, bucket: 'nutrition-photos', path: `${wie}/${id}.jpg`, content_type: 'image/jpeg', declared_bytes: byte_size, actual_bytes: null, state: 'reserved', verified_at: null, nutrition_log_id: null, deletion_kind: null, deleted_nutrition_log_id: null, created_at: tijd() };
        return zet(stand, rij, {});
      });
    },
    async complete({ asset_id }) {
      const rij = await lees(asset_id);
      if (klaar(rij)) return rij;
      if (rij.state !== 'reserved') fail(409, 'MEDIA_STATE', 'Deze foto wordt verwijderd of is al verwijderd.');
      const ruw = await fotos.haal(rij.path) || fail(404, 'MEDIA_OBJECT_MISSING', 'De upload is nog niet ontvangen. Upload de foto opnieuw.');
      let net;
      try { net = await schoon(await ruw.blob()); }
      catch { await fotos.wis(rij.path); fail(422, 'INVALID_IMAGE', 'Dit bestand kon niet veilig als foto worden gelezen.'); }
      await fotos.zet(rij.path, net);
      return databank.media(stand => zet(stand, vind(stand, asset_id), { state: 'ready', actual_bytes: net.size, verified_at: tijd() }));
    },
    async preview({ asset_id }) {
      const rij = await lees(asset_id);
      if (!klaar(rij)) fail(409, 'MEDIA_NOT_READY', 'De foto is nog niet klaar om te bekijken.');
      // Na het terugzetten van een back-up staan de foto's er niet meer; de maaltijd zelf wel.
      if (!await fotos.haal(rij.path)) fail(404, 'MEDIA_OBJECT_MISSING', 'Deze foto staat niet op dit toestel.');
      return { asset_id: rij.id, url: `/foto/${rij.path}`, expires_in: 60, expires_at: new Date(nu().getTime() + 60_000).toISOString() };
    },
    attach: ({ asset_id, nutrition_log_id }) => databank.media(stand => {
      const rij = vind(stand, asset_id), log = maaltijd(stand, nutrition_log_id);
      if (rij.state === 'attached' && String(rij.nutrition_log_id) === String(log.id)) return rij;
      if (rij.state !== 'ready' || !rij.verified_at) fail(409, 'MEDIA_NOT_READY', 'Alleen een verwerkte foto kan aan een maaltijd worden gekoppeld.');
      return zet(stand, rij, { state: 'attached', nutrition_log_id: log.id });
    }),
    async delete({ asset_id }) {
      const rij = await lees(asset_id);
      if (rij.state === 'deleted') return rij;
      if (rij.state === 'attached') fail(409, 'MEDIA_ATTACHED', 'Deze foto is aan een maaltijd gekoppeld en kan hier niet worden verwijderd.');
      await fotos.wis(rij.path);
      return databank.media(stand => zet(stand, vind(stand, asset_id), { state: 'deleted', deletion_kind: 'asset' }));
    },
    // De maaltijd en haar foto gaan samen weg, in één handeling.
    async 'delete-meal'({ asset_id, nutrition_log_id }) {
      const rij = await databank.media(stand => {
        const foto = vind(stand, asset_id);
        if (foto.state === 'deleted') return String(foto.deleted_nutrition_log_id) === String(nutrition_log_id) ? foto : fail(409, 'MEDIA_REFERENCE_INVALID', 'De foto en maaltijd horen niet bij dezelfde opgeslagen registratie.');
        const log = maaltijd(stand, nutrition_log_id);
        if (log.data?.asset_id !== foto.id) fail(409, 'MEDIA_REFERENCE_INVALID', 'De foto en maaltijd horen niet bij dezelfde opgeslagen registratie.');
        stand.wis('nutrition_logs', log.__sleutel);
        return zet(stand, foto, { state: 'deleted', deletion_kind: 'meal', nutrition_log_id: null, deleted_nutrition_log_id: log.id });
      });
      await fotos.wis(rij.path);
      return rij;
    },
  };
  return async (actie, methode, body) => {
    try {
      if (!Object.hasOwn(ACTIES, actie)) fail(404, 'NOT_FOUND', 'Deze fotoactie bestaat niet.');
      if (methode !== 'POST') fail(405, 'METHOD_NOT_ALLOWED', 'Gebruik POST voor deze fotoactie.');
      const { __sleutel, user_id, ...data } = await ACTIES[actie](body || {});
      return json(200, { ok: true, data });
    } catch (fout) {
      const bekend = fout instanceof DatabankFout;
      return json(bekend ? fout.status : 503, { ok: false, error: { code: bekend ? fout.code : 'MEDIA_UNAVAILABLE', message: bekend ? fout.message : 'De foto kon niet bewaard worden. Probeer opnieuw.' } });
    }
  };
}
