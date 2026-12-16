// De bevestigingsweergave zelf: ingrediëntenkaarten en de maaltijdkeuze. De fotoherkenning
// en de tekstinvoer tonen exact hetzelfde scherm, dus het staat hier één keer.
import {escapeHtml as e} from '../../ui/shell.js';
import {t} from '../../ui/taal.js';
import {markeerNieuw} from '../../ui/vloei.js';
import {NUTRIENTS, NUTRIENT_LABELS, MEAL_LABELS} from './meal-review-model.js';

// De regel met de macro's onder een ingrediënt (E, V en KH; in het Engels P, F en C). De twee stromen werken
// dezelfde regel bij terwijl de klant een portie verschuift.
export const macroRegel = item => t('{eiwit}g E · {vet}g V · {kh}g KH', {eiwit: item.eiwit, vet: item.vet, kh: item.kh});

// toonNaam: hoe de naam van een ingrediënt dat de klant er zelf bij zocht (meal-review-model.js) op de kaart komt. De
// voedingspagina geeft hier de naam uit de voedingslijst mee: in het Engels de Engelse, zoals in de daglijst. Bewaard
// blijft de Nederlandse naam; die staat in het naamveld. Wat de AI herkende, blijft altijd wat het is.
export function ingredientCards(items, toonNaam = item => item.name) {
  return items.map((item, i) => {
    const naam = e(item.toegevoegd === true ? toonNaam(item) : item.name);
    // Een recept uit het kookboek heeft geen gewicht: het telt als één portie en krijgt geen portieschuif.
    const portie = item.grams == null ? '' : `<div class="photo-portion"><input type="range" min="1" max="${Math.max(1000, Math.ceil(item.grams))}" step="1" value="${e(item.grams)}" data-item="${i}" data-field="grams" aria-label="${t('Portie {naam}', {naam})}"><input type="number" min="1" max="50000" step="any" inputmode="decimal" required value="${e(item.grams)}" data-item="${i}" data-field="grams" aria-label="${t('Gram {naam}', {naam})}"><span>g</span></div>`;
    return `<article class="photo-ingredient" data-ingredient="${i}"><div class="photo-ingredient-head"><strong>${naam}</strong><span data-kcal>${Math.round(item.kcal)} kcal</span><button type="button" data-remove="${i}" aria-label="${t('Verwijder {naam}', {naam})}">×</button></div><p data-macros>${t('{eiwit}g E · {vet}g V · {kh}g KH', {eiwit: e(item.eiwit), vet: e(item.vet), kh: e(item.kh)})}</p>${portie}<details class="photo-corrections"><summary>${t('Voedingswaarden aanpassen')}</summary><label>${t('Naam')}<input data-item="${i}" data-field="name" value="${e(item.name)}" maxlength="200" required></label><div class="photo-form-grid">${NUTRIENTS.map(k => `<label>${t(NUTRIENT_LABELS[k])}<input data-item="${i}" data-field="${k}" type="number" inputmode="decimal" min="0" max="50000" step="any" value="${e(item[k])}" required></label>`).join('')}</div></details></article>`;
  }).join('');
}

export function mealChooser(gekozen) {
  return `<fieldset class="photo-meals"><legend>${t('Maaltijd')}</legend>${Object.entries(MEAL_LABELS).map(([key, label]) => `<label class="photo-meal ${gekozen === key ? 'selected' : ''}"><input type="radio" name="meal" value="${key}" ${gekozen === key ? 'checked' : ''}>${t(label)}</label>`).join('')}</fieldset>`;
}

// --- Een ingrediënt erbij (30/11/2026) ---------------------------------------------------------------------------
// De knop staat onder de lijst, alleen op een pagina die een zoekvenster heeft om in te kiezen (de voedingspagina).
// Ze heeft een eigen klasse en niet die van de fotoknoppen erboven: de browsertests tellen die twee.
const PLUS = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
export const ingredientKnop = () => `<button type="button" class="photo-add" data-ingredient-erbij>${PLUS} ${t('Ingrediënt toevoegen')}</button>`;

// Het zoekvenster van de pagina kan niet boven een blad liggen: een <dialog> ligt boven al de rest. Het blad maakt
// daarom plaats: het sluit, de klant kiest in het zoekvenster, en de stroom opent haar blad daarna opnieuw.
// Het blad sluit en het zoekvenster opent in dezelfde tel, zodat er geen ogenblik is waarop geen van beide in beeld
// staat. De sluitgebeurtenis van het blad komt pas daarna: de stroom herkent ze aan haar eigen merkteken en slaat ze over.
// Geeft de keuze terug, of null als de klant het zoeken sloot zonder te kiezen.
export async function kiesNaastBlad(dialog, kies) {
  if (dialog.open) dialog.close();
  try { return (await kies()) || null; } catch { return null; }
}
// Net terug in het blad doet een tik heel even niets. Wie dubbel tikte op de knop van het venster ervoor, raakt met
// zijn tweede tik wat hier op dezelfde plaats staat: "Toevoegen aan dag" onderaan (de maaltijd zou meteen bewaard
// zijn), het kruisje bovenaan, of de rand naast het blad (het blad zou sluiten).
export const TERUG_RUST_MS = 350;
function slikTikkenEven(dialog) {
  const tot = performance.now() + TERUG_RUST_MS;
  const slik = event => { if (performance.now() < tot) { event.preventDefault(); event.stopImmediatePropagation(); } };
  dialog.addEventListener('click', slik, true);
  setTimeout(() => dialog.removeEventListener('click', slik, true), TERUG_RUST_MS);
}
// Terug in het blad: op de plaats waar de klant was, met het nieuwe ingrediënt midden in beeld en even opgelicht.
// Alleen het blad zelf schuift (geen scrollIntoView: die kan ook de pagina erachter verschuiven).
export function toonLijstTerug(dialog, plek, nieuw = -1) {
  slikTikkenEven(dialog);
  dialog.scrollTop = plek;
  const kaart = nieuw < 0 ? null : dialog.querySelector(`[data-ingredient="${nieuw}"]`);
  if (!kaart) return;
  const k = kaart.getBoundingClientRect(), b = dialog.getBoundingClientRect();
  dialog.scrollTop += Math.round((k.top + k.height / 2) - (b.top + b.height / 2));
  markeerNieuw(kaart);
}
