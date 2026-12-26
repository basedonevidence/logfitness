// Field metadata is shared by the editor and its pure input validator.
import { controleerDoelen, DoelFout } from '../../services/doelen-rekenen.js';
export const targetFields = [
  { key: 'target_kcal', label: 'Energie (kcal / dag)', max: 15000, step: 1, aliases: [] },
  { key: 'target_eiwit_g', label: 'Eiwit (g / dag)', max: 1500, step: 0.1, aliases: ['target_eiwit'] },
  { key: 'target_kh_g', label: 'Koolhydraten (g / dag)', max: 3000, step: 0.1, aliases: ['target_kh'] },
  { key: 'target_vet_g', label: 'Vet (g / dag)', max: 1000, step: 0.1, aliases: ['target_vet'] },
  { key: 'target_vezels_g', label: 'Vezels (g / dag)', max: 300, step: 0.1, aliases: ['target_vezels'] },
  { key: 'target_stappen', label: 'Stappen / dag', max: 100000, step: 1, aliases: [] },
];
// De doelen van de klant (11/12/2026): een doelgewicht, vetpercentage, spiermassa, een gewicht op één oefening,
// trainingen dit jaar en de onderhoudscalorieën. Stappen per dag stond er al (target_stappen). De regels en de
// grenzen staan in assets/services/doelen-rekenen.js; daar rekent ook de server mee.
export const goalFields = [
  { key: 'doel_gewicht_kg', label: 'Doelgewicht (kg)', min: 20, max: 400, step: 0.1 },
  { key: 'doel_vet_pct', label: 'Doel vetpercentage (%)', min: 1, max: 70, step: 0.1 },
  { key: 'doel_spiermassa_kg', label: 'Doel spiermassa (kg)', min: 5, max: 200, step: 0.1 },
  { key: 'doel_oefening', label: 'Oefening met een doelgewicht', text: true, max: 80 },
  { key: 'doel_oefening_kg', label: 'Doelgewicht op die oefening (kg)', min: 1, max: 1500, step: 0.5 },
  { key: 'doel_workouts_jaar', label: 'Trainingen dit jaar', min: 1, max: 1000, step: 1 },
  { key: 'onderhoud_kcal', label: 'Onderhoud (kcal / dag)', min: 0, max: 15000, step: 1 },
];
export const phases = [['cut', 'Cut'], ['surplus', 'Spieropbouw'], ['maintenance', 'Onderhoud'], ['reverse', 'Reverse'], ['recovery', 'Herstel']];
export const adherenceFields = [
  { key: 'workouts_per_week', label: 'Trainingen per week', max: 21 },
  { key: 'checkins_per_week', label: 'Dagen dagboek per week', max: 7 },
  { key: 'nutrition_days_per_week', label: 'Dagen voeding per week', max: 7 },
];
// Wat iemand in een vak typt: een komma mag, en "2.300" is bij een heel getal tweeduizend driehonderd.
export const leesVak = (value, step) => {
  const tekst = String(value ?? '').trim();
  return step === 1 && /^\d{1,3}(\.\d{3})+$/.test(tekst) ? tekst.replaceAll('.', '') : tekst.replace(',', '.');
};
export const vakTekst = value => String(value ?? '').replace('.', ',');
const inWoorden = value => Number(value).toLocaleString('nl-BE');
export function adherenceValue(data, field) {
  const value = data?.adherence?.[field.key];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= field.max ? value : '';
}
export function targetValue(data, field) {
  if (Object.hasOwn(data, field.key)) return data[field.key] ?? '';
  for (const alias of field.aliases) if (Object.hasOwn(data, alias)) return data[alias] ?? '';
  return '';
}
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0,10) === value;
export function parseTargetInput(input, previous = {}, { today, minDate } = {}) {
  if (!validDate(input.valid_from || '') || input.valid_from > today || (minDate && input.valid_from < minDate)) {
    throw new Error('Kies een geldige ingangsdatum: niet voor de vorige doelen, en niet later dan vandaag.');
  }
  const data = { ...previous };
  for (const field of targetFields) {
    const value = leesVak(input[field.key], field.step);
    const number = value === '' ? null : Number(value);
    if (number !== null && (!Number.isFinite(number) || number < 0 || number > field.max || (field.step === 1 && !Number.isInteger(number)))) {
      throw new Error(`${field.label}: kies een getal tussen 0 en ${inWoorden(field.max)}${field.step === 1 ? ' zonder decimalen' : ''}.`);
    }
    data[field.key] = number;
    // Synchronize known legacy aliases to prevent stale fallback targets after clearing a field.
    for (const alias of field.aliases) if (Object.hasOwn(previous, alias)) data[alias] = number;
  }
  const phase = String(input.fase || '').trim();
  if (phase && !phases.some(([key]) => key === phase) && phase !== previous.fase) throw new Error('Kies een fase uit de lijst.');
  data.fase = phase || null;
  data.doel = String(input.doel || '').trim();
  if (data.doel.length > 2000) throw new Error('Beschrijf het doel in maximaal 2000 tekens.');
  // Only the agreement editor changes this optional plan; older callers preserve it.
  if (adherenceFields.some(field => Object.hasOwn(input, `adherence_${field.key}`))) {
    const adherence = {};
    for (const field of adherenceFields) {
      const value = String(input[`adherence_${field.key}`] ?? '').trim();
      const number = value === '' ? null : Number(value);
      if (number !== null && (!Number.isInteger(number) || number < 0 || number > field.max)) {
        throw new Error(`${field.label}: kies een heel getal tussen 0 en ${field.max}, of laat het veld leeg.`);
      }
      adherence[field.key] = number;
    }
    if (Object.values(adherence).every(value => value === null)) delete data.adherence;
    else data.adherence = adherence;
  }
  // De doelen van de klant: alleen wanneer het formulier ze meestuurt; oudere oproepen behouden wat er stond.
  if (goalFields.some(field => Object.hasOwn(input, field.key))) {
    let doelen;
    try { doelen = controleerDoelen({ ...Object.fromEntries(goalFields.map(field => [field.key, field.text ? input[field.key] : leesVak(input[field.key], field.step)])), target_stappen: '' }); }
    catch (error) { if (!(error instanceof DoelFout)) throw error; throw new Error(`${goalFields.find(field => field.key === error.veld)?.label || 'Doel'}: ${error.message}`); }
    for (const field of goalFields) { if (doelen[field.key] !== null || Object.hasOwn(previous, field.key)) data[field.key] = doelen[field.key]; }
  }
  if (!data.doel && !data.fase && targetFields.every(field=>data[field.key]===null) && goalFields.every(field=>data[field.key]==null) && !adherenceFields.some(field=>adherenceValue(data,field)!=='')) throw new Error('Vul minstens één doel, fase of afspraak in.');
  return { valid_from: input.valid_from, data };
}
