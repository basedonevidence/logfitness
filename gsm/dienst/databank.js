// De databank van de telefoonversie.
//
// De app praat met Supabase via verzoeken in de vorm van PostgREST ("/rest/v1/<tabel>?user_id=eq...."). Dit bestand
// begrijpt het deel daarvan dat de klantschermen gebruiken en antwoordt uit de opslag op het toestel. De schermen
// zelf blijven zo dezelfde als bij MDK. De regels die in Supabase in triggers staan (wie schreef het schema, de
// maaltijd onthouden, het tijdstip bijwerken), staan hier in `REGELS`.
//
// Zuivere code: de opslag en de klok komen van buiten.

export class DatabankFout extends Error {
  constructor(status, code, message, details = null) { super(message); this.status = status; this.code = code; this.details = details; }
}
const fail = (...args) => { throw new DatabankFout(...args); };
const object = waarde => waarde !== null && typeof waarde === 'object' && !Array.isArray(waarde);

// Kolommen met hun beginwaarde. `uniek` zijn de combinaties die maar één keer mogen voorkomen.
const log = { kolommen: { log_date: null, data: {}, request_id: null }, stempel: 'updated_at', datum: 'log_date', uniek: [['user_id', 'request_id']] };
export const TABELLEN = {
  profiles: { sleutel: 'id', kolommen: { email: '', voornaam: null, role: 'client', coach_id: null, geanonimiseerd_op: null }, gemaakt: true, alleenLezen: true },
  daily_logs: { ...log, uniek: [...log.uniek, ['user_id', 'log_date']] },
  body_metrics: { ...log, uniek: [...log.uniek, ['user_id', 'log_date']] },
  nutrition_logs: { ...log, verplicht: ['request_id'], wissen: true },
  workout_logs: { ...log, verplicht: ['request_id'] },
  weekly_summaries: { kolommen: { week: null, data: {} }, stempel: 'updated_at', uniek: [['user_id', 'week']] },
  targets: { kolommen: { valid_from: null, data: {}, set_by: null }, stempel: 'updated_at' },
  programs: { kolommen: { data: {}, created_by: null }, gemaakt: true, geenWijziging: true },
  feedback: { kolommen: { log_date: null, source: 'coach', status: 'draft', data: {}, author_id: null }, stempel: 'updated_at', alleenLezen: true },
  dag_summaries: { kolommen: { summary_date: null, data: {} }, stempel: 'updated_at', alleenLezen: true },
  klant_profielen: { sleutel: 'user_id', kolommen: { email: '', data: {}, workflow_flags: {} }, stempel: 'updated_at', alleenLezen: true },
  consents: { kolommen: { data: {} }, gemaakt: true, geenWijziging: true },
  personal_meals: { uuid: true, kolommen: { data: {}, fingerprint: null }, gemaakt: true, wissen: true, uniek: [['user_id', 'fingerprint']] },
  klant_kenmerken: { sleutel: 'user_id', kolommen: { geslacht: null, geboortejaar: null, beroep: null }, stempel: 'updated_at', wissen: true, uniek: [['user_id']] },
  mdktje_gesprekken: { uuid: true, kolommen: { titel: '', berichten: [] }, stempel: 'updated_at', gemaakt: true, wissen: true },
  media_assets: { uuid: true, kolommen: { owner_id: null, request_id: null, bucket: null, path: null, content_type: null, declared_bytes: null, actual_bytes: null, state: null, verified_at: null, nutrition_log_id: null, deletion_kind: null, deleted_nutrition_log_id: null }, stempel: 'updated_at', gemaakt: true, alleenLezen: true },
  ai_requests: { kolommen: { action: null, fingerprint: null, status: null, result: null }, stempel: 'updated_at', gemaakt: true },
  custom_foods: { kolommen: { data: {} }, stempel: 'updated_at', alleenLezen: true, gedeeld: true },
  custom_exercises: { kolommen: { data: {} }, stempel: 'updated_at', alleenLezen: true, gedeeld: true },
};

