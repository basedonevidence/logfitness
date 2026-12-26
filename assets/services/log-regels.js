// Inhoudsregels voor de vier logsoorten: daglog, voeding, workout en meting.
//
// Deze regels draaien op de server (lib/server/log-handler.mjs). Daar zijn ze de waarheid: een app,
// welke dan ook (web, iPhone, Android), kan er niet omheen. De browser mag ze ook gebruiken om een
// fout vroeger te tonen, maar beslist er niets mee.
//
// De grenzen zijn ruim gekozen en op 10/12/2026 afgetoetst aan de logs die al in de databank staan:
// ze weigeren onzin (een set van 100.000 kg, een slaapscore van 896.742), geen echte waarden.
// Onbekende velden blijven toegelaten, zodat een bestaande rij (import, migratie) bewerkbaar blijft;
// ze krijgen wel de algemene grenzen op grootte, diepte en lengte.
//
// Geen DOM en geen imports: dit bestand moet in Node en in elke browser laden.

export const LOG_TABELLEN = Object.freeze(['daily_logs', 'nutrition_logs', 'workout_logs', 'body_metrics']);

export class LogFout extends Error {
  constructor(message, veld = null) { super(message); this.name = 'LogFout'; this.code = 'VALIDATION'; this.veld = veld; }
}
const fout = (bericht, veld) => { throw new LogFout(bericht, veld); };

const MAX_BYTES = 64_000, MAX_DIEPTE = 6, MAX_TEKST = 5_000, MAX_LIJST = 300, MAX_SLEUTELS = 200;
const gewoonObject = waarde => waarde !== null && typeof waarde === 'object' && !Array.isArray(waarde) && [Object.prototype, null].includes(Object.getPrototypeOf(waarde));
const getal = n => String(n).replace('.', ',');

// Algemene grenzen voor alles wat bewaard wordt, bekend veld of niet.
function algemeen(waarde, diepte = 0) {
  if (waarde === null || typeof waarde === 'boolean') return;
  if (typeof waarde === 'number') { if (!Number.isFinite(waarde) || Math.abs(waarde) > 1e9) fout('Controleer de ingevulde getallen.'); return; }
  if (typeof waarde === 'string') { if (waarde.length > MAX_TEKST) fout('Een tekst is te lang. Maak hem korter en probeer opnieuw.'); return; }
  if (diepte >= MAX_DIEPTE) fout('Deze registratie is te ingewikkeld om te bewaren.');
  if (Array.isArray(waarde)) {
    if (waarde.length > MAX_LIJST) fout('Deze registratie bevat te veel regels.');
    for (const deel of waarde) algemeen(deel, diepte + 1);
    return;
  }
  if (!gewoonObject(waarde)) fout('Ongeldige registratie.');
  const sleutels = Object.keys(waarde);
  if (sleutels.length > MAX_SLEUTELS || sleutels.some(sleutel => sleutel.length > 100)) fout('Ongeldige registratie.');
  for (const sleutel of sleutels) algemeen(waarde[sleutel], diepte + 1);
}

// Een getal binnen grenzen. Leeg (null, undefined, '') mag altijd: geen enkel van deze velden is hier
// verplicht. `tekstMag`: het daglog bewaart wat in het formulier stond, dus ook '76,5' als tekst.
function bereik(waarde, { label, min, max, geheel = false, tekstMag = false, veld }) {
  if (waarde === null || waarde === undefined || waarde === '') return;
  let n = waarde;
  if (typeof waarde === 'string') {
    if (!tekstMag || !/^\s*-?\d+(?:[.,]\d+)?\s*$/.test(waarde)) fout(`${label}: gebruik een geldig getal.`, veld);
    n = Number(waarde.trim().replace(',', '.'));
  }
  if (typeof n !== 'number' || !Number.isFinite(n)) fout(`${label}: gebruik een geldig getal.`, veld);
  if (n < min || n > max || (geheel && !Number.isInteger(n))) fout(geheel ? `${label}: gebruik een geheel getal tussen ${getal(min)} en ${getal(max)}.` : `${label}: gebruik een getal tussen ${getal(min)} en ${getal(max)}.`, veld);
}
function tekst(waarde, { label, max, veld }) {
  if (waarde === null || waarde === undefined) return;
  if (typeof waarde !== 'string') fout(`${label}: gebruik tekst.`, veld);
  if (waarde.length > max) fout(`${label}: maximaal ${max} tekens.`, veld);
}

