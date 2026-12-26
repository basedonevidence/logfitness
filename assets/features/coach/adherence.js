// Adherence describes recording frequency against the coach agreements.
// It does not judge calories, macros, exercise technique or health outcomes.
// In beeld heet dit gewoon "de score": het woord adherence staat enkel in de code (beslist op 22/12/2026).
export const adherenceDomains = [
  { key: 'workouts', field: 'workouts_per_week', label: 'Training', eenheid: 'trainingen', max: 21 },
  { key: 'daily', field: 'checkins_per_week', label: 'Dagboek', eenheid: 'dagen dagboek', max: 7 },
  { key: 'nutrition', field: 'nutrition_days_per_week', label: 'Voeding', eenheid: 'dagen voeding', max: 7 },
];
// Zonder vastgelegde afspraak rekent het dashboard met deze aanname: vijf dagen per week
// een dagboek en een voedingsregistratie, en minstens twee trainingen. De aanname staat op
// de klantkaart en de coach vervangt ze door een echte afspraak bij Doelen.
export const AANNAME = { workouts_per_week: 2, checkins_per_week: 5, nutrition_days_per_week: 5 };

// Hoeveel trainingen iemand hoort te doen hangt af van zijn routine. Is er geen afspraak,
// dan volgt de verwachting het actieve programma van de klant, met twee per week als
// ondergrens: minder dan dat spreken we nooit af. Zonder programma blijft het die twee.
export function aangenomenAfspraak(trainingenPerWeek) {
  const uitProgramma = Number.isInteger(trainingenPerWeek) && trainingenPerWeek > 0 ? trainingenPerWeek : 0;
  const max = adherenceDomains.find(domein => domein.field === 'workouts_per_week').max;
  return { ...AANNAME, workouts_per_week: Math.min(max, Math.max(AANNAME.workouts_per_week, uitProgramma)) };
}
// 80% van de afspraak halen geldt als volledige adherence; daarboven blijft het 100%.
export const VOLLEDIG_VANAF = 0.8;
export const deelscore = (actual, expected) => expected > 0 ? Math.min(100, (actual / expected / VOLLEDIG_VANAF) * 100) : null;
export const validCalendarDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