// --- Lezen: kolommen kiezen, filteren, sorteren. ---
// Een pad als data->a->>b. `->>` geeft tekst, `->` geeft de waarde zelf.
function leesPad(rij, pad) {
  const delen = pad.split(/(->>|->)/); let waarde = rij[delen[0]], tekst = false;
  for (let i = 1; i < delen.length; i += 2) { tekst = delen[i] === '->>'; waarde = object(waarde) || Array.isArray(waarde) ? waarde[delen[i + 1]] ?? null : null; }
  if (!tekst || waarde === null || waarde === undefined) return waarde ?? null;
  return typeof waarde === 'string' ? waarde : JSON.stringify(waarde);
}
export function kiesKolommen(rij, select) {
  const { __sleutel, ...schoon } = rij;
  if (!select || select === '*') return schoon;
  const uit = {};
  for (const deel of select.split(',').map(tekst => tekst.trim()).filter(Boolean)) {
    if (deel === '*') { Object.assign(uit, schoon); continue; }
    const m = /^(?:([a-z_0-9]+):)?(.+)$/i.exec(deel), pad = m[2];
    uit[m[1] || pad.split(/->>|->/).at(-1)] = leesPad(schoon, pad);
  }
  return uit;
}
// in.(a,b,"met, komma") uit elkaar halen.
function lijst(tekst) {
  const uit = []; const bron = tekst.replace(/^\(/, '').replace(/\)$/, '');
  for (const m of bron.matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)) uit.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2]);
  return uit;
}
const alsTekst = waarde => waarde === null || waarde === undefined ? null : typeof waarde === 'string' ? waarde : JSON.stringify(waarde);
const vergelijk = (a, b) => typeof a === 'number' && Number.isFinite(Number(b)) ? a - Number(b) : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
const PROEVEN = {
  eq: (w, v) => alsTekst(w) === v, neq: (w, v) => w !== null && w !== undefined && alsTekst(w) !== v,
  gt: (w, v) => w != null && vergelijk(w, v) > 0, gte: (w, v) => w != null && vergelijk(w, v) >= 0,
  lt: (w, v) => w != null && vergelijk(w, v) < 0, lte: (w, v) => w != null && vergelijk(w, v) <= 0,
  in: (w, v) => lijst(v).includes(alsTekst(w)), is: (w, v) => v === 'null' ? w == null : String(w) === v,
};
const GEEN_FILTER = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
export function filtersUit(vraag) {
  const uit = [];
  for (const [kolom, waarde] of vraag) {
    if (GEEN_FILTER.has(kolom)) continue;
    const niet = waarde.startsWith('not.'), kaal = niet ? waarde.slice(4) : waarde;
    const punt = kaal.indexOf('.'), soort = kaal.slice(0, punt), rest = kaal.slice(punt + 1);
    if (!Object.hasOwn(PROEVEN, soort)) fail(400, 'PGRST100', `Deze vraag kent de databank op het toestel niet: ${soort}`);
    // Zoals Postgres: een lege waarde voldoet ook niet aan "niet gelijk aan", enkel `is` kent leeg.
    uit.push(rij => { const w = leesPad(rij, kolom); return niet && soort !== 'is' && w == null ? false : PROEVEN[soort](w, rest) !== niet; });
  }
  return uit;
}
function sorteer(rijen, order) {
  if (!order) return rijen;
  const regels = order.split(',').map(deel => { const [kolom, richting] = deel.split('.'); return { kolom, af: richting === 'desc' }; });
  return rijen.sort((a, b) => {
    for (const { kolom, af } of regels) {
      const x = leesPad(a, kolom), y = leesPad(b, kolom);
      // Zoals Postgres: een lege waarde staat achteraan bij oplopend en vooraan bij aflopend.
      const uitslag = x == null || y == null ? (x == null ? 1 : 0) - (y == null ? 1 : 0) : vergelijk(x, y);
      if (uitslag) return af ? -uitslag : uitslag;
    }
    return 0;
  });
}

