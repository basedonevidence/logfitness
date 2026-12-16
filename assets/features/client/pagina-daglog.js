// Het script van app/daglog.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { requireSession as vereisSessie, saveRecord, listRecords, getKompasAccess, today } from '/assets/services/index.js';
    import { mountDataPanel } from '/assets/features/client/data-panel.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { startSessie } from '/assets/features/client/start.js';
    import { createPhotoFlow } from '/assets/features/client/photo-flow.js';
    import { t, taal, locale, vertaalPagina } from '/assets/ui/taal.js';
    await mountShell({active:'vandaag'});
    // Taalkeuze (fase 2, 18/11/2026): koos de klant Engels, dan krijgt de vaste tekst van de pagina (data-t) hier
    // haar vertaling. Alle tekst hieronder gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst
    // terug. Wat bewaard wordt (data-waarde, de waarden van de keuzelijst) blijft in beide talen Nederlands.
    vertaalPagina(document);
    // De fotoknop draagt een pictogram; alleen de tekst erachter wisselt.
    if (taal() !== 'nl') document.getElementById('knop-foto').lastChild.textContent = ` ${t('Foto toevoegen')}`;

    // Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop; het formulier gaat uit beeld.
    const sessie = await startSessie(vereisSessie, document.getElementById('start-fout'), { verberg: [document.getElementById('daglog-form')] });

    const $ = (id) => document.getElementById(id);


    // ------------------------------------------------------------------
    // Veldnamen: exact de payload-sleutels van loggen 1 (daglog.html),
    // zodat coach-doc en alle lezers een en dezelfde rijvorm zien.
    // Geen e-mail in de payload: identiteit = de sessie.
    // ------------------------------------------------------------------
    const VELDEN = [
      ['gewicht', 'gewicht'],
      ['slaap', 'slaap'],
      ['slaapScore', 'slaap-score'],
      ['stappen', 'stappen'],
      ['training', 'training'],
      ['trainingDetails', 'training-details'],
      ['energie', 'energie'],
      ['stemming', 'stemming'],
      ['stress', 'stress'],
      ['ontbijt', 'ontbijt'],
      ['lunch', 'lunch'],
      ['diner', 'diner'],
      ['tussendoor', 'tussendoor'],
      ['water', 'water'],
      ['spierherstel', 'spierherstel'],
      ['hrv', 'hrv'],
      ['rhr', 'rhr'],
      ['inslapen', 'inslapen'],
      ['doorslapen', 'doorslapen'],
      ['wakker', 'wakker'],
      ['helderheid', 'helderheid'],
      ['honger', 'honger'],
      ['bristol', 'bristol'],
      ['toiletFreq', 'toilet-freq'],
      ['morningWood', 'morning-wood'],
      ['cyclus', 'cyclus'],
      ['notities', 'notities'],
    ];

    // De naam van een groep knoppen voor een schermlezer. In het Nederlands het veld zelf, zoals altijd; in het
    // Engels het (vertaalde) label dat er net boven staat.
    const groepNaam = (groep) => taal() === 'nl' ? groep.dataset.doel : (groep.previousElementSibling?.textContent || groep.dataset.doel).trim();

    // 1-10-schalen opbouwen
    document.querySelectorAll('.schaal').forEach((groep) => {
      for (let i = 1; i <= 10; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.waarde = String(i);
        b.textContent = i;
        b.setAttribute('aria-label', t('{naam}: {n} van 10', { naam: groepNaam(groep), n: i }));
        b.setAttribute('aria-pressed','false');
        groep.appendChild(b);
      }
    });

    // Klik-gedrag voor schalen en keuzelijsten (nogmaals klikken = deselecteren)
    document.querySelectorAll('.schaal, .keuze').forEach((groep) => {
      const doel = $(groep.dataset.doel);
      groep.setAttribute('role','group');
      groep.setAttribute('aria-label',taal() === 'nl' ? groep.dataset.doel.replaceAll('-',' ') : groepNaam(groep));
      groep.addEventListener('click', (e) => {
        const knop = e.target.closest('button[data-waarde]');
        if (!knop) return;
        doel.value = knop.classList.contains('gekozen') ? '' : knop.dataset.waarde;
        syncUi();
        planBewaarConcept();
      });
    });

    function syncUi() {
      document.querySelectorAll('.schaal, .keuze').forEach((groep) => {
        const val = $(groep.dataset.doel).value;
        groep.querySelectorAll('button[data-waarde]').forEach((b) => {
          const selected = b.dataset.waarde === val && val !== '';
          b.classList.toggle('gekozen',selected);b.setAttribute('aria-pressed',String(selected));
        });
      });
      $('training-details-blok').classList.toggle('zichtbaar', $('training').value.startsWith('Ja'));
    }

    // ------------------------------------------------------------------
    // Datum: lokale dag (nooit UTC — bouwspec-punt 6: data-datum is heilig)
    // ------------------------------------------------------------------
    const p2 = (n) => String(n).padStart(2, '0');
    const vandaagIso = today;
    const NL = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    const datumNl = (iso) => { try { return NL.format(new Date(iso + 'T12:00:00')); } catch { return iso; } };

    // ------------------------------------------------------------------
    // Payload en formulier vullen/lezen
    // ------------------------------------------------------------------
    function bouwPayload() {
      const p = { type: 'daglog', datum: $('datum').value };
      for (const [sleutel, id] of VELDEN) p[sleutel] = $(id).value;
      return p;
    }

    function vulFormulier(data) {
      for (const [sleutel, id] of VELDEN) $(id).value = data?.[sleutel] ?? '';
      syncUi();
      document.querySelectorAll('.checkin-extra').forEach(detail => { detail.open = [...detail.querySelectorAll('input,textarea,select')].some(field => field.value !== ''); });
    }

    const isLeeg = (p) => VELDEN.every(([sleutel]) => !String(p[sleutel] ?? '').trim());

    // ------------------------------------------------------------------
    // Concepten in localStorage, per datum. Server = bron na verzenden:
    // concept wordt dan verwijderd en de serverrij is wat je terugziet.
    // ------------------------------------------------------------------
    // Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag
    // een concept van klant A nooit onder klant B geladen en verstuurd worden.
    // De datum blijft achteraan zodat de opruimloop op datum kan vergelijken.
    const PREFIX = `mdk2-daglog-concept-${sessie.user.id}-`;
    let huidigeDatum = vandaagIso();
    let bewaarTimer = null;

    function bewaarConcept(datum) {
      const p = bouwPayload();
      p.datum = datum;
      try {
        if (isLeeg(p)) localStorage.removeItem(PREFIX + datum);
        else localStorage.setItem(PREFIX + datum, JSON.stringify({ payload: p, bewaard: Date.now() }));
      } catch { /* opslag vol of geblokkeerd: stil negeren, submit blijft werken */ }
    }

    function planBewaarConcept() {
      clearTimeout(bewaarTimer);
      const d = huidigeDatum;
      bewaarTimer = setTimeout(() => { bewaarTimer = null; bewaarConcept(d); }, 400);
    }

    function flushConcept() {
      if (!bewaarTimer) return;
      clearTimeout(bewaarTimer);
      bewaarTimer = null;
      bewaarConcept(huidigeDatum);
    }

    function leesConcept(datum) {
      try {
        const raw = localStorage.getItem(PREFIX + datum);
        return raw ? JSON.parse(raw).payload : null;
      } catch { return null; }
    }

    // Oude concepten (>30 dagen) opruimen
    try {
      const grens = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k?.startsWith(PREFIX) && k.slice(PREFIX.length) < grens) localStorage.removeItem(k);
      }
    } catch { /* niet kritisch */ }

    // ------------------------------------------------------------------
    // Meldingen
    // ------------------------------------------------------------------
    function meld(el, tekst, soort) {
      const m = $(el);
      m.textContent = tekst;
      m.className = tekst ? `melding melding--${soort}` : 'melding';
      m.setAttribute('role',soort === 'fout' ? 'alert' : 'status');
    }

    // ------------------------------------------------------------------
    // Dag laden: concept eerst (onverzonden werk), anders de serverrij
    // ------------------------------------------------------------------
    function setLoading(loading) {
      $('daglog-form').setAttribute('aria-busy',String(loading));
      $('daglog-form').querySelectorAll('input:not(#datum),textarea,select,button').forEach(field=>field.disabled=loading);
    }
    let loadToken = 0;
    async function laadDag() {
      const token = ++loadToken;
      const d = huidigeDatum;
      vulFormulier({});
      meld('melding-laden', '', 'info');
      meld('melding', '', 'info');

      const concept = leesConcept(d);
      let serverData = null;
      let serverFout = '';
      setLoading(true);
      meld('melding-laden', t('Je registratie controleren…'), 'info');
      try {
        const rows = await listRecords('daily_logs', {userId:sessie.user.id,from:d,to:d,limit:1});
        serverData = rows[0]?.data || null;
      } catch (err) { serverFout = err.message || t('Geen verbinding'); }

      if (token !== loadToken || huidigeDatum !== d) return; // gebruiker is intussen van dag gewisseld
      setLoading(false);

      if (concept) {
        vulFormulier(concept);
        meld('melding-laden', serverFout ? t('Concept geladen, nog niet verzonden. Bestaande registratie kon niet worden gecontroleerd: {fout}.', { fout: serverFout }) : t('Concept geladen: dit is nog niet verzonden.'), serverFout ? 'fout' : 'info');
      } else if (serverData) {
        vulFormulier(serverData);
        meld('melding-laden', t('Je hebt {dag} al gelogd. Aanpassen en opnieuw versturen werkt de log bij.', { dag: datumNl(d) }), 'info');
      } else if (serverFout) {
        meld('melding-laden', t('Bestaande registratie kon niet worden gecontroleerd: {fout}. Je kunt een lokaal concept invullen. Bij versturen kan een eerdere registratie worden vervangen.', { fout: serverFout }), 'fout');
      } else {
        // Whiteboard 31/10: een lege dag heeft geen melding nodig.
        meld('melding-laden', '', 'info');
      }
    }

    $('datum').value = huidigeDatum;
    $('datum').addEventListener('change', () => {
      flushConcept();
      const nieuw = $('datum').value;
      if (!nieuw) return;
      huidigeDatum = nieuw;
      laadDag();
    });

    // Concept bijhouden bij elke invoer (datumveld zelf niet: dat is navigatie)
    $('daglog-form').addEventListener('input', (e) => {
      if (e.target.id !== 'datum') planBewaarConcept();
    });

    // ------------------------------------------------------------------
    // Verzenden: upsert naar daily_logs op (user_id, log_date) — zelfde
    // rijvorm als de loggen 1-mirror: { user_id, log_date, data }.
    // ------------------------------------------------------------------
    $('daglog-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if ($('daglog-form').getAttribute('aria-busy') === 'true') return;
      const datum = $('datum').value;
      if (!datum) {
        meld('melding', t('Kies eerst een datum.'), 'fout');
        $('datum').focus();
        return;
      }

      const knop = $('knop-verstuur');
      knop.disabled = true;
      knop.textContent = t('Bezig met opslaan...');
      clearTimeout(bewaarTimer);
      bewaarTimer = null;

      const rij = {
        user_id: sessie.user.id,
        log_date: datum,
        data: bouwPayload(),
        updated_at: new Date().toISOString(),
      };

      let error;
      try { await saveRecord('daily_logs', rij); } catch (failure) { error = failure; }

      knop.disabled = false;
      knop.textContent = t('Versturen');

      if (error) {
        bewaarConcept(datum); // niets kwijt: concept blijft lokaal staan
        meld('melding', t('Opslaan mislukt: {fout}. Je invoer staat lokaal bewaard, probeer zo opnieuw.', { fout: error.message }), 'fout');
        return;
      }

      try { localStorage.removeItem(PREFIX + datum); } catch { /* ok */ }
      meld('melding', t('Bedankt! Je daglog voor {dag} is opgeslagen. Tot morgen.', { dag: datumNl(datum) }), 'ok');
      meld('melding-laden', '', 'info');
      $('melding').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    await laadDag();

    // Een foto bij de uitgeschreven voeding. Dezelfde flow als op de voedingspagina: de foto
    // wordt herkend, de klant bevestigt de porties en het wordt een maaltijd in zijn voeding.
    // Hier blijft de pagina wél staan: de check-in is nog niet verstuurd en die tekst mag niet
    // verloren gaan aan een navigatie.
    createPhotoFlow({
      session: sessie,
      trigger: $('knop-foto'),
      onSaved: () => meld('melding-foto', t('Foto opgeslagen en toegevoegd aan je voeding. Je check-in staat nog open.'), 'ok'),
      onDeleted: () => meld('melding-foto', t('Foto verwijderd. Er is niets aan je voeding toegevoegd.'), 'ok'),
    });

    // Kompas only: het datapaneel onder het formulier. Een begeleidingsklant ziet niets.
    const kompas = await getKompasAccess(sessie.user.id).catch(() => null);
    if (kompas?.enabled) await mountDataPanel({ root: $('kompas-datapaneel'), session: sessie, section: 'dagboek' });
  
