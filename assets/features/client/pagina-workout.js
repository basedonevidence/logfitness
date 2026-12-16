// Het script van app/workout.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { requireSession as vereisSessie, outbox, saveRecord, listPrograms, listAllRecords, listCustomExercises, today, geenVerbinding } from '/assets/services/index.js';
    import { startSessie, toonStartFout } from '/assets/features/client/start.js';
    import { verstuurWachtende, wachtenden } from '/assets/features/client/wachtrij.js';
    import { geldigeKaart } from '/assets/features/client/spieren-model.js';
    import { spierenVanWorkout, klaarHtml, recordsVanWorkout, oefeningenVanWorkout } from '/assets/features/client/workout-klaar.js';
    import { lokaalLichaam, leesLichaam, bewaarLichaam } from '/assets/features/client/lichaam.js';
    import { workoutVolume } from '/assets/features/client/volume-model.js';
    import { voegCatalogusSamen } from '/assets/features/catalog-items.js';
    import { zoekOefeningen } from '/assets/features/oefening-zoek.js';
    import { previousPerformance, exerciseHistory, heaviestSet, isCardioSet, cardioTekst, cardioDoel, doelMinuten, setsVingerafdruk } from '/assets/features/client/training-helpers.js';
    import { bronvermeldingHtml } from '/assets/features/client/oefenbeeld.js';
    import { toonAnimatie } from '/assets/features/client/oefenanimatie.js';
    import { toonOefenvideo, toonKleineVideo } from '/assets/features/client/oefenvideo.js';
    import { sessiesPerOefening, nieuweRecords, oefenSleutel, recordTekst, SOORT_LABEL } from '/assets/features/client/records-model.js';
    import { validateWorkoutSet, validateCardioSet, prescriptionDetails } from '/assets/features/client/workout-validation.js';
    import {availableProgram} from '/assets/features/client/program-availability.js';
    import { leesTrainingStaat, extraOefeningen, extraSleutel, voegExtraToe, verwijderExtra, extraNotitie } from '/assets/features/client/mdktje-actie.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { t, taal, datum as datumTekst, vertaalPagina } from '/assets/ui/taal.js';
    import { markeerNieuw } from '/assets/ui/vloei.js';
    import { volgZoekBladen } from '/assets/features/client/zoek-blad.js';
    // Een oefenfoto die niet laadt: verbergen en de terugval tonen. Stond als onerror op de afbeelding zelf; een
    // handler in de pagina mag niet meer van de beveiligingskop. 'error' borrelt niet, dus luisteren in de vangfase.
    document.addEventListener('error', e => {
      const beeld = e.target;
      if (!(beeld instanceof HTMLImageElement) || !beeld.closest('.demo-kader')) return;
      beeld.style.display = 'none';
      if (beeld.nextElementSibling) beeld.nextElementSibling.style.display = 'flex';
    }, true);
    await mountShell({active:'training'});
    // Taalkeuze (fase 2, 18/11/2026). Koos de klant Engels, dan krijgt de vaste tekst van de pagina hier haar
    // vertaling; alle tekst hieronder gaat door t(), die in het Nederlands exact de Nederlandse tekst teruggeeft.
    // Waar een test de Nederlandse opmaak letterlijk in deze pagina leest, blijft die staan en zet een regel
    // erna (alleen bij Engels) de vertaling. Wat de coach schreef en wat uit de databank komt (de naam van het
    // schema, de workout en de oefeningen, de notitie van de coach) wordt niet vertaald.
    const engels = taal() !== 'nl';
    vertaalPagina(document);
    if (engels) for (const kruisje of document.querySelectorAll('.modal-sluit')) kruisje.setAttribute('aria-label', t('Sluiten'));
    // "1 sets" staat er in het Nederlands altijd al zo; in het Engels krijgt één set haar enkelvoud.
    const eenSet = (n) => engels && n === 1;

    // Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop in plaats van "Workout laden…".
    const sessie = await startSessie(vereisSessie, document.getElementById('inhoud'));

    const params = new URLSearchParams(location.search);
    const programId = params.get('program');
    const workoutId = params.get('workout');

    // Lokale datum (nooit UTC-shift): de sessie hoort bij de dag van vandaag.
    const datum = today();
    // Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag
    // sessie-state van klant A nooit onder klant B verschijnen of belanden.
    const STATE_KEY = `mdk2-wo-${sessie.user.id}-${programId}-${workoutId}-${datum}`;

    const inhoud = document.getElementById('inhoud');
    if (programId) {
      document.getElementById('terug').href = `/app/programma.html?id=${encodeURIComponent(programId)}`;
    }

    function meldFout(tekst) {
      const el = document.getElementById('melding');
      el.className = 'melding melding--fout';
      el.textContent = tekst;
    }
    function meldOk(tekst) {
      const el = document.getElementById('melding');
      el.className = 'melding melding--ok';
      el.textContent = tekst;
    }
    function meldWeg() {
      const el = document.getElementById('melding');
      el.className = 'melding';
      el.textContent = '';
    }

    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function emojiVoor(spiergroep) {
      const map = { borst: '💪', rug: '🏋️', benen: '🦵', schouders: '🤸', armen: '💪', billen: '🍑', core: '🧘', kuiten: '🦶', cardio: '🏃' };
      return map[spiergroep] || '🏋️';
    }

    // --- localStorage-state per dag ------------------------------------------
    // sets:  sleutel `${idx}_${exerciseId}` -> [{reps, kg, rpe, done}]; een cardio-oefening vult min en km
    //        in plaats van reps en kg
    // swaps: slot-index -> {exercise, original_id, original_name}
    // notes: zelfde sleutel als sets -> vrije notitie (apart object: notities op
    //        een array gaan verloren bij JSON.stringify — bewuste fix t.o.v. loggen 1)
    let state = laadState();
    state.sessionId ||= crypto.randomUUID();
    bewaarState();
    const dezeTraining = outbox.key(sessie.user.id,`workout-${datum}-${programId}-${workoutId}-${state.sessionId}`);
    // Een andere training die niet bij de server raakte (de verbinding viel weg bij het afronden), gaat nu mee.
    // De training van deze pagina niet: de klant kan er nog aan gewerkt hebben, dat regelt de knop Afronden.
    try { await verstuurWachtende(outbox, sessie.user.id, { tabel: 'workout_logs', zonder: [dezeTraining] }); } catch { /* blijft in de wachtrij */ }
    const confirmed = outbox.pending(sessie.user.id).find(entry=>entry.key===dezeTraining&&entry.saved);
    if(confirmed) state.completedId=confirmed.saved.id;
    function laadState() {
      try { return leesTrainingStaat(localStorage.getItem(STATE_KEY)); }
      catch { return { sets: {}, swaps: {}, notes: {}, extra: [] }; }
    }
    function bewaarState() {
      try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* opslag vol */ }
    }

    // --- data laden ----------------------------------------------------------
    let bibliotheekById = new Map();
    let bibliotheek = [];
    let historie = [];
    let historieFout = '';
    async function laadHistorie() {
      try { historie = await listAllRecords('workout_logs', {userId:sessie.user.id,to:datum}); }
      catch (err) { historieFout = t('Vorige prestaties konden niet laden: {fout}', { fout: err.message }); }
    }

    async function laadBibliotheek() {
      try {
        const res = await fetch('/data/exercises.json');
        if (!res.ok) return;
        const data = await res.json();
        // Eigen oefeningen van de coach horen er ook bij; lukt die lezing niet, dan volstaat de vaste lijst.
        const eigen = await listCustomExercises().catch(() => []);
        const alles = voegCatalogusSamen(data.exercises, eigen);
        for (const e of alles) bibliotheekById.set(e.id, e);
        bibliotheek = alles
          .filter((e) => !e.needs_media)
          .sort((a, b) => (a.spiergroep || '').localeCompare(b.spiergroep || '') || a.name_nl.localeCompare(b.name_nl));
      } catch { /* stil: schema-namen volstaan als terugval */ }
    }

    // Programs is append-only: nieuwste rij per program_id is de waarheid.
    async function laadProgramma() {
      return (await listPrograms(sessie.user.id)).find(row => row.data?.program_id === programId && availableProgram(row.data))?.data || null;
    }

    function verrijk(slot) {
      const uitBieb = bibliotheekById.get(slot.exercise_id);
      return uitBieb || {
        id: slot.exercise_id,
        name_nl: slot.exercise_name || slot.exercise_id,
        name_en: slot.exercise_name || '',
        spiergroep: slot.spiergroep || 'overig',
        secundair: [],
        equipment: slot.equipment || '',
        demo_url: null,
        image_url: null,
      };
    }

    // --- sessiemodel ---------------------------------------------------------
    let programma = null;
    let workout = null;   // { workout_id, workout_name, workout_focus, duration_min, rpe_range, exercises: [slots] }
    let slots = [];       // [{ exercise (verrijkt), sets, reps_target, weight_target_kg, notes }]
    let schemaSlots = []; // de oefeningen van het schema; slots = deze plus wat de klant zelf toevoegde (state.extra)
    function bouwSlots() {
      slots = [...schemaSlots, ...extraOefeningen(state).map((extra) => ({
        exercise: extra.exercise, sets: 1, reps_target: null, weight_target_kg: null, notes: null,
        rest_seconds: null, rpe_target: null, extra,
      }))];
    }

    function slotOefening(idx) {
      if (slots[idx].extra) return slots[idx].exercise;
      const wissel = state.swaps[idx];
      return (wissel && wissel.exercise) || slots[idx].exercise;
    }
    function sleutelVoor(idx) {
      if (slots[idx].extra) return extraSleutel(slots[idx].extra);
      return `${idx}_${slotOefening(idx).id}`;
    }
    function setsVoor(idx) {
      const sleutel = sleutelVoor(idx);
      if (!state.sets[sleutel]) {
        // Velden starten leeg: de vorige sessie (of het doel) staat als grijze
        // placeholder in het vakje en wordt bij afvinken zonder typen overgenomen.
        state.sets[sleutel] = Array.from({ length: slots[idx].sets }, () => ({
          reps: '', kg: '', rpe: '', done: false,
        }));
        bewaarState();
      }
      return state.sets[sleutel];
    }
    // Vinkjes zijn weg (keuze Max 30/10): een set telt zodra reps én kg ingevuld
    // zijn. Eén tik op een lege rij neemt de grijze voorbeeldwaarde over.
    // Cardio (lopen, fietsen ...) telt zodra de minuten ingevuld zijn; kilometers mogen leeg blijven.
    function setIngevuld(s, cardio = false) {
      if (!s) return false;
      return cardio ? (s.min ?? '') !== '' : s.reps !== '' && s.kg !== '';
    }
    const isCardio = (idx) => Boolean(slotOefening(idx).cardio);
    const ingevuldeSets = (idx) => (state.sets[sleutelVoor(idx)] || []).filter((s) => setIngevuld(s, isCardio(idx)));
    // "3 × 8-10" voor kracht; voor cardio het doel in minuten ("20 min").
    function doelTekst(slot, ex) {
      if (slot.extra) return '';
      return ex.cardio ? cardioDoel(slot.sets, slot.reps_target) : `${slot.sets} × ${String(slot.reps_target ?? '?')}`;
    }
    function oefeningKlaar(idx) {
      const gelogd = state.sets[sleutelVoor(idx)];
      if (!gelogd) return false;
      return gelogd.length >= slots[idx].sets && ingevuldeSets(idx).length === gelogd.length;
    }
    function voortgang(idx) {
      const totaal = slots[idx].extra ? Math.max(1, (state.sets[sleutelVoor(idx)] || []).length) : slots[idx].sets;
      return `${ingevuldeSets(idx).length} / ${totaal}`;
    }
    function telGelogdeSets() {
      let n = 0;
      slots.forEach((_, idx) => { n += ingevuldeSets(idx).length; });
      return n;
    }
    function allesVoltooid() {
      return slots.length > 0 && slots.every((_, idx) => oefeningKlaar(idx));
    }

    // --- hoofdscherm ---------------------------------------------------------
    function render() {
      const totaalSets = slots.reduce((som, s) => som + (Number(s.sets) || 0), 0);
      document.getElementById('titel').textContent = workout.workout_name || workout.workout_id;
      const vandaagTekst = datumTekst(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
      document.getElementById('subtitel').textContent =
        `${vandaagTekst.charAt(0).toUpperCase() + vandaagTekst.slice(1)}${workout.workout_focus ? ' · ' + workout.workout_focus : ''}`;

      inhoud.innerHTML = `
        <div class="samenvatting">
          <div class="pil"><div class="lbl">${t('Oefeningen')}</div><div class="waarde">${slots.length}</div></div>
          <div class="pil"><div class="lbl">${t('Sets totaal')}</div><div class="waarde">${totaalSets}</div></div>
          <div class="pil"><div class="lbl">${t('Tijd')}</div><div class="waarde">${Number(workout.duration_min) ? '~' + Number(workout.duration_min) + 'm' : '–'}</div></div>
          <div class="pil"><div class="lbl">RPE</div><div class="waarde accent">${escapeHtml(workout.rpe_range || '—')}</div></div>
        </div>
        <p class="sectie-label">${t('Oefeningen')}</p>
        <div id="oefening-lijst"></div>
      `;

      const lijst = document.getElementById('oefening-lijst');
      slots.forEach((slot, idx) => {
        const ex = slotOefening(idx);
        const gewisseld = !!state.swaps[idx];
        const prescription = prescriptionDetails(slot);
        const kaart = document.createElement('div');
        kaart.tabIndex = 0;kaart.dataset.exerciseIndex = String(idx);
        kaart.setAttribute('role','button');
        const completedSets = ingevuldeSets(idx).length;
        const exerciseName = ex.name_nl || slot.exercise?.name_nl || ex.id || t('Oefening {n}', { n: idx + 1 });
        kaart.setAttribute('aria-label', t('{naam} loggen, {klaar} van {totaal} sets voltooid', { naam: exerciseName, klaar: completedSets, totaal: slot.sets }));
        kaart.addEventListener('keydown', event => {if(['Enter',' '].includes(event.key)){event.preventDefault();openOefening(idx);}});
        kaart.className = `oefening-kaart ${oefeningKlaar(idx) ? 'klaar' : ''}`;
        kaart.innerHTML = `
          <div class="icoon">${emojiVoor(ex.spiergroep)}</div>
          <div class="info">
            <div class="naam">${escapeHtml(ex.name_nl)}${gewisseld ? `<span class="wissel-tag">${t('gewisseld')}</span>` : ''}${slot.extra ? `<span class="wissel-tag">${t('extra')}</span>` : ''}</div>
            <div class="doel">${escapeHtml(doelTekst(slot, ex))} <span class="dim">${slot.weight_target_kg!=null?t('@ {kg} kg doel', { kg: escapeHtml(String(slot.weight_target_kg)) }):''}</span></div>
            <div class="prescription-summary">${[prescription.rpeTarget!==null?`RPE ${prescription.rpeTarget}`:'',prescription.notes?t('Coachinstructie beschikbaar'):''].filter(Boolean).map(escapeHtml).join(' · ')}</div>
          </div>
          <div class="stand">${voortgang(idx)}</div>
        `;
        kaart.addEventListener('click', () => openOefening(idx));
        lijst.appendChild(kaart);
      });
      // Een oefening uit de oefenlijst erbij, tijdens of op het einde van de workout. Na het opslaan niet meer.
      if (!state.completedId) {
        const erbij = document.createElement('button');
        erbij.type = 'button'; erbij.id = 'knop-oefening-erbij'; erbij.className = 'set-toevoegen oefening-erbij';
        erbij.textContent = t('+ Oefening toevoegen');
        erbij.addEventListener('click', () => openWissel(null));
        lijst.after(erbij);
      }

      document.getElementById('afrond-balk').style.display = 'block';
      updateAfrondKnop();
    }



    function updateAfrondKnop() {
      const knop = document.getElementById('knop-afronden');
      const n = telGelogdeSets();
      if (state.completedId && heeftWijzigingen()) {
        // Na het afronden nog sets ingevuld of aangepast (12/12/2026): die gingen vroeger stil verloren, want de
        // knop bleef op "Workout opgeslagen" staan. Nu bewaart dezelfde knop ze in dezelfde training.
        knop.disabled = n === 0;
        knop.textContent = eenSet(n) ? t('Wijzigingen bewaren (1 set)') : t('Wijzigingen bewaren ({n} sets)', { n });
        return;
      }
      if (state.completedId) {
        knop.disabled=true;knop.textContent=t('Workout opgeslagen');
        document.getElementById('knop-oefening-erbij')?.remove();
        if(!document.getElementById('new-workout-session')) {
          const next=document.createElement('button');next.id='new-workout-session';next.type='button';next.className='knop knop--stil';next.textContent=t('Nog een sessie registreren');
          next.onclick=()=>{state={sets:{},swaps:{},notes:{},extra:[],sessionId:crypto.randomUUID()};bewaarState();bouwSlots();next.remove();render();};knop.after(next);
        }
        return;
      }
      knop.disabled = n === 0;
      if (allesVoltooid()) knop.textContent = eenSet(n) ? t('Workout afronden (1 set)') : t('Workout afronden ({n} sets)', { n });
      else if (n > 0) knop.textContent = eenSet(n) ? t('Afronden met 1 set (niet alles voltooid)') : t('Afronden met {n} sets (niet alles voltooid)', { n });
      else knop.textContent = t('Log eerst minstens 1 set');
    }

    // --- oefening-modal ------------------------------------------------------
    function openOefening(idx) {
      const slot = slots[idx];
      const prescription = prescriptionDetails(slot);
      const ex = slotOefening(idx);
      const wissel = state.swaps[idx];
      const sleutel = sleutelVoor(idx);
      const sets = setsVoor(idx);
      const cardio = Boolean(ex.cardio);
      const previous = previousPerformance(historie, ex.id, {excludeId:state.completedId});
      const vorigeSet = (s) => isCardioSet(s) ? `${escapeHtml(cardioTekst(s))}${s.rpe == null ? '' : ` · RPE ${escapeHtml(s.rpe)}`}`
        : `${escapeHtml(s.reps)} × ${escapeHtml(s.weight_kg)} kg${s.rpe == null ? '' : ` · RPE ${escapeHtml(s.rpe)}`}`;

      const body = document.getElementById('oefening-body');
      // Volgorde: foto en video eerst, want een klant wil zien wat hij moet doen voor hij begint.
      // De mediastrook is bewust compact (112 px hoog, naast de tekst) zodat de eerste set op een
      // telefoon nog steeds zonder scrollen in beeld staat; dat wordt door een browsertest bewaakt.
      const notitie = state.notes[sleutel] || '';
      body.innerHTML = `
        <p class="eyebrow">${t('Oefening {n} van {totaal}', { n: idx + 1, totaal: slots.length })}</p>
        <h2 class="titel titel--compact">${escapeHtml(ex.name_nl)}</h2>

        ${wissel ? `
        <div class="wissel-banner">
          <span class="lbl">${t('Gewisseld')}</span>
          <span>${t('Origineel: {naam}', { naam: escapeHtml(wissel.original_name) })}</span>
          <button class="terugzetten" id="wissel-terug">${t('Terugzetten')}</button>
        </div>` : ''}

        <div class="oefening-media">
          <div class="demo-kader">
            ${ex.art ? `<button type="button" class="oefenbeeld" id="knop-oefenbeeld" aria-label="Uitvoering van ${escapeHtml(ex.name_nl)} groter bekijken"></button>`
              : ex.image_url ? `<img src="${escapeHtml(ex.image_url)}" alt="${escapeHtml(ex.name_nl)}">` : ''}
            <div class="demo-terugval" ${ex.art || ex.image_url ? 'style="display:none;"' : ''}>
              <span class="groot">${emojiVoor(ex.spiergroep)}</span>
              <span class="lbl">${escapeHtml(ex.equipment || 'Demo')}</span>
            </div>
          </div>
          <div class="media-tekst">
            <p class="sub">${escapeHtml(t(ex.spiergroep || ''))}${ex.secundair?.length ? ' · ' + ex.secundair.map((spier) => escapeHtml(t(spier))).join(' · ') : ''}</p>
            <div class="demo-acties">
              ${ex.art ? `<button class="demo-video" id="knop-uitvoering" type="button">${t('Uitvoering')}</button>`
                : ex.demo_url ? `<a class="demo-video" href="${escapeHtml(ex.demo_url)}" target="_blank" rel="noopener">Video ↗</a>` : ''}
              ${slot.extra ? `<button class="demo-wissel" id="knop-extra-weg" type="button">${t('Oefening verwijderen')}</button>`
                : `<button class="demo-wissel" id="knop-wissel" type="button">${t('⇄ Wissel oefening')}</button>`}
            </div>
          </div>
        </div>
        ${ex.image_note ? `<p class="exercise-image-note">${escapeHtml(ex.image_note)}</p>` : ''}

        ${slot.extra ? '' : `<p class="doel-compact" aria-label="${t('Doel vandaag')}"><span class="waarde">${escapeHtml(doelTekst(slot, ex))}${slot.weight_target_kg!=null?' @ '+escapeHtml(String(slot.weight_target_kg))+' kg':''}</span>${prescription.rpeTarget!==null?`<span>RPE ${prescription.rpeTarget}</span>`:''}</p>`}
        ${prescription.notes?`<p class="coach-note-compact"><span class="lbl">${wissel?t('Coach · origineel {naam}', { naam: escapeHtml(wissel.original_name) }):'Coach'}</span>${escapeHtml(prescription.notes)}</p>`:''}
        <div class="vorige-regel">
          <p class="vorige-compact" aria-label="${t('Vorige prestatie')}"><span class="lbl">${t('Vorige keer')}</span>${historieFout ? escapeHtml(historieFout) : previous ? `${escapeHtml(previous.date)} · ${previous.sets.map(vorigeSet).join(' / ')}` : t('Nog geen registratie')}</p>
          <button class="historiek-knop" id="knop-historiek" type="button" aria-label="${t('Historiek van {naam}', { naam: escapeHtml(ex.name_nl) })}" title="${t('Historiek')}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M3 10h18M8 3v4M16 3v4"></path></svg>
          </button>
        </div>

        <div class="set-rij kop"><span></span><span style="text-align:center;">${cardio ? 'Min' : 'Reps'}</span><span style="text-align:center;">${cardio ? 'Km' : 'Kg'}</span><span style="text-align:center;">RPE</span><span></span></div>
        <div id="set-lijst"></div>
        <button class="set-toevoegen" id="knop-set-erbij" type="button">${t('+ Set toevoegen')}</button>

        <details class="oefening-extra" ${notitie ? 'open' : ''}>
          <summary>${t('Notitie')}</summary>
          <textarea id="oefening-notitie" rows="2" aria-label="${t('Notitie bij deze oefening')}" placeholder="${t('Bijv. voelde zwaar, tempo aangepast')}">${escapeHtml(notitie)}</textarea>
        </details>

        <button class="knop" id="knop-bewaar-oefening" type="button">${t('Opslaan en sluiten')}</button>

        ${wissel ? `<p class="stil">${t('Je hebt de oefening gewisseld. Doel en coachnotitie horen bij het oorspronkelijke schema.')}</p>` : ''}
      `;

      const lijst = document.getElementById('set-lijst');
      // Grijze voorbeeldwaarden per set (wens Max 22/10): eerst de overeenkomstige
      // set van de vorige sessie, anders het schemadoel. Afvinken zonder typen
      // neemt reps en kg hieruit over; RPE nooit (die moet de klant zelf voelen).
      // Cardio: de minuten en kilometers van de vorige keer, anders de minuten uit het doel.
      const hintVoor = (i) => {
        const vs = previous?.sets?.[i];
        if (cardio) return { min: vs?.duration_min ?? doelMinuten(slot.reps_target) ?? '', km: vs?.distance_km ?? '' };
        return {
          reps: vs?.reps ?? slot.reps_target ?? '',
          kg: vs?.weight_kg ?? slot.weight_target_kg ?? '',
        };
      };
      const tekenSets = () => {
        lijst.replaceChildren();
        state.sets[sleutel].forEach((_, i) => lijst.appendChild(setRij(sleutel, i, slot.sets, tekenSets, hintVoor, cardio)));
      };
      tekenSets();
      document.getElementById('knop-set-erbij').addEventListener('click', () => {
        // Een extra set begint leeg; de placeholder (vorige keer of doel) vult hem bij afvinken.
        state.sets[sleutel].push({ reps: '', kg: '', rpe: '', done: false });
        bewaarState();
        tekenSets();
        const laatste = lijst.querySelector('.set-rij:last-of-type input');
        if (laatste) laatste.focus({ preventScroll: false });
      });
      document.getElementById('knop-historiek').addEventListener('click', () => openHistoriek(idx));
      // De lijntekening komt er achteraf bij; lukt het laden niet, dan staat het gewone vervangblok er.
      const beeldKnop = document.getElementById('knop-oefenbeeld');
      if (beeldKnop) {
        if (engels) beeldKnop.setAttribute('aria-label', t('Uitvoering van {naam} groter bekijken', { naam: ex.name_nl }));
        beeldKnop.addEventListener('click', () => openOefenbeeld(idx));
        document.getElementById('knop-uitvoering')?.addEventListener('click', () => openOefenbeeld(idx));
        // Eerst de eigen video (oefenvideo.js); heeft de oefening er geen, dan de animatie zoals vroeger.
        toonKleineVideo(beeldKnop, ex.id).then((video) => video || !beeldKnop.isConnected ? true : toonAnimatie(beeldKnop, ex.art)).then((gelukt) => {
          if (gelukt || !beeldKnop.isConnected) return;
          beeldKnop.hidden = true;
          beeldKnop.nextElementSibling.style.display = 'flex';
        });
      }

      document.getElementById('oefening-notitie').addEventListener('input', (e) => {
        state.notes[sleutel] = e.target.value;
        bewaarState();
      });
      document.getElementById('knop-bewaar-oefening').addEventListener('click', () => {
        bewaarState();
        sluitModal('modal-oefening');
        render();
        // De kaart van de oefening die net bewaard is, licht even op.
        markeerNieuw(document.querySelector(`.oefening-kaart[data-exercise-index="${idx}"]`));
      });
      document.getElementById('knop-wissel')?.addEventListener('click', () => openWissel(idx));
      document.getElementById('knop-extra-weg')?.addEventListener('click', () => {
        verwijderExtra(state, slot.extra.id);
        bewaarState();
        bouwSlots();
        sluitModal('modal-oefening');
        render();
      });
      const terugKnop = document.getElementById('wissel-terug');
      if (terugKnop) terugKnop.addEventListener('click', () => zetWisselTerug(idx));

      openModal('modal-oefening');
    }

    // De labels van de invulvakken van een set, voor het Engels. In het Nederlands staan ze letterlijk in de
    // opmaak van setRij hieronder; deze lijst moet daarmee gelijk blijven.
    const SET_LABELS = { min: 'Set {n} minuten', km: 'Set {n} kilometers', reps: 'Set {n} herhalingen', kg: 'Set {n} gewicht in kilogram', rpe: 'Set {n} RPE' };

    // voorgeschreven = het aantal sets uit het schema. Alleen wat de klant daarbovenop zelf
    // toevoegde mag hij ook weer weghalen; aan het schema van de coach raakt hij niet.
    function setRij(sleutel, i, voorgeschreven = Infinity, herteken = null, hintVoor = null, cardio = false) {
      const s = state.sets[sleutel][i];
      const velden = cardio ? ['min', 'km'] : ['reps', 'kg'];
      const hint = hintVoor ? hintVoor(i) : {};
      const voorbeeld = (veld) => escapeHtml(String(hint[veld] === '' || hint[veld] == null ? veld : hint[veld]));
      const extra = i >= voorgeschreven;
      const rij = document.createElement('div');
      rij.className = extra ? 'set-rij extra' : 'set-rij';
      rij.innerHTML = `
        <span class="set-num">${i + 1}</span>
        ${cardio ? `<input type="number" inputmode="decimal" aria-label="Set ${i + 1} minuten" min="0" max="1440" step="any" placeholder="${voorbeeld('min')}" value="${escapeHtml(String(s.min ?? ''))}" data-veld="min">
        <input type="number" inputmode="decimal" aria-label="Set ${i + 1} kilometers" min="0" max="1000" step="any" placeholder="${voorbeeld('km')}" value="${escapeHtml(String(s.km ?? ''))}" data-veld="km">`
        : `<input type="number" inputmode="numeric" aria-label="Set ${i + 1} herhalingen" min="1" max="1000" step="1" placeholder="${voorbeeld('reps')}" value="${escapeHtml(String(s.reps ?? ''))}" data-veld="reps">
        <input type="number" inputmode="decimal" min="0" max="1500" step="0.25" aria-label="Set ${i + 1} gewicht in kilogram" placeholder="${voorbeeld('kg')}" value="${escapeHtml(String(s.kg ?? ''))}" data-veld="kg">`}
        <input type="text" class="rpe" inputmode="decimal" aria-label="Set ${i + 1} RPE" placeholder="–" value="${escapeHtml(String(s.rpe ?? ''))}" data-veld="rpe">
        ${extra ? `<button class="set-verwijder" type="button" aria-label="${t('Set {n} verwijderen', { n: i + 1 })}" data-verwijder>×</button>` : ''}
        <p class="set-error" id="set-error-${i}" role="status"></p>
      `;
      if (engels) for (const veld of rij.querySelectorAll('input[data-veld]')) veld.setAttribute('aria-label', t(SET_LABELS[veld.dataset.veld], { n: i + 1 }));
      const verwijder = rij.querySelector('[data-verwijder]');
      if (verwijder) verwijder.addEventListener('click', () => {
        state.sets[sleutel].splice(i, 1);
        bewaarState();
        if (herteken) herteken();
      });
      // Eén tik op de rij (naast de velden) of Enter in een veld neemt de grijze
      // voorbeeldwaarde over voor wat nog leeg is — "zelfde als vorige keer".
      function neemHintOver() {
        let overgenomen = false;
        for (const veld of velden) {
          if ((s[veld] ?? '') === '' && hint[veld] !== '' && hint[veld] != null) {
            s[veld] = String(hint[veld]);
            const inp = rij.querySelector(`[data-veld="${veld}"]`);
            if (inp) inp.value = s[veld];
            overgenomen = true;
          }
        }
        if (overgenomen) { bewaarState(); updateAfrondKnop(); }
        return overgenomen;
      }
      rij.addEventListener('click', (e) => {
        if (e.target.closest('input,button,a')) return;
        neemHintOver();
      });
      rij.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => {
          s[inp.dataset.veld] = inp.value;
          inp.removeAttribute('aria-invalid');
          rij.querySelector('.set-error').textContent = '';
          bewaarState();
          updateAfrondKnop();
        });
        inp.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          neemHintOver();
          inp.blur();
        });
      });
      return rij;
    }

    // --- wissel-flow (alleen voor vandaag; programma zelf blijft ongewijzigd) -
    function openHistoriek(idx) {
      const ex = slotOefening(idx);
      const sessies = exerciseHistory(historie, ex.id, { excludeId: state.completedId });
      const record = heaviestSet(sessies);
      const regel = set => `${isCardioSet(set) ? escapeHtml(cardioTekst(set)) : `${escapeHtml(String(set.reps ?? '?'))} × ${escapeHtml(String(set.weight_kg ?? '?'))} kg`}${set.rpe == null || set.rpe === '' ? '' : ` · RPE ${escapeHtml(String(set.rpe))}`}`;
      document.getElementById('historiek-body').innerHTML = `
        <p class="eyebrow">${t('Historiek')}</p>
        <h2 class="titel titel--compact">${escapeHtml(ex.name_nl)}</h2>
        ${historieFout ? `<p class="leeg">${escapeHtml(historieFout)}</p>` : ''}
        ${record ? `<p class="historiek-record"><span class="lbl">${t('Zwaarste set')}</span>${t('{reps} × {kg} kg op {datum}', { reps: escapeHtml(String(record.reps)), kg: escapeHtml(String(record.kg)), datum: escapeHtml(String(record.date)) })}</p>` : ''}
        ${sessies.length ? `<div class="historiek-lijst">${sessies.map(sessie => `
          <div class="historiek-sessie">
            <span class="datum">${escapeHtml(String(sessie.date))}</span>
            <p class="sets">${sessie.sets.map(regel).join(' / ')}</p>
          </div>`).join('')}</div>`
         : historieFout ? '' : `<p class="leeg">${t('Je hebt deze oefening nog niet gelogd. Na je eerste keer verschijnt hier je opbouw.')}</p>`}
      `;
      openModal('modal-historiek');
    }
    // Heeft de oefening een eigen video (data/exercise-video), dan die met de uitleg eronder (oefenvideo.js).
    // Anders de animatie groot. Lukt die niet en staat de tekening van Workout Guide er, dan met de verplichte
    // bronvermelding (CC BY-SA 4.0).
    function openOefenbeeld(idx) {
      const ex = slotOefening(idx);
      document.getElementById('oefenbeeld-body').innerHTML = `
        <p class="eyebrow">${t('Uitvoering')}</p>
        <h2 class="titel titel--compact">${escapeHtml(ex.name_nl)}</h2>
        <div id="oefenbeeld-plek"></div>
      `;
      const plek = document.getElementById('oefenbeeld-plek');
      const toonBeeld = () => {
        plek.innerHTML = `<div class="oefenbeeld-groot" id="oefenbeeld-groot"></div>
        ${ex.image_note ? `<p class="oefenbeeld-notitie">${escapeHtml(ex.image_note)}</p>` : ''}`;
        const groot = document.getElementById('oefenbeeld-groot');
        toonAnimatie(groot, ex.art).then((getoond) => {
          if (getoond !== 'tekening' || !groot.isConnected || !bronvermeldingHtml(ex.art)) return;
          plek.insertAdjacentHTML('beforeend', `<p class="oefenbeeld-bron">${bronvermeldingHtml(ex.art)}</p>`);
        });
      };
      toonOefenvideo(plek, ex.id, { titel: ex.name_nl }).then((getoond) => {
        if (!getoond && plek.isConnected) toonBeeld();
      });
      openModal('modal-oefenbeeld');
    }
    // Met idx = null kiest de klant een oefening om toe te voegen in plaats van een om te wisselen.
    function openWissel(idx) {
      const toevoegen = idx === null;
      const huidig = toevoegen ? null : slotOefening(idx);
      const body = document.getElementById('wissel-body');
      body.innerHTML = toevoegen ? `
        <h2 class="titel zoek-blad-kop">${t('Oefening toevoegen')}</h2>
        <input type="text" class="wissel-zoek" id="wissel-zoek" placeholder="${t('Zoek op naam, spier of materiaal')}" autocomplete="off">
        <div class="wissel-lijst zoek-blad-lijst" id="wissel-lijst"></div>
      ` : `
        <p class="eyebrow">${t('Wissel oefening')}</p>
        <h2 class="titel zoek-blad-kop">Kies alternatief</h2>
        <p class="sub zoek-blad-bij">${t('Vervangt {naam} voor vandaag. Zelfde sets en reps blijven gelden.', { naam: `<strong style="color:var(--accent);">${escapeHtml(huidig.name_nl)}</strong>` })}</p>
        <input type="text" class="wissel-zoek" id="wissel-zoek" placeholder="${t('Zoek op naam, spier of materiaal')}" autocomplete="off">
        <div class="wissel-lijst zoek-blad-lijst" id="wissel-lijst"></div>
      `;
      if (!toevoegen) { if (engels) body.querySelector('.zoek-blad-kop').textContent = t('Kies alternatief'); }
      const kies = (e) => toevoegen ? voegOefeningToe(e) : pasWisselToe(idx, e);
      openModal('modal-wissel');

      const lijstEl = document.getElementById('wissel-lijst');
      const zoekEl = document.getElementById('wissel-zoek');

      function renderLijst(q) {
        const query = (q || '').trim();
        const anderen = toevoegen ? bibliotheek : bibliotheek.filter((e) => e.id !== huidig.id);
        // Met een zoekvraag: de beste treffer eerst (naam, spier of materiaal, ook in het Nederlands). Zonder: eerst
        // de oefeningen voor dezelfde spiergroep, want daar zit het alternatief meestal.
        const items = (query
          ? zoekOefeningen(anderen, query, { vertaal: t })
          : toevoegen ? anderen
          : [...anderen.filter((e) => e.spiergroep === huidig.spiergroep), ...anderen.filter((e) => e.spiergroep !== huidig.spiergroep)])
          .slice(0, 60);
        // Een andere zoekterm geeft een andere lijst: die begint bovenaan, niet waar de vorige stond.
        lijstEl.scrollTop = 0;
        if (!items.length) {
          lijstEl.innerHTML = `<div class="leeg">${t('Geen oefening gevonden.')}</div>`;
          return;
        }
        lijstEl.innerHTML = '';
        for (const e of items) {
          const rij = document.createElement('div');
          rij.className = 'wissel-item';rij.tabIndex=0;rij.setAttribute('role','button');rij.setAttribute('aria-label',t('{naam} kiezen', { naam: e.name_nl }));
          rij.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();kies(e);}});
          rij.innerHTML = `
            <div class="icoon">${emojiVoor(e.spiergroep)}</div>
            <div>
              <div class="naam">${escapeHtml(e.name_nl)}</div>
              <div class="sub">${escapeHtml(t(e.spiergroep))}${e.equipment ? ' · ' + escapeHtml(e.equipment) : ''}</div>
            </div>
          `;
          rij.addEventListener('click', () => kies(e));
          lijstEl.appendChild(rij);
        }
      }
      zoekEl.addEventListener('input', () => renderLijst(zoekEl.value));
      zoekEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      renderLijst('');
      zoekEl.focus();
    }

    // De gekozen oefening komt onderaan de workout; het venster om sets te loggen gaat meteen open.
    function voegOefeningToe(oefening) {
      voegExtraToe(state, oefening, crypto.randomUUID());
      bewaarState();
      bouwSlots();
      sluitModal('modal-wissel');
      render();
      const idx = slots.length - 1;
      markeerNieuw(document.querySelector(`.oefening-kaart[data-exercise-index="${idx}"]`));
      openOefening(idx);
    }

    function pasWisselToe(idx, nieuweOefening) {
      const origineel = slots[idx].exercise;
      const oudeSleutel = sleutelVoor(idx);
      state.swaps[idx] = {
        exercise: nieuweOefening,
        original_id: origineel.id,
        original_name: origineel.name_nl,
      };
      const nieuweSleutel = sleutelVoor(idx);
      // Reeds ingevoerde sets en notitie mee verhuizen naar de nieuwe sleutel.
      if (oudeSleutel !== nieuweSleutel) {
        if (state.sets[oudeSleutel]) { state.sets[nieuweSleutel] = state.sets[oudeSleutel]; delete state.sets[oudeSleutel]; }
        if (state.notes[oudeSleutel]) { state.notes[nieuweSleutel] = state.notes[oudeSleutel]; delete state.notes[oudeSleutel]; }
      }
      bewaarState();
      sluitModal('modal-wissel');
      render();
      openOefening(idx);
    }

    function zetWisselTerug(idx) {
      const wissel = state.swaps[idx];
      if (!wissel) return;
      const gewisseldeSleutel = sleutelVoor(idx);
      delete state.swaps[idx];
      const origineleSleutel = sleutelVoor(idx);
      if (gewisseldeSleutel !== origineleSleutel) {
        if (state.sets[gewisseldeSleutel]) { state.sets[origineleSleutel] = state.sets[gewisseldeSleutel]; delete state.sets[gewisseldeSleutel]; }
        if (state.notes[gewisseldeSleutel]) { state.notes[origineleSleutel] = state.notes[gewisseldeSleutel]; delete state.notes[gewisseldeSleutel]; }
      }
      bewaarState();
      sluitModal('modal-oefening');
      render();
      openOefening(idx);
    }

    // Accessible stacked dialogs: only the top dialog remains interactive.
    const modalStack = [];
    const modalTriggers = new Map();
    const previousInert = new Map();
    let previousOverflow = '';
    const modalLabels = {'modal-oefening': 'Oefening loggen', 'modal-wissel': 'Oefening wisselen', 'modal-historiek': 'Historiek van deze oefening', 'modal-oefenbeeld': 'Uitvoering van deze oefening', 'modal-klaar': 'Workout afgerond'};
    const focusable = modal => [...modal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(el => el.getClientRects().length);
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
      const trigger=modalTriggers.get(id);closing.forEach(key=>modalTriggers.delete(key));
      syncModals();
      // Het blad na de workout: wie het sluit (de knop, het kruisje, ernaast tikken, Escape), gaat naar het beginscherm.
      if(closing.includes('modal-klaar'))naarBeginscherm();
      queueMicrotask(()=>{
        const top=modalStack.at(-1);
        let target=trigger?.element;
        if(!target?.isConnected && trigger?.exerciseIndex !== undefined)target=document.querySelector(`[data-exercise-index="${trigger.exerciseIndex}"]`);
        // Opnieuw getekend (zoals de knop om een oefening toe te voegen): dezelfde knop op haar id terugvinden.
        if(!target?.isConnected && trigger?.element?.id)target=document.getElementById(trigger.element.id);
        if(target?.isConnected && !target.closest('[inert]') && (!top || document.getElementById(top).contains(target)))target.focus({preventScroll:true});
        else if(top)focusModal(document.getElementById(top));
        else {const main=document.querySelector('main');main.tabIndex=-1;main.focus({preventScroll:true});}
      });
    }
    // Het wisselvenster blijft boven het toetsenbord staan (zoek-blad.js).
    volgZoekBladen([document.getElementById('modal-wissel')]);
    document.querySelectorAll('.modal-achtergrond').forEach(modal=>{
      modal.querySelector('.modal').setAttribute('role','dialog');
      modal.querySelector('.modal').setAttribute('aria-label',t(modalLabels[modal.id]));
      modal.addEventListener('click',event=>{
        if(event.target===modal || event.target.closest('[data-sluit]')){sluitModal(modal.id);render();}
      });
    });
    document.addEventListener('keydown',event=>{
      const id=modalStack.at(-1);if(!id)return;
      if(event.key==='Escape'){event.preventDefault();sluitModal(id);render(); return;}
      if(event.key!=='Tab')return;
      const modal=document.getElementById(id);const items=focusable(modal);
      if(!items.length){event.preventDefault();focusModal(modal);return;}
      const first=items[0],last=items.at(-1);
      if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){event.preventDefault();last.focus();}
      else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){event.preventDefault();first.focus();}
    });

    // --- na het afronden: de lichaamsfiguur met wat er getraind is (16/11) ------
    // Wens van Maxime: de figuur van Progressie tonen wanneer de klant klaar is met een workout; wie dat scherm
    // sluit, komt op het beginscherm. De figuur kleurt naar deze ene workout.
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
    // Geeft false als er niets te tonen valt (alleen cardio, geen figuur, een trage verbinding): dan gaat de klant
    // meteen naar het beginscherm, zoals voorheen.
    let tekenKlaar = null;
    async function toonKlaar(rij) {
      const kaart = await Promise.race([laadSpierkaart(), new Promise((klaar) => setTimeout(() => klaar(null), 2500))]);
      const stand = spierenVanWorkout(rij, [...bibliotheekById.values()]);
      if (!kaart || !stand.getraind.length) return false;
      // Onder de figuur: de nieuwe records van deze workout, dan pas de sets per spier. Lukt het rekenen niet, dan
      // staat het blad er zonder records.
      let records = [];
      try { records = recordsVanWorkout(historie, rij); } catch { records = []; }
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

    // De sets zoals ze in de databank komen. Gooit een fout met de oefening en de set erbij als een waarde niet klopt.
    function bouwSetsVoorLog() {
      const setsVoorLog = [];
      slots.forEach((_, idx) => {
        const ex = slotOefening(idx);
        const cardio = isCardio(idx);
        const wissel = state.swaps[idx];
        const sleutel = sleutelVoor(idx);
        const eigenNotitie = (state.notes[sleutel] || '').trim();
        const wisselNotitie = wissel ? `[Gewisseld van: ${wissel.original_name}]` : '';
        const notes = slots[idx].extra ? extraNotitie(eigenNotitie) : wisselNotitie && eigenNotitie ? `${wisselNotitie} ${eigenNotitie}` : (wisselNotitie || eigenNotitie);
        (state.sets[sleutel] || []).forEach((s, setIdx) => {
          if (setIngevuld(s, cardio)) {
            let validated;
            try { validated = cardio ? validateCardioSet(s) : validateWorkoutSet(s); } catch(error) {throw new Error(`${ex.name_nl}, set ${setIdx+1}: ${error.message}`);}
            setsVoorLog.push({
              exercise_id: String(ex.id || ''),
              exercise_name: String(ex.name_nl || ''),
              set_num: setIdx + 1,
              ...(cardio ? { duration_min: validated.duration_min, distance_km: validated.distance_km }
                : { reps: validated.reps, weight_kg: validated.weight_kg }),
              rpe: validated.rpe,
              notes,
              original_exercise_id: wissel ? String(wissel.original_id || '') : '',
              original_exercise_name: wissel ? String(wissel.original_name || '') : '',
            });
          }
        });
      });
      return setsVoorLog;
    }
    // Wat er van deze training in de databank staat, als vingerafdruk. Een staat van voor 12/12/2026 kent die niet:
    // dan geldt de bewaarde rij uit de historiek. Is ook die er niet, dan is het onbekend (null).
    function opgeslagenVingerafdruk() {
      if (typeof state.opgeslagen === 'string') return state.opgeslagen;
      const rij = historie.find((r) => String(r.id) === String(state.completedId));
      return rij ? setsVingerafdruk(rij.data?.sets) : null;
    }
    // Staan er op dit toestel sets die nog niet in de afgeronde training zitten?
    function heeftWijzigingen() {
      if (!state.completedId) return false;
      let nu;
      try { nu = setsVingerafdruk(bouwSetsVoorLog()); } catch { return true; }
      const oud = opgeslagenVingerafdruk();
      return oud === null ? telGelogdeSets() > 0 : nu !== oud;
    }

    // --- afronden: bevestigd opslaan; herhalingen gebruiken dezelfde aanvraagcode

    document.getElementById('knop-afronden').addEventListener('click', async () => {
      const knop = document.getElementById('knop-afronden');
      if (knop.disabled || (state.completedId && !heeftWijzigingen())) return;
      const bijwerken = Boolean(state.completedId);
      knop.disabled = true;
      knop.textContent = t('Bezig…');
      meldWeg();

      // Rijvorm exact zoals loggen 1 (mirror-MAP: workout -> workout_logs, append).
      // Set-veldnamen uit loggen 1: exercise_id, exercise_name, set_num, reps,
      // weight_kg, rpe, notes, original_exercise_id, original_exercise_name.
      // Een cardio-set draagt duration_min en distance_km in plaats van reps en weight_kg.
      // Geen e-mail in de payload: identiteit = sessie (user_id-kolom).
      let setsVoorLog;
      try {
        setsVoorLog = bouwSetsVoorLog();
      } catch(error) {
        meldFout(error.message);
        updateAfrondKnop();
        return;
      }

      if (!setsVoorLog.length) {
        meldFout(t('Geen afgevinkte sets om te loggen.'));
        updateAfrondKnop();
        return;
      }

      try {
        const operationKey = `workout-${datum}-${programId}-${workoutId}-${state.sessionId}`;
        const rij = {
          user_id: sessie.user.id,
          log_date: datum,
          data: {
            datum,
            program_id: programId,
            workout_id: workoutId,
            workout_name: workout.workout_name || workoutId,
            sets: setsVoorLog,
          },
        };
        let saved;
        if (bijwerken) {
          // Dezelfde training bijwerken, geen tweede erbij. Rechtstreeks: de wachtrij kent alleen nieuwe trainingen.
          saved = await saveRecord('workout_logs', { ...rij, id: state.completedId });
          state.opgeslagen = setsVingerafdruk(saved.data.sets);
          historie = [...historie.filter((r) => String(r.id) !== String(saved.id)), saved];
          bewaarState();
          meldOk(eenSet(saved.data.sets.length) ? t('Workout bijgewerkt: 1 set.') : t('Workout bijgewerkt: {n} sets.', { n: saved.data.sets.length }));
          render();
          return;
        }
        try { saved = await outbox.submit('workout_logs', rij, operationKey); }
        catch (fout) {
          if (fout?.code !== 'PENDING_WRITE') throw fout;
          // Een eerdere poging van deze training wacht nog (de verbinding viel weg) en de klant heeft intussen
          // iets gewijzigd. Eerst die poging afleveren zoals ze was, dan de training bijwerken met wat er nu
          // staat: zo komt er geen tweede training bij en gaat er niets verloren.
          const eerste = await outbox.retry(sessie.user.id, outbox.key(sessie.user.id, operationKey));
          saved = await saveRecord('workout_logs', { ...rij, id: eerste.id });
        }
        // Nieuwe records van deze training gaan mee naar het beginscherm. Dat is extra: mislukt het, dan
        // is de workout toch opgeslagen.
        try {
          const eerder = historie.filter(rij => String(rij.id) !== String(saved.id) && String(rij.id) !== String(state.completedId));
          const records = nieuweRecords(sessiesPerOefening([...eerder, saved]), datum, { op: datum })
            .filter(record => saved.data.sets.some(set => oefenSleutel(set) === record.sleutel));
          if (records.length) sessionStorage.setItem('mdk2-workout-records', JSON.stringify(records.slice(0, 3).map(record => ({ naam: record.naam, tekst: `${t(SOORT_LABEL[record.soort])} · ${recordTekst(record.soort, record)}` }))));
          else sessionStorage.removeItem('mdk2-workout-records');
        } catch { /* de melding is extra */ }
        state.completedId = saved.id;
        state.opgeslagen = setsVingerafdruk(saved.data.sets);
        bewaarState();
        // Retain the request receipt for this workout/day so a reload cannot duplicate it.
        // Daarna eerst de figuur met wat er getraind is; wie ze sluit, gaat naar het beginscherm.
        meldOk(`Workout opgeslagen: ${saved.data.sets.length} sets.`);
        if (engels) meldOk(eenSet(saved.data.sets.length) ? t('Workout opgeslagen: 1 set.') : t('Workout opgeslagen: {n} sets.', { n: saved.data.sets.length }));
        if (!(await toonKlaar(saved))) naarBeginscherm();
      } catch (err) {
        // Zonder verbinding (08/12/2026) is dit geen fout: de training staat in de wachtrij op het toestel en het
        // beginscherm verstuurt ze zodra er weer verbinding is. Tot dan kan de klant hier nog sets bijwerken.
        let wacht = false;
        try { wacht = wachtenden(outbox, sessie.user.id, { tabel: 'workout_logs' }).some(entry => entry.key === dezeTraining) && await geenVerbinding(); } catch { wacht = false; }
        if (wacht) meldOk(t('Geen verbinding. Je training staat op dit toestel en wordt verstuurd zodra je de app opent met verbinding.'));
        else meldFout(t('Opslaan mislukt: {fout}', { fout: err.message }));
      } finally {
        updateAfrondKnop();
      }
    });

    // --- start ---------------------------------------------------------------
    if (!programId || !workoutId) {
      location.replace('/app/programma.html');
    } else {
      try {
        await Promise.all([laadBibliotheek(), laadHistorie()]);
        programma = await laadProgramma();
        if (!programma) throw new Error('Programma niet gevonden.');
        workout = (programma.workouts || []).find((w) => w.workout_id === workoutId);
        if (!workout) throw new Error('Workout niet gevonden in dit programma.');
        schemaSlots = (workout.exercises || []).map((slot) => ({
          exercise: verrijk(slot),
          sets: Number(slot.sets) || 1,
          reps_target: slot.reps_target,
          weight_target_kg: slot.weight_target_kg,
          notes: slot.notes || null,
          rest_seconds: slot.rest_seconds ?? null,
          rpe_target: slot.rpe_target ?? null,
        }));
        bouwSlots();
        render();
        // Het lichaam volgens de regel lezen (account, "Over jou") en de figuur voor het blad na de workout alvast
        // ophalen, zodat ze er bij het afronden meteen staat. Niets wacht hierop en het mislukt nooit: een fout of
        // een trage verbinding valt terug op de volgende stap van de regel, en tot dan geldt wat dit toestel al weet.
        leesLichaam().then((model) => { if (!lichaamGekozen) lichaam = model; laadSpierkaart(); });
      } catch (err) {
        // Een schema dat niet bestaat, komt niet vanzelf terug; al de rest (de verbinding) is opnieuw te proberen.
        if (/niet gevonden/.test(err.message)) inhoud.innerHTML = `<div class="kaart leeg">${escapeHtml(err.message)}</div>`;
        else toonStartFout(inhoud, err.message);
        // De twee eigen meldingen hierboven blijven in het Nederlands gegooid (de regel hierboven herkent ze aan
        // hun tekst); op het scherm krijgen ze bij Engels hun vertaling.
        const eigenMelding = engels && inhoud.querySelector('.kaart.leeg');
        if (eigenMelding) eigenMelding.textContent = t(err.message);
      }
    }
  
