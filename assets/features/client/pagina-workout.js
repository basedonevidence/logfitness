// Het script van app/workout.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
//
// De training zelf. Sinds 22/12/2026 (versie 1.1, nrs. 1, 9, 18, 23, 35 en 36 van de werklijst) staat elke oefening er
// met haar beeld en haar doel in één zin, past het blad van een oefening op één scherm, en gaat de klant van oefening
// naar oefening zonder langs de lijst. Een set waar nog iets ontbreekt, verdwijnt niet: bij het afronden vraagt de app
// ernaar. De regels staan in losse bestanden zonder DOM: training-staat.js (wat er op het toestel staat), set-regels.js,
// oefening-op-naam.js, volgende-training.js en mdktje-actie.js (de rij voor het logboek, gedeeld met Jouw MDK'tje).
import { requireSession as vereisSessie, outbox, saveRecord, listPrograms, listAllRecords, listCustomExercises, today, geenVerbinding } from '/assets/services/index.js';
import { startSessie, toonStartFout } from '/assets/features/client/start.js';
import { verstuurWachtende, wachtenden } from '/assets/features/client/wachtrij.js';
import { geldigeKaart } from '/assets/features/client/spieren-model.js';
import { spierenVanWorkout, klaarHtml, recordsVanWorkout, oefeningenVanWorkout } from '/assets/features/client/workout-klaar.js';
import { lokaalLichaam, leesLichaam, bewaarLichaam } from '/assets/features/client/lichaam.js';
import { workoutVolume } from '/assets/features/client/volume-model.js';
import { voegCatalogusSamen } from '/assets/features/catalog-items.js';
import { zoekOefeningen } from '/assets/features/oefening-zoek.js';
import { teKiezen, laadIndex } from '/assets/features/oefening-met-video.js';
import { previousPerformance, exerciseHistory, heaviestSet, setsVingerafdruk, zelfdeVingerafdruk } from '/assets/features/client/training-helpers.js';
import { bronvermeldingHtml } from '/assets/features/client/oefenbeeld.js';
import { toonAnimatie } from '/assets/features/client/oefenanimatie.js';
import { toonOefenvideo, toonKleineVideo } from '/assets/features/client/oefenvideo.js';
import { setTekst } from '/assets/features/client/records-model.js';
import { validateWorkoutSet, validateCardioSet, prescriptionDetails, leesVeld } from '/assets/features/client/workout-validation.js';
import { availableProgram } from '/assets/features/client/program-availability.js';
import { trainingSleutel, leesTrainingStaat, raakAan, ontbreekt, voegExtraToe, verwijderExtra, volgSchema, ONBEKEND } from '/assets/features/client/training-staat.js';
import { oefeningenInTraining, slotOefening, trainingRij } from '/assets/features/client/mdktje-actie.js';
import { dagVoorTraining, neemVoorbereidingMee, nietBewaard, trainingAdres, PROGRAMMA_SLEUTEL } from '/assets/features/client/open-training-model.js';
import { volgDag } from '/assets/features/client/dagwissel.js';
import { volgTraining } from '/assets/features/client/training-volgen.js';
import { ruimTrainingenOp } from '/assets/features/client/training-opruimen.js';
import { maakOefenzoeker, laadOefeningExtra, vorigeVan, metBekendeIds } from '/assets/features/client/oefening-op-naam.js';
import { onvolledigeSets, zelfdeInvullen, voorbeeldVoor, setsInRegel, zwaarteInRegel, doelZin, spierenZin, kortTip, naarVak, uitVak, setsTotaal, setsGedaan, setsBegonnen, isBegonnen, isKlaar, verderMet, bijeen } from '/assets/features/client/set-regels.js';
import { dagTekst, trainingZin } from '/assets/features/client/volgende-training.js';
import { vraagOntbrekend, kijkVraagNa } from '/assets/features/client/set-vraag.js';
import { beeldAdres, beeldjeHtml, volgBeeldjes } from '/assets/features/client/oefening-beeldje.js';
import { volgToetsenbord } from '/assets/features/client/sheet-keyboard.js';
import { volgZoekBladen } from '/assets/features/client/zoek-blad.js';
import { mountShell, escapeHtml } from '/assets/ui/shell.js';
import { t, meervoud, vertaalPagina } from '/assets/ui/taal.js';
import { markeerNieuw } from '/assets/ui/vloei.js';
import { bijTikNaast } from '/assets/ui/tik-naast.js';

await mountShell({active:'training'});
// Taalkeuze (fase 2, 18/11/2026): alle tekst gaat door t(), die in het Nederlands exact de Nederlandse tekst teruggeeft.
// Wat de coach schreef en wat uit de databank komt (de naam van het schema, de training en de oefeningen, de tip van de
// coach) wordt niet vertaald.
vertaalPagina(document);
for (const kruisje of document.querySelectorAll('.modal-sluit')) kruisje.setAttribute('aria-label', t('Sluiten'));
volgBeeldjes();

// Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop in plaats van een lege pagina.
const inhoud = document.getElementById('inhoud');
const sessie = await startSessie(vereisSessie, inhoud);

const params = new URLSearchParams(location.search);
const programId = params.get('program');
const workoutId = params.get('workout');

// Lokale datum (nooit UTC-shift): de training hoort bij de dag van vandaag. Een training van gisteravond die nog bezig is,
// gaat na middernacht verder onder haar eigen datum; het beginscherm geeft die dag mee (open-training-model.js).
const datum = dagVoorTraining(params.get('datum'), { lees: (dag) => leesVanToestel(trainingSleutel(sessie.user.id, programId, workoutId, dag)) });
// Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag de training van klant A nooit onder klant B
// verschijnen of belanden.
const STATE_KEY = `mdk2-wo-${sessie.user.id}-${programId}-${workoutId}-${datum}`;

// De knop terug gaat naar de pagina van dit programma en noemt het zoals die pagina: "‹ Full Body". Heeft de klant maar één
// programma, dan heet die pagina gewoon Training.
function noemTerug(naam) { document.getElementById('terug').textContent = naam || t('Training'); }
if (programId) {
  document.getElementById('terug').href = `/app/programma.html?id=${encodeURIComponent(programId)}`;
  try { const net = JSON.parse(sessionStorage.getItem(PROGRAMMA_SLEUTEL) || 'null'); if (net?.id === programId) noemTerug(net.naam); } catch { /* de naam komt er na het laden */ }
}

const hoofdletter = (tekst) => tekst.charAt(0).toUpperCase() + tekst.slice(1);
function toonMelding(tekst, soort = '') {
  const el = document.getElementById('melding');
  el.className = soort ? `melding melding--${soort}` : 'melding';
  el.textContent = tekst;
}
const meldFout = (tekst) => toonMelding(tekst, 'fout');
const meldOk = (tekst) => toonMelding(tekst, 'ok');

