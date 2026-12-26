import { calculateAdherence, recordingDays, uniqueRecords, validCalendarDate } from './adherence.js';
import { gelijkeOefening, gelijkVanaf, laatsteDag, laatstTekst, logUitRijen, redenVan, samenLog, zelfIngevuld } from './reden.js';

export const ROSTER_WINDOW_DAYS = 14;
// Kept for callers providing a capped legacy result; the live loader reads all pages.
export const ROSTER_ROW_LIMIT = 500;
export const rosterSources = { daily: 'daily_logs', nutrition: 'nutrition_logs', workouts: 'workout_logs', metrics: 'body_metrics', weekly: 'weekly_summaries' };

export const rosterOrder = (a, b) => Number(b.attention) - Number(a.attention) || Number(Boolean(b.unavailable)) - Number(Boolean(a.unavailable)) || (a.client.voornaam || a.client.email || '').localeCompare(b.client.voornaam || b.client.email || '');

export function rosterWindow(today) {
  if (!validCalendarDate(today)) throw new Error('Ongeldige datum voor het klantoverzicht.');
  const end = new Date(`${today}T12:00:00Z`);
  const days = Array.from({length: ROSTER_WINDOW_DAYS}, (_, index) => { const d = new Date(end); d.setUTCDate(d.getUTCDate() - (ROSTER_WINDOW_DAYS - 1 - index)); return d.toISOString().slice(0,10); });
  return { from: days[0], to: today, days };
}

export function weeklyDate(row) {
  if (validCalendarDate(row.data?.weekTot)) return row.data.weekTot;
  if (!/^\d{4}-W\d{2}$/.test(row.week || '')) return null;
  const [year, week] = row.week.split('-W').map(Number);
  if (week < 1 || week > 53) return null;
  const january4 = new Date(Date.UTC(year,0,4,12));
  january4.setUTCDate(january4.getUTCDate() - ((january4.getUTCDay() + 6) % 7) + (week - 1) * 7 + 6);
  return january4.toISOString().slice(0,10);
}

function numeric(data, keys, { min = 0, max = Infinity, positive = false } = {}) {
  for (const key of keys) {
    const value = data?.[key];
    if (value == null || String(value).trim() === '' || typeof value === 'boolean') continue;
    const number = Number(String(value).trim().replace(',','.'));
    if (Number.isFinite(number) && number >= min && number <= max && (!positive || number > 0)) return number;
  }
  return null;
}
const weightOf = row => numeric(row.data, ['gewicht_kg','gewicht','weight_kg','weight','tanitaGewicht'], { positive: true });
const sortedRows = rows => [...rows].sort((a,b) => b.log_date.localeCompare(a.log_date) || String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || (a.id != null && b.id != null && /^\d+$/.test(String(a.id)) && /^\d+$/.test(String(b.id)) ? BigInt(a.id) > BigInt(b.id) ? -1 : BigInt(a.id) < BigInt(b.id) ? 1 : 0 : 0));

function wellnessOf(rows) {
  const sorted = sortedRows(rows), result = { sleep: null, steps: null, energy: null, mood: null, stress: null };
  for (const row of sorted) {
    const definitions = [ ['steps',['stappen','steps'],0,100000,'stappen'], ['energy',['energie','energy'],1,10,'/10'], ['mood',['stemming','mood'],1,10,'/10'], ['stress',['stress'],1,10,'/10'] ];
    for (const [key,fields,min,max,unit] of definitions) {
      const value = numeric(row.data, fields, { min, max });
      if (!result[key] && value !== null) result[key] = { value, date: row.log_date, unit };
    }
    if (!result.sleep) {
      const value = numeric(row.data, ['slaap_uren','sleep_hours'], { max: 24 });
      const text = typeof row.data?.slaap === 'string' ? row.data.slaap.trim() : null;
      const simple = numeric(row.data, ['slaap'], { max: 24 });
      if (value !== null || simple !== null) result.sleep = { value: value ?? simple, date: row.log_date, unit: 'u' };
      else if (text) result.sleep = { value: text, date: row.log_date, unit: '' };
    }
  }
  return result;
}