// --- De regels van de databank (in Supabase: triggers). ---
const STATUS = ['concept', 'actief', 'pauze', 'afgerond', 'vorig'];
export function schoneMaaltijd(data) {
  const velden = ['grams', 'kcal', 'eiwit', 'vet', 'kh', 'vezels'];
  if (!object(data) || !Array.isArray(data.items) || data.items.length < 1 || data.items.length > 30) return null;
  const items = [];
  for (const item of data.items) {
    const name = String(item?.name || '').trim(); if (!name || name.length > 200) return null;
    items.push({ name, ...Object.fromEntries(velden.map(veld => [veld, typeof item[veld] === 'number' ? item[veld] : null])) });
  }
  return { name: String(data.name || '').trim() || items[0].name, items };
}
const REGELS = {
  programs(rij, stand, wie) {
    if (rij.data.source !== 'kompas') fail(403, 'PT403', 'KOMPAS_SOURCE_REQUIRED');
    if (!rij.data.program_id || !STATUS.includes(rij.data.status)) fail(400, 'PT400', 'VALIDATION');
    if (rij.data.request_id && stand.rijen('programs').some(oud => oud.user_id === wie && oud.data?.request_id === rij.data.request_id)) fail(409, '23505', 'duplicate key value violates unique constraint "programs_request_identity"');
    rij.data = { ...rij.data, authored_by: 'client' }; rij.created_by = wie;
  },
  targets(rij, stand, wie) { rij.data = { ...rij.data, authored_by: 'client' }; rij.set_by = wie; },
};
const NA = {
  // Een gelogde maaltijd staat daarna in Mijn maaltijden, in dezelfde transactie.
  nutrition_logs(rij, stand, wie, hulp) { if (rij.data.remember !== false) hulp.onthoudMaaltijd(rij.data); },
};

// Een foto hoort bij één maaltijd en gaat enkel samen met die maaltijd weg (media.js, `delete-meal`).
function keurFoto(stand, oud, nieuw) {
  const verwijst = rij => JSON.stringify([rij?.data?.asset_id ?? null, rij?.data?.photoPath ?? null]), foto = rij => stand.rijen('media_assets').find(f => f.id === rij?.data?.asset_id);
  if (foto(oud)?.state === 'attached') {
    if (!nieuw) fail(409, 'PT409', 'MEDIA_ATTACHED');
    if (verwijst(oud) !== verwijst(nieuw)) fail(409, 'PT409', 'MEDIA_IMMUTABLE');
  }
  if (!nieuw || verwijst(nieuw) === '[null,null]') return;
  const f = foto(nieuw);
  if (!f || !['ready', 'attached'].includes(f.state) || f.path !== nieuw.data.photoPath || (f.nutrition_log_id !== null && f.nutrition_log_id !== nieuw.id)) fail(409, 'PT409', 'MEDIA_REFERENCE_INVALID');
  if (stand.rijen('nutrition_logs').some(rij => rij.id !== nieuw.id && rij.data?.asset_id === f.id)) fail(409, 'PT409', 'MEDIA_ALREADY_REFERENCED');
}
// Hoeveel AI-aanvragen er per dag kunnen, zoals bij MDK. Zo loopt de rekening van de gebruiker nooit ongemerkt op.
const AI_PER_DAG = { meal: 20, program: 10, kompas_program: 5, kompas_advice: 10, kompas_section: 6 }, AI_SAMEN = 100, DAG = 864e5;