// --- wat er op het toestel staat (de vorm staat in training-staat.js) ---------------------------------------------------
function leesVanToestel(sleutel) {
  let ruw = null;
  try { ruw = localStorage.getItem(sleutel); } catch { /* geen opslag: dan begint de training leeg */ }
  return leesTrainingStaat(ruw);
}
function bewaarState() { toestel.schrijf(state); }
// De klant vulde iets in of haalde iets weg: onthoud ook wanneer, want het beginscherm toont een training als bezig. Een
// melding die er nog stond ("Deze training is bewaard."), klopt dan niet meer en gaat weg.
function gewijzigd() {
  raakAan(state); bewaarState();
  if (document.getElementById('melding').textContent) toonMelding('');
}
const inWachtrij = (sessionId) => outbox.key(sessie.user.id, `workout-${datum}-${programId}-${workoutId}-${sessionId}`);
function leesState() {
  state = toestel.lees();
  state.sessionId ||= crypto.randomUUID();
  // Raakte de training al bij de server, dan is ze bewaard, ook als dat nog niet op het toestel staat.
  const bewaard = outbox.pending(sessie.user.id).find((entry) => entry.key === inWachtrij(state.sessionId) && entry.saved);
  if (bewaard) state.completedId = bewaard.saved.id;
}
// Dezelfde training staat ook open in de chat, in een ander venster of op een pagina die de klant later opende, en daar kwam
// iets bij (training-volgen.js, 27/12/2026). Dat is het nieuwste: het overzicht toont het, en ook het blad dat openligt, want
// dat vult anders de sets van toen in. Een vraag bij het afronden kijkt haar set na. Hier schrijft de pagina niets: dat doet
// enkel de klant.
function neemOver() {
  const sleutel = rijen[openIdx]?.sleutel;
  leesState();
  if (!schema) return;             // de pagina laadt nog
  workout = volgSchema(schema, state, opzoek);
  toonMelding(''); render(); kijkVraagNa();
  if (!modalStack.includes('modal-oefening')) return;
  const idx = rijen.findIndex((rij) => rij.sleutel === sleutel), blad = document.querySelector('#modal-oefening .modal'), hoogte = blad.scrollTop;
  if (idx < 0) { sluitModal('modal-oefening'); return; }
  openOefening(idx); blad.scrollTop = hoogte;
}
// Bewaren duurt even. Kwam er intussen elders iets bij, dan blijft dat staan als nog niet bewaard: het antwoord van de server
// hoort bij de training, niet bij de sets van toen. En nooit bij een volgende sessie.
function noteer(sessionId, velden) {
  toestel.kijk();
  if (state.sessionId !== sessionId) return;
  Object.assign(state, velden); bewaarState();
}

// Een andere training die niet bij de server raakte (de verbinding viel weg bij het afronden), gaat nu mee. De training
// van deze pagina niet: de klant kan er nog aan gewerkt hebben, dat regelt de knop Training afronden.
const dezeTraining = inWachtrij(leesVanToestel(STATE_KEY).sessionId);
try { await verstuurWachtende(outbox, sessie.user.id, { tabel: 'workout_logs', zonder: [dezeTraining] }); } catch { /* blijft in de wachtrij */ }
const toestel = volgTraining(STATE_KEY, neemOver);
let state;
leesState(); bewaarState();

// --- laden --------------------------------------------------------------------------------------------------------------
let alleOefeningen = [];           // de volledige lijst, met de eigen oefeningen van de coach
let bibliotheek = [];              // waaruit de klant kan kiezen (oefening-met-video.js)
let videoIndex = null;             // welke oefening een eigen video heeft, en dus een beeld
let zoeker = maakOefenzoeker([], null);
let historie = [];
let historieFout = '';
async function laadHistorie() {
  try { historie = await listAllRecords('workout_logs', { userId: sessie.user.id, to: datum }); }
  catch (err) { historieFout = t('Je vorige trainingen laden niet. {reden}', { reden: err.message }); }
}
async function laadBibliotheek() {
  const extra = laadOefeningExtra();
  try {
    const [vast, index] = await Promise.all([fetch('/data/exercises.json').then(async (res) => (res.ok ? (await res.json()).exercises : [])).catch(() => []), laadIndex()]);
    videoIndex = index;
    // Eigen oefeningen van de coach horen er ook bij; lukt die lezing niet, dan volstaat de vaste lijst. Laadt de vaste lijst niet, dan
    // vindt de pagina de eigen nog, zoals de chat: anders krijgt een getypte eigen oefening op elk scherm een ander nummer.
    const alle = voegCatalogusSamen(vast, await listCustomExercises().catch(() => [])), zonderLijst = !vast?.length;
    zoeker = maakOefenzoeker(alle, await extra, { zonderLijst });
    if (zonderLijst) return;
    alleOefeningen = alle;
    bibliotheek = teKiezen(alleOefeningen, index)
      .sort((a, b) => (a.spiergroep || '').localeCompare(b.spiergroep || '') || a.name_nl.localeCompare(b.name_nl));
  } catch { /* stil: de namen uit het schema volstaan als terugval */ }
}
// Programs is append-only: de nieuwste rij per program_id is de waarheid.
async function laadProgramma() {
  const programmas = (await listPrograms(sessie.user.id)).map((row) => row.data).filter(availableProgram), dit = programmas.find((p) => p.program_id === programId) || null;
  if (dit) noemTerug(programmas.length > 1 ? dit.program_name : '');
  return dit;
}

// --- de training ----------------------------------------------------------------------------------------------------------
let schema = null;                 // zoals de coach ze schreef: { workout_id, workout_name, workout_focus, duration_min, exercises: [plaatsen] }
let workout = null;                // zoals de klant ze ziet: dat schema, met wat hij al deed op de juiste plaats (volgSchema)
let rijen = [];                    // elke oefening zoals de klant ze ziet: die van het schema, dan wat hij toevoegde
const opzoek = (id, slot) => zoeker.vind(slot);
const volg = () => { workout = volgSchema(schema, state, opzoek); bewaarState(); };
const herlees = () => (rijen = oefeningenInTraining(workout, state, opzoek));
const logRij = (enkelAf = false) => trainingRij({ gebruiker: sessie.user.id, datum, programId, workout, staat: state, opzoek, valideer: validateWorkoutSet, valideerCardio: validateCardioSet, enkelAf });
const legeSet = () => ({ reps: '', kg: '', rpe: '', done: false });

// Wat er van deze training in de databank staat, als vingerafdruk. Een staat van voor 12/12/2026 kent die niet: dan
// geldt de bewaarde rij uit de historiek. Is ook die er niet, dan is het onbekend (null).
function opgeslagenVingerafdruk() {
  if (typeof state.opgeslagen === 'string') return state.opgeslagen;
  const rij = historie.find((r) => String(r.id) === String(state.completedId));
  return rij ? setsVingerafdruk(rij.data?.sets) : null;
}
// Staan er op dit toestel sets die nog niet in de bewaarde training zitten?
function heeftWijzigingen() {
  if (!state.completedId) return false;
  let nu;
  try { nu = setsVingerafdruk(logRij().data.sets); } catch { return true; }
  const oud = opgeslagenVingerafdruk();
  return oud === null ? setsBegonnen(rijen) > 0 : !zelfdeVingerafdruk(nu, oud);
}

// --- het overzicht ----------------------------------------------------------------------------------------------------------
const VINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function render() {
  herlees();
  document.getElementById('titel').textContent = workout.workout_name || workout.workout_id;
  document.getElementById('subtitel').textContent = [trainingZin(workout), datum === today() ? '' : t('Begonnen op {dag}', { dag: dagTekst(datum) })].filter(Boolean).join('. ');
  inhoud.innerHTML = rijen.length ? '<div id="oefening-lijst"></div>' : `<p class="training-leeg">${t('Er staan nog geen oefeningen in deze training.')}</p>`;
  const lijst = document.getElementById('oefening-lijst');
  for (const rij of rijen) lijst.append(oefeningKaart(rij));
  // Een oefening uit de oefenlijst erbij, tijdens of op het einde van de training. Na het bewaren niet meer.
  if (!state.completedId) {
    const erbij = document.createElement('button');
    erbij.type = 'button'; erbij.id = 'knop-oefening-erbij'; erbij.className = 'training-link oefening-erbij';
    erbij.textContent = t('+ Oefening toevoegen');
    erbij.addEventListener('click', () => openWissel(null));
    inhoud.append(erbij);
  }
  document.getElementById('afrond-balk').style.display = 'block';
  toonKnoppen();
}
// Eén oefening: haar beeld, de naam, het doel in één zin, en hoe ver de klant staat.
function oefeningKaart(rij) {
  const naam = rij.oefening.name_nl, totaal = setsTotaal(rij), gedaan = setsGedaan(rij), klaar = isKlaar(rij);
  const regels = rij.extra ? [t('Zelf toegevoegd')] : [doelZin(rij.slot, { cardio: rij.cardio }), rij.wissel ? t('In plaats van {naam}', { naam: rij.wissel.original_name }) : ''].filter(Boolean);
  const kaart = document.createElement('button');
  kaart.type = 'button'; kaart.className = `oefening-kaart${klaar ? ' klaar' : ''}`; kaart.dataset.exerciseIndex = String(rij.idx);
  kaart.setAttribute('aria-label', [t('{naam} loggen', { naam }), ...regels, t('{klaar} van {totaal} sets gedaan', { klaar: gedaan, totaal })].join(', '));
  kaart.innerHTML = `${beeldjeHtml(videoIndex, rij.oefening.id)}
    <span class="info"><span class="naam">${escapeHtml(naam)}</span>${regels.map((regel) => `<span class="doel">${escapeHtml(bijeen(regel))}</span>`).join('')}</span>
    ${klaar ? `<span class="stand">${VINK}</span>` : isBegonnen(rij) ? `<span class="stand">${t('{klaar} van {totaal}', { klaar: gedaan, totaal })}</span>` : ''}
    <span class="training-pijl" aria-hidden="true">›</span>`;
  kaart.addEventListener('click', () => openOefening(rij.idx));
  return kaart;
}

