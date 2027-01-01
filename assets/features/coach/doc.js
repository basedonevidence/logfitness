// Het script van coach/doc.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { supabase, vereisSessie } from '/assets/supabase.js';
    import { listAllRecords, getTargets } from '/assets/services/index.js';
    import { volumeVan } from '/assets/services/training-rekenen.js';

    const sessie = await vereisSessie({ coach: true });
    if (!sessie) throw new Error('geen sessie');

    const klantId = new URLSearchParams(location.search).get('klant');
    if (!klantId) { document.getElementById('doc').textContent = 'Geen klant gekozen.'; throw new Error('geen klant'); }

    // --- data ophalen (RLS: coach ziet alleen eigen klanten) -----------------
    async function laad(periodeDagen) {
      const vanaf = periodeDagen === 'all' ? null
        : new Date(Date.now() - periodeDagen * 86400000).toISOString().slice(0, 10);
      const options={userId:klantId,from:vanaf||undefined};
      const [profileResult, daglogs, voeding, workouts, metingen, weeklogs, targets] = await Promise.all([
        supabase.from('profiles').select('voornaam,email').eq('id',klantId).single(),
        ...['daily_logs','nutrition_logs','workout_logs','body_metrics','weekly_summaries'].map(table=>listAllRecords(table,options)),
        getTargets(klantId),
      ]);
      if (profileResult.error || !profileResult.data) throw new Error('Het klantprofiel kon niet geladen worden.');
      return {profiel:profileResult.data,daglogs,voeding,workouts,metingen,weeklogs,targets};
    }

    // --- Markdown opbouwen ---------------------------------------------------
    const NL = new Intl.DateTimeFormat('nl-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const datumNl = (iso) => { try { return NL.format(new Date(iso + 'T12:00:00')); } catch { return iso; } };
    const skip = new Set(['type', 'email', 'klant_email', '_sheets', 'datum']);
    const num = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);

    function kv(data) {
      return Object.entries(data || {})
        .filter(([k, v]) => !skip.has(k) && v !== '' && v != null && typeof v !== 'object')
        .map(([k, v]) => `- **${k.replaceAll('_', ' ')}:** ${v}`);
    }

    function workoutBlok(d) {
      const sets = Array.isArray(d.sets) ? d.sets : [];
      const per = new Map();
      for (const s of sets) {
        const naam = s.exercise_name || s.exercise_id || 'Oefening';
        if (!per.has(naam)) per.set(naam, []);
        per.get(naam).push(s);
      }
      const regels = [];
      // Het totale volume volgt de gedeelde regel van training (assets/services/training-rekenen.js).
      const volume = volumeVan(sets);
      for (const [naam, ss] of per) {
        // Een cardio-set draagt duration_min en distance_km in plaats van reps en weight_kg.
        const setTxt = ss.map((s) => Number(s.duration_min) > 0 ? `${num(s.duration_min)} min${Number(s.distance_km) > 0 ? ` ${num(s.distance_km)} km` : ''}` : `${s.reps ?? s.reps_done ?? '?'}×${num(s.weight_kg ?? s.kg ?? 0)}kg`).join(', ');
        const notes = ss.find((s) => s.notes)?.notes;
        regels.push(`- **${naam}:** ${setTxt}${notes ? ` — _${notes}_` : ''}`);
      }
      if (d.workout_name || d.workout_id) regels.unshift(`_${d.workout_name || d.workout_id}_`);
      if (volume) regels.push(`- Totaal volume: **${volume} kg**`);
      return regels;
    }

    function voedingBlok(d) {
      const items = Array.isArray(d.items) ? d.items : [];
      const regels = items.map((it) =>
        `- ${it.name || '?'} (${num(it.grams) || '?'} g) — ${num(it.kcal) || 0} kcal, E ${num(it.eiwit) || 0} / K ${num(it.kh) || 0} / V ${num(it.vet) || 0}`);
      if (d.maaltijd) regels.unshift(`_${d.maaltijd}_`);
      return regels;
    }

    function bouwMd(x) {
      const md = [];
      const naam = x.profiel?.voornaam || x.profiel?.email || 'Klant';
      md.push(`# Logboek ${naam}`);
      md.push(`_Gegenereerd ${new Date().toLocaleString('nl-BE')} · MDK Loggen_`);
      if (x.targets) {
        md.push('\n## Actuele targets');
        md.push(...kv(x.targets.data));
      }

      // Alles per datum bundelen (nieuwste eerst)
      const perDag = new Map();
      const voeg = (iso, sectie, regels) => {
        if (!regels?.length) return;
        if (!perDag.has(iso)) perDag.set(iso, []);
        perDag.get(iso).push(`### ${sectie}`, ...regels);
      };
      for (const r of x.workouts) voeg(r.log_date, 'Workout', workoutBlok(r.data));
      for (const r of x.voeding) voeg(r.log_date, 'Voeding', voedingBlok(r.data));
      for (const r of x.daglogs) voeg(r.log_date, 'Daglog', kv(r.data));
      for (const r of x.metingen) voeg(r.log_date, 'Metingen', kv(r.data));

      const datums = [...perDag.keys()].sort().reverse();
      for (const iso of datums) {
        md.push(`\n## ${datumNl(iso)}`);
        md.push(...perDag.get(iso));
      }

      if (x.weeklogs.length) {
        md.push('\n---\n\n# Weeklogs');
        for (const w of x.weeklogs) {
          md.push(`\n## Week ${w.week}`);
          md.push(...kv(w.data));
        }
      }
      return md.join('\n');
    }

    // --- mini-markdown-renderer (alleen wat bouwMd genereert) ---------------
    function mdNaarHtml(md) {
      // Klantgegevens komen hier ongefilterd binnen (namen, notities). Alle vijf de tekens, ook al komt de uitvoer
      // nu alleen in tekstinhoud terecht: zo blijft het veilig als er ooit een attribuut bijkomt.
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const inline = (s) => esc(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/_(.+?)_/g, '<em>$1</em>');
      const out = [];
      let inLijst = false;
      for (const regel of md.split('\n')) {
        if (regel.startsWith('- ')) {
          if (!inLijst) { out.push('<ul>'); inLijst = true; }
          out.push(`<li>${inline(regel.slice(2))}</li>`);
          continue;
        }
        if (inLijst) { out.push('</ul>'); inLijst = false; }
        if (regel.startsWith('### ')) out.push(`<h3>${inline(regel.slice(4))}</h3>`);
        else if (regel.startsWith('## ')) out.push(`<h2>${inline(regel.slice(3))}</h2>`);
        else if (regel.startsWith('# ')) out.push(`<h1>${inline(regel.slice(2))}</h1>`);
        else if (regel.trim() === '---') out.push('<hr>');
        else if (regel.trim()) out.push(`<p>${inline(regel)}</p>`);
      }
      if (inLijst) out.push('</ul>');
      return out.join('\n');
    }

    // --- render + download ---------------------------------------------------
    let huidigeMd = '';
    let klantNaam = 'klant';
    let renderVersion = 0;
    async function render() {
      const version=++renderVersion;
      const button=document.getElementById('knop-download');button.disabled=true;huidigeMd='';
      document.getElementById('doc').innerHTML = '<p class="stil">Laden…</p>';
      try {
        const periode=document.getElementById('periode').value;
        const x=await laad(periode==='all'?'all':Number(periode));
        if(version!==renderVersion)return;
        klantNaam=(x.profiel?.voornaam||'klant').toLowerCase().replace(/[^a-z0-9-]/g,'-');
        document.getElementById('titel').textContent=`Logboek ${x.profiel?.voornaam||''}`;
        huidigeMd=bouwMd(x);document.getElementById('doc').innerHTML=mdNaarHtml(huidigeMd);button.disabled=false;
      } catch(error) {
        if(version!==renderVersion)return;
        document.getElementById('doc').textContent=`Het volledige logboek kon niet geladen worden. ${error.message} Kies de periode opnieuw om te herladen.`;
      }
    }

    document.getElementById('periode').onchange = render;
    document.getElementById('knop-download').onclick = () => {
      const blob = new Blob([huidigeMd], { type: 'text/markdown;charset=utf-8' });
      const a = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(blob),
        download: `logboek-${klantNaam}-${new Date().toISOString().slice(0, 10)}.md`,
      });
      a.click();
      URL.revokeObjectURL(a.href);
    };

    await render();
  