// Wat de lijst over een klant zegt, in woorden: de reden waarom iemand aandacht vraagt en de ene regel eronder.
// `rijen` zijn de rijen van de voorbije 14 dagen, `laatste` komt uit laatste-log.js en kijkt verder terug.
// `gelezen` is onwaar als die 14 dagen niet volledig geladen zijn: dan zeggen we niets over stilte.
function inWoorden(client, rijen, trainingen, laatste, today, { gelezen = true } = {}) {
  const log = samenLog(logUitRijen(rijen, today), laatste);
  const weten = { client, log, vandaag: today, bekend: Boolean(laatste) || gelezen, terug: laatste ? null : ROSTER_WINDOW_DAYS };
  const reden = redenVan({ ...weten, gelijk: gelijkeOefening(trainingen, today) });
  return { log, reden, attention: Boolean(reden), regel: laatstTekst(weten) };
}
// Alles leest 14 dagen terug, de trainingen iets verder: anders haalt een oefening van één keer per week nooit vier keer.
const vanaf = (key, today) => key === 'workouts' ? gelijkVanaf(today) : rosterWindow(today).from;

export function summarizeRosterClient(client, sources, errors = {}, today, { limit = ROSTER_ROW_LIMIT, complete = false, trainingenPerWeek = null, laatste = null } = {}) {
  const window = rosterWindow(today), dates = new Set(window.days), activityDays = new Set(), summary = {}, truncated = [], normalized = {}, geteld = {};
  for (const key of Object.keys(rosterSources)) {
    const raw = sources[key] || [];
    normalized[key] = uniqueRecords(raw).map(row => key === 'weekly' ? { ...row, log_date: weeklyDate(row) } : row).filter(row => dates.has(row.log_date));
    // Stappen en slaap die het toestel zelf doorstuurt, staan ook in het dagboek. Ze tellen mee bij gewicht en slaap,
    // maar zijn geen dag waarop de klant iets invulde (zelfde regel als `ingevuld` op de kaart van de klant).
    geteld[key] = key === 'daily' ? normalized[key].filter(row => zelfIngevuld(row.data)) : normalized[key];
    const days = [...new Set(geteld[key].map(row => row.log_date))].sort().reverse();
    days.forEach(date => activityDays.add(date));
    if (!complete && raw.length >= limit) truncated.push(key);
    summary[key] = { count: geteld[key].length, days: days.length, last: days[0] || null, error: errors[key] || null, partial: truncated.includes(key) };
  }
  geteld.targets = sources.targets;
  if (!complete && sources.targets?.length >= limit) truncated.push('targets');
  const recordings = recordingDays(geteld);
  // Include alternate official routes without double-counting the same day.
  summary.workouts.count = recordings.workouts.length;
  summary.workouts.selfReported = recordings.selfReported.length;
  summary.workouts.days = new Set(recordings.workouts.map(row => row.log_date)).size;
  summary.workouts.last = recordings.workouts.map(row => row.log_date).sort().at(-1) || null;
  summary.workouts.partial ||= Boolean(errors.daily || truncated.includes('daily'));
  summary.nutrition.days = recordings.nutrition.length;
  summary.nutrition.last = recordings.nutrition.sort().at(-1) || null;
  summary.nutrition.typedDays = new Set(recordings.typedNutrition.map(row => row.log_date)).size;
  summary.nutrition.partial ||= Boolean(errors.daily || truncated.includes('daily'));
  summary.daily.days = recordings.daily.length;
  summary.daily.last = recordings.daily.sort().at(-1) || null;
  summary.daily.count = geteld.daily.length + geteld.weekly.length;
  summary.daily.error ||= errors.weekly || null;
  summary.daily.partial ||= Boolean(errors.weekly || truncated.includes('weekly'));

  const perDay = new Map(), composition = new Map();
  // Body measurements override the same field from a daily/weekly check-in.
  for (const key of ['weekly','daily','metrics']) {
    const history = key === 'daily' ? normalized.daily : uniqueRecords(sources[key] || []).map(row => key === 'weekly' ? { ...row, log_date: weeklyDate(row) } : row).filter(row => validCalendarDate(row.log_date) && row.log_date <= today);
    const seen = new Set();
    for (const row of sortedRows(history)) {
      if (seen.has(row.log_date)) continue;
      seen.add(row.log_date);
      const value = weightOf(row);
      if (value !== null && dates.has(row.log_date)) perDay.set(row.log_date, value);
      const fatPct = numeric(row.data, ['fat_pct','fat_percentage','vet_pct','tanitaVet'], { positive: true, max: 100 });
      const muscleKg = numeric(row.data, ['muscle','muscle_kg','spiermassa_kg','tanitaSpier'], { positive: true });
      if (value !== null || fatPct !== null || muscleKg !== null) {
        const previous = composition.get(row.log_date);
        composition.set(row.log_date, { date: row.log_date, weight: value ?? previous?.weight ?? null, fatPct: fatPct ?? previous?.fatPct ?? null, muscleKg: muscleKg ?? previous?.muscleKg ?? null });
      }
    }
  }
  const series = [...perDay].sort(([a],[b]) => a.localeCompare(b)).map(([date,value]) => ({date,value}));
  const first = series[0], last = series.at(-1);
  const partial = Boolean(errors.metrics || errors.daily || errors.weekly || ['metrics','daily','weekly'].some(key => truncated.includes(key)));
  const weight = last ? { latest: last.value, latestDate: last.date, first: first.value, firstDate: first.date, count: series.length, delta: series.length > 1 ? Math.round((last.value - first.value) * 100) / 100 : null, partial, series } : null;
  const bodySeries = [...composition.values()].sort((a,b) => a.date.localeCompare(b.date));
  const fat = bodySeries.findLast(point => point.fatPct !== null), muscle = bodySeries.findLast(point => point.muscleKg !== null);
  const bodyComposition = fat || muscle ? { fatPct: fat?.fatPct ?? null, muscleKg: muscle?.muscleKg ?? null, date: [fat?.date,muscle?.date].filter(Boolean).sort().at(-1), fatDate: fat?.date || null, muscleDate: muscle?.date || null, partial, series: bodySeries } : null;
  const unavailable = Object.values(errors).some(Boolean) || truncated.length > 0;
  const woorden = inWoorden(client, normalized, uniqueRecords(sources.workouts || []), laatste, today, { gelezen: !unavailable });
  const latest = laatsteDag(woorden.log);
  const daysSince = latest ? Math.round((Date.parse(today) - Date.parse(latest)) / 86400000) : null;
  const scoringSources = Object.fromEntries(Object.entries(geteld).map(([key,rows]) => [key, Array.isArray(sources[key]) ? rows : undefined]));
  const adherence = calculateAdherence({ client, sources: scoringSources, errors, truncated, window, today, trainingenPerWeek });
  return { client, window, summary, activityDays: [...activityDays].sort(), latest, daysSince, weight, bodyComposition, wellness: wellnessOf(normalized.daily), adherence, ...woorden, unavailable, truncated, errors };
}