// De knoppen onderaan: verder met de volgende oefening, en afronden zodra er een set staat. Is alles af, dan is
// afronden de gele knop. Na het bewaren: enkel nog wat er gewijzigd is, of een nieuwe training.
let bezig = false;
function toonKnoppen() {
  const balk = document.getElementById('afrond-balk'), verder = document.getElementById('knop-verder'), afronden = document.getElementById('knop-afronden');
  const n = setsBegonnen(rijen), bewaard = Boolean(state.completedId), anders = bewaard && heeftWijzigingen(), eerst = bewaard ? null : verderMet(rijen);
  verder.hidden = bezig || !eerst;
  if (eerst) verder.textContent = rijen.some(isBegonnen) ? t('Verder met {naam}', { naam: eerst.oefening.name_nl }) : t('Begin met {naam}', { naam: eerst.oefening.name_nl });
  // Na het bewaren nog sets ingevuld of aangepast (12/12/2026): die gingen vroeger stil verloren. Nu bewaart dezelfde
  // knop ze in dezelfde training.
  afronden.hidden = !bezig && (bewaard ? !anders : n === 0);
  afronden.disabled = bezig;
  afronden.classList.toggle('knop--stil', !bezig && Boolean(eerst));
  afronden.textContent = bezig ? t('Bezig…')
    : bewaard ? meervoud(n, 'Wijzigingen bewaren (1 set)', 'Wijzigingen bewaren ({n} sets)')
      : meervoud(n, 'Training afronden (1 set)', 'Training afronden ({n} sets)');
  document.getElementById('new-workout-session')?.remove();
  if (bewaard && !anders && !bezig) {
    document.getElementById('knop-oefening-erbij')?.remove();
    if (!document.getElementById('melding').textContent) meldOk(t('Deze training is bewaard.'));
    const nieuw = document.createElement('button');
    nieuw.type = 'button'; nieuw.id = 'new-workout-session'; nieuw.className = 'knop knop--stil';
    nieuw.textContent = t('Nog een sessie registreren');
    nieuw.onclick = () => {
      state = { ...leesTrainingStaat(null), sessionId: crypto.randomUUID() };
      volg(); toonMelding(''); render();
    };
    afronden.after(nieuw);
  }
  balk.style.display = rijen.length ? 'block' : 'none';
  document.querySelector('.training-scherm').classList.toggle('twee-knoppen', !verder.hidden && !afronden.hidden);
}

// --- het blad van één oefening ------------------------------------------------------------------------------------------------
// De namen van de invulvakken, voor wie de telefoon laat voorlezen.
const SET_LABELS = { min: 'Set {n} minuten', km: 'Set {n} kilometers', reps: 'Set {n} herhalingen', kg: 'Set {n} gewicht in kilogram', rpe: 'Set {n} hoe zwaar' };
const KALENDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const SPEEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
let openIdx = 0;                   // welke oefening het blad toont