export function maakDatabank({ opslag, nu = () => new Date(), uuid = () => crypto.randomUUID() }) {
  const tijd = () => nu().toISOString();
  const wieIs = stand => stand.meta.gebruiker?.id || fail(401, 'PT401', 'AUTH_REQUIRED');
  const definitie = naam => Object.hasOwn(TABELLEN, naam) ? TABELLEN[naam] : fail(404, 'PGRST205', `Deze tabel bestaat niet op het toestel: ${naam}`);

  // Een nieuwe rij met alle kolommen die Supabase ook zou teruggeven.
  function nieuweRij(stand, naam, invoer, wie) {
    const d = definitie(naam), sleutelkolom = d.sleutel || 'id', rij = {};
    rij[sleutelkolom] = d.sleutel ? wie : d.uuid ? invoer.id || uuid() : stand.volgnummer();
    if (!d.gedeeld && sleutelkolom !== 'user_id') rij.user_id = invoer.user_id ?? wie;
    for (const [kolom, standaard] of Object.entries(d.kolommen)) rij[kolom] = invoer[kolom] !== undefined ? structuredClone(invoer[kolom]) : structuredClone(standaard);
    if (d.gemaakt) rij.created_at = tijd();
    if (d.stempel) rij[d.stempel] = tijd();
    if (naam === 'targets' && !rij.valid_from) rij.valid_from = tijd().slice(0, 10);
    return rij;
  }
  const botst = (stand, naam, rij, kolommen) => stand.rijen(naam).find(oud => kolommen.every(kolom => rij[kolom] !== null && rij[kolom] !== undefined && oud[kolom] === rij[kolom]));
  const sleutelVan = (naam, rij) => rij[definitie(naam).sleutel || 'id'];

  function onthoudMaaltijd(stand, wie, data) {
    const schoon = schoneMaaltijd(data); if (!schoon) return null;
    const fingerprint = JSON.stringify(schoon);
    const oud = stand.rijen('personal_meals').find(rij => rij.fingerprint === fingerprint);
    if (oud) return oud;
    const rij = nieuweRij(stand, 'personal_meals', { data: schoon, fingerprint }, wie);
    stand.zet('personal_meals', rij.id, rij);
    return rij;
  }
  function voegToe(stand, naam, invoer, { conflict = null, houdOude = false } = {}) {
    const d = definitie(naam), wie = wieIs(stand);
    if (d.alleenLezen) fail(403, '42501', 'permission denied');
    if (invoer.user_id !== undefined && invoer.user_id !== wie) fail(403, '42501', 'new row violates row-level security policy');
    if ('data' in d.kolommen && !object(invoer.data)) fail(400, '23514', 'data_object');
    for (const kolom of d.verplicht || []) if (!invoer[kolom]) fail(400, '23502', `null value in column "${kolom}"`);
    const proef = { ...invoer, user_id: wie };
    const bestaand = conflict && botst(stand, naam, proef, conflict);
    if (bestaand) {
      if (houdOude) return null;
      const rij = { ...bestaand };
      for (const kolom of Object.keys(d.kolommen)) if (invoer[kolom] !== undefined) rij[kolom] = structuredClone(invoer[kolom]);
      if (d.stempel) rij[d.stempel] = tijd();
      if (naam === 'nutrition_logs') keurFoto(stand, bestaand, rij);
      stand.zet(naam, bestaand.__sleutel, rij); return rij;
    }
    for (const kolommen of d.uniek || []) if (botst(stand, naam, proef, kolommen)) fail(409, '23505', 'duplicate key value violates unique constraint');
    const rij = nieuweRij(stand, naam, invoer, wie);
    REGELS[naam]?.(rij, stand, wie);
    if (naam === 'nutrition_logs') keurFoto(stand, null, rij);
    stand.zet(naam, sleutelVan(naam, rij), rij);
    NA[naam]?.(rij, stand, wie, { onthoudMaaltijd: data => onthoudMaaltijd(stand, wie, data) });
    return rij;
  }

  const ALLE = Object.keys(TABELLEN);
  // Eén verzoek op één tabel. Geeft { status, body } zoals PostgREST.
  async function tabel({ methode, naam, vraag, body, voorkeur = '', enkel = false }) {
    const d = definitie(naam), filters = filtersUit(vraag), select = vraag.get('select');
    const zichtbaar = (stand, rij) => (d.gedeeld || rij.user_id === wieIs(stand) || rij.id === wieIs(stand)) && (naam !== 'feedback' || rij.status === 'published') && filters.every(proef => proef(rij));
    const terug = (rijen, status) => {
      if (enkel) return rijen.length === 1 ? { status, body: rijen[0] } : fail(406, 'PGRST116', 'Cannot coerce the result to a single JSON object', `The result contains ${rijen.length} rows`);
      return { status, body: rijen };
    };
    if (methode === 'GET') {
      const rijen = await opslag.lees([naam], stand => {
        const begin = Number(vraag.get('offset') || 0), aantal = vraag.has('limit') ? Number(vraag.get('limit')) : Infinity;
        return sorteer(stand.rijen(naam).filter(rij => zichtbaar(stand, rij)), vraag.get('order')).slice(begin, begin + aantal).map(rij => kiesKolommen(rij, select));
      });
      return terug(rijen, 200);
    }
    const metRijen = /return=representation/.test(voorkeur);
    const uit = await opslag.verander([naam, ...(naam === 'nutrition_logs' ? ['personal_meals', 'media_assets'] : [])], stand => {
      let rijen;
      if (methode === 'POST') {
        const conflict = vraag.get('on_conflict')?.split(',') || null, houdOude = /resolution=ignore-duplicates/.test(voorkeur);
        rijen = (Array.isArray(body) ? body : [body]).map(rij => voegToe(stand, naam, rij, { conflict, houdOude })).filter(Boolean);
      } else if (methode === 'PATCH') {
        if (d.alleenLezen || d.geenWijziging) fail(403, '42501', 'permission denied');
        rijen = stand.rijen(naam).filter(rij => zichtbaar(stand, rij)).map(oud => {
          const rij = { ...oud };
          for (const kolom of Object.keys(d.kolommen)) if (body[kolom] !== undefined) rij[kolom] = structuredClone(body[kolom]);
          if (d.stempel) rij[d.stempel] = tijd();
          if (naam === 'nutrition_logs') keurFoto(stand, oud, rij);
          stand.zet(naam, oud.__sleutel, rij); return rij;
        });
      } else if (methode === 'DELETE') {
        if (!d.wissen) fail(403, '42501', 'permission denied');
        rijen = stand.rijen(naam).filter(rij => zichtbaar(stand, rij));
        for (const rij of rijen) { if (naam === 'nutrition_logs') keurFoto(stand, rij, null); stand.wis(naam, rij.__sleutel); }
      } else fail(405, 'PGRST117', 'Unsupported HTTP method');
      return rijen.map(rij => kiesKolommen(rij, select));
    });
    if (!metRijen) return { status: methode === 'POST' ? 201 : 204, body: null };
    return terug(uit, methode === 'POST' ? 201 : 200);
  }

  const FUNCTIES = {
    save_personal_meal: ({ p_data }) => opslag.verander(['personal_meals'], stand => {
      const rij = onthoudMaaltijd(stand, wieIs(stand), p_data);
      return rij ? kiesKolommen(rij) : fail(400, 'P0001', 'Invalid meal items');
    }),
    // Op het toestel is de gebruiker zijn eigen baas: hij mag altijd zelf een schema en doelen maken.
    kompas_access_state: () => opslag.lees([], stand => ({ user_id: wieIs(stand), mode: 'kompas', grant_status: 'active', grant_source: 'manual', current_period_end: null, changed_by: null, changed_at: null, version: 1, enabled: true })),
    // Elke AI-aanvraag heeft een eigen nummer: dezelfde aanvraag opnieuw sturen kost niet opnieuw geld.
    claim_ai_request: ({ p_request_id, p_action, p_fingerprint }) => opslag.verander(['ai_requests'], stand => {
      const wie = wieIs(stand), straks = nu().getTime(), alle = [...stand.rijen('ai_requests')], oud = alle.find(rij => rij.request_id === p_request_id), grens = AI_PER_DAG[p_action];
      if (!grens || (oud && (oud.action !== p_action || oud.fingerprint !== p_fingerprint))) return { state: 'conflict' };
      if (oud?.status === 'pending' && straks - Date.parse(oud.created_at) > 90_000) { stand.zet('ai_requests', oud.__sleutel, { ...oud, status: 'failed', updated_at: tijd() }); return { state: 'failed' }; }
      if (oud) return { state: oud.status, result: oud.result };
      const vandaag = alle.filter(rij => rij.created_at.slice(0, 10) === tijd().slice(0, 10));
      if (vandaag.length >= AI_SAMEN || vandaag.filter(rij => rij.action === p_action).length >= grens) return { state: 'limited' };
      for (const rij of alle) if (straks - Date.parse(rij.created_at) > 30 * DAG) stand.wis('ai_requests', rij.__sleutel);
      stand.zet('ai_requests', p_request_id, { user_id: wie, request_id: p_request_id, action: p_action, fingerprint: p_fingerprint, status: 'pending', result: null, created_at: tijd(), updated_at: tijd() });
      return { state: 'claimed' };
    }),
    // De vragen aan het MDK’tje: hoeveel het voorbije uur en vandaag (volgens de klok van het toestel).
    mdktje_vraag_teller: ({ p_per_uur, p_per_dag, p_boek }) => opslag.verander([], stand => {
      wieIs(stand); const straks = nu(), eerder = (stand.meta.vragen || []).filter(keer => straks - keer < 3 * DAG);
      const vandaag = eerder.filter(keer => new Date(keer).toDateString() === straks.toDateString()).length, uur = eerder.filter(keer => straks - keer < 36e5).length;
      const state = vandaag >= p_per_dag ? 'dag' : uur >= p_per_uur ? 'uur' : 'ok';
      if (!p_boek || state !== 'ok') return { state, vandaag, uur };
      stand.zetMeta({ vragen: [...eerder, straks.getTime()] }); return { state, vandaag: vandaag + 1, uur: uur + 1 };
    }),
  };
  async function functie(naam, args) {
    if (!Object.hasOwn(FUNCTIES, naam)) fail(404, 'PGRST202', `Deze functie bestaat niet op het toestel: ${naam}`);
    return { status: 200, body: await FUNCTIES[naam](args || {}) };
  }

  // --- De gebruiker van dit toestel, de back-up en het terugzetten. ---
  const gebruiker = () => opslag.lees([], stand => stand.meta.gebruiker || null);
  // Het schema waarmee iemand begint, komt er in dezelfde handeling bij. Valt de app net dan weg, dan is er nog niemand, en
  // begint die persoon gewoon opnieuw.
  const begin = ({ voornaam, schema = null }) => opslag.verander(['profiles', 'programs'], stand => {
    if (stand.meta.gebruiker) return stand.meta.gebruiker;
    const naam = String(voornaam || '').trim().slice(0, 60), wie = { id: uuid(), voornaam: naam || null, gemaakt: tijd(), metadata: naam ? { voornaam: naam } : {} };
    stand.zetMeta({ gebruiker: wie, versie: 1 });
    stand.zet('profiles', wie.id, { id: wie.id, email: 'Op dit toestel', voornaam: wie.voornaam, role: 'client', coach_id: null, geanonimiseerd_op: null, created_at: wie.gemaakt });
    if (schema) voegToe(stand, 'programs', { data: schema });
    return wie;
  });
  const zetMetadata = data => opslag.verander([], stand => {
    const wie = stand.meta.gebruiker || fail(401, 'PT401', 'AUTH_REQUIRED');
    const nieuw = { ...wie, metadata: { ...wie.metadata, ...data } };
    stand.zetMeta({ gebruiker: nieuw }); return nieuw;
  });
  async function backup() {
    const inhoud = await opslag.alles();
    return { soort: 'logfit-toestel', versie: 1, gemaakt: tijd(), meta: inhoud.meta, tabellen: inhoud.tabellen };
  }
  async function terugzetten(bestand) {
    if (bestand?.soort !== 'logfit-toestel' || bestand.versie !== 1 || !object(bestand.tabellen) || !bestand.meta?.gebruiker?.id) fail(400, 'BACKUP', 'Dit is geen back-up van deze app.');
    const sleutel = waarde => (typeof waarde === 'string' && waarde !== '') || Number.isFinite(waarde);
    for (const [naam, rijen] of Object.entries(bestand.tabellen)) if (!ALLE.includes(naam) || !Array.isArray(rijen) || rijen.some(rij => !object(rij) || !sleutel(rij.__sleutel))) fail(400, 'BACKUP', 'Deze back-up is beschadigd.');
    // Zonder profiel opent geen enkel scherm nog, ook niet dat om alles te wissen.
    if (!bestand.tabellen.profiles?.some(rij => rij.id === bestand.meta.gebruiker.id)) fail(400, 'BACKUP', 'Deze back-up is beschadigd.');
    if (await gebruiker()) fail(409, 'NIET_LEEG', 'Er staan al gegevens op dit toestel. Wis die eerst.');
    await opslag.vervang({ meta: bestand.meta, tabellen: bestand.tabellen });
    return bestand.meta.gebruiker;
  }
  // Eén handeling op de foto's en de maaltijden waar ze bij horen (media.js).
  const media = werk => opslag.verander(['media_assets', 'nutrition_logs'], stand => werk(stand, wieIs(stand)));
  return { tabel, functie, media, gebruiker, begin, zetMetadata, backup, terugzetten, wisAlles: () => opslag.wisAlles() };
}