export async function loadRosterEntry(client, read, today, access = null) {
  const window = rosterWindow(today), sources = {}, errors = {};
  let kompas = null;
  if (access) { try { const state = await access(client.id); kompas = state ? { mode: state.mode, enabled: state.enabled === true, grant_status: state.grant_status } : null; } catch { kompas = { unavailable: true }; } }
  const fetch = async (key, table, options) => {
    try { const rows = await read(table, options); if (!Array.isArray(rows)) throw new Error('Gegevens zijn niet beschikbaar.'); sources[key] = rows; }
    catch (error) { errors[key] = error.message || 'Gegevens niet beschikbaar.'; sources[key] = []; }
  };
  // Read all measurement history for the body-composition chart; activity and
  // the recent weight comparison remain restricted to the displayed 14 days.
  await Promise.all(Object.entries(rosterSources).filter(([key]) => key !== 'weekly').map(([key,table]) => fetch(key,table,{userId:client.id,...(key === 'metrics' ? {} : {from:vanaf(key,today)}),to:window.to})));
  await Promise.all([
    // Weekly rows are keyed by weekVan, but can cover a custom weekTot much
    // later. A lower bound on that key could silently omit an in-window check-in.
    fetch('weekly', rosterSources.weekly, {userId:client.id,to:window.to}),
    // Keep old versions effective at the beginning of the window.
    fetch('targets','targets',{userId:client.id,to:today}),
  ]);
  return { ...summarizeRosterClient(client,sources,errors,today,{complete:true}), kompas };
}