function openOefening(idx, { schuif = false } = {}) {
  if (!herlees()[idx]) return;
  openIdx = idx;
  // De vakken bestaan pas als de klant de oefening opent: zoveel sets als het schema vraagt, leeg.
  const sleutel = rijen[idx].sleutel;
  if (!Array.isArray(state.sets[sleutel])) {
    state.sets[sleutel] = Array.from({ length: Math.max(1, Number(rijen[idx].slot?.sets) || 1) }, legeSet);
    herlees();
  }
  const rij = rijen[idx], { oefening: ex, slot, wissel, extra, cardio, sets } = rij, naam = ex.name_nl, volgende = rijen[idx + 1];
  const { notes: tip } = slot ? prescriptionDetails(slot) : { notes: '' }, spieren = spierenZin(ex);
  const vorige = previousPerformance(historie, vorigeVan(ex), { excludeId: state.completedId });
  const body = document.getElementById('oefening-body');
  body.innerHTML = `<div class="oefenblad-inhoud">
    <div class="oefenblad-kop">
      <div>
        <h2 class="titel${naam.length > 18 ? ' lang' : ''}">${escapeHtml(naam)}</h2>
        ${extra ? `<p class="oefenblad-onder">${t('Zelf toegevoegd')}</p>` : ''}
        ${spieren ? `<p class="oefenblad-onder oefenblad-spieren">${escapeHtml(spieren)}</p>` : ''}
      </div>
      ${uitlegKnop(ex)}
    </div>
    ${wissel ? `<div class="oefenblad-wissel"><p>${escapeHtml(tip ? t('In plaats van {naam}, enkel vandaag. De tip hoort daarbij.', { naam: wissel.original_name }) : t('In plaats van {naam}, enkel vandaag.', { naam: wissel.original_name }))}</p><button type="button" id="wissel-terug">${t('Terugzetten')}</button></div>` : ''}
    ${tipHtml(tip)}
    ${vorige ? `<section class="oefenblad-vorige">
      <div class="vorige-regel">
        <div><p class="vorige-wanneer">${escapeHtml(t('Vorige keer, {dag}', { dag: dagTekst(vorige.date, today()) }))}</p><p class="vorige-sets">${escapeHtml(setsInRegel(vorige.sets))}</p></div>
        <button class="historiek-knop" id="knop-historiek" type="button" aria-label="${escapeHtml(t('Alle vorige keren van {naam}', { naam }))}">${KALENDER}</button>
      </div>
      <button class="zelfde-knop" id="knop-zelfde" type="button">${t('Zelfde invullen')}</button>
    </section>` : `<p class="oefenblad-nog-niet">${escapeHtml(historieFout || t('Nog geen vorige keer.'))}</p>`}
    <div class="set-rij kop" aria-hidden="true"><span>${t('Set')}</span><span>${cardio ? t('Minuten') : t('Herhalingen')}</span><span>${cardio ? 'Km' : 'Kg'}</span><span>${t('Hoe zwaar')}</span></div>
    <div id="set-lijst"></div>
    <textarea id="oefening-notitie" class="oefenblad-notitie" rows="2" maxlength="1900" aria-label="${t('Notitie bij deze oefening')}" placeholder="${t('Bijvoorbeeld: voelde zwaar')}" ${state.notes[sleutel] ? '' : 'hidden'}>${escapeHtml(state.notes[sleutel] || '')}</textarea>
    </div>
    <div class="oefenblad-onderaan">
    <p class="set-error" id="oefenblad-fout" role="alert"></p>
    <button class="knop" id="knop-volgende" type="button"></button>
    <div class="oefenblad-voet" id="oefenblad-voet">
      <button type="button" id="knop-set-erbij" aria-label="${t('Een set erbij')}">${t('+ Set')}</button>
      <button type="button" id="knop-notitie">${t('Notitie')}</button>
      ${extra ? `<button type="button" id="knop-extra-weg" aria-label="${t('Deze oefening weghalen')}">${t('Weghalen')}</button>` : `<button type="button" id="knop-wissel">${t('Wissel oefening')}</button>`}
      <button type="button" data-sluit aria-label="${t('Terug naar het overzicht')}">${t('Overzicht')}</button>
    </div></div>`;

  const lijst = document.getElementById('set-lijst'), hoofdknop = document.getElementById('knop-volgende'), zelfde = document.getElementById('knop-zelfde');
  const kop = body.querySelector('.set-rij.kop');
  // Wat er na elke wijziging mee verandert: de hoofdknop, "Zelfde invullen" en de knoppen onder het overzicht.
  const werkBij = () => {
    hoofdknop.textContent = volgende ? t('Volgende: {naam}', { naam: volgende.oefening.name_nl })
      : !state.completedId ? t('Training afronden') : heeftWijzigingen() ? t('Wijzigingen bewaren') : t('Klaar');
    if (zelfde) zelfde.disabled = !zelfdeInvullen(sets.map((set) => ({ ...set })), vorige.sets, cardio);
    document.getElementById('oefenblad-fout').textContent = '';
    toonKnoppen();
  };
  const tekenSets = () => {
    const metWeg = sets.length > (Number(slot?.sets) || 1);
    kop.classList.toggle('met-weg', metWeg);
    lijst.replaceChildren(...sets.map((_, i) => setRij(rij, i, { vorige: vorige?.sets, metWeg, werkBij, herteken: tekenSets })));
    werkBij();
  };
  tekenSets();

  zelfde?.addEventListener('click', () => { if (zelfdeInvullen(sets, vorige.sets, cardio)) { gewijzigd(); tekenSets(); } });
  document.getElementById('knop-historiek')?.addEventListener('click', () => openHistoriek(rij));
  document.getElementById('knop-oefenbeeld')?.addEventListener('click', () => openOefenbeeld(ex));
  vulVenster(body.querySelector('.oefenblad-venster'), ex);
  volgTip(body.querySelector('button.oefenblad-tip'), tip);
  document.getElementById('knop-set-erbij').addEventListener('click', () => {
    sets.push(legeSet()); bewaarState(); tekenSets();
    lijst.querySelector('.set-rij:last-child input')?.focus();
  });
  const notitie = document.getElementById('oefening-notitie');
  notitie.addEventListener('input', () => { state.notes[sleutel] = notitie.value; bewaarState(); });
  document.getElementById('knop-notitie').addEventListener('click', () => { notitie.hidden = false; notitie.focus(); });
  document.getElementById('knop-wissel')?.addEventListener('click', () => openWissel(idx));
  document.getElementById('wissel-terug')?.addEventListener('click', () => zetWisselTerug(idx));
  document.getElementById('knop-extra-weg')?.addEventListener('click', () => { if (isBegonnen(rij)) vraagWeghalen(rij); else haalExtraWeg(extra); });
  hoofdknop.addEventListener('click', () => {
    if (volgende) { render(); openOefening(idx + 1, { schuif: true }); return; }
    // Nog nergens iets ingevuld: dan valt er niets af te ronden, en dat staat hier meteen.
    if (!state.completedId && !setsBegonnen(herlees())) { document.getElementById('oefenblad-fout').textContent = t('Vul eerst minstens één set in.'); return; }
    sluitModal('modal-oefening'); render(); rondAf();
  });

  openModal('modal-oefening');
  document.querySelector('#modal-oefening .modal').scrollTop = 0;
  if (schuif) { body.classList.remove('schuif-in'); void body.offsetWidth; body.classList.add('schuif-in'); }
}
// "Uitleg": de eigen video met de uitvoering, of de tekening. Onder het woord speelt ze al in het klein; een tik opent de
// grote uitleg. Een eigen oefening van de coach heeft geen beeld, maar kan een adres dragen: dan staat er enkel de knop.
function uitlegKnop(ex) {
  const naam = escapeHtml(t('Uitleg bij {naam}', { naam: ex.name_nl })), kop = `<span class="oefenblad-uitleg-kop">${SPEEL}${t('Uitleg')}</span>`;
  if (beeldAdres(videoIndex, ex.id) || ex.art) return `<button type="button" class="oefenblad-uitleg" id="knop-oefenbeeld" aria-label="${naam}">${kop}<span class="oefenblad-venster" aria-hidden="true"></span></button>`;
  return ex.demo_url ? `<a class="oefenblad-uitleg" href="${escapeHtml(ex.demo_url)}" target="_blank" rel="noopener" aria-label="${naam}">${kop}</a>` : '';
}
// Het venster in dat vakje: de korte video, met haar eerste beeld tot ze geladen is. Heeft de oefening er geen, dan de
// tekening, zoals in de grote uitleg.
async function vulVenster(venster, ex) {
  if (!venster || await toonKleineVideo(venster, ex.id, { poster: beeldAdres(videoIndex, ex.id) || '' }) || !venster.isConnected) return;
  venster.classList.add('oefenblad-venster--tekening');
  await toonAnimatie(venster, ex.art);
}
// De tip van de coach. Een lange tip staat er in het kort (kortTip), met "Meer" erachter; een tik klapt ze open of dicht.
const tipZin = (tekst) => escapeHtml(t('Tip van je coach: {tip}', { tip: tekst }));
function tipHtml(tip) {
  const heel = tip.trim(), kort = kortTip(heel);
  if (!heel) return '';
  return kort ? `<button type="button" class="oefenblad-tip" aria-expanded="false">${tipZin(kort)} <span>${t('Meer')}</span></button>` : `<p class="oefenblad-tip">${tipZin(heel)}</p>`;
}
function volgTip(knop, tip) {
  knop?.addEventListener('click', () => {
    const open = knop.getAttribute('aria-expanded') !== 'true', heel = tip.trim();
    knop.setAttribute('aria-expanded', String(open));
    knop.innerHTML = `${tipZin(open ? heel : kortTip(heel))} <span>${open ? t('Minder') : t('Meer')}</span>`;
  });
}

