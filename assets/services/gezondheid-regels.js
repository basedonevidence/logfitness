// Regels voor gegevens die een toestel aanlevert: stappen, slaap, gewicht, rusthartslag en HRV per dag.
//
// Waarvoor: de smartphone-app leest Apple Gezondheid (iPhone) of Health Connect (Android) en stuurt
// per dag door wat het toestel gemeten heeft (lib/server/log-handler.mjs, actie `gezondheid`). Die
// waarden komen in de check-in van die dag te staan, in dezelfde velden die de klant vandaag zelf
// invult. Elke lezer (beginscherm, progressie, coach, MDK'tje) ziet ze dus zonder aanpassing.
//
// De regel wie wint, staat hier en nergens anders:
//   - Een leeg veld wordt gevuld.
//   - Een veld dat het toestel zelf vulde en dat sindsdien niet met de hand is aangepast, wordt
//     ververst. Stappen lopen zo de hele dag mee.
//   - Een veld dat de klant (of de coach) met de hand invulde of aanpaste, blijft staan.
// Om dat te weten, bewaart de server bij de check-in wat het toestel laatst schreef (`_gezondheid`).
// Dat merkteken is van de server: een app kan het niet zelf zetten of wissen.
//
// Geen DOM: dit bestand moet in Node en in elke browser laden.
import { LogFout } from './log-regels.js';

export const GEZONDHEID_MERK = '_gezondheid';
export const GEZONDHEID_MAX_DAGEN = 31;

const fout = (bericht, veld) => { throw new LogFout(bericht, veld); };
const gewoonObject = waarde => waarde !== null && typeof waarde === 'object' && !Array.isArray(waarde);
const getal = n => String(n).replace('.', ',');

// Zelfde schrijfwijze als de slaapduur uit een schermafbeelding (mdktje-scherm.js): 452 -> '7u32'.
export const duurTekst = minuten => `${Math.floor(minuten / 60)}u${String(minuten % 60).padStart(2, '0')}`;

// Wat een app mag sturen (sleutel in het verzoek) en waar het in de check-in komt (`veld`).
// De grenzen zijn die van log-regels.js; de check-in bewaart zijn velden als tekst, zoals het formulier.
export const GEZONDHEID_VELDEN = Object.freeze({
  stappen: { veld: 'stappen', label: 'Stappen', min: 0, max: 200_000, geheel: true, tekst: String },
  slaap_min: { veld: 'slaap', label: 'Slaap in minuten', min: 0, max: 1440, geheel: true, tekst: duurTekst },
  gewicht: { veld: 'gewicht', label: 'Gewicht', min: 20, max: 400, tekst: n => String(Math.round(n * 10) / 10) },
  rhr: { veld: 'rhr', label: 'Rusthartslag', min: 20, max: 250, tekst: n => String(Math.round(n)) },
  hrv: { veld: 'hrv', label: 'HRV', min: 0, max: 400, tekst: n => String(Math.round(n)) },
});