// --- daglog ---------------------------------------------------------------------------------------
export const DAGLOG_GETALLEN = {
  gewicht: { label: 'Gewicht', min: 20, max: 400 },
  stappen: { label: 'Stappen', min: 0, max: 200_000 },
  slaapScore: { label: 'Slaapscore', min: 0, max: 100 },
  water: { label: 'Water', min: 0, max: 20 },
  hrv: { label: 'HRV', min: 0, max: 400 },
  rhr: { label: 'Rusthartslag', min: 20, max: 250 },
  toiletFreq: { label: 'Toiletbezoek', min: 0, max: 50 },
  energie: { label: 'Energie', min: 0, max: 10 },
  stemming: { label: 'Stemming', min: 0, max: 10 },
  stress: { label: 'Stress', min: 0, max: 10 },
  helderheid: { label: 'Helderheid', min: 0, max: 10 },
  spierherstel: { label: 'Spierherstel', min: 0, max: 10 },
};
function daglog(data) {
  for (const [sleutel, regel] of Object.entries(DAGLOG_GETALLEN)) bereik(data[sleutel], { ...regel, tekstMag: true, veld: sleutel });
  for (const [sleutel, waarde] of Object.entries(data)) if (typeof waarde === 'string' && waarde.length > 2_000) fout('Een tekst in je daglog is te lang (maximaal 2000 tekens).', sleutel);
}

// --- meting ---------------------------------------------------------------------------------------
// Iets ruimer dan het formulier: een coach of een import mag een waarde bewaren die het formulier
// van de klant niet aanbiedt (huidplooien) of net buiten zijn bereik valt.
const METING_GETALLEN = {
  weight: { label: 'Gewicht', min: 20, max: 400 },
  fat_pct: { label: 'Vet %', min: 1, max: 75 },
  muscle: { label: 'Spiermassa', min: 5, max: 150 },
  water_pct: { label: 'Lichaamswater', min: 10, max: 90 },
  visceral: { label: 'Visceraal vet', min: 0, max: 60 },
  bmr: { label: 'BMR', min: 300, max: 10_000 },
  metabolic_age: { label: 'Metabolische leeftijd', min: 5, max: 120 },
  bone_mass: { label: 'Botmassa', min: 0.5, max: 10 },
  waist_cm: { label: 'Taille', min: 30, max: 250 },
  fat_free_mass_kg: { label: 'Vetvrije massa', min: 10, max: 250 },
  biceps_mm: { label: 'Huidplooi biceps', min: 0, max: 100 },
  triceps_mm: { label: 'Huidplooi triceps', min: 0, max: 100 },
  rug_mm: { label: 'Huidplooi rug', min: 0, max: 100 },
  buik_mm: { label: 'Huidplooi buik', min: 0, max: 100 },
  som_mm: { label: 'Som huidplooien', min: 0, max: 500 },
};
function meting(data, { logDate, vandaag }) {
  for (const [sleutel, regel] of Object.entries(METING_GETALLEN)) bereik(data[sleutel], { ...regel, veld: sleutel });
  // Eén dag speling: de server rekent in Brusselse tijd, een toestel op reis kan al een dag verder zijn.
  if (vandaag && logDate && logDate > dagErna(vandaag)) fout('Een meting in de toekomst kan niet.', 'log_date');
}
function dagErna(datum) { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }

// --- workout --------------------------------------------------------------------------------------
function workout(data) {
  if (!Array.isArray(data.sets)) fout('Deze training bevat geen sets.', 'sets');
  if (data.sets.length > 300) fout('Deze training bevat te veel sets (maximaal 300).', 'sets');
  tekst(data.workout_name, { label: 'Naam van de training', max: 200, veld: 'workout_name' });
  tekst(data.program_id, { label: 'Programma', max: 128, veld: 'program_id' });
  tekst(data.workout_id, { label: 'Workout', max: 128, veld: 'workout_id' });
  data.sets.forEach((set, i) => {
    if (!gewoonObject(set)) fout('Deze training bevat een ongeldige set.', 'sets');
    const waar = `Set ${i + 1}`;
    bereik(set.reps, { label: `${waar}, herhalingen`, min: 0, max: 1000, geheel: true, veld: 'reps' });
    bereik(set.weight_kg, { label: `${waar}, gewicht`, min: 0, max: 1500, veld: 'kg' });
    bereik(set.rpe, { label: `${waar}, RPE`, min: 0, max: 10, veld: 'rpe' });
    bereik(set.set_num, { label: `${waar}, setnummer`, min: 1, max: 100, geheel: true, veld: 'set_num' });
    bereik(set.duration_min, { label: `${waar}, minuten`, min: 0, max: 1440, veld: 'min' });
    bereik(set.distance_km, { label: `${waar}, kilometers`, min: 0, max: 1000, veld: 'km' });
    tekst(set.exercise_id, { label: `${waar}, oefening`, max: 200, veld: 'exercise_id' });
    tekst(set.exercise_name, { label: `${waar}, oefening`, max: 200, veld: 'exercise_name' });
    tekst(set.notes, { label: `${waar}, notitie`, max: 2000, veld: 'notes' });
  });
}

// --- voeding --------------------------------------------------------------------------------------
const ITEM_GETALLEN = {
  grams: { label: 'gram', min: 0, max: 20_000 },
  kcal: { label: 'kcal', min: 0, max: 20_000 },
  eiwit: { label: 'eiwit', min: 0, max: 5_000 },
  kh: { label: 'koolhydraten', min: 0, max: 5_000 },
  vet: { label: 'vet', min: 0, max: 5_000 },
  vezels: { label: 'vezels', min: 0, max: 5_000 },
};
function voeding(data) {
  if (!Array.isArray(data.items)) fout('Deze maaltijd bevat geen ingrediënten.', 'items');
  if (data.items.length > 60) fout('Deze maaltijd bevat te veel ingrediënten (maximaal 60).', 'items');
  tekst(data.name, { label: 'Naam van de maaltijd', max: 300, veld: 'name' });
  tekst(data.maaltijd, { label: 'Maaltijdmoment', max: 40, veld: 'maaltijd' });
  data.items.forEach((item, i) => {
    if (!gewoonObject(item)) fout('Deze maaltijd bevat een ongeldig ingrediënt.', 'items');
    const waar = `Ingrediënt ${i + 1}`;
    tekst(item.name, { label: `${waar}, naam`, max: 300, veld: 'name' });
    for (const [sleutel, regel] of Object.entries(ITEM_GETALLEN)) bereik(item[sleutel], { ...regel, label: `${waar}, ${regel.label}`, veld: sleutel });
  });
}

const PER_TABEL = { daily_logs: daglog, body_metrics: meting, workout_logs: workout, nutrition_logs: voeding };

/**
 * Controleert de inhoud van één log. Gooit een LogFout met een leesbare melding, of geeft `data`
 * ongewijzigd terug. `logDate` en `vandaag` (beide JJJJ-MM-DD) zijn alleen nodig voor de meting.
 */
export function controleerLog(tabel, data, { logDate = null, vandaag = null } = {}) {
  if (!LOG_TABELLEN.includes(tabel)) fout('Onbekende gegevensbron.');
  if (!gewoonObject(data)) fout('Ongeldige registratie.');
  let grootte;
  try { grootte = JSON.stringify(data).length; } catch { fout('Ongeldige registratie.'); }
  if (grootte > MAX_BYTES) fout('Deze registratie is te groot om te bewaren.');
  algemeen(data);
  PER_TABEL[tabel](data, { logDate, vandaag });
  return data;
}