// Eén set. In een leeg vak staat in het grijs het cijfer van vorige keer, anders dat van het schema, zonder "bv." ervoor
// (Max, 23/12/2026); de app vult zelf nooit iets in. Staat het ene getal er en het andere niet, dan krijgt dat vak een dunne
// gele rand zodra de klant uit die set is, met "vul in" als er geen cijfer is. De dikke rand is voor het vak waar hij in typt
// (training.css, 24/12/2026).
function setRij(rij, i, { vorige, metWeg, werkBij, herteken }) {
  const { cardio, slot, sets } = rij, set = sets[i], n = i + 1, velden = cardio ? ['min', 'km'] : ['reps', 'kg'];
  const voorbeeld = voorbeeldVoor(i, { slot, vorige, cardio }), weg = i >= (Number(slot?.sets) || 1);
  const el = document.createElement('div');
  el.className = `set-rij${metWeg ? ' met-weg' : ''}`;
  el.innerHTML = `
    <button type="button" class="set-num" aria-label="${escapeHtml(t('Set {n}: neem het voorbeeld over', { n }))}">${n}</button>
    ${[...velden, 'rpe'].map((veld) => `<input type="text" inputmode="${veld === 'reps' ? 'numeric' : 'decimal'}" enterkeyhint="next" autocomplete="off" maxlength="8" data-veld="${veld}" aria-describedby="set-fout-${i}">`).join('')}
    ${weg ? `<button type="button" class="set-verwijder" data-verwijder aria-label="${escapeHtml(t('Set {n} weghalen', { n }))}">×</button>` : ''}
    <p class="set-error" id="set-fout-${i}" role="status"></p>`;
  const vakken = [...el.querySelectorAll('input')], fout = el.querySelector('.set-error');
  for (const veld of vakken) veld.setAttribute('aria-label', t(SET_LABELS[veld.dataset.veld], { n: i + 1 }));
  const toon = () => {
    const mist = ontbreekt(set, cardio);
    for (const vak of vakken) {
      const veld = vak.dataset.veld;
      vak.classList.toggle('ontbreekt', veld === mist);
      vak.placeholder = veld === 'rpe' ? t('1 tot 10') : naarVak(voorbeeld[veld]) || (veld === mist ? t('vul in') : '');
      vak.classList.toggle('vul-in', veld === mist && !voorbeeld[veld]);
    }
  };
  for (const vak of vakken) {
    const veld = vak.dataset.veld;
    vak.value = naarVak(set[veld]);
    // Staat er al een getal, dan typ je er gewoon over, zoals bij de portie op Voeding.
    vak.addEventListener('focus', () => vak.select());
    vak.addEventListener('input', () => {
      set[veld] = uitVak(vak.value);
      vak.removeAttribute('aria-invalid'); fout.textContent = '';
      gewijzigd(); toon(); werkBij();
    });
    // Klopt een getal niet, dan staat er meteen onder wat je moet doen, niet pas bij het afronden.
    vak.addEventListener('change', () => {
      if (!String(set[veld] ?? '')) return;
      try { leesVeld(veld, set[veld]); } catch (error) { vak.setAttribute('aria-invalid', 'true'); fout.textContent = error.message; }
    });
    // Enter gaat naar het volgende vak en vult niets in.
    vak.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const alle = [...document.querySelectorAll('#set-lijst input')], verder = alle[alle.indexOf(vak) + 1];
      if (verder) verder.focus(); else vak.blur();
    });
  }
  // Een tik op het nummer neemt het voorbeeld over voor wat nog leeg is: van "8-10" de 8.
  el.querySelector('.set-num').addEventListener('click', () => {
    let over = false;
    for (const veld of velden) if (!String(set[veld] ?? '') && voorbeeld[veld]) { set[veld] = voorbeeld[veld]; over = true; }
    if (!over) return;
    for (const vak of vakken) vak.value = naarVak(set[vak.dataset.veld]);
    gewijzigd(); toon(); werkBij();
  });
  // Alleen wat de klant er zelf bijzette, mag hij ook weer weghalen; aan het schema van de coach raakt hij niet.
  el.querySelector('[data-verwijder]')?.addEventListener('click', () => { sets.splice(i, 1); gewijzigd(); herteken(); });
  toon();
  return el;
}

// Een oefening die de klant zelf toevoegde, weghalen. Staan er al sets in, dan vraagt de app het eerst.
function haalExtraWeg(extra) {
  verwijderExtra(state, extra.id); gewijzigd();
  sluitModal('modal-oefening'); render();
}
function vraagWeghalen(rij) {
  const voet = document.getElementById('oefenblad-voet');
  voet.innerHTML = `<p>${escapeHtml(t('{naam} weghalen? Je ingevulde sets gaan mee weg.', { naam: rij.oefening.name_nl }))}</p><button type="button" data-weg>${t('Weghalen')}</button><button type="button" data-blijf>${t('Laten staan')}</button>`;
  voet.querySelector('[data-weg]').addEventListener('click', () => haalExtraWeg(rij.extra));
  voet.querySelector('[data-blijf]').addEventListener('click', () => openOefening(rij.idx));
  voet.querySelector('[data-blijf]').focus({ preventScroll: true });
}

// --- de vorige keren en de uitleg ------------------------------------------------------------------------------------------------
function openHistoriek({ oefening: ex }) {
  const sessies = exerciseHistory(historie, vorigeVan(ex), { excludeId: state.completedId }), beste = heaviestSet(sessies);
  const dag = (iso) => dagTekst(iso, today());
  document.getElementById('historiek-body').innerHTML = `
    <h2 class="titel">${escapeHtml(ex.name_nl)}</h2>
    <p class="sub">${t('Vorige keren')}</p>
    ${historieFout ? `<p class="leeg">${escapeHtml(historieFout)}</p>` : ''}
    ${beste && beste.kg > 0 ? `<p class="historiek-record"><span class="lbl">${escapeHtml(t('Je zwaarste set, {dag}', { dag: dag(beste.date) }))}</span>${escapeHtml(setTekst(beste))}</p>` : ''}
    ${sessies.length ? `<div class="historiek-lijst">${sessies.map(({ date, sets }) => `<div class="historiek-sessie"><span class="datum">${escapeHtml(hoofdletter(dag(date)))}</span><p class="sets">${escapeHtml(setsInRegel(sets))}</p>${zwaarteInRegel(sets) ? `<p class="zwaarte">${escapeHtml(zwaarteInRegel(sets))}</p>` : ''}</div>`).join('')}</div>`
    : historieFout ? '' : `<p class="leeg">${t('Na je eerste keer staan je cijfers hier.')}</p>`}`;
  openModal('modal-historiek');
}
// Heeft de oefening een eigen video (data/exercise-video), dan die met de uitleg eronder (oefenvideo.js). Anders de
// animatie groot. Lukt die niet en staat de tekening van Workout Guide er, dan met de verplichte bronvermelding
// (CC BY-SA 4.0). Laadt er niets (geen verbinding), dan staat dat er.
function openOefenbeeld(ex) {
  document.getElementById('oefenbeeld-body').innerHTML = `<h2 class="titel">${escapeHtml(ex.name_nl)}</h2><div id="oefenbeeld-plek"></div>`;
  const plek = document.getElementById('oefenbeeld-plek');
  const toonBeeld = async () => {
    plek.innerHTML = `<div class="oefenbeeld-groot" id="oefenbeeld-groot"></div>${ex.image_note ? `<p class="oefenbeeld-notitie">${escapeHtml(ex.image_note)}</p>` : ''}`;
    const groot = document.getElementById('oefenbeeld-groot'), getoond = await toonAnimatie(groot, ex.art);
    if (!groot.isConnected) return;
    if (!getoond) plek.innerHTML = `<p class="leeg">${t('De uitleg laadt niet. Kijk je verbinding na en probeer opnieuw.')}</p>`;
    else if (getoond === 'tekening' && bronvermeldingHtml(ex.art)) plek.insertAdjacentHTML('beforeend', `<p class="oefenbeeld-bron">${bronvermeldingHtml(ex.art)}</p>`);
  };
  toonOefenvideo(plek, ex.id, { titel: ex.name_nl }).then((getoond) => { if (!getoond && plek.isConnected) toonBeeld(); });
  openModal('modal-oefenbeeld');
}

