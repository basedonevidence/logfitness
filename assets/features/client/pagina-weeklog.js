// Het script van app/weeklog.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { requireSession as vereisSessie, saveRecord, listRecords } from '/assets/services/index.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { startSessie } from '/assets/features/client/start.js';
    import { t, taal, vertaalPagina } from '/assets/ui/taal.js';
    await mountShell({active:'vandaag'});
    // Taalkeuze (fase 2, 18/11/2026): koos de klant Engels, dan krijgt de vaste tekst van de pagina (data-t) hier
    // haar vertaling. Alle tekst hieronder gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst
    // terug. Wat bewaard wordt (data-waarde van de fotokeuze) blijft in beide talen Nederlands.
    vertaalPagina(document);

    // --- sessie-gate ---------------------------------------------------------
    // Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop; het formulier gaat uit beeld.
    const sessie = await startSessie(vereisSessie, document.getElementById('start-fout'), { verberg: [document.getElementById('formulier')] });

    // --- veldnamen exact zoals loggen 1 (mirror-MAP: weeklog -> weekly_summaries,
    // upsert op user_id+week). Geen e-mail in de payload: identiteit = sessie.
    const VELDEN = {
      weekVan: 'week-van',
      weekTot: 'week-tot',
      skinRug: 'skin-rug',
      skinBuik: 'skin-buik',
      skinBiceps: 'skin-biceps',
      skinTriceps: 'skin-triceps',
      tanitaGewicht: 'tanita-gewicht',
      tanitaVet: 'tanita-vet',
      tanitaSpier: 'tanita-spier',
      tanitaWater: 'tanita-water',
      tanitaVisceraal: 'tanita-visceraal',
      libido: 'libido',
      huidkwaliteit: 'huidkwaliteit',
      sociaal: 'sociaal',
      mondzorg: 'mondzorg',
      sauna: 'sauna',
      goed: 'goed',
      moeilijk: 'moeilijk',
      vraag: 'vraag',
      foto: 'foto',
      cyclus: 'cyclus',
      notities: 'notities',
    };
    const el = (id) => document.getElementById(id);

    // --- datum-/week-helpers (zelfde logica als lib/supabase-mirror.mjs) -----
    const pad2 = (n) => String(n).padStart(2, '0');

    function normalizeDate(v) {
      if (!v) return null;
      const s = String(v).trim();
      let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
      m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (m) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
      const d = new Date(s);
      return isNaN(d) ? null : d.toISOString().slice(0, 10);
    }

    // ISO-8601-weeknummer -> 'YYYY-Www' (matcht de week-kolom en loggen 1's mirror).
    function isoWeek(v) {
      const nd = normalizeDate(v);
      if (!nd) return null;
      const d = new Date(nd + 'T00:00:00Z');
      if (isNaN(d)) return null;
      const dag = (d.getUTCDay() + 6) % 7;          // ma=0 .. zo=6
      d.setUTCDate(d.getUTCDate() - dag + 3);        // schuif naar de donderdag van deze week
      const eersteDonderdag = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
      const week = 1 + Math.round(
        ((d - eersteDonderdag) / 86400000 - 3 + ((eersteDonderdag.getUTCDay() + 6) % 7)) / 7
      );
      return `${d.getUTCFullYear()}-W${pad2(week)}`;
    }

    // Lokale datum als ISO (geen toISOString: die pakt de UTC-dag).
    const lokaalIso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

    // --- schalen (1-10) en foto-keuze ---------------------------------------
    function zetSchaal(naam, waarde) {
      el(naam).value = waarde;
      document.querySelectorAll(`.schaal[data-naam="${naam}"] button`)
        .forEach((b) => {const selected=b.dataset.waarde === waarde;b.classList.toggle('gekozen',selected);b.setAttribute('aria-pressed',String(selected));});
    }

    for (const schaal of document.querySelectorAll('.schaal')) {
      const naam = schaal.dataset.naam;
      // De naam voor een schermlezer: in het Nederlands het veld zelf, zoals altijd; in het Engels het (vertaalde)
      // label dat er net boven staat.
      const leesNaam = taal() === 'nl' ? naam : (schaal.previousElementSibling?.textContent || naam).trim();
      schaal.setAttribute('role','group');schaal.setAttribute('aria-label',leesNaam);
      for (let i = 1; i <= 10; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = i;
        b.dataset.waarde = String(i);
        b.setAttribute('aria-label',t('{naam}: {n} van 10', { naam: leesNaam, n: i }));b.setAttribute('aria-pressed','false');
        b.addEventListener('click', () => {
          // nogmaals klikken maakt de keuze weer leeg (partial submits zijn de norm)
          zetSchaal(naam, el(naam).value === b.dataset.waarde ? '' : b.dataset.waarde);
          bewaarConcept();
        });
        schaal.appendChild(b);
      }
    }

    function zetFoto(waarde) {
      el('foto').value = waarde;
      document.querySelectorAll('#foto-keuzes button')
        .forEach((b) => {const selected=b.dataset.waarde === waarde;b.classList.toggle('gekozen',selected);b.setAttribute('aria-pressed',String(selected));});
    }
    document.querySelectorAll('#foto-keuzes button').forEach((b) => {
      b.setAttribute('aria-pressed','false');
      b.addEventListener('click', () => {
        zetFoto(el('foto').value === b.dataset.waarde ? '' : b.dataset.waarde);
        bewaarConcept();
      });
    });

    // --- formulier lezen / vullen / wissen ----------------------------------
    function leesFormulier() {
      const uit = { type: 'weeklog' };
      for (const [k, id] of Object.entries(VELDEN)) uit[k] = el(id).value;
      return uit;
    }

    // Datums (weekVan/weekTot) blijven altijd wat de klant koos; alleen de
    // inhoudelijke velden worden gevuld vanaf server of concept.
    function vulFormulier(d) {
      for (const [k, id] of Object.entries(VELDEN)) {
        if (k === 'weekVan' || k === 'weekTot') continue;
        const w = d?.[k];
        if (w === undefined || w === null) continue;
        if (id === 'libido' || id === 'huidkwaliteit') zetSchaal(id, String(w));
        else if (id === 'foto') zetFoto(String(w));
        else el(id).value = w;
      }
    }

    function wisFormulier() {
      for (const [k, id] of Object.entries(VELDEN)) {
        if (k === 'weekVan' || k === 'weekTot') continue;
        if (id === 'libido' || id === 'huidkwaliteit') zetSchaal(id, '');
        else if (id === 'foto') zetFoto('');
        else el(id).value = '';
      }
    }

    // --- concept in localStorage per week (offline-vriendelijk) -------------
    // Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag
    // een concept van klant A nooit onder klant B geladen en verstuurd worden.
    const conceptSleutel = (week) => `mdk2-weeklog-concept-${sessie.user.id}-${week}`;

    function bewaarConcept() {
      const week = isoWeek(el('week-van').value);
      if (!week) return;
      try { localStorage.setItem(conceptSleutel(week), JSON.stringify(leesFormulier())); } catch {}
    }

    function leesConcept(week) {
      try {
        const ruw = localStorage.getItem(conceptSleutel(week));
        return ruw ? JSON.parse(ruw) : null;
      } catch { return null; }
    }

    // --- week wisselen: server is de bron, concept (onbewaarde edits) erbovenop
    let laadToken = 0;
    function setLoading(loading) {
      el('formulier').setAttribute('aria-busy',String(loading));
      el('formulier').querySelectorAll('input:not(#week-van):not(#week-tot),textarea,select,button').forEach(field=>field.disabled=loading);
    }
    async function wisselWeek() {
      const status = el('week-status');
      const beurt = ++laadToken;
      const week = isoWeek(el('week-van').value);
      wisFormulier();
      if (!week) { setLoading(false);status.textContent = t('Kies eerst de datum bij "week van".'); return; }

      setLoading(true);
      status.className='hulp';status.setAttribute('role','status');
      status.textContent = `${t('Wordt opgeslagen als week {week}.', { week })} ${t('Laden…')}`;

      let bestaand = null;
      let loadError = '';
      try {
        const rows = await listRecords('weekly_summaries', {userId:sessie.user.id,from:week,to:week,limit:1});
        bestaand = rows[0] || null;
      } catch (err) { loadError = err.message || t('Geen verbinding'); }
      if (beurt !== laadToken) return; // klant koos ondertussen een andere week
      setLoading(false);

      if (bestaand?.data) vulFormulier(bestaand.data);
      const concept = leesConcept(week);
      if (concept) vulFormulier(concept);

      document.querySelectorAll('.checkin-extra').forEach(detail => {detail.open=[...detail.querySelectorAll('input,textarea,select')].some(field=>field.value !== '');});
      if(loadError) {
        status.className='melding melding--fout';status.setAttribute('role','alert');
        status.textContent=t('Week {week} kon niet worden gecontroleerd: {fout}. {concept} Bij versturen kan een eerdere registratie worden vervangen.', { week, fout: loadError, concept: concept ? t('Je lokale concept is geladen.') : t('Je kunt een lokaal concept invullen.') });
        return;
      }
      status.textContent = bestaand
        ? t('Wordt opgeslagen als week {week}. Er staat al een weeklog voor deze week; versturen overschrijft die.', { week })
        : `${t('Wordt opgeslagen als week {week}.', { week })} ${concept ? t('Lokaal concept geladen, nog niet verzonden.') : t('Nog geen registratie voor deze week.')}`;
    }

    el('week-van').addEventListener('change', () => {
      const van = el('week-van').value;
      if (van) {
        const tot = new Date(van + 'T12:00:00');
        tot.setDate(tot.getDate() + 6);
        el('week-tot').value = lokaalIso(tot);
      }
      wisselWeek();
    });

    // Concepten bewaren bij elke wijziging (schalen/foto doen dit in hun handler).
    el('formulier').addEventListener('input', event => { if(!['week-van','week-tot'].includes(event.target.id))bewaarConcept(); });

    // --- meldingen ----------------------------------------------------------
    function toon(soort, tekst) {
      const m = el('melding');
      m.className = `melding melding--${soort}`;
      m.textContent = tekst;
      m.setAttribute('role',soort === 'fout' ? 'alert' : 'status');
      m.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // --- versturen: upsert naar weekly_summaries op user_id+week ------------
    el('formulier').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (el('formulier').getAttribute('aria-busy') === 'true') return;
      el('melding').className = 'melding';

      const van = el('week-van').value;
      const tot = el('week-tot').value;
      if (!van || !tot) { toon('fout', t('Vul zowel "week van" als "week tot" in.')); return; }
      if (tot < van) { toon('fout', t('De einddatum ligt voor de startdatum. Pas de datums aan.')); return; }
      const week = isoWeek(van);
      if (!week) { toon('fout', t('De datum bij "week van" is niet geldig.')); return; }

      const knop = el('knop-verstuur');
      knop.disabled = true;
      knop.textContent = t('Versturen…');
      try {
        const rij = {
          user_id: sessie.user.id,
          week,
          data: leesFormulier(),
          updated_at: new Date().toISOString(),
        };
        await saveRecord('weekly_summaries', rij);

        try { localStorage.removeItem(conceptSleutel(week)); } catch {}
        el('week-status').className='hulp';el('week-status').setAttribute('role','status');
        el('week-status').textContent =
          t('Wordt opgeslagen als week {week}. Er staat al een weeklog voor deze week; versturen overschrijft die.', { week });
        toon('ok', t('Je weekreflectie voor week {week} is opgeslagen. Max bekijkt ze bij het wekelijkse rapport. Later aanvullen kan: opnieuw versturen overschrijft deze week.', { week }));
      } catch (fout) {
        toon('fout', t('Opslaan is niet gelukt. Controleer je verbinding en probeer opnieuw. ({fout})', { fout: fout?.message || fout }));
      } finally {
        knop.disabled = false;
        knop.textContent = t('Verstuur week');
      }
    });

    // --- start: standaard vorige zondag t/m zaterdag (zoals loggen 1) -------
    const vandaag = new Date();
    const offset = vandaag.getDay() === 0 ? 7 : vandaag.getDay();
    const zondag = new Date(vandaag);
    zondag.setDate(vandaag.getDate() - offset);
    const zaterdag = new Date(zondag);
    zaterdag.setDate(zondag.getDate() + 6);
    el('week-van').value = lokaalIso(zondag);
    el('week-tot').value = lokaalIso(zaterdag);
    await wisselWeek();
  
