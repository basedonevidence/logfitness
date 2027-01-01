// Voeding beschrijven in woorden. Gebruikt dezelfde AI-actie, hetzelfde gegevensmodel, hetzelfde
// bevestigingsscherm en dezelfde opslag als de fotoherkenning; alleen de invoer verschilt.
// Twee stappen in één blad (23/12/2026): "Wat heb je gegeten?" en daarboven "Klopt dit?". Terug gaan brengt de klant bij
// zijn beschrijving; de lijst met de porties die hij al aanpaste, blijft erachter staan tot ze bewaard is.
import {askAi} from '../../services/ai.js';
import {mealTotals} from '../../services/meal-model.js';
import {outbox, listAllRecords, deleteRecord, today} from '../../services/index.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {werkIngredientBij, schattingText, standaardMaaltijd, mealTextPayload, kanIngredientErbij, voegIngredientToe} from './meal-review-model.js';
import {ingredientCards, mealChooser, macroRegel, ingredientKnop, kiesNaastBlad, toonLijstTerug} from './meal-review.js';
import {kcalTekst} from './macro-tekst.js';
// Taalkeuze (fase 2): alle tekst van dit blad gaat door t(); in het Nederlands geeft die exact dezelfde tekst terug.
// Wat de klant typt en wat de AI terugstuurt, wordt niet vertaald.
import {t, meervoud, locale} from '../../ui/taal.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {terugKnop, openBlad, sluitBlad} from './blad-stap.js';
import {bijTikNaast} from '../../ui/tik-naast.js';
import {eisMaaltijdAi} from './ai-toestemming.js';
import {naMislukt} from './terugzetten.js';

export const VOORBEELDTEKST = '2 boterhammen met kaas, een banaan en een koffie met melk.';
const spraakMotor = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

// Zo bewaart het blad als de pagina dat niet zelf doet (de chat): rechtstreeks via de wachtrij. Elke lijst krijgt haar eigen
// bewaarder. Dezelfde lijst opnieuw versturen na een fout hergebruikt haar aanvraag, zodat ze er nooit twee keer staat.
// Wijzigde de klant intussen een portie, dan gaat de mislukte poging eerst weg, anders staat die straks ook in zijn dag
// (naMislukt in terugzetten.js).
const viaWachtrij = userId => () => {
  const hulp = {
    outbox, userId, verwijder: id => deleteRecord('nutrition_logs', id, {userId}),
    zoekRij: async ({dag, aanvraag}) => (await listAllRecords('nutrition_logs', {userId, from: dag, to: dag})).find(rij => aanvraag && rij.request_id === aanvraag) || null,
  };
  let mislukt = null;
  return async data => {
    const inhoud = JSON.stringify(data);
    if ((await naMislukt(mislukt, inhoud, hulp)).er) { mislukt = null; return; }
    const plaats = mislukt?.inhoud === inhoud ? mislukt.toevoeging.sleutel : `tekst-maaltijd-${crypto.randomUUID()}`, sleutel = outbox.key(userId, plaats);
    const bewaren = outbox.submit('nutrition_logs', {user_id: userId, log_date: data.datum, data}, plaats);
    // De wachtrij schrijft de rij op voor ze verstuurt: het aanvraagnummer staat er dus al.
    mislukt = {inhoud, toevoeging: {sleutel: plaats, aanvraag: outbox.pending(userId).find(entry => entry.key === sleutel)?.row?.request_id || null, id: null, dag: data.datum}};
    await bewaren;
    mislukt = null;
    try { outbox.acknowledge(userId, sleutel); } catch { /* het serverbewijs blijft leidend */ }
  };
};