// --- een andere oefening, enkel vandaag: het schema zelf blijft ongewijzigd ----------------------------------------------------------
// Met idx = null kiest de klant een oefening om toe te voegen in plaats van een om te wisselen.
function openWissel(idx) {
  const huidig = idx === null ? null : rijen[idx].oefening, kiesbaar = new Set(bibliotheek);
  // Wat erop lijkt, staat bovenaan (data/oefening-extra.json); alleen wat ook in de lijst staat om te kiezen.
  const lijkt = huidig ? zoeker.gelijkaardige(huidig.id).filter((e) => kiesbaar.has(e)) : [];
  const kies = (e) => (huidig ? pasWisselToe(idx, e) : voegOefeningToe(e));
  const body = document.getElementById('wissel-body');
  body.innerHTML = `
    <h2 class="titel zoek-blad-kop">${huidig ? t('Wissel oefening') : t('Oefening toevoegen')}</h2>
    ${huidig ? `<p class="sub zoek-blad-bij">${escapeHtml(t('In plaats van {naam}, enkel vandaag.', { naam: huidig.name_nl }))}</p>` : ''}
    ${lijkt.length ? `<section class="lijkt-hierop zoek-blad-bij" aria-labelledby="lijkt-kop"><h3 id="lijkt-kop">${t('Lijkt hierop')}</h3></section>` : ''}
    <input type="text" class="wissel-zoek" id="wissel-zoek" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${t('Zoek een oefening op naam, spier of materiaal')}" placeholder="${t('Zoek op naam, spier of materiaal')}">
    <div class="wissel-lijst zoek-blad-lijst" id="wissel-lijst"></div>`;
  const rijVoor = (e) => {
    const rij = document.createElement('button');
    rij.type = 'button'; rij.className = 'wissel-item'; rij.setAttribute('aria-label', t('{naam} kiezen', { naam: e.name_nl }));
    rij.innerHTML = `${beeldjeHtml(videoIndex, e.id)}<span class="info"><span class="naam">${escapeHtml(e.name_nl)}</span><span class="sub">${escapeHtml(spierenZin(e))}</span></span>`;
    rij.addEventListener('click', () => kies(e));
    return rij;
  };
  body.querySelector('.lijkt-hierop')?.append(...lijkt.map(rijVoor));
  const lijstEl = document.getElementById('wissel-lijst'), zoekEl = document.getElementById('wissel-zoek');
  const toonLijst = () => {
    const query = zoekEl.value.trim(), anderen = huidig ? bibliotheek.filter((e) => e.id !== huidig.id) : bibliotheek;
    // Met een zoekvraag: de beste treffer eerst (naam, spier of materiaal, ook in het Nederlands). Zonder: eerst de
    // oefeningen voor dezelfde spiergroep, want daar zit het alternatief meestal.
    const items = (query ? zoekOefeningen(anderen, query, { vertaal: t })
      : huidig ? [...anderen.filter((e) => e.spiergroep === huidig.spiergroep), ...anderen.filter((e) => e.spiergroep !== huidig.spiergroep)] : anderen).slice(0, 60);
    if (items.length) lijstEl.replaceChildren(...items.map(rijVoor));
    else lijstEl.innerHTML = `<p class="leeg">${bibliotheek.length ? t('Niets gevonden. Probeer een ander woord, bijvoorbeeld een spier of een toestel.') : t('De oefeningen laden niet. Kijk je verbinding na en open de training opnieuw.')}</p>`;
    // Een andere zoekterm geeft een andere lijst: die begint bovenaan, niet waar de vorige stond.
    lijstEl.scrollTop = 0;
  };
  zoekEl.addEventListener('input', toonLijst);
  zoekEl.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); zoekEl.blur(); } });
  toonLijst();
  openModal('modal-wissel');
  if (!huidig) document.querySelector('#modal-wissel .modal').setAttribute('aria-label', t('Oefening toevoegen'));
  // Bij het wisselen niet meteen een toetsenbord: dat zou "Lijkt hierop" wegduwen.
  if (!lijkt.length) zoekEl.focus();
}
// De gekozen oefening komt onderaan de training; het blad om sets te loggen gaat meteen open.
function voegOefeningToe(oefening) {
  voegExtraToe(state, oefening, crypto.randomUUID()); bewaarState();
  sluitModal('modal-wissel'); render(); openOefening(rijen.length - 1);
}
// Al ingevulde sets en de notitie verhuizen mee naar de sleutel van de andere oefening.
function verhuis(idx, pasAan) {
  const oud = rijen[idx].sleutel;
  pasAan();
  const nieuw = herlees()[idx].sleutel;
  if (oud !== nieuw) for (const deel of [state.sets, state.notes]) if (deel[oud]) { deel[nieuw] = deel[oud]; delete deel[oud]; }
  gewijzigd();
}
function pasWisselToe(idx, oefening) {
  const origineel = slotOefening(workout, { swaps: {} }, idx, opzoek);
  verhuis(idx, () => { state.swaps[idx] = { exercise: oefening, original_id: origineel.id, original_name: origineel.name_nl }; });
  sluitModal('modal-wissel'); render(); openOefening(idx);
}
function zetWisselTerug(idx) {
  if (!state.swaps[idx]) return;
  verhuis(idx, () => { delete state.swaps[idx]; });
  render(); openOefening(idx);
}

// --- de bladen: enkel het bovenste blad is te bedienen, het scherm eronder ligt stil ------------------------------------
const modalStack = [];
const modalTriggers = new Map();
const previousInert = new Map();
let previousOverflow = '';
const modalLabels = {'modal-oefening': 'Oefening loggen', 'modal-wissel': 'Wissel oefening', 'modal-historiek': 'Historiek van deze oefening', 'modal-oefenbeeld': 'Uitleg bij deze oefening', 'modal-klaar': 'Training afgerond'};
const focusable = modal => [...modal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),video[controls],[tabindex="0"]:not([data-wachter])')].filter(el => el.getClientRects().length);
function syncModals() {
  const top = modalStack.at(-1);
  document.querySelectorAll('.modal-achtergrond').forEach(modal => {
    const active = modal.id === top;
    modal.setAttribute('aria-hidden',String(!active));
    modal.querySelector('.modal').setAttribute('aria-modal',String(active));
  });
  for(const child of document.body.children) {
    if(top) {if(!previousInert.has(child))previousInert.set(child,child.inert);child.inert=child.id !== top;}
    else if(previousInert.has(child))child.inert=previousInert.get(child);
  }
  if(!top){previousInert.clear();document.body.style.overflow=previousOverflow;}
}
function focusModal(modal) {
  const first=focusable(modal)[0] || modal.querySelector('.modal');
  first.focus({preventScroll:true});
}
function openModal(id) {
  const modal=document.getElementById(id);
  // Al open en er ligt een ander blad bovenop (neemOver): dat houdt de aandacht, en het vak waarin de klant zoekt blijft actief.
  if(modalStack.includes(id)&&modalStack.at(-1)!==id)return;
  if(!modalStack.includes(id)) {
    if(!modalStack.length)previousOverflow=document.body.style.overflow;
    const trigger=document.activeElement;
    modalTriggers.set(id,{element:trigger,exerciseIndex:trigger?.dataset?.exerciseIndex});
    modalStack.push(id);
  }
  const dialog=modal.querySelector('.modal');
  dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label',t(modalLabels[id]));dialog.tabIndex=-1;
  document.activeElement?.blur();
  modal.classList.add('actief');
  document.body.style.overflow='hidden';
  syncModals();focusModal(modal);
}
function sluitModal(id) {
  const index=modalStack.indexOf(id);if(index===-1)return;
  document.activeElement?.blur();
  const closing=modalStack.splice(index);
  closing.forEach(key=>document.getElementById(key).classList.remove('actief'));
  // Een video in een gesloten venster speelt niet verder (de uitlegvideo heeft geen lus maar wel bediening).
  closing.forEach(key=>document.getElementById(key).querySelectorAll('video').forEach(video=>video.pause()));
  const trigger=modalTriggers.get(id),eronder=modalStack.at(-1);closing.forEach(key=>modalTriggers.delete(key));
  syncModals();
  // Het blad na de training: wie het sluit (de knop, het kruisje, ernaast tikken, Escape), gaat naar het beginscherm.
  if(closing.includes('modal-klaar'))naarBeginscherm();
  queueMicrotask(()=>{
    const top=modalStack.at(-1);
    // Ging er meteen een ander blad open (een oefening toegevoegd), dan gaat de klant daarna terug naar waar hij voor dit blad was.
    if(top&&top!==eronder)modalTriggers.set(top,trigger);
    let target=trigger?.element;
    if(!target?.isConnected && trigger?.exerciseIndex !== undefined)target=document.querySelector(`[data-exercise-index="${trigger.exerciseIndex}"]`);
    // Opnieuw getekend (zoals de knop om een oefening toe te voegen): dezelfde knop op haar id terugvinden.
    if(!target?.isConnected && trigger?.element?.id)target=document.getElementById(trigger.element.id);
    if(target?.isConnected && !target.closest('[inert]') && (!top || document.getElementById(top).contains(target)))target.focus({preventScroll:true});
    else if(top)focusModal(document.getElementById(top));
    else {const main=document.querySelector('main');main.tabIndex=-1;main.focus({preventScroll:true});}
  });
}
// De klant sluit een blad zelf: het overzicht toont de nieuwe stand, en de oefening waar hij net aan bezig was, licht op.
function sluitBlad(id) {
  sluitModal(id);
  render();
  if (id === 'modal-oefening' && rijen[openIdx] && isBegonnen(rijen[openIdx])) markeerNieuw(document.querySelector(`.oefening-kaart[data-exercise-index="${openIdx}"]`));
}
// Het wisselvenster blijft boven het toetsenbord staan (zoek-blad.js).
volgZoekBladen([document.getElementById('modal-wissel')]);
// Het oefenblad schuift mee boven het toetsenbord, en het vak waarin je typt blijft in beeld (sheet-keyboard.js).
const oefenLaag = document.getElementById('modal-oefening');
volgToetsenbord(oefenLaag.querySelector('.modal'), { laag: oefenLaag, attribuut: 'class', isOpen: () => oefenLaag.classList.contains('actief'), veldInBeeld: true });
document.querySelectorAll('.modal-achtergrond').forEach(modal=>{
  modal.querySelector('.modal').setAttribute('role','dialog');
  modal.querySelector('.modal').setAttribute('aria-label',t(modalLabels[modal.id]));
  bijTikNaast(modal,()=>sluitBlad(modal.id));
  modal.addEventListener('click',event=>{if(event.target.closest('[data-sluit]'))sluitBlad(modal.id);});
  // De wachter staat onderaan in het blad, en de browser schuift ernaartoe: het blad moet mee terug, dus zonder preventScroll.
  modal.querySelector('[data-wachter]')?.addEventListener('focus',()=>focusable(modal)[0]?.focus());
});
document.addEventListener('keydown',event=>{
  const id=modalStack.at(-1);if(!id)return;
  if(event.key==='Escape'){event.preventDefault();sluitBlad(id); return;}
  if(event.key!=='Tab')return;
  const modal=document.getElementById(id);const items=focusable(modal);
  if(!items.length){event.preventDefault();focusModal(modal);return;}
  const first=items[0],last=items.at(-1),nu=document.activeElement;
  // De knoppen in een video (spelen, tijdsbalk, volledig scherm) kent de pagina niet: vooruit stapt de browser daar zelf door,
  // en wie er voorbij is, komt bij de wachter en begint weer vooraan. Achteruit gaat de pagina zelf naar wat voor de video
  // staat: Safari slaat gewone knoppen over, en zou zo uit het venster lopen.
  if(nu?.matches('video[controls]')){if(event.shiftKey){event.preventDefault();items.at(items.indexOf(nu)-1).focus();}return;}
  if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){event.preventDefault();last.focus();}
  else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){event.preventDefault();first.focus();}
});