function accountDate(value) {
  if (validCalendarDate(value)) return value;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const part = type => parts.find(item => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function completeAgreement(data) {
  const agreement = data?.adherence;
  return agreement && adherenceDomains.every(({field,max}) => typeof agreement[field] === 'number' && Number.isInteger(agreement[field]) && agreement[field] >= 0 && agreement[field] <= max) ? agreement : null;
}

// Een ontbrekende frequentie wordt ingevuld met de aanname, zodat een klant die logt
// altijd een score krijgt. Een bewaarde waarde buiten het bereik is een gegevensfout
// en geen niet-gemaakte afspraak: die blijft de score onderdrukken.
export function resolveAgreement(data, aanname = AANNAME) {
  const agreement = data?.adherence, rates = {}, assumed = [];
  for (const { field, max } of adherenceDomains) {
    const value = agreement?.[field];
    if (value == null) { rates[field] = aanname[field]; assumed.push(field); continue; }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) return null;
    rates[field] = value;
  }
  return { rates, assumed };
}

function descendingId(a, b) {
  if (/^\d+$/.test(String(a.id)) && /^\d+$/.test(String(b.id))) return BigInt(a.id) > BigInt(b.id) ? -1 : BigInt(a.id) < BigInt(b.id) ? 1 : 0;
  return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
}

export function effectiveTarget(targets, date) {
  return targets.filter(target => validCalendarDate(target.valid_from) && target.valid_from <= date).sort((a,b) => b.valid_from.localeCompare(a.valid_from) || descendingId(a,b))[0] || null;
}

export function uniqueRecords(rows = []) {
  const seen = new Set();
  return rows.filter(row => {
    // Canonical rows have an id and/or idempotency key. Identical anonymous rows
    // cannot safely be inferred to be duplicates (two sessions may be identical).
    const key = row.request_id ? `request:${row.request_id}` : row.id != null ? `id:${row.id}` : null;
    if (key && seen.has(key)) return false;
    if (key) seen.add(key);
    return true;
  });
}

export function recordingDays(sources) {
  const daily = uniqueRecords(sources.daily || []), workouts = uniqueRecords(sources.workouts || []), nutrition = uniqueRecords(sources.nutrition || []);
  const workoutDates = new Set(workouts.map(row => row.log_date));
  const selfReported = daily.filter(row => /^ja(?:\b|,)/i.test(String(row.data?.training || '').trim()) && !workoutDates.has(row.log_date));
  const typedNutrition = daily.filter(row => ['ontbijt','lunch','diner','tussendoor'].some(key => typeof row.data?.[key] === 'string' && row.data[key].trim()));
  return {
    workouts: [...workouts, ...selfReported],
    daily: [...new Set([...daily, ...(sources.weekly || [])].map(row => row.log_date))],
    nutrition: [...new Set([...nutrition, ...typedNutrition].map(row => row.log_date))],
    selfReported, typedNutrition,
  };
}

// De eerste echte registratie dient als startpunt wanneer het account geen bruikbare
// aanmaakdatum heeft; oudere dagen zonder enige registratie tellen dan niet mee.
export function firstRecordingDate(sources) {
  return ['daily','weekly','nutrition','workouts']
    .flatMap(key => uniqueRecords(sources[key] || []).map(row => row.log_date))
    .filter(validCalendarDate).sort()[0] || null;
}

export function calculateAdherence({ client = {}, sources = {}, errors = {}, truncated = [], window, today, trainingenPerWeek = null }) {
  const completedDays = window.days.filter(date => date < today);
  const base = { score: null, state: 'unknown', label: 'Nog geen score', reason: '', from: null, to: completedDays.at(-1) || null, days: 0, components: [], assumed: [], coverage: { plannedDays: 0, assessedDays: 0, assumedDates: [] } };
  const missing = ['daily','weekly','nutrition','workouts','targets'].filter(key => errors[key] || truncated.includes(key) || !Array.isArray(sources[key]));
  if (missing.length) return { ...base, reason: 'Niet alles kon geladen worden. Daarom is er geen score.', missingSources: missing };
  const targets = sources.targets;
  if (targets.some(row => !validCalendarDate(row.valid_from))) return { ...base, reason: 'Een begindatum van de afspraken klopt niet. Kijk ze na bij Doelen en afspraken.' };
  // Alleen verstreken dagen sinds de start van de klant tellen mee: eerst de datum van
  // het account, en zonder bruikbare datum de eerste echte registratie.
  const joined = accountDate(client.created_at);
  const start = validCalendarDate(joined) && joined <= today ? joined : firstRecordingDate(sources);
  if (!start) return { ...base, reason: 'Deze klant heeft nog geen startdatum en logde nog niets. De score komt er zodra er iets gelogd is.' };
  const days = completedDays.filter(date => date >= start);
  base.from = days[0] || start;
  base.days = days.length;
  base.coverage.plannedDays = days.length;
  if (!days.length) return { ...base, reason: 'Deze klant is net gestart. De eerste score komt er na een volle dag. Vandaag telt nog niet mee.' };
  // Een afspraak geldt ook voor de dagen ervoor: valid_from zegt wanneer de coach ze
  // opschreef, niet wanneer de verwachting begon. Anders zou een expliciete 0 op oudere
  // dagen alsnog door de aanname worden verwacht. De aanname is voor wie niets vastlegde.
  const firstTargetDate = targets.map(row => row.valid_from).sort()[0] || null;
  const fallbackTarget = firstTargetDate ? effectiveTarget(targets, firstTargetDate) : null;
  const aanname = aangenomenAfspraak(trainingenPerWeek);
  const planned = days.map(date => ({ date, agreement: resolveAgreement((effectiveTarget(targets, date) || fallbackTarget)?.data, aanname) }));
  if (planned.some(day => !day.agreement)) return { ...base, reason: 'Een afspraak heeft een ongeldige waarde. Kijk ze na bij Doelen en afspraken.' };
  base.coverage.assumedDates = planned.filter(day => day.agreement.assumed.length).map(day => day.date);
  const recordings = recordingDays(sources);
  const components = adherenceDomains.map(({ key, field, label, eenheid }) => {
    const applicableDays = new Set(planned.filter(day => day.agreement.rates[field] > 0).map(day => day.date));
    const expected = planned.reduce((sum, day) => sum + day.agreement.rates[field] / 7, 0);
    const actual = recordings[key].filter(row => applicableDays.has(typeof row === 'string' ? row : row.log_date)).length;
    const raw = deelscore(actual, expected);
    const assumedDays = planned.filter(day => day.agreement.assumed.includes(field)).length;
    return { key, field, label, eenheid, actual, expected: Math.round(expected * 1000) / 1000, score: raw === null ? null : Math.round(raw), applicable: expected > 0, ratio: raw, assumed: assumedDays > 0, assumedDays, perWeek: planned.at(-1).agreement.rates[field], selfReported: key === 'workouts' ? recordings.selfReported.filter(row => applicableDays.has(row.log_date)).length : key === 'nutrition' ? new Set(recordings.typedNutrition.filter(row => applicableDays.has(row.log_date)).map(row => row.log_date)).size : 0 };
  });
  const assumed = components.filter(component => component.assumed).map(({ key, field, label, eenheid }) => ({ key, field, label, eenheid, perWeek: aanname[field], uitProgramma: field === 'workouts_per_week' && aanname[field] > AANNAME[field] }));
  const strip = ({ ratio, ...component }) => component;
  const applicable = components.filter(component => component.applicable);
  if (!applicable.length) return { ...base, components: components.map(strip), assumed, reason: 'Voor deze periode sprak je niets af. Daarom is er geen score.' };
  const score = Math.round(applicable.reduce((sum, component) => sum + component.ratio, 0) / applicable.length);
  const state = score >= 80 ? 'good' : score >= 50 ? 'attention' : 'low';
  return { ...base, score, state, label: state === 'good' ? 'Op koers' : state === 'attention' ? 'Wisselend' : 'Bespreken', reason: 'Hoe vaak de klant logde tegenover wat jullie afspraken. Elk onderdeel telt even zwaar.', components: components.map(strip), assumed, coverage: { ...base.coverage, assessedDays: days.length } };
}
