import { validateKompasTargets } from '../features/client/kompas-targets-model.js';
import { controleerDoelen, DoelFout } from './doelen-rekenen.js';
export class AppError extends Error {
  constructor(message, code = 'APP_ERROR', options) { super(message, options); this.name = 'AppError'; this.code = code; }
}
// Geeft elke functie hoogstens `ms` om te antwoorden, en meldt daarna dat er geen verbinding is. Voor wat de app zelf in de
// databank schrijft (index.js): wat via de server gaat, heeft al een eigen grens.
export function binnenTijd(diensten, ms = 20000) {
  const metGrens = werk => (...args) => {
    let klok;
    const op = new Promise((_, mis) => { klok = setTimeout(() => mis(new AppError('De verbinding met de database is mislukt. Probeer opnieuw.', 'SERVICE_ERROR')), ms); });
    return Promise.race([werk(...args), op]).finally(() => clearTimeout(klok));
  };
  return Object.fromEntries(Object.entries(diensten).map(([naam, werk]) => [naam, metGrens(werk)]));
}
export function resultData(result, message = 'De actie is mislukt. Probeer opnieuw.') {
  if (result?.error) {
    const code = String(result.error.code || 'SERVICE_ERROR');
    const messages = { '42501': 'Je hebt geen toegang tot deze actie.', '23505': 'Deze registratie bestaat al.', '23503': 'De gekoppelde registratie bestaat niet.', '23514': 'Controleer de ingevulde waarden.', PGRST116: 'De registratie ontbreekt of je hebt geen toegang.' };
    throw new AppError(messages[code] || message, code);
  }
  return result?.data;
}
export function today(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key).value).join('-');
}
const tables = new Set(['daily_logs', 'nutrition_logs', 'workout_logs', 'body_metrics', 'weekly_summaries', 'targets', 'programs', 'feedback', 'coach_notes', 'dag_summaries', 'consents', 'klant_profielen']);
const coachTables = new Set(['targets', 'programs', 'feedback', 'coach_notes', 'klant_profielen']);
const dateColumn = name => ({ weekly_summaries: 'week', targets: 'valid_from', programs: 'created_at', dag_summaries: 'summary_date', consents: 'created_at', klant_profielen: 'updated_at' }[name] || 'log_date');
// Een id-lijst gaat als querystring mee; bij honderden klanten zou een enkele .in()
// tegen de URL-limiet lopen en stil afbreken. Groepen van honderd blijven ruim eronder.
export const idGroepen = (ids, per = 100) => Array.from({ length: Math.ceil(ids.length / per) }, (_, i) => ids.slice(i * per, i * per + per));
const validId = id => (typeof id === 'string' && id.trim().length > 0 && id.length <= 128) || (Number.isSafeInteger(id) && id > 0);
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
export function validateDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new AppError('Vul een geldige datum in.', 'VALIDATION');
  return value;
}
export function isoWeek(value) {
  const date = new Date(`${validateDate(value)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 3 - (date.getUTCDay() + 6) % 7);
  const year = date.getUTCFullYear();
  const first = new Date(Date.UTC(year, 0, 4, 12));
  first.setUTCDate(first.getUTCDate() + 3 - (first.getUTCDay() + 6) % 7);
  return `${year}-W${String(1 + Math.round((date - first) / 604800000)).padStart(2, '0')}`;
}
export function validateWeek(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4})-W(\d{2})$/);
  if (!match || Number(match[2]) < 1 || value > isoWeek(`${match[1]}-12-28`)) throw new AppError('Vul een geldige ISO-week in.', 'VALIDATION');
  return value;
}
function validateRange(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return validateDate(value);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) throw new AppError('Ongeldig datumbereik.', 'VALIDATION');
  return value;
}
// De vier logsoorten gaan via de server (assets/services/log-api.js, lib/server/log-handler.mjs):
// daar draait de inhoudscontrole, voor elke app dezelfde. Zonder `logApi` (unittests, of een server
// waar de route ontbreekt) blijft de vroegere rechtstreekse schrijfweg hieronder gelden.
const logTabellen = new Set(['daily_logs', 'nutrition_logs', 'workout_logs', 'body_metrics']);
export function createServices({ client, getSession, storages = [], navigate = () => {}, logApi = null }) {
  const db = () => { if (!client) throw new AppError('De testomgeving is nog niet geconfigureerd.', 'CONFIG_REQUIRED'); return client; };
  const table = name => { if (!tables.has(name)) throw new AppError('Onbekende gegevensbron.', 'VALIDATION'); return db().from(name); };
  function privileged(s) {
    if (!['coach', 'admin'].includes(s.role)) throw new AppError('Deze actie is alleen voor je coach.', 'FORBIDDEN');
  }
  async function identity(userId) {
    const s = await getSession();
    if (!s?.user?.id) throw new AppError('Log opnieuw in.', 'AUTH_REQUIRED');
    if (!['client', 'coach', 'admin'].includes(s.role)) throw new AppError('Je account heeft geen geldige rol.', 'FORBIDDEN');
    if (userId !== undefined && userId !== null && !validId(userId)) throw new AppError('Ongeldige klant.', 'VALIDATION');
    if (userId && userId !== s.user.id) privileged(s);
    return { s, userId: userId || s.user.id };
  }
  async function signOut() {
    getSession.vergeet?.();
    resultData(await db().auth.signOut({ scope: 'local' }), 'Uitloggen is mislukt. Probeer opnieuw.');
    for (const storage of storages) {
      if (!storage) continue;
      for (const key of Object.keys(storage)) if (key.startsWith('mdk2:') || key.startsWith('mdk-') || key.startsWith('mdk_') || key.startsWith('mdk2-')) storage.removeItem(key);
    }
    navigate('/');
  }
  async function listClients() {
    const { s } = await identity(); privileged(s);
    const rows = [];
    for (let offset = 0;; offset += 500) {
      const page = resultData(await db().from('profiles').select('id,email,voornaam,role,coach_id,created_at,geanonimiseerd_op').neq('id', s.user.id).eq('role', 'client').order('voornaam').order('id').range(offset, offset + 499));
      rows.push(...page); if (page.length < 500) return rows;
    }
  }
  async function listRecords(name, { userId, from, to, limit = 100, offset = 0 } = {}) {
    const ctx = await identity(userId);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000 || !Number.isInteger(offset) || offset < 0) throw new AppError('Ongeldig paginabereik.', 'VALIDATION');
    if (from) name === 'weekly_summaries' && /^\d{4}-W/.test(from) ? validateWeek(from) : validateRange(from); if (to) name === 'weekly_summaries' && /^\d{4}-W/.test(to) ? validateWeek(to) : validateRange(to);
    const start = from && name === 'weekly_summaries' && !/^\d{4}-W/.test(from) ? isoWeek(from.slice(0, 10)) : from;
    const end = to && name === 'weekly_summaries' && !/^\d{4}-W/.test(to) ? isoWeek(to.slice(0, 10)) : to;
    if (start && end && start > end) throw new AppError('De begindatum ligt na de einddatum.', 'VALIDATION');
    if (name === 'coach_notes') privileged(ctx.s);
    let query = table(name).select('*').eq('user_id', ctx.userId);
    const col = dateColumn(name);
    if (start) query = query.gte(col, start); if (end) query = query.lte(col, end);
    query = query.order(col, { ascending: false });
    if (name !== 'klant_profielen') query = query.order('id', { ascending: false });
    return resultData(await query.range(offset, offset + limit - 1), 'Gegevens ophalen is mislukt. Probeer opnieuw.');
  }
  async function listAllRecords(name, options = {}) {
    const rows = [];
    for (let offset = 0;; offset += 500) {
      const page = await listRecords(name, { ...options, limit: 500, offset });
      rows.push(...page); if (page.length < 500) return rows;
    }
  }
  // Het coachdashboard las per klant per bron: 92 klanten x 7 bronnen, en elke query
  // verifieerde ook nog de sessie. Deze lezer haalt dezelfde rijen voor alle klanten in
  // een keer op; RLS (private.can_manage) begrenst de uitkomst al tot de eigen klanten,
  // de id-lijst is enkel een filter. Paginatie gaat op oplopende id in plaats van offset,
  // zodat een rij die tijdens het laden wordt toegevoegd geen rijen kan doen verschuiven.
  async function listClientRecords(name, { userIds, from, to } = {}) {
    const { s } = await identity(); privileged(s);
    if (!Array.isArray(userIds) || userIds.some(id => !validId(id))) throw new AppError('Ongeldige klantenlijst.', 'VALIDATION');
    const ids = [...new Set(userIds)];
    if (!ids.length) return [];
    if (from) name === 'weekly_summaries' && /^\d{4}-W/.test(from) ? validateWeek(from) : validateRange(from);
    if (to) name === 'weekly_summaries' && /^\d{4}-W/.test(to) ? validateWeek(to) : validateRange(to);
    const start = from && name === 'weekly_summaries' && !/^\d{4}-W/.test(from) ? isoWeek(from.slice(0, 10)) : from;
    const end = to && name === 'weekly_summaries' && !/^\d{4}-W/.test(to) ? isoWeek(to.slice(0, 10)) : to;
    if (start && end && start > end) throw new AppError('De begindatum ligt na de einddatum.', 'VALIDATION');
    const col = dateColumn(name);
    const groepen = await Promise.all(idGroepen(ids).map(async groep => {
      const rows = [];
      for (let offset = 0;; offset += 500) {
        // Dezelfde sortering als de per-klant-lezer, want daar zijn de indexen op gebouwd
        // (user_id, datum desc, id desc). Een andere volgorde dwingt de database tot
        // sorteren van de hele verzameling en maakt het dashboard juist trager.
        let query = table(name).select('*').in('user_id', groep);
        if (start) query = query.gte(col, start); if (end) query = query.lte(col, end);
        query = query.order(col, { ascending: false }).order('id', { ascending: false });
        const page = resultData(await query.range(offset, offset + 499), 'Gegevens ophalen is mislukt. Probeer opnieuw.');
        // Meer rijen dan gevraagd betekent dat de server iets anders deed dan wij aannemen;
        // dan is 'volledig' niet meer te garanderen en mag er geen score uit volgen.
        if (!Array.isArray(page) || page.length > 500) throw new AppError('Gegevens ophalen is mislukt. Probeer opnieuw.', 'SERVICE_ERROR');
        rows.push(...page);
        if (page.length < 500) return rows;
      }
    }));
    return groepen.flat();
  }
  // Een rij per klant in plaats van een RPC per klant. 'enabled' volgt exact
  // private.kompas_enabled uit 20260911160000_kompas_access.sql; het is hier alleen
  // opschrift op de kaart, de echte poort blijft server-side.
  async function listKompasAccess(userIds) {
    const { s } = await identity(); privileged(s);
    if (!Array.isArray(userIds) || userIds.some(id => !validId(id))) throw new AppError('Ongeldige klantenlijst.', 'VALIDATION');
    const ids = [...new Set(userIds)];
    const states = new Map(ids.map(id => [id, { mode: 'begeleiding', enabled: false, grant_status: 'none' }]));
    if (!ids.length) return states;
    const groepen = await Promise.all(idGroepen(ids).map(async groep =>
      resultData(await db().from('kompas_access').select('user_id,mode,grant_status,current_period_end').in('user_id', groep), 'De Kompas-status kon niet worden geladen.') || []));
    const rows = groepen.flat(), nu = Date.now();
    for (const row of rows) {
      const eind = Date.parse(row.current_period_end);
      const enabled = row.mode === 'kompas' && (row.grant_status === 'active' || (row.grant_status === 'cancelled' && Number.isFinite(eind) && eind > nu));
      states.set(row.user_id, { mode: row.mode, enabled, grant_status: row.grant_status });
    }
    return states;
  }
  // Alleen de trainingsfrequentie uit het programma, niet de volledige jsonb met alle
  // oefeningen: dat scheelt megabytes over tientallen klanten. Het actieve programma telt;
  // is er geen actief, dan de nieuwste versie.
  async function listClientProgramRates(userIds) {
    const { s } = await identity(); privileged(s);
    if (!Array.isArray(userIds) || userIds.some(id => !validId(id))) throw new AppError('Ongeldige klantenlijst.', 'VALIDATION');
    const ids = [...new Set(userIds)], gekozen = new Map();
    if (!ids.length) return new Map();
    const groepen = await Promise.all(idGroepen(ids).map(async groep => {
      const rijen = [];
      for (let offset = 0;; offset += 500) {
        const page = resultData(await db().from('programs').select('user_id,id,status:data->>status,per_week:data->>workouts_per_week')
          .in('user_id', groep).order('id', { ascending: false }).range(offset, offset + 499), 'Programmagegevens ophalen is mislukt. Probeer opnieuw.');
        if (!Array.isArray(page) || page.length > 500) throw new AppError('Programmagegevens ophalen is mislukt. Probeer opnieuw.', 'SERVICE_ERROR');
        rijen.push(...page);
        if (page.length < 500) return rijen;
      }
    }));
    // Nieuwste eerst; een actief programma verdringt een nieuwere niet-actieve versie.
    for (const rij of groepen.flat()) {
      const perWeek = Number(rij.per_week);
      if (!Number.isInteger(perWeek) || perWeek <= 0) continue;
      const huidig = gekozen.get(rij.user_id);
      if (!huidig || (rij.status === 'actief' && huidig.status !== 'actief')) gekozen.set(rij.user_id, { status: rij.status, perWeek });
    }
    return new Map([...gekozen].map(([id, keuze]) => [id, keuze.perWeek]));
  }
  async function saveRecord(name, row) {
    if (!plainObject(row) || !plainObject(row.data)) throw new AppError('Ongeldige registratie.', 'VALIDATION');
    const { s, userId } = await identity(row.user_id);
    if (coachTables.has(name)) privileged(s);
    if (name === 'dag_summaries') throw new AppError('Dagtotalen worden automatisch berekend.', 'FORBIDDEN');
    const payload = { user_id: userId, data: structuredClone(row.data) };
    const col = dateColumn(name);
    if (['log_date', 'valid_from'].includes(col)) payload[col] = validateDate(row[col]);
    if (col === 'week') payload.week = validateWeek(row.week);
    if (name === 'targets') {
      payload.set_by = s.user.id;
      const bounds = { target_kcal: 15000, target_eiwit_g: 1000, target_kh_g: 2000, target_vet_g: 1000, target_vezels_g: 300 };
      for (const [key, max] of Object.entries(bounds)) {
        if (payload.data[key] == null) continue;
        if (typeof payload.data[key] !== 'number' || !Number.isFinite(payload.data[key]) || payload.data[key] < 0 || payload.data[key] > max) throw new AppError('Controleer de voedingsdoelen: gebruik geldige positieve getallen.', 'VALIDATION');
      }
      const adherence = payload.data.adherence;
      if (adherence != null) {
        if (!plainObject(adherence)) throw new AppError('Controleer de afspraken voor opvolging.', 'VALIDATION');
        for (const [key, max] of Object.entries({workouts_per_week:21,checkins_per_week:7,nutrition_days_per_week:7})) {
          if (adherence[key] == null) continue;
          if (!Number.isInteger(adherence[key]) || adherence[key] < 0 || adherence[key] > max) throw new AppError('Gebruik hele getallen voor de afspraken: maximaal 21 workouts, 7 check-ins en 7 voedingsdagen per week.', 'VALIDATION');
        }
      }
    }
    if (row.id !== undefined && !validId(row.id)) throw new AppError('Ongeldige registratie-ID.', 'VALIDATION');
    if (['feedback', 'coach_notes'].includes(name)) payload.author_id = s.user.id;
    if (name === 'programs') payload.created_by = s.user.id;
    if (name === 'feedback') {
      if (!['draft', 'published'].includes(row.status || 'draft')) throw new AppError('Ongeldige publicatiestatus.', 'VALIDATION');
      payload.status = row.status || 'draft';
    }
    const append = ['nutrition_logs', 'workout_logs'].includes(name);
    if (append && !row.id) {
      if (typeof row.request_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.request_id)) throw new AppError('Registratie-ID ontbreekt of is ongeldig. Probeer opnieuw.', 'VALIDATION');
      payload.request_id = row.request_id;
    }
    if (logApi && logTabellen.has(name)) {
      try { return await logApi.save(name, { ...(row.id ? { id: row.id } : {}), ...payload }); }
      catch (error) { if (error?.code !== 'ROUTE_ONTBREEKT') throw error; }
    }
    let query = table(name);
    if (row.id) query = query.update(payload).eq('id', row.id).eq('user_id', userId);
    else if (['daily_logs', 'body_metrics'].includes(name)) query = query.upsert(payload, { onConflict: 'user_id,log_date' });
    else if (name === 'weekly_summaries') query = query.upsert(payload, { onConflict: 'user_id,week' });
    else if (append) {
      // A retried request returns its first committed value; it cannot silently rewrite history.
      resultData(await query.upsert(payload, { onConflict: 'user_id,request_id', ignoreDuplicates: true }), 'Opslaan is mislukt. Probeer opnieuw.');
      query = table(name).select('*').eq('user_id', userId).eq('request_id', row.request_id);
      const saved = resultData(await query.single(), 'Opslaan werd niet bevestigd. Probeer opnieuw.');
      if (!saved) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
      return saved;
    } else query = query.insert(payload);
    const saved = resultData(await query.select().single(), 'Opslaan is mislukt. Probeer opnieuw.');
    if (!saved) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return saved;
  }
  async function deleteRecord(name, id, { userId } = {}) {
    if (name !== 'nutrition_logs') throw new AppError('Verwijderen niet toegestaan.', 'FORBIDDEN');
    if (!validId(id)) throw new AppError('Ongeldige registratie-ID.', 'VALIDATION');
    const ctx = await identity(userId);
    if (logApi) {
      try { return await logApi.remove(name, id, ctx.userId); }
      catch (error) { if (error?.code !== 'ROUTE_ONTBREEKT') throw error; }
    }
    const rows = resultData(await table(name).delete().eq('id', id).eq('user_id', ctx.userId).select('id'), 'Verwijderen is mislukt. Probeer opnieuw.');
    if (!rows?.length) throw new AppError('Verwijderen niet bevestigd. Herlaad en probeer opnieuw.', 'WRITE_UNCONFIRMED');
    return rows[0];
  }
  async function getTargets(userId) { return (await listRecords('targets', { userId, to: today(), limit: 1 }))[0] || null; }
  async function listPrograms(userId) {
    const rows = await listAllRecords('programs', { userId }); const versions = new Map();
    for (const row of rows) { const id = row.data?.program_id || String(row.id); if (!versions.has(id)) versions.set(id, row); }
    return [...versions.values()];
  }
  async function validateProgramShape(data) {
    if (!plainObject(data) || typeof data.program_id !== 'string' || !data.program_id.trim() || !Array.isArray(data.workouts) || !data.workouts.length) throw new AppError('Geef je programma een ID en minstens één workout.', 'VALIDATION');
    if (typeof data.program_name !== 'string' || !data.program_name.trim() || data.program_name.length > 120) throw new AppError('Vul een programmanaam in (maximaal 120 tekens).', 'VALIDATION');
    if (!['concept','actief','afgerond','vorig','pauze'].includes(data.status)) throw new AppError('Kies een geldige programmastatus.', 'VALIDATION');
    if(data.start_date)validateDate(data.start_date);
    if(data.end_date){validateDate(data.end_date);if(data.start_date&&data.end_date<data.start_date)throw new AppError('De einddatum ligt voor de startdatum.', 'VALIDATION');}
    const optionalNumber=(value,min,max,integer=false)=>value==null||value===''||(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max&&(!integer||Number.isInteger(value)));
    const optionalText=(value,max)=>value==null||(typeof value==='string'&&value.length<=max);
    if(!optionalNumber(data.workouts_per_week,1,14,true)||!optionalText(data.description,4000))throw new AppError('Controleer de beschrijving en trainingsfrequentie.', 'VALIDATION');
    if (!optionalNumber(data.weeks_total,1,104,true) || data.workouts.length > 30) throw new AppError('Controleer het aantal workouts.', 'VALIDATION');
    const ids=new Set();
    for (const workout of data.workouts) {
      if (!plainObject(workout) || !workout.workout_id || ids.has(workout.workout_id) || typeof workout.workout_name !== 'string' || !workout.workout_name.trim() || !Array.isArray(workout.exercises) || !workout.exercises.length || workout.exercises.length > 50) throw new AppError('Geef elke workout een naam en minstens één oefening.', 'VALIDATION');
      ids.add(workout.workout_id);
      if(!optionalNumber(workout.duration_min,1,600,true)||!optionalText(workout.workout_focus,1000)||!optionalText(workout.rpe_range,20))throw new AppError('Controleer de workoutduur, focus en RPE.', 'VALIDATION');
      if(workout.rpe_range){const match=workout.rpe_range.match(/^(\d+(?:[.,]\d+)?)\s*(?:[-–]\s*(\d+(?:[.,]\d+)?))?$/);const first=match&&Number(match[1].replace(',','.')),last=match&&Number((match[2]||match[1]).replace(',','.'));if(!match||first<1||last>10||first>last)throw new AppError('Gebruik een RPE-bereik van 1 tot 10, van laag naar hoog.', 'VALIDATION');}
      for (const exercise of workout.exercises) if (!plainObject(exercise) || !exercise.exercise_id || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 30 || !String(exercise.reps_target??'').trim() || (exercise.weight_target_kg != null && (!Number.isFinite(Number(exercise.weight_target_kg)) || Number(exercise.weight_target_kg)<0 || Number(exercise.weight_target_kg)>1500))) throw new AppError('Controleer oefening, sets, herhalingen en gewicht.', 'VALIDATION');
      for(const exercise of workout.exercises)if(!optionalNumber(exercise.rest_seconds,0,1800,true)||!optionalNumber(exercise.rpe_target,1,10)||!optionalText(exercise.notes,2000)||!optionalText(exercise.exercise_name,120))throw new AppError('Controleer oefeninstructie, rust en RPE.', 'VALIDATION');
    }
  }
  async function saveProgram(userId, data) {
    await validateProgramShape(data);
    const clean = structuredClone(data);
    delete clean.request_id; delete clean.authored_by;
    return saveRecord('programs', { user_id: userId, data: clean });
  }
  const kompasMessages = { AUTH_REQUIRED: 'Log opnieuw in.', FORBIDDEN: 'Je hebt geen toegang tot dit Kompas-account.', PROFILE_NOT_FOUND: 'Deze klant bestaat niet meer.', CLIENT_REQUIRED: 'Kompas kan alleen voor een klant worden ingesteld.', VERSION_CONFLICT: 'De Kompas-status is intussen gewijzigd. Herlaad en probeer opnieuw.', REQUEST_CONFLICT: 'Dit verzoek-ID is al voor een andere wijziging gebruikt. Herlaad en probeer opnieuw.', VALIDATION: 'Controleer de Kompas-aanvraag.', KOMPAS_REQUIRED: 'Kompas is nog niet actief voor jouw account. Vraag je coach om Kompas in te schakelen.', KOMPAS_SOURCE_REQUIRED: 'Alleen Kompas-schema\u2019s kunnen door jou worden opgeslagen.', PROGRAM_NOT_OWNED: 'Dit programma is door je coach gemaakt. Maak een eigen Kompas-schema of vraag je coach om een aanpassing.', KOMPAS_TARGET_FIELDS: 'Alleen je voedingsdoelen kun je zelf aanpassen. Fase, focus en afspraken beheert je coach.' };
  function kompasError(error, fallback) {
    const code = Object.hasOwn(kompasMessages, error?.message) ? error.message : error?.code === '42501' ? 'FORBIDDEN' : error?.code === '42883' || error?.code === 'PGRST202' ? 'KOMPAS_UNAVAILABLE' : null;
    return new AppError(code === 'KOMPAS_UNAVAILABLE' ? 'Kompas is nog niet beschikbaar in deze omgeving.' : kompasMessages[code] || fallback, code || 'KOMPAS_ERROR');
  }
  function normalizeKompasState(state) {
    if (!plainObject(state) || !['begeleiding', 'kompas'].includes(state.mode) || typeof state.enabled !== 'boolean' || !Number.isSafeInteger(state.version) || state.version < 1) throw new AppError('De Kompas-status kon niet worden bevestigd.', 'READ_UNCONFIRMED');
    return state;
  }
  async function getKompasAccess(userId) {
    const ctx = await identity(userId);
    const result = await db().rpc('kompas_access_state', { p_user_id: ctx.userId });
    if (result.error) throw kompasError(result.error, 'De Kompas-status kon niet worden geladen.');
    return normalizeKompasState(result.data);
  }
  async function setKompasMode({ requestId, userId, action, expectedVersion }) {
    const { s } = await identity(userId); privileged(s);
    if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) || !['enable', 'disable'].includes(action) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new AppError(kompasMessages.VALIDATION, 'VALIDATION');
    const result = await db().rpc('kompas_set_mode', { p_request_id: requestId, p_user_id: userId, p_action: action, p_expected_version: expectedVersion });
    if (result.error) throw kompasError(result.error, 'De Kompas-wijziging is mislukt. Probeer opnieuw.');
    if (result.data?.status !== 'completed') throw new AppError('De Kompas-wijziging werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return normalizeKompasState(result.data.state);
  }
  async function saveKompasProgram(data) {
    const { s } = await identity();
    if (s.role !== 'client') throw new AppError('Alleen de klant zelf bewaart Kompas-schema\u2019s. Gebruik als coach de programmabouwer.', 'FORBIDDEN');
    if (!plainObject(data) || typeof data.request_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.request_id)) throw new AppError('Registratie-ID ontbreekt of is ongeldig. Probeer opnieuw.', 'VALIDATION');
    const payload = { ...structuredClone(data), source: 'kompas' };
    // Same structural rules as a coach program; the server trigger enforces ownership and access.
    await validateProgramShape(payload);
    const inserted = await table('programs').insert({ user_id: s.user.id, data: payload }).select().single();
    if (inserted.error && inserted.error.code !== '23505') throw kompasError(inserted.error, 'Opslaan is mislukt. Probeer opnieuw.');
    if (inserted.error) {
      const existing = await table('programs').select('*').eq('user_id', s.user.id).eq('data->>request_id', payload.request_id).maybeSingle();
      if (existing.error || !existing.data) throw new AppError('Opslaan werd niet bevestigd. Herlaad je schema\u2019s.', 'WRITE_UNCONFIRMED');
      return existing.data;
    }
    if (!inserted.data) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return inserted.data;
  }
  async function saveKompasTargets(input) {
    const { s } = await identity();
    if (s.role !== 'client') throw new AppError('Alleen de klant zelf past Kompas-doelen aan. Gebruik als coach de doeleneditor.', 'FORBIDDEN');
    const previous = await getTargets(s.user.id);
    let data;
    try { data = validateKompasTargets(input, previous?.data || {}); } catch (error) { throw new AppError(error.message, 'VALIDATION'); }
    // New version, coach-owned fields carried over; the database trigger enforces access and field ownership.
    const inserted = await table('targets').insert({ user_id: s.user.id, valid_from: today(), data }).select().single();
    if (inserted.error) throw kompasError(inserted.error, 'Doelen opslaan is mislukt. Probeer opnieuw.');
    if (!inserted.data) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return inserted.data;
  }
  // De eigen doelen van een Kompas-lid (11/12/2026): gewicht, vetpercentage, spiermassa, een gewicht op een
  // oefening, workouts dit jaar, stappen en de onderhoudscalorieën. Een nieuwe versie van de doelenrij; alles wat
  // geen doel is (de voedingsdoelen, de velden van de coach) gaat ongewijzigd mee. De databank bewaakt dat.
  async function saveKompasDoelen(input) {
    const { s } = await identity();
    if (s.role !== 'client') throw new AppError('Alleen de klant zelf past Kompas-doelen aan. Gebruik als coach de doeleneditor.', 'FORBIDDEN');
    let doelen;
    try { doelen = controleerDoelen(input); } catch (error) { if (!(error instanceof DoelFout)) throw error; const fout = new AppError(error.message, 'VALIDATION'); fout.field = error.veld; throw fout; }
    const previous = await getTargets(s.user.id);
    const data = { ...(previous?.data || {}) };
    delete data.authored_by;
    // Een leeg doel dat er nooit was, komt er ook nu niet in: de rij blijft zo klein als ze was.
    for (const [sleutel, waarde] of Object.entries(doelen)) { if (waarde !== null || Object.hasOwn(data, sleutel)) data[sleutel] = waarde; }
    const inserted = await table('targets').insert({ user_id: s.user.id, valid_from: today(), data }).select().single();
    if (inserted.error) throw kompasError(inserted.error, 'Doelen opslaan is mislukt. Probeer opnieuw.');
    if (!inserted.data) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return inserted.data;
  }
  // Eigen catalogusitems (coach): aanvullingen op de vaste lijsten in /data. Elke rol
  // leest ze, want de klant-app voegt ze samen met de catalogus; alleen coach/admin
  // schrijft (RLS: private.is_staff). data volgt de vorm van het bijhorende JSON-bestand.
  async function listCustomItems(naam) {
    await identity();
    const rows = [];
    for (let offset = 0;; offset += 500) {
      const page = resultData(await db().from(naam).select('id,data,updated_at').order('id', { ascending: true }).range(offset, offset + 499), 'De eigen catalogus kon niet geladen worden.');
      rows.push(...page); if (page.length < 500) return rows;
    }
  }
  async function saveCustomItem(naam, data, id) {
    const { s } = await identity(); privileged(s);
    if (!plainObject(data)) throw new AppError('Ongeldig catalogusitem.', 'VALIDATION');
    if (id != null && !validId(id)) throw new AppError('Ongeldige catalogus-ID.', 'VALIDATION');
    const payload = { data: structuredClone(data) };
    const query = id ? db().from(naam).update(payload).eq('id', id) : db().from(naam).insert(payload);
    const saved = resultData(await query.select('id,data,updated_at').single(), 'Opslaan is mislukt. Probeer opnieuw.');
    if (!saved) throw new AppError('Opslaan werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return saved;
  }
  async function deleteCustomItem(naam, id) {
    const { s } = await identity(); privileged(s);
    if (!validId(id)) throw new AppError('Ongeldige catalogus-ID.', 'VALIDATION');
    const rows = resultData(await db().from(naam).delete().eq('id', id).select('id'), 'Verwijderen is mislukt. Probeer opnieuw.');
    if (!rows?.length) throw new AppError('Verwijderen niet bevestigd. Herlaad en probeer opnieuw.', 'WRITE_UNCONFIRMED');
    return rows[0];
  }
  const listCustomFoods = () => listCustomItems('custom_foods');
  const listCustomExercises = () => listCustomItems('custom_exercises');
  const saveCustomFood = (data, id) => saveCustomItem('custom_foods', data, id);
  const saveCustomExercise = (data, id) => saveCustomItem('custom_exercises', data, id);
  const deleteCustomFood = id => deleteCustomItem('custom_foods', id);
  const deleteCustomExercise = id => deleteCustomItem('custom_exercises', id);
  async function listFeedback(userId) { return listAllRecords('feedback', { userId }); }
  async function saveFeedback(userId, { id, log_date, text, actions = '', status = 'draft' }) {
    if (typeof text !== 'string' || !text.trim() || text.length > 20000 || typeof actions !== 'string' || actions.length > 20000) throw new AppError('Schrijf geldige feedback en acties (maximaal 20.000 tekens).', 'VALIDATION');
    return saveRecord('feedback', { ...(id ? { id } : {}), user_id: userId, log_date, status, data: { text: text.trim(), actions: actions.trim() } });
  }
  async function getClientOverview(userId) {
    const [daily, nutrition, workouts, targets, programs, feedback] = await Promise.all([listRecords('daily_logs', { userId, limit: 14 }), listAllRecords('nutrition_logs', { userId, from: today(), to: today() }), listRecords('workout_logs', { userId, limit: 6 }), getTargets(userId), listPrograms(userId), listFeedback(userId)]);
    return { daily, nutrition, workouts, targets, programs, feedback };
  }
  // Het coachdashboard bewaart zijn overzicht per tabblad. Een schrijfactie kan dat overzicht
  // achterhaald maken, maar zelden voor alle klanten tegelijk: meestal raakt ze er precies een.
  // Daarom gooien we het overzicht niet meer weg, maar noteren we wie opnieuw gerekend moet
  // worden. Het dashboard toont dan meteen wat het had en haalt alleen die klant opnieuw op.
  // Weggooien blijft het antwoord wanneer we niet weten welke klant het betreft.
  const CACHE_VOORVOEGSEL = 'mdk2-coach-roster-cache-', VUIL_VOORVOEGSEL = 'mdk2-coach-roster-vuil-';
  const vergeetOverzicht = (klantId = null) => {
    for (const storage of storages) {
      if (!storage) continue;
      try {
        for (const key of Object.keys(storage)) {
          if (!key.startsWith(CACHE_VOORVOEGSEL)) continue;
          const vuilSleutel = VUIL_VOORVOEGSEL + key.slice(CACHE_VOORVOEGSEL.length);
          if (!klantId) { storage.removeItem(key); storage.removeItem(vuilSleutel); continue; }
          let vuil = [];
          try { const gelezen = JSON.parse(storage.getItem(vuilSleutel) || '[]'); if (Array.isArray(gelezen)) vuil = gelezen.filter(id => typeof id === 'string'); }
          catch { vuil = []; }
          if (!vuil.includes(klantId)) storage.setItem(vuilSleutel, JSON.stringify([...vuil, klantId]));
        }
      }
      catch { /* opslag niet beschikbaar */ }
    }
  };
  // De tabellen waar het dashboard zijn cijfers uit haalt (roster-summary.js en roster.js).
  // Feedback en interne notities staan er bewust niet bij: die leest het dashboard niet, dus
  // die mogen het overzicht ook niet ongeldig maken. Net dat schrijft een coach de hele dag.
  const overzichtTabellen = new Set(['daily_logs','nutrition_logs','workout_logs','body_metrics','weekly_summaries','targets','programs']);
  // false = raakt het overzicht niet; een id = alleen die klant; null = onbekend, dus weggooien.
  const geraakteKlant = (naam, args) => {
    switch (naam) {
      case 'saveRecord': return overzichtTabellen.has(args[0]) ? (args[1]?.user_id ?? null) : false;
      case 'deleteRecord': return overzichtTabellen.has(args[0]) ? (args[2]?.userId ?? null) : false;
      case 'saveProgram': return typeof args[0] === 'string' ? args[0] : null;
      case 'setKompasMode': return typeof args[0]?.userId === 'string' ? args[0].userId : null;
      // Deze twee kan alleen de klant zelf; daar staat geen coachoverzicht in de opslag.
      case 'saveKompasProgram': case 'saveKompasTargets': case 'saveKompasDoelen': return null;
      default: return false;
    }
  };
  const api = { signOut, listClients, listRecords, listAllRecords, listClientRecords, listKompasAccess, listClientProgramRates, saveRecord, deleteRecord, getTargets, listPrograms, saveProgram, listFeedback, saveFeedback, getClientOverview, getKompasAccess, setKompasMode, saveKompasProgram, saveKompasTargets, saveKompasDoelen, listCustomFoods, listCustomExercises, saveCustomFood, saveCustomExercise, deleteCustomFood, deleteCustomExercise };
  return Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, async (...args) => {
    try { const uitkomst = await fn(...args); const geraakt = geraakteKlant(name, args); if (geraakt !== false) vergeetOverzicht(geraakt); return uitkomst; }
    catch (error) { if (error instanceof AppError) throw error; throw new AppError('De verbinding met de database is mislukt. Probeer opnieuw.', 'SERVICE_ERROR'); }
  }]));
}