// --- na het afronden: de lichaamsfiguur met wat er getraind is (16/11) ------
// Wens van Maxime: de figuur van Progressie tonen wanneer de klant klaar is met een training; wie dat scherm
// sluit, komt op het beginscherm. De figuur kleurt naar deze ene training.
// Het lichaam (man of vrouw) volgt sinds 19/11/2026 één regel, dezelfde als op Progressie (lichaam-model.js):
// de eigen keuze bij het account, anders het geslacht van "Over jou", anders een oude keuze op dit toestel,
// anders man. Tot die regel gelezen is (bij het laden van de pagina, zie onderaan), geldt wat dit toestel al weet.
const naarBeginscherm = () => location.replace('/app/?workout=opgeslagen');
let lichaam = lokaalLichaam();
let lichaamGekozen = false;
const spierkaarten = new Map();
function laadSpierkaart(model = lichaam) {
  if (!spierkaarten.has(model)) {
    spierkaarten.set(model, (async () => {
      try { const antwoord = await fetch(`/data/spierkaart/${model}.json`); const kaart = antwoord.ok ? await antwoord.json() : null; if (geldigeKaart(kaart)) return kaart; }
      catch { /* zonder figuur geen blad */ }
      // Niet gelukt: een volgende vraag probeert het opnieuw.
      spierkaarten.delete(model);
      return null;
    })());
  }
  return spierkaarten.get(model);
}
// De figuur, of null als ze er niet op tijd is.
const wachtOpFiguur = () => Promise.race([laadSpierkaart(), new Promise((klaar) => setTimeout(() => klaar(null), 2500))]);
// Geeft false als er niets te tonen valt (alleen cardio, geen figuur, een trage verbinding): dan gaat de klant
// meteen naar het beginscherm, zoals voorheen.
let tekenKlaar = null;
function toonKlaar(rij, kaart) {
  const stand = spierenVanWorkout(rij, alleOefeningen);
  if (!kaart || !stand.getraind.length) return false;
  // Onder de figuur: de nieuwe records van deze training, dan pas de sets per spier. Lukt het rekenen niet, dan
  // staat het blad er zonder records.
  let records = [];
  try { records = recordsVanWorkout(metBekendeIds(historie, zoeker), rij); } catch { records = []; }
  // Na een keuze van het lichaam wordt het blad opnieuw getekend: dan zonder de opkomst en zonder confetti.
  tekenKlaar = (kaart, stil = false) => {
    const body = document.getElementById('klaar-body');
    body.classList.toggle('klaar-venster--stil', stil);
    body.innerHTML = klaarHtml({ naam: rij.data?.workout_name, kaart, ...stand, records, oefeningen: oefeningenVanWorkout(rij), lichaam, volume: workoutVolume(rij) });
  };
  tekenKlaar(kaart);
  openModal('modal-klaar');
  return true;
}
// De keuze Man / Vrouw onder de figuur: de klant zet het op het moment zelf recht. De keuze gaat naar zijn
// account (en blijft op dit toestel staan als dat niet lukt), zodat Progressie en het volgende blad volgen.
document.getElementById('klaar-body').addEventListener('click', async (event) => {
  const knop = event.target.closest('[data-lichaam]');
  if (!knop || !tekenKlaar) return;
  const gekozen = knop.dataset.lichaam === 'vrouw' ? 'vrouw' : 'man';
  if (gekozen === lichaam) return;
  const kaart = await laadSpierkaart(gekozen);
  if (!kaart) return;
  lichaam = gekozen; lichaamGekozen = true;
  bewaarLichaam(gekozen);
  tekenKlaar(kaart, true);
  document.querySelector(`#klaar-body [data-lichaam="${gekozen}"]`)?.focus({ preventScroll: true });
});