const isDatum = waarde => typeof waarde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(waarde) && Number.isFinite(Date.parse(`${waarde}T00:00:00Z`)) && new Date(`${waarde}T00:00:00Z`).toISOString().slice(0, 10) === waarde;
function dagErna(datum) { const d = new Date(`${datum}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }

/**
 * Controleert wat een app instuurt en zet het om naar de vorm van de check-in.
 * Verzoek: { bron: 'apple-gezondheid', dagen: [{ log_date: '2026-12-10', stappen: 8123, slaap_min: 452, gewicht: 76.4 }] }
 * Geeft { bron, dagen: [{ log_date, waarden: { stappen: '8123', slaap: '7u32', gewicht: '76.4' } }] } of gooit een LogFout.
 * Streng: getallen als getal, geen onbekende sleutels. Een fout in de app moet opvallen, niet stil verdwijnen.
 */
export function controleerGezondheid(body, { vandaag = null } = {}) {
  if (!gewoonObject(body)) fout('Ongeldige gegevens van het toestel.');
  if (typeof body.bron !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(body.bron)) fout('Bron ontbreekt of is ongeldig.', 'bron');
  if (!Array.isArray(body.dagen) || !body.dagen.length) fout('Er zijn geen dagen meegestuurd.', 'dagen');
  if (body.dagen.length > GEZONDHEID_MAX_DAGEN) fout(`Stuur hoogstens ${GEZONDHEID_MAX_DAGEN} dagen per keer.`, 'dagen');
  const gezien = new Set();
  const dagen = body.dagen.map(dag => {
    if (!gewoonObject(dag)) fout('Ongeldige dag.', 'dagen');
    if (!isDatum(dag.log_date)) fout('Vul een geldige datum in.', 'log_date');
    if (gezien.has(dag.log_date)) fout(`De dag ${dag.log_date} staat er twee keer in.`, 'log_date');
    gezien.add(dag.log_date);
    // Eén dag speling: de server rekent in Brusselse tijd, een toestel op reis kan al een dag verder zijn.
    if (vandaag && dag.log_date > dagErna(vandaag)) fout('Een dag in de toekomst kan niet.', 'log_date');
    const waarden = {};
    for (const [sleutel, waarde] of Object.entries(dag)) {
      if (sleutel === 'log_date' || waarde === null || waarde === undefined) continue;
      const regel = GEZONDHEID_VELDEN[sleutel];
      if (!regel) fout(`Onbekend veld: ${sleutel.slice(0, 40)}.`, sleutel.slice(0, 40));
      if (typeof waarde !== 'number' || !Number.isFinite(waarde)) fout(`${regel.label}: gebruik een geldig getal.`, sleutel);
      if (waarde < regel.min || waarde > regel.max || (regel.geheel && !Number.isInteger(waarde))) fout(regel.geheel ? `${regel.label}: gebruik een geheel getal tussen ${getal(regel.min)} en ${getal(regel.max)}.` : `${regel.label}: gebruik een getal tussen ${getal(regel.min)} en ${getal(regel.max)}.`, sleutel);
      waarden[regel.veld] = regel.tekst(waarde);
    }
    if (!Object.keys(waarden).length) fout(`De dag ${dag.log_date} bevat geen waarden.`, 'dagen');
    return { log_date: dag.log_date, waarden };
  });
  return { bron: body.bron, dagen };
}

const leeg = waarde => waarde === undefined || waarde === null || String(waarde).trim() === '';
const merkVan = data => { const merk = data?.[GEZONDHEID_MERK]; return gewoonObject(merk) && gewoonObject(merk.velden) ? merk : null; };

/**
 * Voegt de waarden van het toestel in de check-in van één dag.
 * `bestaand` is wat er voor die dag al staat (of null), `waarden` komt uit controleerGezondheid.
 * Geeft { data, bewaard, overgeslagen, ongewijzigd }: `data` is de nieuwe check-in, of null als er niets
 * verandert. De drie lijsten bevatten veldnamen van de check-in (stappen, slaap, gewicht, rhr, hrv).
 */
export function voegGezondheidIn(bestaand, waarden, { bron, op, datum }) {
  const oud = gewoonObject(bestaand) ? bestaand : null;
  const merk = merkVan(oud), velden = { ...(merk?.velden || {}) };
  const data = { ...(oud || { type: 'daglog', datum }) };
  const bewaard = [], overgeslagen = [], ongewijzigd = [];
  for (const [veld, nieuw] of Object.entries(waarden)) {
    const huidig = leeg(data[veld]) ? '' : String(data[veld]).trim();
    const vanToestel = huidig !== '' && velden[veld] === huidig;
    if (huidig === nieuw) { ongewijzigd.push(veld); continue; }
    if (huidig !== '' && !vanToestel) { overgeslagen.push(veld); continue; }
    data[veld] = nieuw; velden[veld] = nieuw; bewaard.push(veld);
  }
  if (!bewaard.length) return { data: null, bewaard, overgeslagen, ongewijzigd };
  data[GEZONDHEID_MERK] = { bron, op, velden };
  return { data, bewaard, overgeslagen, ongewijzigd };
}

/**
 * Voor de gewone bewaarweg van de check-in: het merkteken is van de server. Wat een app meestuurt,
 * telt niet; wat er al stond, blijft staan. Zo overleeft het een formulier dat het veld niet kent.
 */
export function behoudGezondheidMerk(nieuw, bestaand) {
  const { [GEZONDHEID_MERK]: _weg, ...data } = nieuw;
  const merk = merkVan(bestaand);
  return merk ? { ...data, [GEZONDHEID_MERK]: merk } : data;
}
