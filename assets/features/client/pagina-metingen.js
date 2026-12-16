// Het script van app/metingen.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { vereisSessie } from '/assets/supabase.js';
    import { listAllRecords, outbox, geenVerbinding } from '/assets/services/index.js';
    import { wachtSleutelVoorMeting, metWachtende } from '/assets/features/client/metingen-offline-model.js';
    import { verstuurWachtende, wachtenden, toonWachtrij } from '/assets/features/client/wachtrij.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { startSessie } from '/assets/features/client/start.js';
    // Taalkeuze (fase 3, 19/11/2026): de vaste tekst draagt data-t, de tekst die dit script maakt gaat door t().
    // In het Nederlands verandert er niets. Wat bewaard wordt (de meting zelf) kent geen taal.
    import { t, taal, locale, vertaalPagina } from '/assets/ui/taal.js';
    await mountShell({active:'meer'});
    vertaalPagina(document);

    // Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop; het formulier gaat uit beeld.
    const sessie = await startSessie(vereisSessie, document.getElementById('start-fout'), { verberg: [document.getElementById('formulier'), document.getElementById('lijst').closest('section')] });

    const $ = (id) => document.getElementById(id);
    const meld = (tekst, soort = 'info') => {
      const m = $('melding');
      m.textContent = tekst;
      m.className = tekst ? `melding melding--${soort}` : 'melding';
    };

    // --- veld-definitie: form-id <-> payload-veld (tanita-vorm uit loggen 1) --
    // Payload-veldnamen = de tanita-schrijfvorm van loggen 1 (Code.gs
    // parseTanitaValues + lib/supabase-mirror.mjs type 'tanita' -> body_metrics).
    const VELDEN = [
      { id: 'gewicht',    veld: 'weight',        min: 30,  max: 200, label: 'Gewicht' },
      { id: 'vet',        veld: 'fat_pct',       min: 3,   max: 60,  label: 'Vet %' },
      { id: 'spier',      veld: 'muscle',        min: 20,  max: 100, label: 'Spiermassa' },
      { id: 'water',      veld: 'water_pct',     min: 30,  max: 75,  label: 'Lichaamswater' },
      { id: 'visceraal',  veld: 'visceral',      min: 1,   max: 30,  label: 'Visceraal vet' },
      { id: 'bmr',        veld: 'bmr',           min: 500, max: 5000, label: 'BMR' },
      { id: 'metleeftijd',veld: 'metabolic_age', min: 10,  max: 100, label: 'Metabolische leeftijd' },
      { id: 'botmassa',   veld: 'bone_mass',     min: 1.5, max: 5,   label: 'Botmassa' },
    ];

    // --- helpers -------------------------------------------------------------
    const vandaagIso = () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    // Komma- én puntdecimalen accepteren; lege invoer = null.
    const naarGetal = (v) => {
      const s = String(v ?? '').trim().replace(',', '.');
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    };
    // Getallen met een komma in het Nederlands en met een punt in het Engels; invoer mag in beide vormen.
    const fmt = (n) => (n == null ? '' : String(Math.round(n * 10) / 10).replace('.', taal() === 'nl' ? ',' : '.'));
    const NL_DATUM = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const datumNl = (iso) => { try { return NL_DATUM.format(new Date(iso + 'T12:00:00')); } catch { return iso; } };

    // Oudere rijen kunnen weeklog-veldnamen dragen (backfill) — beide vormen lezen.
    const lees = (d, ...keys) => {
      for (const k of keys) { const n = naarGetal(d?.[k]); if (n != null && !Number.isNaN(n)) return n; }
      return null;
    };
    const normaliseer = (d) => ({
      gewicht: lees(d, 'weight', 'tanitaGewicht', 'gewicht'),
      vet:     lees(d, 'fat_pct', 'tanitaVet'),
      spier:   lees(d, 'muscle', 'tanitaSpier'),
      water:   lees(d, 'water_pct', 'tanitaWater'),
      visc:    lees(d, 'visceral', 'tanitaVisceraal'),
    });

    // --- concepten in localStorage per datum (zoals loggen 1) ----------------
    const conceptKey = (datum) => `mdk2:metingen:concept:${sessie.user.id}:${datum}`;
    const bewaarConcept = () => {
      const datum = $('datum').value;
      if (!datum) return;
      const raw = {};
      for (const v of VELDEN) raw[v.id] = $(v.id).value;
      try { localStorage.setItem(conceptKey(datum), JSON.stringify(raw)); } catch { /* quota: concept is nice-to-have */ }
    };
    const leesConcept = (datum) => {
      try { return JSON.parse(localStorage.getItem(conceptKey(datum)) || 'null'); } catch { return null; }
    };

    const maakLeeg = () => { for (const v of VELDEN) $(v.id).value = ''; };
    const vulUitServer = (data) => {
      maakLeeg();
      for (const v of VELDEN) {
        const n = lees(data, v.veld);
        if (n != null) $(v.id).value = fmt(n);
      }
      // Weeklog-vorm als fallback (backfill-rijen).
      if (!$('gewicht').value) $('gewicht').value = fmt(lees(data, 'tanitaGewicht', 'gewicht'));
      if (!$('vet').value) $('vet').value = fmt(lees(data, 'tanitaVet'));
      if (!$('spier').value) $('spier').value = fmt(lees(data, 'tanitaSpier'));
      if (!$('water').value) $('water').value = fmt(lees(data, 'tanitaWater'));
      if (!$('visceraal').value) $('visceraal').value = fmt(lees(data, 'tanitaVisceraal'));
    };

    // --- de metingen: van de server, of zonder verbinding uit de kopie op het toestel (10/12/2026) ---
    // Eén lijst voor het formulier en voor "Laatste metingen". Wat nog op verbinding wacht, ligt eroverheen: een
    // wachtende meting vervangt de rij van haar dag, zoals ze dat ook doet zodra ze verstuurd is.
    let serverRijen = null;
    const wachtend = () => wachtenden(outbox, sessie.user.id, { tabel: 'body_metrics' });
    // Wat de server tijdens dit bezoek bevestigde, wint van de lijst: opende de klant de pagina zonder verbinding,
    // dan komt de lijst tot het volgende bezoek uit de kopie, en die kent de net verstuurde meting nog niet.
    const bevestigd = new Map();
    const alleMetingen = () => metWachtende([...bevestigd.values(), ...(serverRijen || [])], wachtend());
    async function laadMetingen() {
      try { serverRijen = await listAllRecords('body_metrics', { userId: sessie.user.id }); return true; }
      catch (fout) { console.error('[metingen] laden mislukt', fout); return false; }
    }
    function toonWachtend() { toonWachtrij($('wachtrij'), wachtend().length, () => werkWachtrijBij()); }
    let wachtrijBezig = null;
    function werkWachtrijBij() {
      wachtrijBezig ||= (async () => {
        try {
          const { klaar } = await verstuurWachtende(outbox, sessie.user.id, { tabel: 'body_metrics' });
          for (const entry of klaar) if (entry.saved?.log_date) bevestigd.set(entry.saved.log_date, entry.saved);
          if (klaar.length) { await laadMetingen(); toonLijst(); }
        } finally { wachtrijBezig = null; toonWachtend(); }
      })();
      return wachtrijBezig;
    }

    // --- datum wisselen: server is de bron, concept als vangnet --------------
    // behoudInvoer: bij het openen van de pagina. Tikte de klant al iets in terwijl de lijst nog laadde, dan blijft
    // dat staan; het formulier wordt dan niet meer gevuld of leeggemaakt.
    function laadVoorDatum(datum, { behoudInvoer = false } = {}) {
      meld('');
      if (!datum) return;
      if (behoudInvoer && VELDEN.some((v) => $(v.id).value !== '')) return;
      const rij = alleMetingen().find((r) => r.log_date === datum);
      if (rij?.data) {
        vulUitServer(rij.data);
        meld(t('Er staat al een meting voor deze datum — opslaan overschrijft ze.'), 'info');
        return;
      }
      const concept = leesConcept(datum);
      maakLeeg();
      if (concept) for (const v of VELDEN) $(v.id).value = concept[v.id] || '';
    }

    // --- opslaan -------------------------------------------------------------
    async function opslaan(e) {
      e.preventDefault();
      meld('');
      const datum = $('datum').value;
      if (!datum) return meld(t('Kies eerst de datum van je meting.'), 'fout');
      if (datum > vandaagIso()) return meld(t('Een meting in de toekomst kan niet.'), 'fout');

      const payload = { type: 'tanita', datum };
      for (const v of VELDEN) {
        const n = naarGetal($(v.id).value);
        if (n == null) continue;
        if (Number.isNaN(n)) return meld(t('{veld}: dat is geen geldig getal.', { veld: t(v.label) }), 'fout');
        if (n < v.min || n > v.max) return meld(t('{veld}: waarde buiten bereik ({min}–{max}).', { veld: t(v.label), min: v.min, max: v.max }), 'fout');
        payload[v.veld] = n;
      }
      if (payload.weight == null) return meld(t('Vul minstens je gewicht in.'), 'fout');

      $('knop-opslaan').disabled = true;
      const rij = {
        user_id: sessie.user.id,
        log_date: datum,
        data: payload,
        updated_at: new Date().toISOString(),
      };
      // Via de wachtrij: valt de verbinding weg, dan blijft de meting op het toestel staan en gaat ze later mee.
      // Elke dag heeft één plaats; een nieuwe meting van dezelfde dag vervangt de vorige die nog wacht.
      const sleutel = wachtSleutelVoorMeting(datum), plaats = outbox.key(sessie.user.id, sleutel);
      let error, wacht = false;
      try {
        if (wachtend().some((entry) => entry.key === plaats)) outbox.acknowledge(sessie.user.id, plaats);
        const bewaard = await outbox.submit('body_metrics', rij, sleutel);
        outbox.acknowledge(sessie.user.id, plaats);
        if (bewaard?.log_date) bevestigd.set(bewaard.log_date, bewaard);
      } catch (failure) {
        error = failure;
        try { wacht = wachtend().some((entry) => entry.key === plaats) && (sessie.offline === true || await geenVerbinding()); } catch { wacht = false; }
      }
      $('knop-opslaan').disabled = false;
      toonWachtend();

      if (error && !wacht) {
        console.error('[metingen] opslaan mislukt', error);
        // Geen wachtende kopie laten liggen van een meting die de server weigerde.
        try { if (wachtend().some((entry) => entry.key === plaats)) outbox.acknowledge(sessie.user.id, plaats); } catch { /* blijft zichtbaar als wachtend */ }
        toonWachtend();
        return meld(t('Opslaan is niet gelukt. Controleer je verbinding en probeer opnieuw.'), 'fout');
      }
      try { localStorage.removeItem(conceptKey(datum)); } catch { /* geen ramp */ }
      // Alles is bewaard: de taalkeuze rechtsboven hoeft niet meer te waarschuwen voor verloren invoer.
      document.dispatchEvent(new CustomEvent('mdk:bewaard'));
      if (wacht) meld(t('Geen verbinding. Je meting staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.'), 'info');
      else { meld(t('Meting van {datum} opgeslagen.', { datum: datumNl(datum) }), 'ok'); await laadMetingen(); }
      toonLijst();
    }

    // --- lijst: laatste 10 metingen met delta t.o.v. vorige ------------------
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const deltaBadge = (nu, vorig, eenheid) => {
      if (nu == null || vorig == null) return '';
      const d = Math.round((nu - vorig) * 10) / 10;
      const teken = d > 0 ? '+' : '';
      return `<span class="delta">${teken}${fmt(d)}${eenheid}</span>`;
    };

    function toonLijst() {
      const el = $('lijst');
      if (serverRijen === null && !wachtend().length) {
        el.innerHTML = `<p class="stil">${t('Kon je metingen niet laden. Herlaad de pagina om het opnieuw te proberen.')}</p>`;
        return;
      }
      // 11 rijen: de 10e heeft zijn voorganger nodig voor de delta.
      const rijen = alleMetingen().slice(0, 11).map((r) => ({ datum: r.log_date, wacht: r.wacht === true, ...normaliseer(r.data) }));
      if (!rijen.length) {
        el.innerHTML = `<p class="stil">${t('Nog geen metingen. Log je eerste meting hierboven.')}</p>`;
        return;
      }
      const html = rijen.slice(0, 10).map((r, i) => {
        const vorig = rijen[i + 1] || null;
        const sub = [
          r.vet != null ? `${t('Vet {waarde}%', { waarde: fmt(r.vet) })}${deltaBadge(r.vet, vorig?.vet, '%')}` : '',
          r.spier != null ? `${t('Spier {waarde} kg', { waarde: fmt(r.spier) })}${deltaBadge(r.spier, vorig?.spier, ' kg')}` : '',
          r.water != null ? t('Water {waarde}%', { waarde: fmt(r.water) }) : '',
          r.visc != null ? t('Visceraal {waarde}', { waarde: fmt(r.visc) }) : '',
        ].filter(Boolean).join(' · ');
        return `
          <div class="meting-rij${r.wacht ? ' meting-rij--wacht' : ''}">
            <div>
              <div class="meting-datum">${esc(datumNl(r.datum))}</div>
              ${sub ? `<div class="meting-sub">${sub}</div>` : ''}
            </div>
            <div class="meting-gewicht">${r.gewicht != null ? `${fmt(r.gewicht)} kg` : '—'}${deltaBadge(r.gewicht, vorig?.gewicht, ' kg')}</div>
          </div>`;
      }).join('');
      el.innerHTML = html;
    }

    // --- init ----------------------------------------------------------------
    $('datum').max = vandaagIso();
    $('datum').value = vandaagIso();
    $('datum').addEventListener('change', () => laadVoorDatum($('datum').value));
    $('formulier').addEventListener('input', (e) => { if (e.target.id !== 'datum') bewaarConcept(); });
    $('formulier').addEventListener('submit', opslaan);

    await laadMetingen();
    laadVoorDatum(vandaagIso(), { behoudInvoer: true }); toonLijst(); toonWachtend();
    // Wat nog wacht, gaat nu mee; komt de verbinding later terug, dan opnieuw.
    if (wachtend().length) werkWachtrijBij();
    addEventListener('online', () => { if (wachtend().length) werkWachtrijBij(); });
  