// --- afronden --------------------------------------------------------------------------------------------------------------
// De sessie die de klant hier afrondde en waarvan het blad met de spieren nog moet komen.
let bladVolgt = null;
async function rondAf() {
  toestel.kijk();
  if (bezig || (state.completedId && !heeftWijzigingen())) return;
  toonMelding('');
  // Eerst wat er ontbreekt: een set met herhalingen en zonder gewicht (of omgekeerd) verdwijnt nooit stil. De app vraagt
  // ernaar, één set per keer (set-vraag.js). Sluit de klant die vraag, of veranderde hij die set intussen elders, dan is er niets
  // afgerond en niets weg.
  if (onvolledigeSets(herlees()).length) {
    const volledig = await vraagOntbrekend({
      oefeningen: herlees, sessie: () => state.sessionId, bewaar: gewijzigd, isLichaamsgewicht: (id) => zoeker.isLichaamsgewicht(id),
      bewaard: () => Boolean(state.completedId),
    });
    render();
    if (!volledig) return;
  }
  let rij;
  try { rij = logRij(); } catch (error) { meldFout(error.message); return; }
  if (!rij.data.sets.length) { meldFout(t('Vul eerst minstens één set in.')); return; }
  const bijwerken = Boolean(state.completedId);
  const operationKey = `workout-${datum}-${programId}-${workoutId}-${state.sessionId}`;
  const { sessionId } = state, afgerond = Date.now();
  // Een bijwerking van training `id`. Tot het antwoord er is, weet het toestel niet of ze aankwam.
  const werkBij = (id) => { noteer(sessionId, { completedId: id, opgeslagen: ONBEKEND }); return saveRecord('workout_logs', { ...rij, id }); };
  if (!bijwerken) bladVolgt = sessionId;
  bezig = true; toonKnoppen();
  try {
    let saved;
    if (bijwerken) {
      // De training stond al bewaard: dezelfde training bijwerken, geen tweede erbij. Rechtstreeks en niet via de
      // wachtrij: die kent alleen nieuwe trainingen, en een keer extra versturen verandert hier niets.
      saved = await werkBij(state.completedId);
    } else try {
      saved = await outbox.submit('workout_logs', rij, operationKey);
    } catch (fout) {
      if (fout?.code !== 'PENDING_WRITE') throw fout;
      // De vorige poging bleef hangen (de verbinding viel weg) en staat nog in de wachtrij: eerst die bevestigen, dan
      // bijwerken met wat er intussen bij kwam. Zo blijft het één training. Wat die poging was, zegt de wachtrij: kwam ze al
      // eens aan, dan geeft de server terug wat er intussen van gemaakt is.
      const poging = outbox.pending(sessie.user.id).find((entry) => entry.key === inWachtrij(sessionId));
      const eerste = await outbox.retry(sessie.user.id, outbox.key(sessie.user.id, operationKey));
      // Dat kan even duren. Bijwerken gebeurt met de sets die nu op het toestel staan en af zijn. Zijn er geen, dan met wat er daarnet
      // stond, behalve als de klant intussen op een ander scherm iets anders bewaarde dan die eerste poging: dat is nieuwer, en dan
      // gaat er niets. Ook na het begin van een nieuwe sessie gaat er niets.
      toestel.kijk();
      const nieuwer = state.opgeslagen && !zelfdeVingerafdruk(state.opgeslagen, setsVingerafdruk(poging?.row.data.sets));
      const nu = state.sessionId === sessionId ? logRij(true) : null;
      if (nu?.data.sets.length) rij = nu;
      else if (state.sessionId !== sessionId || nieuwer) return;
      saved = await werkBij(eerste.id);
    }
    noteer(sessionId, { completedId: saved.id, opgeslagen: setsVingerafdruk(saved.data.sets), afgerond: undefined });
    historie = [...historie.filter((r) => String(r.id) !== String(saved.id)), saved];
    meldOk(bijwerken ? meervoud(saved.data.sets.length, 'Training bijgewerkt: 1 set.', 'Training bijgewerkt: {n} sets.')
      : meervoud(saved.data.sets.length, 'Training opgeslagen: 1 set.', 'Training opgeslagen: {n} sets.'));
    if (bladVolgt !== sessionId) return;
    // Kwam er intussen een set bij, dan is de klant nog bezig: de pagina blijft staan, en de rest volgt zodra ook die set bewaard is.
    const figuur = await wachtOpFiguur();
    toestel.kijk();
    if (heeftWijzigingen()) return;
    bladVolgt = null;
    // De records van deze training worden klaargezet voor de felicitatie op het beginscherm: per oefening het eerste, in
    // dezelfde zin als op het blad.
    try {
      const eerder = metBekendeIds(historie, zoeker);
      const records = recordsVanWorkout(eerder, saved).slice(0, 3).map(({ naam, regels }) => ({ naam, tekst: bijeen(regels[0].tekst) }));
      if (records.length) sessionStorage.setItem('mdk2-workout-records', JSON.stringify(records));
      else sessionStorage.removeItem('mdk2-workout-records');
    } catch { /* de melding is extra: mislukt het rekenen, dan is de training toch bewaard */ }
    // Eerst de figuur met de getrainde spieren; sluiten gaat naar het beginscherm.
    if (!toonKlaar(saved, figuur)) naarBeginscherm();
  } catch (err) {
    // Staat de training in de wachtrij en is er geen verbinding, dan is er niets kwijt: ze gaat vanzelf mee zodra de
    // klant de app opnieuw opent met verbinding. Dat zegt de melding dan, in plaats van een foutmelding. Staat er op het toestel
    // iets anders dan wat er wacht, dan gaat dat niet vanzelf mee, en is dit niet gelukt. Nakijken of er verbinding is, kan even
    // duren: wat er daarna staat, telt.
    let wacht = false;
    try {
      const poging = wachtenden(outbox, sessie.user.id, { tabel: 'workout_logs' }).find((entry) => entry.key === inWachtrij(sessionId));
      if (poging && await geenVerbinding()) {
        toestel.kijk();
        const nu = state.sessionId === sessionId ? logRij() : rij;
        wacht = zelfdeVingerafdruk(setsVingerafdruk(poging.row.data.sets), setsVingerafdruk(nu.data.sets));
      }
    } catch { wacht = false; }
    if (wacht) { noteer(sessionId, { afgerond }); meldOk(t('Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding.')); }
    else meldFout(t('Opslaan is niet gelukt. {reden}', { reden: err.message }));
  } finally { bezig = false; render(); }
}
document.getElementById('knop-afronden').addEventListener('click', rondAf);
document.getElementById('knop-verder').addEventListener('click', () => { const eerst = verderMet(herlees()); if (eerst) openOefening(eerst.idx); });

// --- een nieuwe dag (27/12/2026) ----------------------------------------------------------------------------------------------
// De app bleef openstaan en het werd een andere dag. Staan er sets die nog niet bewaard zijn, dan blijft dit de training van
// die dag, onder haar eigen datum. Vernieuwt de pagina daarna, dan blijft dat zo tot 24 uur na de laatste wijziging. Anders
// begint hier de training van vandaag, met wat de klant al klaarzette. Wordt er op dat moment bewaard, dan verandert er niets:
// daarna gaat hij naar het beginscherm, of blijft deze training staan, met haar eigen dag erbij.
volgDag(today(), (nu) => {
  if (bezig || modalStack.includes('modal-klaar')) return;
  if (workout && (nietBewaard(state) || heeftWijzigingen())) {
    history.replaceState(history.state, '', trainingAdres(programId, workoutId, datum));
    render();
  } else {
    try { neemVoorbereidingMee(localStorage, STATE_KEY, trainingSleutel(sessie.user.id, programId, workoutId, nu)); } catch { /* geen opslag of vol: dan begint ze leeg */ }
    location.replace(trainingAdres(programId, workoutId));
  }
});

// --- de start ---------------------------------------------------------------------------------------------------------------
if (!programId || !workoutId) {
  // Zonder ids valt er niets te laden: terug naar de programma's.
  location.replace('/app/programma.html');
} else {
  try {
    const [, , programma] = await Promise.all([laadBibliotheek(), laadHistorie(), laadProgramma()]);
    if (!programma) throw new Error('Programma niet gevonden.');
    schema = (programma.workouts || []).find((w) => w.workout_id === workoutId);
    if (!schema) throw new Error('Training niet gevonden in dit programma.');
    volg();
    render();
    // De figuur voor na het afronden alvast ophalen: dan staat het blad er meteen. Eerst welk lichaam het is.
    leesLichaam().then((model) => { if (!lichaamGekozen) lichaam = model; laadSpierkaart(); });
    // Bewaarde trainingen van meer dan vier weken geleden gaan van het toestel. Laadde de historiek niet, dan gebeurt er niets.
    try { ruimTrainingenOp({ opslag: localStorage, wachtrij: outbox, gebruiker: sessie.user.id, historie, opzoek }); } catch { /* een volgende keer */ }
  } catch (err) {
    // Bestaat de training niet (meer), dan helpt opnieuw proberen niet: dan een knop naar de trainingen die er wel zijn.
    if (/niet gevonden/.test(err.message)) inhoud.innerHTML = `<p class="training-leeg">${escapeHtml(t(err.message))}</p><a class="knop" href="/app/programma.html">${t('Naar je trainingen')}</a>`;
    else toonStartFout(inhoud, err.message);
  }
}
