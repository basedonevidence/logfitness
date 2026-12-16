// Voeding beschrijven in woorden. Gebruikt dezelfde AI-actie, hetzelfde gegevensmodel, hetzelfde
// bevestigingsscherm en dezelfde opslag als de fotoherkenning; alleen de invoer verschilt.
import {askAi} from '../../services/ai.js';
import {mealTotals} from '../../services/meal-model.js';
import {outbox, listAllRecords, today} from '../../services/index.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {schaalItem, schattingText, standaardMaaltijd, mealTextPayload, kanIngredientErbij, voegIngredientToe} from './meal-review-model.js';
import {ingredientCards, mealChooser, macroRegel, ingredientKnop, kiesNaastBlad, toonLijstTerug} from './meal-review.js';
// Taalkeuze (fase 2): alle tekst van dit blad gaat door t(); in het Nederlands geeft die exact dezelfde tekst terug.
// Wat de klant typt en wat de AI terugstuurt, wordt niet vertaald.
import {t, meervoud, locale} from '../../ui/taal.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {eisMaaltijdAi} from './ai-toestemming.js';

export const VOORBEELDTEKST = '2 boterhammen met kaas, een banaan en een koffie met melk.';
const spraakMotor = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

// trigger mag ontbreken (de chat van het MDK’tje opent het blad zelf, met open() of verwerkTekst()).
// onSaved krijgt wat er bewaard is (datum, maaltijd, naam, items); onClosed loopt bij elk sluiten van het blad.
// kiesIngredient: optionele functie van de pagina — opent haar zoekvenster en geeft het gekozen ingrediënt (of null).
// Alleen dan staat onder de lijst de knop om een ingrediënt toe te voegen. ingredientNaam: hoe de naam van zo'n
// ingrediënt op de kaart komt (in het Engels de Engelse naam uit de voedingslijst).
export function createMealTextFlow({session, trigger = null, datum = null, maaltijd: maaltijdKeuze = null, onSaved = async () => {}, onClosed = () => {}, kiesIngredient = null, ingredientNaam}) {
  // datum: optionele functie/string — de pagina kan een gekozen dag meegeven (dag-wissel).
  const kiesDatum = () => (typeof datum === 'function' ? datum() : datum) || today();
  // maaltijdKeuze: optionele functie/string — de plus van een maaltijd geeft de keuze door.
  const kiesMaaltijd = () => (typeof maaltijdKeuze === 'function' ? maaltijdKeuze() : maaltijdKeuze) || null;
  const opslagSleutel = `mdk2-maaltijdtekst-${session.user.id}`;
  let tekst = '', maaltijd = null, vraag = '', fout = '', bezig = false, opgeslagen = false;
  let aanvraagId = null, verwerkteTekst = '', luistert = false, herkenner = null, vorigeOverflow = '', kiezend = false, plaats = false;
  const vorm = {datum: today(), maaltijd: standaardMaaltijd(), remember: true};
  const dialog = document.createElement('dialog');
  dialog.id = 'meal-text-dialog';
  dialog.className = 'photo-sheet';
  dialog.setAttribute('aria-labelledby', 'meal-text-title');
  document.body.append(dialog);
  volgToetsenbord(dialog);
  const $ = id => dialog.querySelector(`#${id}`);
  const bewaar = () => { try { localStorage.setItem(opslagSleutel, tekst); } catch { /* opslag vol of geblokkeerd */ } };

  function open() {
    vorm.datum = kiesDatum();
    // De zonet aangetikte plus is de verse bedoeling; zonder plus-keuze blijft het uur gelden.
    const voorkeur = kiesMaaltijd();
    if (voorkeur) vorm.maaltijd = voorkeur;
    if (!dialog.open) { vorigeOverflow = document.body.style.overflow; dialog.showModal(); document.body.style.overflow = 'hidden'; }
    teken();
    $('meal-text-input')?.focus({preventScroll: true});
  }
  // Maakte het blad alleen plaats voor het zoekvenster (ingredientErbij), dan is het niet echt gesloten: het komt zo terug.
  dialog.addEventListener('close', () => { if (plaats) { plaats = false; return; } document.body.style.overflow = vorigeOverflow; stopLuisteren(); trigger?.focus({preventScroll: true}); onClosed(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  function invoerScherm() {
    const motor = spraakMotor();
    return `<form id="meal-text-form" novalidate>
      <label class="meal-text-label" for="meal-text-input">${t('Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering.')}</label>
      <textarea id="meal-text-input" name="beschrijving" rows="4" maxlength="1000" placeholder="${e(t(VOORBEELDTEKST))}" ${bezig ? 'disabled' : ''} autocapitalize="sentences" autocorrect="on" spellcheck="true">${e(tekst)}</textarea>
      ${motor ? `<button type="button" id="meal-text-mic" class="photo-action" aria-pressed="${luistert}">${luistert ? t('Stop met opnemen') : t('Inspreken')}</button>` : ''}
      <button class="knop" id="meal-text-submit" type="submit" ${bezig ? 'disabled' : ''}>${bezig ? t('Bezig met verwerken…') : t('Verwerk mijn voeding')}</button>
    </form>`;
  }

  function bevestigingsScherm() {
    return `<form id="meal-text-review">${ingredientCards(maaltijd.items, ingredientNaam)}${kiesIngredient && kanIngredientErbij(maaltijd.items) ? ingredientKnop() : ''}
      <p class="photo-estimate">${e(schattingText(maaltijd))}${maaltijd.note ? ` ${e(maaltijd.note)}` : ''}</p>
      ${mealChooser(vorm.maaltijd)}
      <label class="remember-meal"><input id="meal-text-remember" type="checkbox" ${vorm.remember ? 'checked' : ''}> ${t('Bewaar in Mijn maaltijden')}</label>
      <div class="photo-save-bar"><button class="knop" id="meal-text-save" type="submit" ${bezig ? 'disabled' : ''}>${t('Toevoegen aan dag')} <span id="meal-text-total">${Math.round(mealTotals(maaltijd).kcal || 0)} kcal</span></button></div>
      <button type="button" id="meal-text-back" class="action-link">${t('Beschrijving aanpassen')}</button>
    </form>`;
  }

  function teken() {
    const bevestigen = !!maaltijd;
    const titel = bevestigen ? t('Klopt dit?') : t('Wat heb je gegeten?');
    dialog.innerHTML = `<div class="photo-handle" aria-hidden="true"></div><button type="button" class="photo-close" data-close aria-label="${t('Sluiten')}">×</button>
      <p class="eyebrow">${bevestigen ? meervoud(maaltijd.items.length, '{n} product herkend', '{n} producten herkend') : t('Voeding beschrijven')}</p>
      <h2 id="meal-text-title" tabindex="-1">${e(titel)}</h2>
      ${vraag && !bevestigen ? `<p class="meal-text-question" role="status">${e(vraag)}</p>` : ''}
      <p id="meal-text-message" role="${fout ? 'alert' : 'status'}" ${fout ? 'class="error-state"' : ''}>${e(fout || (bezig ? t('Je beschrijving wordt verwerkt…') : ''))}</p>
      ${bevestigen ? bevestigingsScherm() : invoerScherm()}`;
    dialog.setAttribute('aria-busy', String(bezig));
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    $('meal-text-form')?.addEventListener('submit', event => { event.preventDefault(); verwerk(); });
    $('meal-text-input')?.addEventListener('input', event => { tekst = event.target.value; bewaar(); });
    $('meal-text-mic')?.addEventListener('click', () => (luistert ? stopLuisteren(true) : startLuisteren()));
    $('meal-text-review')?.addEventListener('submit', event => { event.preventDefault(); bewaarMaaltijd(); });
    $('meal-text-back')?.addEventListener('click', () => { maaltijd = null; fout = ''; teken(); $('meal-text-input')?.focus({preventScroll: true}); });
    $('meal-text-remember')?.addEventListener('change', event => { vorm.remember = event.target.checked; });
    dialog.querySelectorAll('[name=meal]').forEach(radio => { radio.onchange = () => { vorm.maaltijd = radio.value; dialog.querySelectorAll('.photo-meal').forEach(el => el.classList.toggle('selected', el.contains(radio))); }; });
    dialog.querySelectorAll('[data-item]').forEach(el => { el.oninput = () => {
      const veld = el.dataset.field;
      if (veld !== 'name' && (!el.value || !el.validity.valid)) return;
      werkItemBij(Number(el.dataset.item), veld, veld === 'name' ? el.value : Number(el.value));
    }; });
    dialog.querySelector('[data-ingredient-erbij]')?.addEventListener('click', ingredientErbij);
    dialog.querySelectorAll('[data-remove]').forEach(el => { el.onclick = () => {
      if (maaltijd.items.length === 1) { fout = t('Houd minstens één product over, of pas je beschrijving aan.'); teken(); return; }
      maaltijd.items.splice(Number(el.dataset.remove), 1); teken();
    }; });
  }

  // Een ingrediënt erbij (meal-review-model.js). Het blad maakt plaats voor het zoekvenster van de pagina en komt
  // terug zodra de klant gekozen heeft of het zoeken sluit: dezelfde lijst, met het nieuwe ingrediënt erbij.
  async function ingredientErbij() {
    if (kiezend || bezig || !kiesIngredient || !maaltijd || !kanIngredientErbij(maaltijd.items)) return;
    kiezend = true;
    const plek = dialog.scrollTop;
    // De pagina krijgt haar eigen scrollstand terug voor haar zoekvenster die overneemt; de sluitgebeurtenis doet dat nu niet.
    if (dialog.open) { plaats = true; document.body.style.overflow = vorigeOverflow; }
    const gekozen = await kiesNaastBlad(dialog, kiesIngredient);
    kiezend = false;
    let nieuw = -1;
    if (gekozen && maaltijd) {
      try { maaltijd.items = voegIngredientToe(maaltijd.items, gekozen); nieuw = maaltijd.items.length - 1; fout = ''; }
      catch (err) { fout = err.message; }
    }
    // Niet via open(): die zet de maaltijd terug op de aangetikte plus, en de klant kan intussen een andere gekozen hebben.
    if (!dialog.open) { vorigeOverflow = document.body.style.overflow; dialog.showModal(); document.body.style.overflow = 'hidden'; }
    teken();
    toonLijstTerug(dialog, plek, nieuw);
  }

  function werkItemBij(index, veld, waarde) {
    // De klant heeft deze portie zelf gecontroleerd, dus hij telt niet langer als schatting.
    const bijgewerkt = Object.assign(maaltijd.items[index], schaalItem(maaltijd.items[index], veld, waarde), {edited: true});
    const kaart = dialog.querySelector(`[data-ingredient="${index}"]`);
    kaart.querySelector('[data-kcal]').textContent = `${Math.round(bijgewerkt.kcal)} kcal`;
    kaart.querySelector('[data-macros]').textContent = macroRegel(bijgewerkt);
    kaart.querySelectorAll('[data-field]').forEach(el => { if (el !== document.activeElement) el.value = bijgewerkt[el.dataset.field]; });
    $('meal-text-total').textContent = `${Math.round(mealTotals(maaltijd).kcal || 0)} kcal`;
  }

  async function verwerk() {
    if (bezig) return;
    const invoer = String(tekst || '').trim();
    if (invoer.length < 3) { fout = t('Beschrijf eerst kort wat je gegeten hebt.'); teken(); $('meal-text-input')?.focus({preventScroll: true}); return; }
    // Een nieuwe beschrijving krijgt een nieuwe aanvraagcode; dezelfde beschrijving opnieuw
    // versturen hergebruikt de vorige, zodat de server het eerdere antwoord teruggeeft in
    // plaats van een tweede AI-aanvraag te verbruiken.
    if (invoer !== verwerkteTekst || !aanvraagId) { aanvraagId = crypto.randomUUID(); verwerkteTekst = invoer; }
    bezig = true; fout = ''; vraag = ''; teken();
    try {
      // Heeft de klant de AI-herkenning uitgezet (pagina Meer), dan gaat de beschrijving niet weg.
      await eisMaaltijdAi(session.user.id, listAllRecords);
      const antwoord = await askAi('meal', {request_id: aanvraagId, text: invoer, consent: true});
      if (antwoord?.needsClarification) { vraag = antwoord.question; aanvraagId = null; }
      else { maaltijd = antwoord; vorm.datum = kiesDatum(); }
    } catch (err) {
      // Bij een mislukte of opnieuw te starten aanvraag hoort een verse code; de tekst blijft staan.
      if (err.code === 'AI_RESTART' || (err.status && err.status !== 409)) aanvraagId = null;
      fout = err.message;
    } finally { bezig = false; teken(); if (!maaltijd) $('meal-text-input')?.focus({preventScroll: true}); }
  }

  let bewaard = null;
  async function bewaarMaaltijd() {
    if (bezig || opgeslagen) return;
    bezig = true; fout = ''; teken();
    try {
      const payload = mealTextPayload({...vorm, name: maaltijd.name, items: maaltijd.items, confidence: maaltijd.confidence});
      // Dezelfde sleutel bij een tweede klik levert dezelfde rij op in plaats van een tweede maaltijd.
      await outbox.submit('nutrition_logs', {user_id: session.user.id, log_date: payload.datum, data: payload}, `tekst-maaltijd-${aanvraagId || verwerkteTekst.slice(0, 40)}`);
      opgeslagen = true; bewaard = payload;
      try { outbox.acknowledge(session.user.id, outbox.key(session.user.id, `tekst-maaltijd-${aanvraagId || verwerkteTekst.slice(0, 40)}`)); } catch { /* het serverbewijs blijft leidend */ }
      tekst = ''; maaltijd = null; vraag = ''; verwerkteTekst = ''; aanvraagId = null;
      try { localStorage.removeItem(opslagSleutel); } catch { /* opslag niet beschikbaar */ }
      dialog.close();
    } catch (err) {
      fout = t('Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.', {fout: err.message});
    } finally { bezig = false; if (!opgeslagen) teken(); }
    if (opgeslagen) { opgeslagen = false; await onSaved(bewaard); }
  }

  function startLuisteren() {
    const Motor = spraakMotor();
    if (!Motor || luistert) return;
    // Gesproken tekst komt in hetzelfde bewerkbare veld terecht, nooit rechtstreeks naar de AI.
    herkenner = new Motor();
    herkenner.lang = locale();/* de taal van de app: wie Engels koos, spreekt Engels in */ herkenner.interimResults = false; herkenner.continuous = false;
    herkenner.onresult = event => {
      const gezegd = Array.from(event.results).map(r => r[0]?.transcript || '').join(' ').trim();
      if (gezegd) { tekst = `${tekst} ${gezegd}`.trim(); bewaar(); }
    };
    herkenner.onerror = () => { fout = t('Inspreken lukte niet. Typ je beschrijving of gebruik het dicteerknopje van je toetsenbord.'); stopLuisteren(); };
    herkenner.onend = () => { luistert = false; herkenner = null; teken(); $('meal-text-input')?.focus({preventScroll: true}); };
    try { herkenner.start(); luistert = true; teken(); }
    catch { luistert = false; herkenner = null; fout = t('Inspreken lukte niet. Typ je beschrijving of gebruik het dicteerknopje van je toetsenbord.'); teken(); }
  }
  function stopLuisteren(hertekenen = false) {
    if (herkenner) { try { herkenner.stop(); } catch { /* al gestopt */ } }
    herkenner = null; luistert = false;
    if (hertekenen) teken();
  }

  try { tekst = localStorage.getItem(opslagSleutel) || ''; } catch { tekst = ''; }
  trigger?.addEventListener('click', open);
  // Een beschrijving die al gegeven is (in de chat): het blad opent en verwerkt ze meteen; de klant komt uit bij
  // "Klopt dit?" met de porties. Een eerdere, andere beschrijving in het blad wijkt.
  function verwerkTekst(nieuweTekst, {maaltijd: voorkeur = null} = {}) {
    const invoer = String(nieuweTekst || '').trim();
    if (invoer !== String(tekst || '').trim()) { tekst = invoer; maaltijd = null; vraag = ''; fout = ''; bewaar(); }
    open();
    if (voorkeur) vorm.maaltijd = voorkeur;
    if (!maaltijd && invoer.length >= 3) verwerk(); else teken();
  }
  return {open, verwerkTekst, close: () => dialog.close()};
}