// trigger mag ontbreken (de chat van het MDK’tje opent het blad zelf, met open() of verwerkTekst()).
// onSaved krijgt wat er bewaard is (datum, maaltijd, naam, items), wat de bewaarder teruggaf, en `bij`: wat de chat bij het
// openen meegaf (haar kaart). onClosed loopt bij elk sluiten van het blad. maakBewaarder: hoe de pagina bewaart, één
// bewaarder per lijst. onFout: bewaren lukte niet en de klant kijkt niet meer naar die lijst; de pagina zegt het dan.
// kiesIngredient: optionele functie van de pagina — opent haar zoekvenster en geeft het gekozen ingrediënt (of null).
// Alleen dan staat onder de lijst de knop om een ingrediënt toe te voegen. ingredientNaam: hoe de naam van zo'n
// ingrediënt op de kaart komt (in het Engels de Engelse naam uit de voedingslijst).
// vorig: het blad van de pagina waar dit als stap op ligt (de plus van een maaltijd): naam() is wat er op de knop terug
// staat, id de laag die eronder ligt, sluit() sluit ze mee als de klant op het kruisje tikt. Zonder (de chat) heeft de
// eerste stap alleen een kruisje.
export function createMealTextFlow({session, trigger = null, datum = null, maaltijd: maaltijdKeuze = null, maakBewaarder = viaWachtrij(session.user.id), onSaved = async () => {}, onFout = () => {}, onClosed = () => {}, kiesIngredient = null, ingredientNaam, vorig = null}) {
  // datum: optionele functie/string — de pagina kan een gekozen dag meegeven (dag-wissel).
  const kiesDatum = () => (typeof datum === 'function' ? datum() : datum) || today();
  // maaltijdKeuze: optionele functie/string — de plus van een maaltijd geeft de keuze door.
  const kiesMaaltijd = () => (typeof maaltijdKeuze === 'function' ? maaltijdKeuze() : maaltijdKeuze) || null;
  const opslagSleutel = `mdk2-maaltijdtekst-${session.user.id}`;
  // stap: 'tekst' of 'klopt'. maaltijd: de lijst die bij een beschrijving hoort, met haar eigen bewaarder; `bewaart` staat
  // erop zolang ze naar de dag gaat. ronde: de hoeveelste vraag aan de AI; enkel het antwoord op de laatste telt.
  // opname: '' of 'loopt', of 'stopt' (de microfoon is uit, de laatste woorden komen nog). herkenner: wie voor de laatste opname luisterde.
  let stap = 'tekst', tekst = '', maaltijd = null, vraag = '', fout = '', bezig = false, ronde = 0, bij = null;
  let aanvraagId = null, verwerkteTekst = '', herkenner = null, opname = '', vorigeOverflow = '', vergrendeld = false, kiezend = false, plaats = false;
  const vorm = {datum: today(), maaltijd: standaardMaaltijd(), remember: true};
  const dialog = document.createElement('dialog');
  dialog.id = 'meal-text-dialog';
  dialog.className = 'photo-sheet';
  dialog.setAttribute('aria-labelledby', 'meal-text-title');
  document.body.append(dialog);
  volgToetsenbord(dialog);
  const $ = id => dialog.querySelector(`#${id}`);
  const bewaar = () => { try { localStorage.setItem(opslagSleutel, tekst); } catch { /* opslag vol of geblokkeerd */ } };

  // Het blad openen en sluiten. De pagina eronder schuift intussen niet; bij het sluiten krijgt ze haar scrollstand terug,
  // meteen en niet pas bij de sluitgebeurtenis: de pagina sluit daarna misschien zelf nog een blad.
  const naamVanVorig = () => vorig?.naam() || '';
  function toon({meteen = false} = {}) {
    if (dialog.open) return;
    vorigeOverflow = document.body.style.overflow; vergrendeld = true;
    openBlad(dialog, {stap: Boolean(naamVanVorig()), meteen});
    document.body.style.overflow = 'hidden';
  }
  function geefVrij() { if (!vergrendeld) return; vergrendeld = false; document.body.style.overflow = vorigeOverflow; }
  // Een foutmelding die de klant al las, staat er de volgende keer niet meer.
  function sluit({terug = false} = {}) { geefVrij(); fout = ''; sluitBlad(dialog, {terug}); }

  function open({bij: van = null} = {}) {
    bij = van;
    vorm.datum = kiesDatum();
    // De zonet aangetikte plus is de verse bedoeling; zonder plus-keuze blijft het uur gelden.
    const voorkeur = kiesMaaltijd();
    if (voorkeur) vorm.maaltijd = voorkeur;
    stap = 'tekst';
    toon();
    teken();
    richtOpTekst();
  }
  // Wie nog moet schrijven, staat meteen in het veld. Wacht er al een lijst achter deze beschrijving, dan komt het
  // toetsenbord er niet vanzelf voor.
  function richtOpTekst() { $(maaltijd ? 'meal-text-submit' : 'meal-text-input')?.focus({preventScroll: true}); }
  function naarKlopt() {
    stap = 'klopt'; fout = ''; vraag = '';
    teken('rechts'); dialog.scrollTop = 0;
    $('meal-text-title')?.focus({preventScroll: true});
  }
  function naarTekst() {
    stap = 'tekst'; fout = '';
    teken('links'); dialog.scrollTop = 0;
    richtOpTekst();
  }
  // Eén stap terug: de knop bovenaan, Escape, een tik naast het blad en een veeg naar rechts. Terwijl de lijst bewaard
  // wordt, kan dat even niet; het kruisje werkt wel.
  function stapTerug() {
    if (stap === 'klopt' && maaltijd?.bewaart) return;
    if (stap === 'klopt') naarTekst(); else sluit({terug: true});
  }
  // Het kruisje: weg, ook wat eronder ligt.
  function kruis() { sluit(); vorig?.sluit(); }

  // Maakte het blad alleen plaats voor het zoekvenster (ingredientErbij), dan is het niet echt gesloten: het komt zo terug.
  dialog.addEventListener('close', () => { if (plaats) { plaats = false; return; } geefVrij(); stopLuisteren(); if (!trigger?.closest('.modal-achter:not(.actief)')) trigger?.focus({preventScroll: true}); onClosed(); });
  dialog.addEventListener('cancel', event => { if (event.target === dialog) { event.preventDefault(); stapTerug(); } });
  bijTikNaast(dialog, stapTerug);
  dialog.addEventListener('click', event => { if (event.target.closest('.blad-terug')) stapTerug(); });

  function invoerScherm() {
    const motor = spraakMotor(), luistert = Boolean(opname);
    return `<form id="meal-text-form" novalidate>
      <label class="meal-text-label" for="meal-text-input">${t('Beschrijf wat je gegeten of gedronken hebt. Hoeveelheden mogen bij benadering.')}</label>
      <textarea id="meal-text-input" name="beschrijving" rows="4" maxlength="1000" placeholder="${e(t(VOORBEELDTEKST))}" ${bezig ? 'disabled' : ''} autocapitalize="sentences" autocorrect="on" spellcheck="true">${e(tekst)}</textarea>
      ${motor ? `<button type="button" id="meal-text-mic" class="photo-action" aria-pressed="${luistert}" ${bezig || opname === 'stopt' ? 'disabled' : ''}>${luistert ? t('Stop met opnemen') : t('Inspreken')}</button>` : ''}
      <button class="knop" id="meal-text-submit" type="submit" ${bezig || luistert ? 'disabled' : ''}>${bezig ? t('Bezig met verwerken…') : t('Verwerk mijn voeding')}</button>
    </form>`;
  }

  function bevestigingsScherm() {
    const {bewaart} = maaltijd;
    return `<form id="meal-text-review"${bewaart ? ' inert' : ''}>${ingredientCards(maaltijd.items, ingredientNaam)}${kiesIngredient && kanIngredientErbij(maaltijd.items) ? ingredientKnop() : ''}
      <p class="photo-estimate">${e(schattingText(maaltijd))}${maaltijd.note ? ` ${e(maaltijd.note)}` : ''}</p>
      ${mealChooser(vorm.maaltijd)}
      <label class="remember-meal"><input id="meal-text-remember" type="checkbox" ${vorm.remember ? 'checked' : ''}> ${t('Bewaar in Mijn maaltijden')}</label>
      <div class="photo-save-bar"><button class="knop" id="meal-text-save" type="submit" ${bewaart ? 'disabled' : ''}>${bewaart ? t('Bezig…') : t('Toevoegen aan dag')} <span id="meal-text-total">${kcalTekst(mealTotals(maaltijd).kcal)}</span></button></div>
      <button type="button" id="meal-text-back" class="action-link" ${bewaart ? 'disabled' : ''}>${t('Beschrijving aanpassen')}</button>
    </form>`;
  }

  // De kop. Als stap op het blad van de pagina: de titel, met daaronder hoeveel er herkend is. Op zichzelf (de chat): een
  // klein kopje boven de titel.
  function kop(bevestigen) {
    const titel = `<h2 id="meal-text-title" tabindex="-1">${bevestigen ? t('Klopt dit?') : t('Wat heb je gegeten?')}</h2>`;
    const herkend = bevestigen ? meervoud(maaltijd.items.length, '{n} product herkend', '{n} producten herkend') : '';
    if (vorig) return `${titel}${herkend ? `<p class="blad-uitleg">${herkend}</p>` : ''}`;
    return `<p class="eyebrow">${herkend || t('Voeding beschrijven')}</p>${titel}`;
  }
  // beweging: 'rechts' als de klant een stap verder gaat, 'links' als hij terugkomt (vloei.css).
  function teken(beweging = '') {
    const bevestigen = stap === 'klopt' && !!maaltijd, klasse = beweging && `vloei-${beweging}`, bewaart = bevestigen && maaltijd.bewaart;
    const terug = bevestigen ? terugKnop(t('Wat heb je gegeten?'), {klasse, uit: bewaart}) : terugKnop(naamVanVorig(), {onder: vorig?.id, klasse});
    dialog.innerHTML = `<div class="photo-handle" aria-hidden="true"></div>${terug}<button type="button" class="photo-close" data-close data-sluit aria-label="${t('Sluiten')}">×</button>
      <div${klasse ? ` class="${klasse}"` : ''}>${kop(bevestigen)}
      ${vraag && !bevestigen ? `<p class="meal-text-question" role="status">${e(vraag)}</p>` : ''}
      <p id="meal-text-message" role="${fout ? 'alert' : 'status'}" ${fout ? 'class="error-state"' : ''}>${e(fout || (bezig ? t('Je beschrijving wordt verwerkt…') : ''))}</p>
      ${bevestigen ? bevestigingsScherm() : invoerScherm()}</div>`;
    dialog.setAttribute('aria-busy', String(Boolean((bezig && !bevestigen) || bewaart)));
    dialog.querySelector('[data-close]').onclick = kruis;
    $('meal-text-form')?.addEventListener('submit', event => { event.preventDefault(); verwerk(); });
    $('meal-text-input')?.addEventListener('input', event => { tekst = event.target.value; bewaar(); });
    $('meal-text-mic')?.addEventListener('click', () => (opname ? rondLuisterenAf() : startLuisteren()));
    $('meal-text-review')?.addEventListener('submit', event => { event.preventDefault(); bewaarMaaltijd(); });
    $('meal-text-back')?.addEventListener('click', stapTerug);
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
    if (kiezend || !kiesIngredient || !maaltijd || maaltijd.bewaart || !kanIngredientErbij(maaltijd.items)) return;
    kiezend = true; fout = '';
    const plek = dialog.scrollTop;
    // De pagina krijgt haar eigen scrollstand terug voor haar zoekvenster die overneemt; de sluitgebeurtenis doet dat nu niet.
    // Het zoekvenster toont waar de klant vandaan komt: "‹ Klopt dit?".
    if (dialog.open) { plaats = true; geefVrij(); }
    const gekozen = await kiesNaastBlad(dialog, () => kiesIngredient(t('Klopt dit?')));
    kiezend = false;
    let nieuw = -1;
    if (gekozen && maaltijd) {
      try { maaltijd.items = voegIngredientToe(maaltijd.items, gekozen); nieuw = maaltijd.items.length - 1; fout = ''; }
      catch (err) { fout = err.message; }
    }
    // Niet via open(): die zet de maaltijd terug op de aangetikte plus, en de klant kan intussen een andere gekozen hebben.
    toon({meteen: true});
    teken();
    toonLijstTerug(dialog, plek, nieuw);
  }

  function werkItemBij(index, veld, waarde) {
    // De klant heeft deze portie zelf gecontroleerd, dus hij telt niet langer als schatting.
    const bijgewerkt = Object.assign(werkIngredientBij(maaltijd.items[index], veld, waarde), {edited: true});
    const kaart = dialog.querySelector(`[data-ingredient="${index}"]`);
    kaart.querySelector('[data-kcal]').textContent = kcalTekst(bijgewerkt.kcal);
    kaart.querySelector('[data-macros]').textContent = macroRegel(bijgewerkt);
    kaart.querySelectorAll('[data-field]').forEach(el => { if (el !== document.activeElement) el.value = bijgewerkt[el.dataset.field]; });
    $('meal-text-total').textContent = kcalTekst(mealTotals(maaltijd).kcal);
  }

  async function verwerk() {
    if (bezig) return;
    const invoer = String(tekst || '').trim();
    if (invoer.length < 3) { fout = t('Beschrijf eerst kort wat je gegeten hebt.'); teken(); $('meal-text-input')?.focus({preventScroll: true}); return; }
    stopLuisteren();
    // Dezelfde beschrijving: haar lijst staat er nog, met de porties die de klant al aanpaste. Er gaat niets naar de AI.
    if (maaltijd?.beschrijving === invoer) { naarKlopt(); return; }
    // Een nieuwe beschrijving krijgt een nieuwe aanvraagcode; dezelfde beschrijving opnieuw
    // versturen hergebruikt de vorige, zodat de server het eerdere antwoord teruggeeft in
    // plaats van een tweede AI-aanvraag te verbruiken.
    if (invoer !== verwerkteTekst || !aanvraagId) { aanvraagId = crypto.randomUUID(); verwerkteTekst = invoer; }
    const dit = ++ronde;
    let antwoord = null, mislukt = null;
    bezig = true; fout = ''; vraag = ''; teken();
    try {
      // Heeft de klant de AI-herkenning uitgezet (pagina Meer), dan gaat de beschrijving niet weg.
      await eisMaaltijdAi(session.user.id, listAllRecords);
      antwoord = await askAi('meal', {request_id: aanvraagId, text: invoer, consent: true});
    } catch (err) { mislukt = err; }
    // Opende de chat het blad intussen met een andere beschrijving, dan hoort dit antwoord nergens meer bij.
    if (dit !== ronde) return;
    bezig = false;
    if (mislukt) {
      // Bij een mislukte of opnieuw te starten aanvraag hoort een verse code; de tekst blijft staan.
      if (mislukt.code === 'AI_RESTART' || (mislukt.status && mislukt.status !== 409)) aanvraagId = null;
      fout = mislukt.message;
    } else if (antwoord?.needsClarification) { vraag = antwoord.question; aanvraagId = null; }
    else {
      // Elke lijst krijgt haar eigen bewaarder: een tweede tik maakt geen tweede maaltijd, en een nieuwe maaltijd met
      // toevallig dezelfde woorden wordt gewoon bewaard.
      maaltijd = {...antwoord, beschrijving: invoer, bewaar: maakBewaarder(), bewaart: false};
      vorm.datum = kiesDatum(); vorm.remember = true;
      // Ging de klant intussen terug, dan blijft hij waar hij is: zijn lijst wacht achter dezelfde beschrijving.
      if (dialog.open) naarKlopt(); else teken();
      return;
    }
    teken();
    if (dialog.open) $('meal-text-input')?.focus({preventScroll: true});
  }

  async function bewaarMaaltijd() {
    const dit = maaltijd, van = bij;
    if (!dit || dit.bewaart) return;
    dit.bewaart = true; fout = ''; teken(); $('meal-text-title')?.focus({preventScroll: true});
    // Intussen kan de klant het blad sluiten, het opnieuw openen en iets anders beschrijven. Enkel als hij nog naar deze
    // lijst kijkt, sluit het blad vanzelf of staat een fout erin.
    const kijktNog = () => dialog.open && stap === 'klopt' && maaltijd === dit;
    let payload, uit;
    try {
      payload = mealTextPayload({...vorm, name: dit.name, items: dit.items, confidence: dit.confidence});
      uit = await dit.bewaar(payload);
    } catch (err) {
      dit.bewaart = false;
      const zin = t('Nog niet opgeslagen: {fout} Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.', {fout: err.message});
      if (kijktNog()) { fout = zin; teken(); dialog.scrollTop = 0; $('meal-text-title')?.focus({preventScroll: true}); }
      else onFout(zin);
      return;
    }
    const keek = kijktNog();
    // Wat bewaard is, gaat weg: de lijst, haar beschrijving en de aanvraagcode. Wat de klant intussen nieuw typte, blijft.
    if (maaltijd === dit) { maaltijd = null; stap = 'tekst'; }
    if (verwerkteTekst === dit.beschrijving) { verwerkteTekst = ''; aanvraagId = null; }
    if (tekst.trim() === dit.beschrijving) {
      tekst = ''; vraag = '';
      try { localStorage.removeItem(opslagSleutel); } catch { /* opslag niet beschikbaar */ }
      if ($('meal-text-input')) $('meal-text-input').value = '';
    }
    if (keek) kruis();
    await onSaved(payload, uit, van);
  }

  function startLuisteren() {
    const Motor = spraakMotor();
    if (!Motor || opname) return;
    // Gesproken tekst komt in hetzelfde bewerkbare veld terecht, nooit rechtstreeks naar de AI. Zolang de opname duurt, kan de klant dus
    // niet verwerken; zolang de AI bezig is, kan hij niet inspreken (invoerScherm, 28/12/2026). Liet een vorige opname niets meer weten, dan
    // breekt de app ze hier af: de standaard zegt niet of een browser dat zelf doet.
    stopLuisteren();
    herkenner = new Motor();
    herkenner.lang = locale();/* de taal van de app: wie Engels koos, spreekt Engels in */ herkenner.interimResults = false; herkenner.continuous = false;
    const dit = herkenner;
    dit.onresult = event => {
      const gezegd = Array.from(event.results).map(r => r[0]?.transcript || '').join(' ').trim(), veld = $('meal-text-input');
      if (gezegd) { tekst = `${tekst} ${gezegd}`.trim(); bewaar(); if (veld) veld.value = tekst; }
    };
    dit.onerror = () => { if (herkenner === dit) fout = t('Inspreken lukte niet. Typ je beschrijving of gebruik het dicteerknopje van je toetsenbord.'); };
    dit.onend = () => opnameKlaar(dit);
    fout = ''; opname = 'loopt';
    try { dit.start(); teken(); } catch { dit.onerror(); dit.onend(); }
  }
  // Een tik op Stop met opnemen: de microfoon gaat uit, de laatste woorden komen nog. Laat de browser niets meer weten, dan krijgt de klant
  // zijn knoppen na drie seconden terug.
  function rondLuisterenAf() {
    const dit = herkenner;
    opname = 'stopt'; teken();
    try { dit.stop(); } catch { /* al gestopt */ }
    setTimeout(opnameKlaar, 3000, dit);
  }
  // Een net getekend veld zet de cursor vooraan. Daarom komt hij achter de tekst, of blijft hij waar hij stond als de klant al in het veld was.
  function opnameKlaar(dit) {
    if (herkenner !== dit || !opname) return;
    const actief = document.activeElement, plek = actief?.id === 'meal-text-input' ? actief.selectionStart : tekst.length;
    opname = ''; teken();
    const veld = $('meal-text-input');
    veld?.focus({preventScroll: true}); veld?.setSelectionRange(plek, plek);
  }
  // Het blad gaat dicht, of de beschrijving gaat naar de AI: de microfoon gaat meteen uit, en wat hij nog hoorde, komt er niet meer bij.
  function stopLuisteren() {
    const dit = herkenner;
    herkenner = null; opname = '';
    try { dit?.abort(); } catch { /* al gestopt */ }
  }

  try { tekst = localStorage.getItem(opslagSleutel) || ''; } catch { tekst = ''; }
  trigger?.addEventListener('click', () => open());
  // Een beschrijving die al gegeven is (in de chat): het blad opent en verwerkt ze meteen; de klant komt uit bij
  // "Klopt dit?" met de porties. Staat die lijst er nog, dan komt ze zo weer, met wat hij eraan veranderde. Een eerdere,
  // andere beschrijving in het blad wijkt, ook als de AI daar nog mee bezig is.
  function verwerkTekst(nieuweTekst, {maaltijd: voorkeur = null, bij: van = null} = {}) {
    const invoer = String(nieuweTekst || '').trim();
    if (invoer !== String(tekst || '').trim()) { tekst = invoer; maaltijd = null; vraag = ''; fout = ''; bezig = false; ronde += 1; bewaar(); }
    open({bij: van});
    if (voorkeur) vorm.maaltijd = voorkeur;
    if (invoer.length >= 3) verwerk();
  }
  return {open, verwerkTekst, close: () => sluit()};
}