// Alle klanten in een keer laden: zes bulkqueries plus een voor Kompas, een voor het tempo uit het programma en een
// voor de laatste log, in plaats van zeven queries per klant. De datumgrenzen zijn identiek aan de per-klant-versie,
// inclusief de bewuste uitzonderingen: body_metrics zonder ondergrens voor de historische grafiek,
// weekly_summaries zonder ondergrens omdat een weekrij met een sleutel voor het venster een
// einddatum erbinnen kan hebben, en targets zonder ondergrens zodat een oudere doelversie
// aan het begin van het venster nog geldt.
export async function loadRosterBulk(clients, readBulk, today, readAccess = null, readProgramRates = null, leesLaatste = null) {
  const window = rosterWindow(today), ids = clients.map(client => client.id), sources = {}, errors = {};
  const fetch = async (key, table, options) => {
    try { const rows = await readBulk(table, { userIds: ids, ...options }); if (!Array.isArray(rows)) throw new Error('Gegevens zijn niet beschikbaar.'); sources[key] = rows; }
    catch (error) { errors[key] = error.message || 'Gegevens niet beschikbaar.'; sources[key] = []; }
  };
  const [, kompas, tempo, laatste] = await Promise.all([
    Promise.all([
      ...Object.entries(rosterSources).filter(([key]) => key !== 'weekly').map(([key, table]) => fetch(key, table, { ...(key === 'metrics' ? {} : { from: vanaf(key, today) }), to: window.to })),
      fetch('weekly', rosterSources.weekly, { to: window.to }),
      fetch('targets', 'targets', { to: today }),
    ]),
    readAccess ? readAccess(ids).catch(() => 'onbereikbaar') : Promise.resolve(null),
    // De trainingsfrequentie verfijnt alleen de aanname; lukt het niet, dan geldt de
    // ondergrens van twee per week en blijft de score gewoon bestaan.
    readProgramRates ? readProgramRates(ids).catch(() => null) : Promise.resolve(null),
    // Lukt deze niet, dan weten we enkel iets over de voorbije 14 dagen.
    leesLaatste && ids.length ? leesLaatste(ids, today).catch(() => null) : Promise.resolve(null),
  ]);
  // Een klant zonder rijen krijgt een lege lijst, nooit undefined: summarizeRosterClient
  // vertaalt een niet-lijst naar een ontbrekende bron en dan verdwijnt het percentage.
  const leeg = () => Object.fromEntries(Object.keys(sources).map(key => [key, []]));
  const perKlant = new Map(clients.map(client => [client.id, leeg()]));
  for (const [key, rows] of Object.entries(sources)) for (const row of rows) perKlant.get(row.user_id)?.[key].push(row);
  return clients.map(client => ({
    ...summarizeRosterClient(client, perKlant.get(client.id) || leeg(), errors, today, { complete: true, trainingenPerWeek: tempo?.get(client.id) ?? null, laatste: laatste?.get(client.id) || null }),
    kompas: kompas === 'onbereikbaar' ? { unavailable: true } : kompas?.get(client.id) || null,
  })).sort(rosterOrder);
}

// De lijst op een gsm toont geen score, geen balkjes en geen grafiek. Ze heeft genoeg aan twee vragen: de laatste log
// per klant en de trainingen van de voorbije weken (voor een oefening die gelijk blijft). De voeding, veruit het meeste
// werk, blijft weg. `licht` zegt dat de rest ontbreekt: de kaarten op een computer laden dan alles.
export async function loadRosterLicht(clients, readBulk, today, leesLaatste) {
  const ids = clients.map(client => client.id);
  if (!ids.length) return [];
  const [workouts, laatste] = await Promise.all([readBulk('workout_logs', { userIds: ids, from: vanaf('workouts', today), to: today }).catch(() => null), leesLaatste(ids, today).catch(() => null)]);
  if (!workouts && !laatste) throw new Error('De klanten konden niet worden geladen. Probeer het opnieuw.');
  const perKlant = new Map(ids.map(id => [id, []]));
  for (const row of workouts || []) perKlant.get(row.user_id)?.push(row);
  return clients.map(client => { const eigen = perKlant.get(client.id); return { client, licht: true, ...inWoorden(client, { workouts: eigen }, eigen, laatste?.get(client.id) || null, today, { gelezen: false }) }; }).sort(rosterOrder);
}

export async function loadRosterEntries(clients, read, today, onProgress = () => {}, access = null) {
  const entries = [];
  for (let offset = 0; offset < clients.length; offset += 2) {
    entries.push(...await Promise.all(clients.slice(offset,offset + 2).map(client => loadRosterEntry(client,read,today,access))));
    onProgress(entries.length,clients.length);
  }
  return entries.sort(rosterOrder);
}
