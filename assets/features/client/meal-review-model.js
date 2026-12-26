// Gedeelde rekenkern van het bevestigingsscherm: zowel de fotoherkenning als de
// tekstinvoer tonen dezelfde ingrediëntenlijst en passen porties op dezelfde manier aan.
// Zuivere functies, zonder DOM, zodat het herberekenen apart te testen is.
// Taalkeuze (fase 2): wat op het scherm komt, gaat door t(); in het Nederlands geeft die exact dezelfde tekst terug.
// De namen hieronder (NUTRIENT_LABELS, MEAL_LABELS) blijven Nederlands: het scherm vertaalt ze bij het tekenen,
// en de sleutels (ontbijt, lunch, ...) zijn wat bewaard wordt.
import {t, meervoud} from '../../ui/taal.js';
export const NUTRIENTS = ['kcal', 'eiwit', 'vet', 'kh', 'vezels'];
export const NUTRIENT_LABELS = { kcal: 'Kcal', eiwit: 'Eiwit', vet: 'Vet', kh: 'Koolhydraten', vezels: 'Vezels' };
export const MEAL_LABELS = { ontbijt: 'Ontbijt', lunch: 'Lunch', diner: 'Diner', snack: 'Snacks' };

// Een grotere portie betekent evenredig meer voedingswaarde. Alleen grammen schalen mee;
// past de klant een voedingswaarde zelf aan, dan blijft dat zijn getal. Bij een onbruikbaar
// aantal gram laten we de waarden staan in plaats van ze op NaN te zetten.
export function schaalItem(item, key, value) {
  if (!item || typeof item !== 'object') throw Error('Er is geen ingrediënt om aan te passen.');
  const volgend = { ...item };
  if (key === 'grams' && Number.isFinite(value) && value > 0 && Number.isFinite(item.grams) && item.grams > 0) {
    const factor = value / item.grams;
    for (const veld of NUTRIENTS) {
      if (Number.isFinite(item[veld])) volgend[veld] = Math.round(item[veld] * factor * 10) / 10;
    }
  }
  volgend[key] = value;
  return volgend;
}

// Een ingrediënt in de lijst bijwerken terwijl de klant typt of schuift (16/12/2026). Elke toets is een wijziging: wie
// "150" typt, gaat langs 1 en 15 gram. Rekent elke stap verder op de afgeronde vorige, dan worden kleine waarden 0 en
// blijven ze 0. Daarom vertrekt een ander gewicht altijd van de waarden van voor het schuiven (de basis). Verbetert de
// klant zelf een voedingswaarde, dan is wat er dan staat de nieuwe basis. De basis staat naast het ingrediënt en niet
// erin: ze wordt niet bewaard.
const BASIS = new WeakMap();
export function werkIngredientBij(item, key, value) {
  if (key === 'grams') {
    if (!BASIS.has(item)) BASIS.set(item, { ...item });
    const { grams, ...waarden } = schaalItem(BASIS.get(item), 'grams', value);
    for (const veld of NUTRIENTS) if (veld in waarden) item[veld] = waarden[veld];
    item.grams = grams;
    return item;
  }
  if (NUTRIENTS.includes(key)) BASIS.delete(item);
  return Object.assign(item, schaalItem(item, key, value));
}

// --- Een ingrediënt erbij (30/11/2026, vraag van Maxime) ----------------------------------------------------------
// De herkenning klopt niet altijd. Naast weghalen kan de klant daarom een ingrediënt toevoegen aan de lijst die hij
// nakijkt: hij kiest het in het gewone zoekvenster van de voedingspagina (een voedingsmiddel, een merkproduct of een
// recept, met zijn portie) en het komt in dezelfde lijst. De hele maaltijd wordt zo één registratie.
//
// Zolang het in de lijst staat, draagt zo'n ingrediënt `toegevoegd: true`. Dat merkteken wordt niet bewaard: in de
// registratie houdt het ingrediënt zijn eigen herkomst (de voedingsdatabank, Open Food Facts, het kookboek), terwijl
// een herkend ingrediënt een schatting van de AI blijft.

// Zoveel ingrediënten telt een maaltijd hoogstens: dezelfde grens als normalizeMeal (assets/services/meal-model.js)
// en private.normalize_meal in de databank. Met meer weigert de databank de maaltijd bij "Bewaar in Mijn maaltijden".
export const MAX_INGREDIENTEN = 30;
export const kanIngredientErbij = items => Array.isArray(items) && items.length < MAX_INGREDIENTEN;

