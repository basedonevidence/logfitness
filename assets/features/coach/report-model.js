// Rekenlaag voor het persoonlijke voortgangsrapport. Zuiver: geen DOM, geen netwerk,
// geen Supabase. Alles hier is met node:test te dekken en wordt zowel door de
// werkruimte in de browser als door de PDF-generator op de server gebruikt, zodat
// wat de coach ziet en wat de klant krijgt uit dezelfde som komt.
//
// Twee regels lopen door dit hele bestand heen:
//   1. Een ontbrekende meting is geen nul. Ze laat een gat, en dat gat is zichtbaar.
//   2. Een vergelijking mag alleen als er genoeg metingen zijn, en de eis staat per
//      meetwaarde vast. Anders krijgt de coach een reden te zien, geen getal.

import { CLIENT_PROGRESS_METRICS } from './client-progress-model.js';

export const validCalendarDate = value =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

const dag = (datum, verschuiving) => {
  const d = new Date(`${datum}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + verschuiving);
  return d.toISOString().slice(0, 10);
};
const dagenTussen = (van, tot) =>
  Math.round((Date.parse(`${tot}T12:00:00Z`) - Date.parse(`${van}T12:00:00Z`)) / 86400000) + 1;
const afronden = (waarde, decimalen = 1) => {
  const factor = 10 ** decimalen;
  return Math.round(waarde * factor) / factor;
};

/** De standaardperiode: de laatste `dagen` volledig afgeronde dagen, dus tot en met gisteren.
 *  `vandaag` is de kalenderdag in Europe/Brussels, zoals `today()` in core.js die geeft.
 *  Beide grenzen zijn inbegrepen; dat staat ook zo in de werkruimte. */
/** De dag van vandaag in Europe/Brussels. De server rekent nooit met een datum uit het
 *  verzoek: die is niet te vertrouwen en zou een rapport over een andere periode opleveren. */
export const vandaagBrussel = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());

/** Het klantdoel en de geplande trainingsfrequentie uit de afspraken, met het actieve
 *  programma als terugval. Staat het nergens, dan blijft het leeg en verzint het rapport
 *  er niets bij. Browser en server leiden dit af met dezelfde functie. */
export function planEnDoel({ targets = [], programmas = [] } = {}) {
  const rijen = Array.isArray(targets) ? targets : targets ? [targets] : [];
  // De geldende afspraak is die met de laatste ingangsdatum, niet zomaar de laatste rij.
  const laatste = [...rijen].sort((a, b) => String(a?.valid_from || '').localeCompare(String(b?.valid_from || ''))).at(-1);
  const uitAfspraak = laatste?.data?.adherence?.workouts_per_week;
  let gepland = Number.isInteger(uitAfspraak) && uitAfspraak > 0 ? uitAfspraak : null;
  if (gepland === null) {
    const lijst = Array.isArray(programmas) ? programmas : [];
    const actief = lijst.find(p => p?.data?.status === 'actief') || lijst[0];
    const uitProgramma = actief?.data?.workouts_per_week;
    if (Number.isInteger(uitProgramma) && uitProgramma > 0) gepland = uitProgramma;
  }
  return { gepland, doel: laatste?.data?.fase || laatste?.data?.phase || null, doelTekst: String(laatste?.data?.doel || '').trim() };
}

export function reportPeriod(vandaag, dagen = 28) {
  if (!validCalendarDate(vandaag)) throw new Error('Kies een geldige dag om vanaf te rekenen.');
  if (!Number.isInteger(dagen) || dagen < 1 || dagen > 366) throw new Error('Kies een periode tussen 1 en 366 dagen.');
  const tot = dag(vandaag, -1);
  return { van: dag(tot, -(dagen - 1)), tot, dagen };
}

/** Controleert een door de coach gekozen periode. Geeft een reden terug in plaats van te gooien,
 *  zodat de werkruimte hem kan tonen zonder de pagina te breken. */
export function controleerPeriode({ van, tot, vandaag, maxDagen = 366 }) {
  if (!validCalendarDate(van) || !validCalendarDate(tot)) return { geldig: false, reden: 'Vul een begin- en einddatum in.' };
  if (van > tot) return { geldig: false, reden: 'De begindatum ligt na de einddatum.' };
  if (validCalendarDate(vandaag) && tot >= vandaag) return { geldig: false, reden: 'Kies een einddatum die al helemaal voorbij is; vandaag telt nog niet mee.' };
  const dagen = dagenTussen(van, tot);
  if (dagen > maxDagen) return { geldig: false, reden: `Kies een periode van hoogstens ${maxDagen} dagen.` };
  return { geldig: true, van, tot, dagen };
}

const maandagVan = datum => {
  const d = new Date(`${datum}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

/** De weken die de periode raakt, met per week de echte grenzen binnen de periode.
 *  Een week die maar deels in de periode valt, wordt als gedeeltelijk gemarkeerd; dat
 *  label reist mee tot in de PDF, want een half gemeten week is geen volle week. */
export function weekBuckets(van, tot) {
  if (!validCalendarDate(van) || !validCalendarDate(tot) || van > tot) throw new Error('Kies een geldige periode.');
  const weken = [];
  for (let start = maandagVan(van); start <= tot; start = dag(start, 7)) {
    const weekEind = dag(start, 6);
    const begrensdVan = start < van ? van : start;
    const begrensdTot = weekEind > tot ? tot : weekEind;
    weken.push({
      maandag: start,
      van: begrensdVan,
      tot: begrensdTot,
      dagen: dagenTussen(begrensdVan, begrensdTot),
      gedeeltelijk: begrensdVan !== start || begrensdTot !== weekEind,
      label: `W${weken.length + 1}`,
    });
  }
  return weken;
}

const bruikbaar = punt => punt && typeof punt.value === 'number' && Number.isFinite(punt.value);

/** Weekgemiddelden over de punten binnen de periode. Weken zonder meting krijgen `waarde: null`
 *  en worden niet overbrugd: een lijn die door een leeg gat loopt zou metingen suggereren die
 *  er niet zijn. Het aantal metingen reist mee, want "82,4 kg uit één weging" is iets anders
 *  dan "82,4 kg uit zes wegingen". */
export function weeklyAverage(punten = [], weken = [], { decimalen = 1 } = {}) {
  return weken.map(week => {
    const binnen = punten.filter(punt => bruikbaar(punt) && punt.date >= week.van && punt.date <= week.tot);
    const waarde = binnen.length ? afronden(binnen.reduce((som, punt) => som + punt.value, 0) / binnen.length, decimalen) : null;
    return { ...week, waarde, metingen: binnen.length, gedeeltelijk: week.gedeeltelijk || binnen.length === 0 };
  });
}

/** Het aantal gelogde sessies per week. Telt rijen, geen gemiddelde; een week zonder sessies
 *  is hier wél een echte nul, want "niet getraind" is een waarneming en geen ontbrekende meting. */
export function weeklyCount(datums = [], weken = []) {
  return weken.map(week => ({
    ...week,
    aantal: datums.filter(datum => datum >= week.van && datum <= week.tot).length,
  }));
}

// Per meetwaarde: hoeveel metingen minstens nodig zijn voor een eerlijke vergelijking, en of
// een procentuele verandering betekenis heeft. Bij een score op tien zegt "+12 procent" niets,
// dus die tonen we alleen absoluut.
export const VERGELIJKREGELS = {
  weight: { minPunten: 4, minWeken: 2, procent: false, richtingUitDoel: true },
  fatPct: { minPunten: 3, minWeken: 2, procent: false, richtingUitDoel: true },
  muscleKg: { minPunten: 3, minWeken: 2, procent: false, richtingUitDoel: false },
  leanKg: { minPunten: 3, minWeken: 2, procent: false, richtingUitDoel: false },
  strength: { minPunten: 3, minWeken: 2, procent: true, richtingUitDoel: false },
  e1rm: { minPunten: 3, minWeken: 2, procent: true, richtingUitDoel: false },
  exerciseVolume: { minPunten: 3, minWeken: 2, procent: true, richtingUitDoel: false },
  sessionVolume: { minPunten: 3, minWeken: 2, procent: true, richtingUitDoel: false },
  sleep: { minPunten: 5, minWeken: 2, procent: false, richtingUitDoel: false },
  steps: { minPunten: 5, minWeken: 2, procent: true, richtingUitDoel: false },
  energy: { minPunten: 5, minWeken: 2, procent: false, richtingUitDoel: false },
  mood: { minPunten: 5, minWeken: 2, procent: false, richtingUitDoel: false },
  stress: { minPunten: 5, minWeken: 2, procent: false, richtingUitDoel: false },
  kcal: { minPunten: 7, minWeken: 2, procent: false, richtingUitDoel: false },
  protein: { minPunten: 7, minWeken: 2, procent: false, richtingUitDoel: false },
  carbs: { minPunten: 7, minWeken: 2, procent: false, richtingUitDoel: false },
  fat: { minPunten: 7, minWeken: 2, procent: false, richtingUitDoel: false },
  sessies: { minPunten: 2, minWeken: 2, procent: false, richtingUitDoel: false },
};

const standaardRegel = { minPunten: 3, minWeken: 2, procent: false, richtingUitDoel: false };

/** Vergelijkt begin en einde van een reeks. Dit is de vergelijking voor losse trainingen; bij
 *  weekgemiddelden vervangt `beschikbareGrafieken` begin en einde door de eerste en de laatste
 *  gemeten week. Gebruikt bewust het eerste en het laatste punt en
 *  niet de laagste en hoogste waarde: dat laatste zou elke reeks groter laten lijken dan ze is.
 *  Geeft `betrouwbaar: false` met een reden zodra de reeks te dun is. */
export function vergelijk(punten = [], metric = null, { weken = null } = {}) {
  const regel = VERGELIJKREGELS[metric] || standaardRegel;
  const bruikbare = punten.filter(bruikbaar);
  const geraakteWeken = weken ? weken.filter(week => bruikbare.some(p => p.date >= week.van && p.date <= week.tot)).length : null;
  if (bruikbare.length < regel.minPunten) {
    return { betrouwbaar: false, reden: `Te weinig metingen om te vergelijken: ${bruikbare.length} van de ${regel.minPunten} die hiervoor nodig zijn.`, metingen: bruikbare.length };
  }
  if (geraakteWeken !== null && geraakteWeken < regel.minWeken) {
    return { betrouwbaar: false, reden: `Alle metingen vallen in ${geraakteWeken} week; een vergelijking vraagt er minstens ${regel.minWeken}.`, metingen: bruikbare.length };
  }
  const start = bruikbare[0], eind = bruikbare.at(-1);
  const verschil = afronden(eind.value - start.value, 1);
  const procent = regel.procent && start.value !== 0 ? afronden(((eind.value - start.value) / Math.abs(start.value)) * 100, 1) : null;
  return {
    betrouwbaar: true,
    metingen: bruikbare.length,
    start: { datum: start.date, waarde: start.value },
    eind: { datum: eind.date, waarde: eind.value },
    verschil,
    procent,
    richting: verschil > 0 ? 'omhoog' : verschil < 0 ? 'omlaag' : 'gelijk',
  };
}

/** Of een verandering voor déze klant goed nieuws is. Zonder vastgelegd doel spreken we ons
 *  niet uit: gewichtsverlies is niet voor iedereen winst, en het rapport mag dat niet aannemen. */
export function duiding(metric, vergelijking, doel = null) {
  if (!vergelijking?.betrouwbaar) return { oordeel: 'onbekend', tekst: null };
  const regel = VERGELIJKREGELS[metric] || standaardRegel;
  if (vergelijking.verschil === 0) return { oordeel: 'gelijk', tekst: 'Onveranderd in deze periode.' };
  if (!regel.richtingUitDoel) return { oordeel: 'neutraal', tekst: null };
  const fase = typeof doel === 'string' ? doel.toLowerCase() : null;
  const omlaagGewenst = ['cut', 'afvallen', 'vetverlies'].includes(fase);
  const omhoogGewenst = ['surplus', 'bulk', 'aankomen', 'opbouw'].includes(fase);
  if (!omlaagGewenst && !omhoogGewenst) return { oordeel: 'neutraal', tekst: null };
  const richtingKlopt = (omlaagGewenst && vergelijking.verschil < 0) || (omhoogGewenst && vergelijking.verschil > 0);
  return { oordeel: richtingKlopt ? 'volgens plan' : 'tegen de richting in', tekst: null };
}

const metaVan = key => CLIENT_PROGRESS_METRICS.find(metric => metric.key === key) || null;

/** Meer gewicht bij minder herhalingen is niet automatisch een krachttoename. Draagt de
 *  top-set aan het begin meer herhalingen dan die aan het einde, dan wordt de vergelijking
 *  niet als betrouwbaar gebracht; de reden noemt de herhalingen. Ontbreekt het aantal, dan
 *  kan er niets over gezegd worden en blijft de vergelijking zoals ze is. */
export function herhalingenBewaakt(metric, punten = [], vergelijking) {
  if (metric !== 'strength' || !vergelijking?.betrouwbaar) return vergelijking;
  const bruikbare = punten.filter(bruikbaar);
  const start = bruikbare[0], eind = bruikbare.at(-1);
  if (!Number.isInteger(start?.reps) || !Number.isInteger(eind?.reps)) return vergelijking;
  if (vergelijking.verschil > 0 && eind.reps < start.reps) {
    return {
      betrouwbaar: false,
      metingen: vergelijking.metingen,
      reden: `Meer gewicht bij minder herhalingen (${start.reps} naar ${eind.reps}): dat is niet automatisch een krachttoename. Vergelijk de geschatte 1RM of een uitvoering met gelijke herhalingen.`,
    };
  }
  return { ...vergelijking, herhalingen: { start: start.reps, eind: eind.reps } };
}

// De grafieken die het rapport kan tonen, in de volgorde waarin ze standaard worden voorgesteld.
// Bewust géén omtrekmetingen, gewoontes of geplande sessies per dag: die gegevens bestaan niet
// in deze app, en een rapport dat ze toont zou ze moeten verzinnen.
export const RAPPORT_GRAFIEKEN = [
  { key: 'strength', soort: 'lijn', titel: 'Je wordt sterker.', kop: 'KRACHT', vorm: 'oefening', bron: 'workouts' },
  { key: 'e1rm', soort: 'lijn', titel: 'Je geschatte maximum.', kop: 'KRACHT (SCHATTING)', vorm: 'oefening', bron: 'workouts' },
  { key: 'weight', soort: 'lijn', titel: 'Een duidelijke trend.', kop: 'LICHAAM', vorm: 'weekgemiddelde', bron: 'metingen' },
  { key: 'sessies', soort: 'kolom', titel: 'Je blijft opdagen.', kop: 'REGELMAAT', vorm: 'telling', bron: 'workouts' },
  { key: 'energy', soort: 'lijn', titel: 'Hoe je je voelde.', kop: 'ENERGIE', vorm: 'weekgemiddelde', bron: 'daglogs' },
  { key: 'sleep', soort: 'lijn', titel: 'Je nachten.', kop: 'SLAAP', vorm: 'weekgemiddelde', bron: 'daglogs' },
  { key: 'steps', soort: 'kolom', titel: 'In beweging.', kop: 'STAPPEN', vorm: 'weekgemiddelde', bron: 'daglogs' },
  { key: 'fatPct', soort: 'lijn', titel: 'Je samenstelling.', kop: 'LICHAAM', vorm: 'weekgemiddelde', bron: 'metingen' },
  { key: 'muscleKg', soort: 'lijn', titel: 'Spiermassa.', kop: 'LICHAAM', vorm: 'weekgemiddelde', bron: 'metingen' },
  { key: 'sessionVolume', soort: 'lijn', titel: 'Je totale werk.', kop: 'VOLUME', vorm: 'reeks', bron: 'workouts' },
  { key: 'protein', soort: 'lijn', titel: 'Je eiwit.', kop: 'VOEDING', vorm: 'weekgemiddelde', bron: 'voeding' },
  { key: 'kcal', soort: 'lijn', titel: 'Je calorieën.', kop: 'VOEDING', vorm: 'weekgemiddelde', bron: 'voeding' },
];

/** De oefeningen die de klant in deze periode echt deed, de meest gelogde eerst. */
export function oefeningenInPeriode(voortgang, periode) {
  const binnen = punt => punt.date >= periode.van && punt.date <= periode.tot;
  return (voortgang.exercises || []).map(oefening => {
    const groep = voortgang.strength?.[oefening.id] || {};
    const metKg = (groep.topSet || []).filter(punt => binnen(punt) && punt.value > 0).length;
    const herh = (groep.herh || []).filter(binnen).length;
    return { ...oefening, sessies: Math.max(metKg, herh), metKg };
  }).filter(oefening => oefening.sessies > 0).sort((a, b) => b.sessies - a.sessies || a.name.localeCompare(b.name));
}

/** Bouwt per mogelijke grafiek de reeks binnen de periode, met de vergelijking en de reden
 *  waarom hij eventueel niet bruikbaar is. Toont nooit een grafiek zonder onderliggende punten. */
export function beschikbareGrafieken(voortgang, periode, { oefeningId = null, doel = null, gepland = null } = {}) {
  const weken = weekBuckets(periode.van, periode.tot);
  const binnen = punten => (punten || []).filter(punt => punt.date >= periode.van && punt.date <= periode.tot);
  const lijst = [];
  const inPeriode = oefeningenInPeriode(voortgang, periode);

  for (const grafiek of RAPPORT_GRAFIEKEN) {
    const meta = metaVan(grafiek.key);
    let punten = [], eenheid = meta?.unit || '', label = meta?.label || grafiek.kop, detail = null, oefening = null;

    if (grafiek.key === 'strength' || grafiek.key === 'e1rm') {
      oefening = inPeriode.find(item => item.id === oefeningId) || inPeriode[0] || null;
      const groep = oefening ? voortgang.strength?.[oefening.id] : null;
      eenheid = 'kg';
      if (grafiek.key === 'strength') {
        const metKg = binnen(groep?.topSet).filter(p => p.value > 0);
        label = oefening ? oefening.name : 'Kracht';
        if (metKg.length || !oefening) {
          punten = metKg;
          const herhalingen = [...new Set(punten.map(p => p.reps).filter(r => Number.isInteger(r)))];
          detail = oefening ? `${oefening.name.toUpperCase()} / TOP-SET / KG${herhalingen.length === 1 ? ` / ${herhalingen[0]} HERH.` : ''}` : null;
        } else {
          // Een oefening zonder gewicht (lichaamsgewicht): de meeste herhalingen in één set.
          punten = binnen(groep?.herh);
          eenheid = 'herhalingen';
          detail = `${oefening.name.toUpperCase()} / MEESTE HERHALINGEN IN ÉÉN SET`;
        }
      } else {
        punten = binnen(groep?.e1rm);
        label = oefening ? `${oefening.name} (geschatte 1RM)` : 'Geschatte 1RM';
        detail = oefening ? `${oefening.name.toUpperCase()} / GESCHATTE 1RM / SCHATTING` : null;
      }
    } else if (grafiek.key === 'sessies') {
      const datums = binnen((voortgang.series?.sessionVolume || [])).map(punt => punt.date);
      const perWeek = weeklyCount(datums, weken);
      punten = perWeek.map(week => ({ date: week.van, value: week.aantal, week: week.label, gedeeltelijk: week.gedeeltelijk }));
      eenheid = 'sessies';
      label = 'Afgewerkte trainingen';
      detail = Number.isInteger(gepland) && gepland > 0 ? `Je plan: ${gepland} ${gepland === 1 ? 'training' : 'trainingen'} per week` : 'Geen geplande frequentie vastgelegd';
    } else {
      punten = binnen(voortgang.series?.[grafiek.key]);
    }

    let vergelijking = herhalingenBewaakt(grafiek.key, punten, vergelijk(punten, grafiek.key, { weken }));
    // Stappen, calorieën en eiwit zijn hele getallen; een gemiddelde met een tiende erachter
    // suggereert een precisie die er niet is.
    const perWeek = grafiek.vorm === 'weekgemiddelde' ? weeklyAverage(punten, weken, { decimalen: ['steps', 'kcal', 'protein'].includes(grafiek.key) ? 0 : 1 }) : null;
    const gedeeltelijkeWeken = perWeek ? perWeek.filter(week => week.gedeeltelijk).length : 0;
    // Dagcijfers schommelen: een vergelijking van de eerste met de laatste dag hangt af van
    // twee losse logdagen. Bij weekgemiddelden staat de eerste gemeten week tegenover de laatste.
    if (perWeek && vergelijking.betrouwbaar) {
      // Een week met één gelogde dag is opnieuw één dag. Bij wat de klant elke dag logt, tellen
      // daarom eerst de weken met minstens drie dagen; zijn er daar geen twee van, dan alle gemeten weken.
      const gemeten = perWeek.filter(week => week.metingen > 0);
      const dagelijks = ['daglogs', 'voeding'].includes(grafiek.bron) ? gemeten.filter(week => week.metingen >= 3) : gemeten;
      const kandidaten = dagelijks.length >= 2 ? dagelijks : gemeten;
      const start = kandidaten[0], eind = kandidaten.at(-1);
      const verschil = afronden(eind.waarde - start.waarde, 1);
      const regel = VERGELIJKREGELS[grafiek.key] || standaardRegel;
      vergelijking = {
        ...vergelijking, perWeek: true,
        start: { datum: start.van, waarde: start.waarde, week: start.label },
        eind: { datum: eind.van, waarde: eind.waarde, week: eind.label },
        verschil,
        procent: regel.procent && start.waarde !== 0 ? afronden(((eind.waarde - start.waarde) / Math.abs(start.waarde)) * 100, 1) : null,
        richting: verschil > 0 ? 'omhoog' : verschil < 0 ? 'omlaag' : 'gelijk',
      };
    }

    lijst.push({
      ...grafiek,
      label,
      eenheid,
      detail,
      oefening,
      oefeningen: ['strength', 'e1rm'].includes(grafiek.key) ? inPeriode : null,
      punten,
      perWeek,
      gedeeltelijkeWeken,
      vergelijking,
      duiding: duiding(grafiek.key, vergelijking, doel),
      gepland: grafiek.key === 'sessies' && Number.isInteger(gepland) && gepland > 0 ? gepland : null,
      beschikbaar: punten.filter(bruikbaar).length > 0,
      reden: punten.filter(bruikbaar).length ? null : `Geen ${grafiek.bron} met deze meetwaarde in de gekozen periode.`,
      sterkte: vergelijking.betrouwbaar ? Math.abs(vergelijking.procent ?? vergelijking.verschil) : -1,
    });
  }
  return lijst;
}

export const TEMPLATES = [
  { key: 'highlights', naam: 'Highlights', grafieken: 3, paginas: '1' },
  { key: 'verdieping', naam: 'Verdieping', grafieken: 5, paginas: '2' },
  { key: 'compleet', naam: 'Compleet', grafieken: 7, paginas: '2 tot 3' },
];

export const templateVan = key => TEMPLATES.find(t => t.key === key) || null;

/** De eerste voorstelling: de sterkste bruikbare grafieken, maar met de drie uit het
 *  goedgekeurde ontwerp vooraan zolang die beschikbaar zijn. Zo herkent de coach zijn rapport. */
export function kiesHoogtepunten(beschikbaar, aantal) {
  const bruikbaar = beschikbaar.filter(item => item.beschikbaar);
  const voorkeur = ['strength', 'weight', 'sessies'];
  const eerst = voorkeur.map(key => bruikbaar.find(item => item.key === key)).filter(Boolean);
  const rest = bruikbaar.filter(item => !voorkeur.includes(item.key)).sort((a, b) => b.sterkte - a.sterkte);
  return [...eerst, ...rest].slice(0, aantal).map(item => item.key);
}

/** Bij het wisselen van template blijft de keuze staan. Wordt het rapport kleiner, dan blijft
 *  de hele keuze staan en zegt deze functie hoeveel er te veel zijn (`teveel`) en welke
 *  grafieken op dat moment buiten het sjabloon vallen (`vervalt`). De coach kiest zelf wat
 *  hij uitvinkt; er wordt nooit stilzwijgend iets geschrapt. */
export function pasSelectieAan(selectie = [], beschikbaar = [], aantal) {
  const geldig = selectie.filter(key => beschikbaar.some(item => item.key === key && item.beschikbaar));
  if (geldig.length === aantal) return { selectie: geldig, vervalt: [], aanvulling: [], teveel: 0 };
  if (geldig.length > aantal) return { selectie: geldig, vervalt: geldig.slice(aantal), aanvulling: [], teveel: geldig.length - aantal };
  const aanvulling = kiesHoogtepunten(beschikbaar, beschikbaar.length)
    .filter(key => !geldig.includes(key))
    .slice(0, aantal - geldig.length);
  return { selectie: [...geldig, ...aanvulling], vervalt: [], aanvulling, teveel: 0 };
}

/** De drie kerncijfers voor de gouden balk. Alleen betrouwbare vergelijkingen komen erin;
 *  is er te weinig, dan blijft de balk korter in plaats van dat er een vakje wordt opgevuld. */
export function kernResultaten(grafieken, gekozen = []) {
  const opVolgorde = gekozen.map(key => grafieken.find(item => item.key === key)).filter(Boolean);
  const cijfers = [];
  for (const item of opVolgorde) {
    if (!item.vergelijking.betrouwbaar) continue;
    if (item.key === 'sessies') {
      const totaal = item.punten.reduce((som, punt) => som + (punt.value || 0), 0);
      cijfers.push({ key: item.key, getal: String(totaal), bijschrift: 'TRAININGEN AFGEWERKT' });
      continue;
    }
    const { verschil, procent } = item.vergelijking;
    const teken = verschil > 0 ? '+' : '';
    // De absolute verandering is het hoofdgetal. Tien kilo zwaarder tillen is een feit; twaalf
    // procent is een verhouding, en die hoort erbij te staan, niet in de plaats ervan.
    // "Herhalingen" is te lang voor het grote getal; het woord gaat dan naar het bijschrift.
    const zonderGewicht = item.eenheid === 'herhalingen';
    const getal = `${teken}${String(verschil).replace('.', ',')} ${zonderGewicht ? '' : item.eenheid}`.trim();
    const naam = zonderGewicht ? `HERHALINGEN ${(item.label || '').toUpperCase()}` : item.key === 'strength' ? `STERKER IN ${(item.label || '').toUpperCase()}` : item.key === 'e1rm' ? `GESCHATTE 1RM ${(item.oefening?.name || item.label || '').toUpperCase().replace(' (GESCHATTE 1RM)', '')}` : `${(item.label || '').toUpperCase()}`;
    // Het getal is een verschil. Bij weekgemiddelden staat dat erbij, zodat niemand het leest
    // als een totaal of als het verschil tussen twee losse dagen.
    const metWeek = item.vergelijking.perWeek ? `${naam} · WEEKGEMIDDELDE` : naam;
    const bijschrift = procent !== null ? `${teken}${String(procent).replace('.', ',')}% · ${metWeek}` : metWeek;
    cijfers.push({ key: item.key, getal, bijschrift });
    if (cijfers.length === 3) break;
  }
  return cijfers.slice(0, 3);
}

/** Alles wat de PDF nodig heeft, in één vorm. De server bouwt dit en bewaart het bij de
 *  goedgekeurde versie, zodat een latere log de al verstuurde bijlage niet kan veranderen. */
export function bouwRapport({ klant, periode, template, grafieken, selectie, teksten = {}, coach = {} }) {
  const sjabloon = templateVan(template);
  if (!sjabloon) throw new Error('Kies een bekend sjabloon.');
  const gekozen = selectie.map(key => grafieken.find(item => item.key === key)).filter(Boolean);
  if (!gekozen.length) throw new Error('Kies minstens één grafiek voor dit rapport.');
  // Zonder naam in het profiel "Je coach", nooit de naam van een andere coach.
  const coachNaam = String(coach.naam || '').trim() || 'Je coach';
  return {
    klant: { naam: klant?.naam || '', email: klant?.email || '' },
    periode,
    template: sjabloon.key,
    kern: kernResultaten(grafieken, selectie),
    grafieken: gekozen.map((item, i) => ({
      volgnummer: String(i + 1).padStart(2, '0'),
      key: item.key,
      soort: item.soort,
      kop: item.kop,
      titel: item.titel,
      label: item.label,
      eenheid: item.eenheid,
      detail: item.detail,
      punten: (item.vorm === 'weekgemiddelde' ? item.perWeek : item.punten) || [],
      vorm: item.vorm,
      // De vastgelegde frequentie hoort bij de kolomgrafiek als stippellijn. Zonder dit veld
      // verdween ze uit elk rapport dat via bouwRapport ging.
      gepland: Number.isInteger(item.gepland) && item.gepland > 0 ? item.gepland : null,
      vergelijking: item.vergelijking,
      gedeeltelijkeWeken: item.gedeeltelijkeWeken,
      toelichting: teksten.perGrafiek?.[item.key] || null,
    })),
    boodschap: teksten.boodschap || '',
    focus: teksten.focus || '',
    coach: { naam: coachNaam, initiaal: coachNaam.charAt(0).toUpperCase() },
  };
}

/** De naam van het PDF-bestand uit de kop `Content-Disposition` van de server. De server bepaalt die naam, want enkel die
 *  weet of de zaak van de coach er MDK in wil. */
export function bestandsnaamUitKop(kop) {
  return /filename="([^"]+)"/.exec(String(kop || ''))?.[1] || 'voortgangsrapport.pdf';
}