// Waar een toegevoegd ingrediënt vandaan kan komen en hoe zeker zijn cijfers zijn, zoals de voedingspagina ze bewaart.
// Een schatting van de AI (openai) hoort daar niet bij: wat de klant zelf koos, is geen schatting.
const HERKOMST = ['mdk', 'off', 'kookboek', 'saved', 'manual'];
const ZEKERHEID = ['high', 'medium', 'low', 'user'];
// De naam en de getallen van een toegevoegd ingrediënt, nagekeken. Een recept uit het kookboek heeft geen gewicht
// (het telt als één portie): dan ontbreekt grams, en toont de lijst geen portieschuif.
function leesToegevoegd(item) {
  const naam = String(item?.name || '').trim();
  if (!naam || naam.length > 200) throw Error(t('Geef elk product een naam van maximaal 200 tekens.'));
  const uit = { name: naam, source: HERKOMST.includes(item.source) ? item.source : 'manual', confidence: ZEKERHEID.includes(item.confidence) ? item.confidence : 'user', edited: item.edited === true };
  for (const veld of ['grams', ...NUTRIENTS]) {
    if (veld === 'grams' && item.grams == null) continue;
    const waarde = item[veld];
    if (typeof waarde !== 'number' || !Number.isFinite(waarde) || waarde < 0 || waarde > 50000 || (veld === 'grams' && waarde === 0)) throw Error(t('Controleer de porties en voedingswaarden voor je toevoegt.'));
    uit[veld] = waarde;
  }
  if (typeof item.sourceId === 'string' && item.sourceId && item.sourceId.length <= 200) uit.sourceId = item.sourceId;
  return uit;
}
// Een keuze uit Zoeken, klaar voor de lijst.
export function toegevoegdIngredient(keuze) {
  return { ...leesToegevoegd(keuze), toegevoegd: true };
}
// De lijst met het gekozen ingrediënt erachter. De lijst die binnenkomt, blijft onaangeroerd.
export function voegIngredientToe(items, keuze) {
  if (!kanIngredientErbij(items)) throw Error(t('Een maaltijd telt hoogstens {n} ingrediënten.', { n: MAX_INGREDIENTEN }));
  return [...items, toegevoegdIngredient(keuze)];
}
// Wat van de lijst na een foto bewaard wordt. Een herkend ingrediënt is een schatting van de AI die de klant
// bevestigde (zoals voorheen); een toegevoegd ingrediënt houdt zijn eigen herkomst, zonder het merkteken van de lijst.
export function fotoItems(items, confidence) {
  return items.map(item => (item?.toegevoegd === true ? leesToegevoegd(item) : { ...item, source: 'openai', confidence, edited: true }));
}

// Hoeveel van de getoonde waarden een schatting zijn. De AI schat porties; zodra de klant
// een gram zelf aanpast is dat geen schatting meer, en dat willen we eerlijk kunnen tonen.
// Een ingrediënt dat de klant zelf toevoegde, koos hij met zijn portie: dat is geen schatting.
export function schattingText(meal) {
  const aantal = (meal?.items || []).filter(item => item?.edited !== true && item?.toegevoegd !== true).length;
  if (!aantal) return t('Je hebt alle porties zelf gecontroleerd.');
  return meervoud(aantal, 'Eén portie is een schatting. Controleer ze en pas aan waar nodig.', '{n} porties zijn schattingen. Controleer ze en pas aan waar nodig.');
}

export const MEAL_TYPES = Object.keys(MEAL_LABELS);
// Welke maaltijd hoort bij dit uur; hetzelfde vertrekpunt als de fotostroom.
export function standaardMaaltijd(nu = new Date()) {
  const uur = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Brussels' }).format(nu));
  return uur < 11 ? 'ontbijt' : uur < 16 ? 'lunch' : uur < 21 ? 'diner' : 'snack';
}
// De rij zoals de rest van het voedingsscherm die verwacht: datum, maaltijd, items,
// photoUrl null. Zonder foto is er geen asset, dus dit is de vorm van een handmatige
// registratie, met de herkomst erbij zodat later te zien is waar de cijfers vandaan komen.
export function mealTextPayload({ datum, maaltijd, name, items, remember = true, confidence = null }) {
  if (!MEAL_TYPES.includes(maaltijd)) throw Error(t('Kies een maaltijdtype.'));
  const gelezen = new Date(`${datum}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(datum || '')) || Number.isNaN(+gelezen) || gelezen.toISOString().slice(0, 10) !== datum) throw Error(t('Kies een geldige datum.'));
  if (!Array.isArray(items) || !items.length) throw Error(t('Er is geen ingrediënt om toe te voegen.'));
  const schoon = items.map(item => {
    // Wat de klant er zelf bij zocht, houdt zijn eigen herkomst; de rest is de schatting van de AI.
    if (item?.toegevoegd === true) return leesToegevoegd(item);
    const naam = String(item?.name || '').trim();
    if (!naam || naam.length > 200) throw Error(t('Geef elk product een naam van maximaal 200 tekens.'));
    const rij = { name: naam, source: 'openai', confidence: confidence || 'medium', edited: item?.edited === true };
    for (const veld of ['grams', ...NUTRIENTS]) {
      const waarde = Number(item?.[veld]);
      if (!Number.isFinite(waarde) || waarde < 0 || waarde > 50000 || (veld === 'grams' && waarde === 0)) throw Error(t('Controleer de porties en voedingswaarden voor je toevoegt.'));
      rij[veld] = waarde;
    }
    return rij;
  });
  const titel = String(name || schoon[0].name).trim();
  if (!titel || titel.length > 200) throw Error(t('Geef je maaltijd een naam van maximaal 200 tekens.'));
  return { datum, maaltijd, items: schoon, photoUrl: null, remember: remember !== false, name: titel, bron: 'tekst' };
}
