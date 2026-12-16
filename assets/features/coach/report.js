// De rapportwerkruimte: periode kiezen, sjabloon en grafieken samenstellen, de echte PDF
// bekijken en na akkoord versturen.
//
// Alles wat gerekend wordt komt uit report-model.js; dit bestand tekent en bedient alleen.
// De voorvertoning is nooit een nagebootste weergave: ze toont de PDF die de server maakte
// en bewaarde, want dat is exact het bestand dat de klant straks als bijlage krijgt.

import { requireSession, listClients, listAllRecords, getTargets, listPrograms, today } from '../../services/index.js';
import { supabase } from '../../supabase.js';
import { mountShell, escapeHtml as e, renderError, toast } from '../../ui/shell.js';
import { buildClientProgress } from './client-progress-model.js';
import { toonPdf } from './pdf-viewer.js';
import { phases } from './target-fields.js';
import {
  reportPeriod, controleerPeriode, beschikbareGrafieken, kiesHoogtepunten, pasSelectieAan,
  TEMPLATES, templateVan, RAPPORT_GRAFIEKEN,
} from './report-model.js';

const container = document.getElementById('rapport-inhoud');
const klantId = new URLSearchParams(location.search).get('id');
const vandaag = today();

const state = {
  klant: null, voortgang: null, gepland: null, doel: null,
  periode: reportPeriod(vandaag), template: 'highlights',
  selectie: [], oefeningId: null, toelichting: {},
  boodschap: '', focus: '', mailBericht: '', verouderd: false,
  beschikbaar: [], voorvertoning: null, bezig: false, geschiedenis: [], mail: null, database: null,
  melding: null, vervalt: [], teveel: 0, doelTekst: '', concept: null, viewer: null,
};
const hervatId = new URLSearchParams(location.search).get('hervat');

async function sessieToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw Error('Log opnieuw in.');
  return data.session.access_token;
}

/** Vraagt een PDF op en geeft hem terug als blob. Gebruikt voor de rechtstreekse download,
 *  die geen database nodig heeft en dus ook werkt voor de rapporttabel bestaat. */
async function haalPdf(actie, body) {
  const antwoord = await fetch(`/api/v2/coach/report/${actie}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await sessieToken()}` },
    body: JSON.stringify(body),
  });
  if (!antwoord.ok) {
    const inhoud = await antwoord.json().catch(() => ({}));
    const fout = new Error(inhoud?.error?.message || 'De PDF kon niet worden gemaakt.');
    fout.code = inhoud?.error?.code;
    throw fout;
  }
  return antwoord.blob();
}

const api = async (actie, { methode = 'POST', body = null, query = '' } = {}) => {
  const token = await sessieToken();
  const antwoord = await fetch(`/api/v2/coach/report/${actie}${query}`, {
    method: methode,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const inhoud = await antwoord.json().catch(() => ({}));
  if (!antwoord.ok || inhoud?.ok === false) {
    const fout = new Error(inhoud?.error?.message || 'De server gaf een fout terug.');
    fout.code = inhoud?.error?.code; fout.ontbreekt = inhoud?.error?.ontbreekt; fout.status = antwoord.status;
    throw fout;
  }
  return inhoud.data;
};

// --- gegevens ophalen -------------------------------------------------------------------
async function laad() {
  const klanten = await listClients();
  const klant = klanten.find(c => c.id === klantId);
  if (!klant) throw new Error('Deze klant bestaat niet of je hebt geen toegang.');
  state.klant = klant;
  document.getElementById('klant-naam').textContent = klant.voornaam || 'Klant';
  document.getElementById('terug-klant').href = `/coach/klant.html?id=${encodeURIComponent(klant.id)}`;
  document.title = `Voortgangsrapport ${klant.voornaam || ''} — MDK Coaching`;

  const bronnen = {}, fouten = {};
  const haal = async (sleutel, belofte) => { try { bronnen[sleutel] = await belofte; } catch (probleem) { fouten[sleutel] = probleem.message; bronnen[sleutel] = []; } };
  await Promise.all([
    haal('daily', listAllRecords('daily_logs', { userId: klant.id })),
    haal('weekly', listAllRecords('weekly_summaries', { userId: klant.id })),
    haal('metrics', listAllRecords('body_metrics', { userId: klant.id })),
    haal('workouts', listAllRecords('workout_logs', { userId: klant.id })),
    haal('nutrition', listAllRecords('nutrition_logs', { userId: klant.id })),
  ]);
  state.voortgang = buildClientProgress(bronnen, fouten, vandaag);
  state.fouten = fouten;

  // De geplande frequentie komt uit de afspraken of uit het actieve programma. Staat ze
  // nergens, dan blijft ze leeg en verzint het rapport er niets bij.
  try {
    const doelen = await getTargets(klant.id);
    // De geldende afspraak is die met de laatste ingangsdatum, niet zomaar de laatste rij.
    const laatste = Array.isArray(doelen)
      ? [...doelen].sort((a, b) => String(a.valid_from || '').localeCompare(String(b.valid_from || ''))).at(-1)
      : doelen;
    const perWeek = laatste?.data?.adherence?.workouts_per_week;
    if (Number.isInteger(perWeek) && perWeek > 0) state.gepland = perWeek;
    state.doel = laatste?.data?.fase || laatste?.data?.phase || null;
    state.doelTekst = String(laatste?.data?.doel || '').trim();
  } catch { /* zonder afspraken toont de grafiek geen plan */ }
  if (state.gepland === null) {
    try {
      const programmas = await listPrograms(klant.id);
      const actief = (programmas || []).find(p => p?.data?.status === 'actief') || (programmas || [])[0];
      const perWeek = actief?.data?.workouts_per_week;
      if (Number.isInteger(perWeek) && perWeek > 0) state.gepland = perWeek;
    } catch { /* idem */ }
  }
  await laadGeschiedenis();
  try { const stand = await api('status', { methode: 'GET' }); state.mail = stand.mail; state.database = stand.database; } catch { state.mail = null; state.database = null; }
  try { state.concept = (await api('draft', { methode: 'GET', query: `?client=${encodeURIComponent(klantId)}` })).concept; } catch { state.concept = null; }
  herbereken({ eersteKeer: true });
  // Via de link 'Concept hervatten' in het klantprofiel gaat het concept meteen open.
  if (hervatId && state.concept?.id === hervatId) await hervatConcept();
}

/** Zet periode, sjabloon, grafieken en teksten van het actieve concept terug in de werkruimte
 *  en toont de bewaarde PDF. Er wordt niets nieuws gemaakt tot de coach zelf verder gaat. */
async function hervatConcept() {
  const c = state.concept;
  if (!c?.spec) return;
  const spec = c.spec;
  const uitkomst = controleerPeriode({ van: c.period_from, tot: c.period_to, vandaag });
  if (uitkomst.geldig) state.periode = { van: uitkomst.van, tot: uitkomst.tot, dagen: uitkomst.dagen };
  state.template = templateVan(c.template) ? c.template : state.template;
  state.oefeningId = spec.oefeningId || state.oefeningId;
  state.boodschap = spec.boodschap || '';
  state.focus = spec.focus || '';
  state.mailBericht = spec.mailBericht || '';
  state.toelichting = Object.fromEntries((spec.grafieken || []).filter(g => g.toelichting).map(g => [g.key, g.toelichting]));
  state.beschikbaar = beschikbareGrafieken(state.voortgang, state.periode, { oefeningId: state.oefeningId, doel: state.doel, gepland: state.gepland });
  state.selectie = (spec.grafieken || []).map(g => g.key).filter(key => state.beschikbaar.some(g => g.key === key && g.beschikbaar));
  const aangepast = pasSelectieAan(state.selectie, state.beschikbaar, templateVan(state.template).grafieken);
  state.selectie = aangepast.selectie; state.vervalt = aangepast.vervalt; state.teveel = aangepast.teveel;
  state.melding = null;
  try {
    const antwoord = await fetch(`/api/v2/coach/report/pdf?report=${encodeURIComponent(c.id)}`, { headers: { Authorization: `Bearer ${await sessieToken()}` } });
    if (!antwoord.ok) throw new Error('De bewaarde PDF van dit concept kon niet worden geopend.');
    const blob = await antwoord.blob();
    state.verouderd = false;
    state.voorvertoning = { id: c.id, paginas: c.paginas, bytes: c.pdf_bytes || blob.size, sha256: c.pdf_sha256, bewaard: true, url: URL.createObjectURL(blob), blob, bestandsnaam: `mdk-voortgangsrapport-${(state.klant.voornaam || 'klant').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${c.period_from}-tot-${c.period_to}.pdf` };
    meld(`Concept van ${datumNL(String(c.created_at).slice(0, 10))} hervat. De bewaarde voorvertoning staat onderaan; wijzig je iets, dan maak je een nieuwe.`, 'ok');
  } catch (probleem) {
    state.voorvertoning = null;
    meld(`Concept hervat, maar ${probleem.message.charAt(0).toLowerCase()}${probleem.message.slice(1)} Maak een nieuwe voorvertoning.`, 'fout');
  }
  state.concept = null;
  teken();
}

async function laadGeschiedenis() {
  try { state.geschiedenis = (await api('history', { methode: 'GET', query: `?client=${encodeURIComponent(klantId)}` })).rapporten || []; }
  catch { state.geschiedenis = []; }
}

/** Herberekent de beschikbare grafieken voor de huidige periode en houdt de selectie geldig. */
function herbereken({ eersteKeer = false } = {}) {
  state.beschikbaar = beschikbareGrafieken(state.voortgang, state.periode, {
    oefeningId: state.oefeningId, doel: state.doel, gepland: state.gepland,
  });
  const aantal = templateVan(state.template).grafieken;
  if (eersteKeer) state.selectie = kiesHoogtepunten(state.beschikbaar, aantal);
  else {
    const aangepast = pasSelectieAan(state.selectie, state.beschikbaar, aantal);
    state.selectie = aangepast.selectie;
    state.vervalt = aangepast.vervalt;
    state.teveel = aangepast.teveel;
  }
  // Elke wijziging maakt een eerdere voorvertoning ongeldig: die hoort niet meer bij wat er staat.
  state.voorvertoning = null;
  teken();
}

// --- tekenen ----------------------------------------------------------------------------
const datumNL = datum => {
  if (!datum) return '';
  const [j, m, d] = datum.split('-');
  return `${Number(d)}/${Number(m)}/${j}`;
};
const bruikbaar = () => state.beschikbaar.filter(g => g.beschikbaar);

function kopblok() {
  const dagen = state.periode.dagen;
  const tekort = bruikbaar().length < templateVan(state.template).grafieken;
  return `<section class="rapport-blok">
    <div class="rapport-kop">
      <div>
        <h2>Periode</h2>
        <p class="stil">Beide datums tellen mee. Standaard staan hier de laatste 28 volledig afgeronde dagen; vandaag telt nog niet mee omdat die dag nog loopt.</p>
      </div>
      <p class="rapport-ontvanger"><span class="lbl">Rapport voor</span>${e(state.klant.voornaam || 'Klant')}<br><span class="adres">${e(state.klant.email || 'geen e-mailadres')}</span></p>
    </div>
    <div class="rapport-periode">
      <label for="periode-van">Van<input type="date" id="periode-van" value="${state.periode.van}" max="${vandaag}"></label>
      <label for="periode-tot">Tot en met<input type="date" id="periode-tot" value="${state.periode.tot}" max="${vandaag}"></label>
      <button type="button" class="knop knop--stil" id="periode-standaard">Laatste 28 dagen</button>
      <p class="rapport-periode-uitkomst">${dagen} ${dagen === 1 ? 'dag' : 'dagen'}, van ${datumNL(state.periode.van)} tot en met ${datumNL(state.periode.tot)}</p>
    </div>
    ${state.melding ? `<p class="melding melding--${state.melding.soort}">${e(state.melding.tekst)}</p>` : ''}
    ${doelRegel()}
    ${state.concept ? `<div class="rapport-hervat" role="status"><span>Er staat nog een concept klaar van ${e(datumNL(String(state.concept.created_at).slice(0, 10)))} (${e(templateVan(state.concept.template)?.naam || state.concept.template)}, ${e(datumNL(state.concept.period_from))} tot en met ${e(datumNL(state.concept.period_to))}).</span><button type="button" class="knop" id="hervat-concept">Concept hervatten</button><button type="button" class="knop knop--stil" id="nieuw-beginnen">Nieuw beginnen</button></div>` : ''}
    ${tekort ? `<p class="rapport-waarschuwing">Er zijn ${bruikbaar().length} bruikbare grafieken in deze periode en dit sjabloon draagt er ${templateVan(state.template).grafieken}. Kies een kleiner sjabloon of een ruimere periode. Het rapport wordt niet opgevuld met verzonnen gegevens.</p>` : ''}
  </section>`;
}

function overzichtblok() {
  const kaarten = bruikbaar().map(g => {
    const v = g.vergelijking;
    // Bij trainingen zegt een verschil tussen weken weinig; het totaal in de periode wel.
    const totaalSessies = g.key === 'sessies' ? g.punten.reduce((som, p) => som + (p.value || 0), 0) : null;
    const waarde = totaalSessies !== null
      ? `${totaalSessies} ${totaalSessies === 1 ? 'training' : 'trainingen'}`
      : v.betrouwbaar
        ? `${v.verschil > 0 ? '+' : ''}${String(v.verschil).replace('.', ',')}${g.eenheid ? ' ' + g.eenheid : ''}`
        : '—';
    const punten = g.punten.filter(p => typeof p.value === 'number').length;
    return `<article class="rapport-kengetal">
      <h3>${e(g.label || g.kop)}</h3>
      <strong>${e(waarde)}</strong>
      ${vonkje(g)}
      <p class="stil">${totaalSessies !== null ? `verdeeld over ${g.punten.length} ${g.punten.length === 1 ? 'week' : 'weken'}` : v.betrouwbaar ? `${v.metingen} metingen, ${e(datumNL(v.start.datum))} naar ${e(datumNL(v.eind.datum))}` : e(v.reden)}</p>
      ${['volgens plan', 'tegen de richting in'].includes(g.duiding?.oordeel) ? `<span class="rapport-richting" data-oordeel="${e(g.duiding.oordeel)}">${e(g.duiding.oordeel)}</span>` : ''}
      <p class="rapport-bron">${punten} ${punten === 1 ? 'meting' : 'metingen'} in deze periode</p>
    </article>`;
  }).join('');
  return `<section class="rapport-blok">
    <h2>Wat er in deze periode gemeten is</h2>
    <p class="stil">Alleen echte registraties. Een lege plek betekent dat er niets gelogd is, niet dat er nul gemeten is.</p>
    <div class="rapport-kengetallen">${kaarten || '<p class="empty-state">Geen enkele bruikbare meting in deze periode.</p>'}</div>
  </section>`;
}

// Een wijziging maakt de voorvertoning ongeldig. Ze blijft wel in beeld, want de coach wil
// zien wat hij aan het aanpassen is, maar versturen kan pas met een verse versie en dat staat
// er dan ook bij. Zonder dit bleef een oude PDF zonder enige melding staan terwijl de knop
// "Akkoord & versturen" nog gewoon aanstond.
function verouder() {
  if (!state.voorvertoning) return;
  state.verouderd = true;
  const knop = document.getElementById('akkoord-versturen');
  if (knop) knop.disabled = true;
  const melding = document.getElementById('voorvertoning-verouderd');
  if (melding) melding.hidden = false;
}

/** Een klein lijntje bij een kengetal. Puur illustratief; de echte grafiek staat in de PDF. */
function vonkje(grafiek) {
  const reeks = (grafiek.perWeek || grafiek.punten || []).map(p => (p.waarde !== undefined ? p.waarde : p.value));
  const echte = reeks.filter(w => typeof w === 'number');
  if (echte.length < 2) return '';
  const min = Math.min(...echte), max = Math.max(...echte), bereik = max - min || 1;
  // Een week zonder meting laat een gat. De lijn hervat daarna; ze loopt er niet doorheen,
  // want dat zou metingen suggereren die er niet zijn.
  let d = '', opnieuw = true;
  reeks.forEach((w, i) => {
    if (typeof w !== 'number') { opnieuw = true; return; }
    const x = reeks.length > 1 ? (i / (reeks.length - 1)) * 100 : 0;
    d += `${opnieuw ? 'M' : 'L'}${x},${28 - ((w - min) / bereik) * 24} `;
    opnieuw = false;
  });
  return `<svg class="rapport-vonk" viewBox="0 0 100 30" aria-hidden="true" preserveAspectRatio="none"><path d="${d.trim()}"/></svg>`;
}

function sjabloonblok() {
  const kaarten = TEMPLATES.map(t => {
    const gekozen = state.template === t.key;
    const genoeg = bruikbaar().length >= t.grafieken;
    return `<button type="button" class="rapport-sjabloon${gekozen ? ' gekozen' : ''}" data-template="${t.key}" aria-pressed="${gekozen}">
      ${miniatuur(t.grafieken)}
      <span class="naam">${e(t.naam)}</span>
      <span class="maat">${t.grafieken} grafieken · ${e(t.paginas)} ${t.paginas === '1' ? 'pagina' : "pagina's"}</span>
      <span class="uitleg">${e(t.uitleg)}</span>
      ${genoeg ? '' : `<span class="krap">Nu ${bruikbaar().length} bruikbaar</span>`}
    </button>`;
  }).join('');
  return `<section class="rapport-blok"><h2>Sjabloon</h2><div class="rapport-sjablonen">${kaarten}</div></section>`;
}

/** Een miniatuur van de indeling: één grote grafiek boven, de rest twee per rij. */
function miniatuur(aantal) {
  const klein = Array.from({ length: aantal - 1 }, () => '<i></i>').join('');
  return `<span class="rapport-miniatuur" aria-hidden="true"><b></b><span class="rij">${klein}</span></span>`;
}

function grafiekenblok() {
  const aantal = templateVan(state.template).grafieken;
  const oefeningen = state.voortgang.exercises || [];
  const rijen = state.selectie.map((key, index) => {
    const g = state.beschikbaar.find(item => item.key === key);
    if (!g) return '';
    const buiten = index >= aantal;
    return `<li class="rapport-grafiek gekozen${buiten ? ' valt-weg' : ''}" data-key="${e(key)}" draggable="true">
      <div class="rapport-grafiek-kop">
        <span class="rapport-greep" aria-hidden="true" title="Sleep om te ordenen">⋮⋮</span>
        <label class="rapport-vink"><input type="checkbox" checked data-kies="${e(key)}" aria-label="${e(g.label || g.kop)} in het rapport"><span>${String(index + 1).padStart(2, '0')} · ${e(g.label || g.kop)}</span></label>
        <span class="rapport-grafiek-maat">${e(g.eenheid)}</span>
        <span class="rapport-volgorde">
          <button type="button" data-omhoog="${e(key)}" aria-label="${e(g.label)} omhoog" ${index === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" data-omlaag="${e(key)}" aria-label="${e(g.label)} omlaag" ${index === state.selectie.length - 1 ? 'disabled' : ''}>▼</button>
        </span>
      </div>
      ${['strength', 'e1rm'].includes(g.key) && oefeningen.length > 1 ? `<label class="rapport-oefening">Oefening<select data-oefening>${oefeningen.map(o => `<option value="${e(o.id)}" ${o.id === (g.oefening?.id) ? 'selected' : ''}>${e(o.name)}</option>`).join('')}</select></label>` : ''}
      ${buiten ? '<p class="rapport-valt-weg">Valt buiten dit sjabloon. Vink deze of een andere grafiek uit.</p>' : ''}
      <p class="rapport-grafiek-feit">${g.vergelijking.betrouwbaar ? `${g.vergelijking.metingen} metingen · ${String(g.vergelijking.start.waarde).replace('.', ',')} naar ${String(g.vergelijking.eind.waarde).replace('.', ',')} ${e(g.eenheid)}${g.vergelijking.herhalingen ? ` · ${g.vergelijking.herhalingen.start} herhalingen` : ''}` : e(g.vergelijking.reden)}</p>
      <label class="rapport-toelichting">Toelichting voor de klant<input type="text" maxlength="240" data-toelichting="${e(key)}" value="${e(state.toelichting[key] || '')}" placeholder="Bijvoorbeeld: meer gewicht bij hetzelfde aantal herhalingen."></label>
    </li>`;
  }).join('');

  const rest = state.beschikbaar.filter(g => !state.selectie.includes(g.key)).map(g => `<li class="rapport-grafiek${g.beschikbaar ? '' : ' onbruikbaar'}" data-key="${e(g.key)}">
      <div class="rapport-grafiek-kop">
        <label class="rapport-vink"><input type="checkbox" data-kies="${e(g.key)}" ${g.beschikbaar ? '' : 'disabled'} aria-label="${e(g.label || g.kop)} in het rapport"><span>${e(g.label || g.kop)}</span></label>
        <span class="rapport-grafiek-maat">${e(g.eenheid)}</span>
      </div>
      <p class="rapport-grafiek-feit">${g.beschikbaar ? (g.vergelijking.betrouwbaar ? `${g.vergelijking.metingen} metingen` : e(g.vergelijking.reden)) : e(g.reden)}</p>
    </li>`).join('');

  return `<section class="rapport-blok">
    <div class="rapport-blok-kop"><h2>Grafieken</h2><p class="rapport-teller${state.teveel ? ' teveel' : ''}" role="status">${state.selectie.length} van ${aantal} geselecteerd${state.teveel ? ` · vink er ${state.teveel} uit` : ''}</p></div>
    <p class="stil">Vink aan, sleep of gebruik de pijltjes om te ordenen. De volgorde hier is de volgorde in de PDF.</p>
    ${state.teveel ? `<p class="rapport-waarschuwing">Dit sjabloon draagt ${aantal} grafieken en er staan er ${state.selectie.length} aangevinkt. Er wordt niets vanzelf geschrapt: kies zelf welke ${state.teveel === 1 ? 'grafiek' : `${state.teveel} grafieken`} je uitvinkt. Nu buiten het sjabloon: ${state.vervalt.map(k => e((state.beschikbaar.find(g => g.key === k) || {}).label || k)).join(', ')}.</p>` : ''}
    <ol class="rapport-grafieken gekozen-lijst">${rijen}</ol>
    <h3 class="rapport-subkop">Niet gekozen</h3>
    <ul class="rapport-grafieken">${rest || '<li class="empty-state">Alles staat al in het rapport.</li>'}</ul>
  </section>`;
}

function tekstenblok() {
  return `<section class="rapport-blok">
    <h2>Jouw boodschap</h2>
    <label class="rapport-veld">Persoonlijke boodschap in het rapport
      <textarea id="boodschap" rows="4" maxlength="1200" placeholder="Wat wil je dat deze klant onthoudt van deze periode?">${e(state.boodschap)}</textarea></label>
    <label class="rapport-veld">Volgende focus
      <textarea id="focus" rows="2" maxlength="300" placeholder="Waar gaan jullie de komende weken op letten?">${e(state.focus)}</textarea></label>
    <label class="rapport-veld">Korte tekst in de e-mail
      <textarea id="mailbericht" rows="3" maxlength="2000" placeholder="Hierbij je voortgangsrapport. Je vindt het als PDF in bijlage.">${e(state.mailBericht)}</textarea></label>
  </section>`;
}

function voorvertoningblok() {
  const v = state.voorvertoning;
  const mailKlaar = state.mail?.klaar === true;
  return `<section class="rapport-blok rapport-voorvertoning">
    <div class="rapport-blok-kop"><h2>Voorvertoning</h2>${v ? `<p class="stil">${v.paginas ? `${v.paginas} ${v.paginas === 1 ? 'pagina' : "pagina's"} · ` : ''}${Math.round(v.bytes / 1024)} kB${v.bewaard ? '' : ' · niet bewaard'}</p>` : ''}</div>
    ${v
      ? `<div class="rapport-pdf-viewer" id="rapport-pdf" data-bewaard="${v.bewaard ? 'ja' : 'nee'}"><p class="rapport-pdf-laden">PDF tekenen…</p></div>
         <p class="rapport-pdf-acties"><a class="knop knop--stil" href="${e(v.url)}" download="${e(v.bestandsnaam)}">PDF downloaden</a><a class="action-link" href="${e(v.url)}" target="_blank" rel="noopener">In een nieuw tabblad openen ↗</a></p>
         <p class="stil">Dit is het bestand zelf, pagina voor pagina getekend. Wat je hier ziet, is wat je klant krijgt.</p>`
      : `<p class="empty-state">Nog geen voorvertoning voor deze samenstelling. Maak er een om het rapport te zien.</p>`}
    ${state.database && !state.database.klaar ? `<p class="rapport-waarschuwing">${e(state.database.reden)} Het rapport maken en downloaden werkt gewoon; alleen bewaren, versturen en de geschiedenis wachten daarop.</p>` : ''}
    <div class="rapport-acties">
      <button type="button" class="knop" id="maak-voorvertoning" ${state.bezig || state.teveel ? 'disabled' : ''}>${v ? 'Voorvertoning vernieuwen' : 'Maak voorvertoning'}</button>
      <button type="button" class="knop" id="download-pdf" ${state.bezig || state.teveel ? 'disabled' : ''}>PDF downloaden</button>
      <button type="button" class="knop" id="akkoord-versturen" ${v?.bewaard && !state.bezig && !state.verouderd && state.mail?.klaar ? '' : 'disabled'}>Akkoord &amp; versturen</button>
    </div>
    <p class="rapport-verouderd" id="voorvertoning-verouderd" ${state.verouderd && v ? '' : 'hidden'}>Je hebt iets gewijzigd sinds deze voorvertoning. Wat hier staat is dus niet meer wat je zou versturen. Maak een nieuwe voorvertoning.</p>
    ${v?.bewaard ? `<p class="rapport-bevestiging">Gaat naar <strong>${e(state.klant.voornaam || 'deze klant')}</strong> op <strong>${e(state.klant.email || 'geen adres')}</strong>, periode ${datumNL(state.periode.van)} tot en met ${datumNL(state.periode.tot)}, sjabloon ${e(templateVan(state.template).naam)}.</p>` : ''}
    ${v && !v.bewaard ? `<p class="rapport-bevestiging">Deze PDF is niet bewaard en er is niets verstuurd. Download hem en stuur hem zelf naar <strong>${e(state.klant.email || 'je klant')}</strong>.</p>` : ''}
    ${mailKlaar ? '' : `<p class="rapport-waarschuwing">${state.mail
        ? `Versturen kan nog niet: de mailinstellingen ontbreken (${(state.mail.ontbreekt || []).map(e).join(', ')}). Bekijken, opslaan en downloaden werkt wel.`
        : 'De stand van de mailinstellingen kon niet worden opgehaald.'}</p>`}
  </section>`;
}

function geschiedenisblok() {
  if (!state.geschiedenis.length) return '';
  const label = { concept: 'Concept', verzenden: 'Bezig met verzenden', geaccepteerd: 'Aanvaard door de mailserver', mislukt: 'Mislukt', onzeker: 'Onzeker' };
  return `<section class="rapport-blok">
    <h2>Eerdere rapporten</h2>
    <p class="stil">Een aanvaard rapport betekent dat de mailserver het bericht heeft aangenomen. Dat is niet hetzelfde als bezorgd in de inbox; daar krijgen we geen bevestiging van.</p>
    <ul class="rapport-geschiedenis">${state.geschiedenis.map(r => `<li>
      <span class="datum">${e(datumNL(String(r.created_at).slice(0, 10)))}</span>
      <span class="periode">${e(datumNL(r.period_from))} – ${e(datumNL(r.period_to))}</span>
      <span class="sjabloon">${e(templateVan(r.template)?.naam || r.template)}</span>
      <span class="stand stand--${e(r.status)}">${e(label[r.status] || r.status)}${r.superseded_at && r.status === 'concept' ? ' (vervangen)' : ''}</span>
      ${r.send_error ? `<span class="fout">${e(r.send_error)}</span>` : ''}
      <button type="button" class="action-link rapport-pdf-knop" data-pdf="${e(r.id)}">PDF openen ↗</button>
    </li>`).join('')}</ul>
  </section>`;
}

function teken() {
  state.viewer?.sluit?.(); state.viewer = null;
  container.innerHTML = kopblok() + overzichtblok() + sjabloonblok() + grafiekenblok() + tekstenblok() + voorvertoningblok() + geschiedenisblok();
  bedraad();
  tekenViewer();
}

/** Tekent de bewaarde of net gemaakte PDF in de pagina, met bladerknoppen. */
async function tekenViewer() {
  const v = state.voorvertoning, wortel = container.querySelector('#rapport-pdf');
  if (!v?.blob || !wortel) return;
  try {
    const bytes = await v.blob.arrayBuffer();
    if (state.voorvertoning !== v || !wortel.isConnected) return;
    state.viewer = await toonPdf(wortel, bytes, { titel: 'Voorvertoning van het rapport' });
    if (!v.paginas && state.viewer?.paginas) { v.paginas = state.viewer.paginas; const stand = container.querySelector('.rapport-voorvertoning .rapport-blok-kop .stil'); if (stand) stand.textContent = `${v.paginas} ${v.paginas === 1 ? 'pagina' : "pagina's"} · ${Math.round(v.bytes / 1024)} kB${v.bewaard ? '' : ' · niet bewaard'}`; }
  } catch (probleem) {
    wortel.innerHTML = `<p class="rapport-pdf-laden">De PDF kon niet in de pagina worden getekend (${e(probleem.message)}). Open hem in een nieuw tabblad of download hem.</p>`;
  }
}

/** Slepen in de gekozen lijst. Werkt met een muis; op een telefoon blijven de pijltjes. */
function bedraadSlepen() {
  const lijst = container.querySelector('.gekozen-lijst');
  if (!lijst) return;
  let gesleept = null;
  lijst.querySelectorAll('.rapport-grafiek').forEach(item => {
    item.addEventListener('dragstart', gebeurtenis => { gesleept = item.dataset.key; item.classList.add('sleept'); gebeurtenis.dataTransfer.effectAllowed = 'move'; try { gebeurtenis.dataTransfer.setData('text/plain', gesleept); } catch { /* WebKit kan hier streng zijn */ } });
    item.addEventListener('dragend', () => { gesleept = null; lijst.querySelectorAll('.sleept,.doelwit').forEach(n => n.classList.remove('sleept', 'doelwit')); });
    item.addEventListener('dragover', gebeurtenis => { if (!gesleept || gesleept === item.dataset.key) return; gebeurtenis.preventDefault(); gebeurtenis.dataTransfer.dropEffect = 'move'; item.classList.add('doelwit'); });
    item.addEventListener('dragleave', () => item.classList.remove('doelwit'));
    item.addEventListener('drop', gebeurtenis => {
      gebeurtenis.preventDefault();
      const bron = gesleept || gebeurtenis.dataTransfer.getData('text/plain'), doel = item.dataset.key;
      if (!bron || bron === doel) return;
      const nieuw = state.selectie.filter(k => k !== bron);
      nieuw.splice(nieuw.indexOf(doel), 0, bron);
      state.selectie = nieuw; state.vervalt = nieuw.slice(templateVan(state.template).grafieken); state.voorvertoning = null; teken();
    });
  });
}

/** Het doel van de klant zoals het bij Doelen en afspraken staat. Zonder doel spreekt het rapport
 *  zich niet uit over de richting, en dat staat er dan ook bij. */
function doelRegel() {
  const fase = phases.find(([key]) => key === state.doel)?.[1] || null;
  if (!fase && !state.doelTekst) return '<p class="rapport-doel">Geen doel of fase vastgelegd bij Doelen en afspraken. Het rapport toont de cijfers zonder te zeggen of een richting goed of slecht is.</p>';
  return `<p class="rapport-doel"><strong>Doel van ${e(state.klant.voornaam || 'de klant')}:</strong> ${fase ? e(fase) : ''}${fase && state.doelTekst ? ' · ' : ''}${e(state.doelTekst)}. ${fase ? 'Gewicht en vetpercentage worden tegen deze fase gelegd.' : 'Zonder fase wordt de richting van gewicht en vetpercentage niet geduid.'}</p>`;
}

// --- bediening ---------------------------------------------------------------------------
function meld(tekst, soort = 'info') { state.melding = tekst ? { tekst, soort } : null; }

function bedraad() {
  const q = kies => container.querySelector(kies);
  const wijzigPeriode = () => {
    const van = q('#periode-van').value, tot = q('#periode-tot').value;
    const uitkomst = controleerPeriode({ van, tot, vandaag });
    if (!uitkomst.geldig) { meld(uitkomst.reden, 'fout'); teken(); return; }
    meld(null);
    state.periode = { van: uitkomst.van, tot: uitkomst.tot, dagen: uitkomst.dagen };
    herbereken();
  };
  q('#periode-van').onchange = wijzigPeriode;
  q('#periode-tot').onchange = wijzigPeriode;
  q('#periode-standaard').onclick = () => { state.periode = reportPeriod(vandaag); meld(null); herbereken(); };

  container.querySelectorAll('[data-template]').forEach(knop => knop.onclick = () => {
    state.template = knop.dataset.template;
    herbereken();
  });

  container.querySelectorAll('[data-kies]').forEach(vink => vink.onchange = () => {
    const key = vink.dataset.kies, max = templateVan(state.template).grafieken;
    if (vink.checked) {
      if (state.selectie.length >= max) {
        meld(`Dit sjabloon draagt ${max} grafieken. Vink er eerst een uit, of kies een groter sjabloon.`, 'fout');
        teken(); return;
      }
      state.selectie = [...state.selectie, key];
    } else state.selectie = state.selectie.filter(k => k !== key);
    meld(null); state.teveel = Math.max(0, state.selectie.length - max); state.vervalt = state.selectie.slice(max); verouder(); teken();
  });

  const verplaats = (key, richting) => {
    const index = state.selectie.indexOf(key), doel = index + richting;
    if (index < 0 || doel < 0 || doel >= state.selectie.length) return;
    const nieuw = [...state.selectie];
    [nieuw[index], nieuw[doel]] = [nieuw[doel], nieuw[index]];
    // Zonder deze regel bleef de waarschuwing de grafieken noemen die vóór het verplaatsen
    // buiten het sjabloon vielen, en dus de verkeerde.
    state.selectie = nieuw;
    state.vervalt = nieuw.slice(templateVan(state.template).grafieken);
    verouder(); teken();
  };
  container.querySelectorAll('[data-omhoog]').forEach(k => k.onclick = () => verplaats(k.dataset.omhoog, -1));
  container.querySelectorAll('[data-omlaag]').forEach(k => k.onclick = () => verplaats(k.dataset.omlaag, 1));
  bedraadSlepen();
  q('#hervat-concept')?.addEventListener('click', hervatConcept);
  q('#nieuw-beginnen')?.addEventListener('click', () => { state.concept = null; teken(); });

  container.querySelectorAll('[data-toelichting]').forEach(veld => veld.oninput = () => {
    state.toelichting[veld.dataset.toelichting] = veld.value;
    verouder();
  });
  const oefening = container.querySelector('[data-oefening]');
  if (oefening) oefening.onchange = () => { state.oefeningId = oefening.value; herbereken(); };

  for (const [id, sleutel] of [['boodschap', 'boodschap'], ['focus', 'focus']]) {
    const veld = q(`#${id}`);
    if (veld) veld.oninput = () => { state[sleutel] = veld.value; verouder(); };
  }
  // De mailtekst staat niet in de PDF, dus die maakt de voorvertoning niet ongeldig.
  const mailveld = q('#mailbericht');
  if (mailveld) mailveld.oninput = () => { state.mailBericht = mailveld.value; };

  q('#maak-voorvertoning').onclick = maakVoorvertoning;
  q('#download-pdf').onclick = downloadPdf;
  q('#akkoord-versturen').onclick = akkoordEnVersturen;
  container.querySelectorAll('[data-pdf]').forEach(knop => knop.onclick = () => openPdf(knop.dataset.pdf));
}

/** Haalt een bewaarde PDF op met het sessietoken en opent hem. Een gewone link zou geen
 *  Authorization-koptekst meesturen en dus een 401 geven. */
async function openPdf(rapportId) {
  try {
    const antwoord = await fetch(`/api/v2/coach/report/pdf?report=${encodeURIComponent(rapportId)}`, { headers: { Authorization: `Bearer ${await sessieToken()}` } });
    if (!antwoord.ok) throw new Error('Deze PDF kon niet worden geopend.');
    const url = URL.createObjectURL(await antwoord.blob());
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (probleem) { toast(probleem.message, { error: true }); }
}

// Alleen keuzes. De cijfers haalt de server zelf uit de logs en rekent hij opnieuw uit met
// dezelfde rekenlaag als hier, zodat wat de coach ziet en wat de klant krijgt uit dezelfde som
// komt zonder dat de browser de getallen in handen heeft.
function verzoekLichaam() {
  return {
    client: klantId, template: state.template, oefeningId: state.oefeningId,
    periode: { van: state.periode.van, tot: state.periode.tot },
    boodschap: state.boodschap, focus: state.focus, mailBericht: state.mailBericht,
    selectie: [...state.selectie],
    toelichtingen: Object.fromEntries(state.selectie.map(key => [key, state.toelichting[key] || '']).filter(([, tekst]) => tekst)),
  };
}

async function maakVoorvertoning() {
  if (!state.selectie.length) { meld('Kies minstens één grafiek.', 'fout'); teken(); return; }
  if (state.teveel) { meld(`Vink eerst ${state.teveel} ${state.teveel === 1 ? 'grafiek' : 'grafieken'} uit; dit sjabloon draagt er ${templateVan(state.template).grafieken}.`, 'fout'); teken(); return; }
  state.bezig = true; meld('Voorvertoning maken…', 'info'); teken();
  try {
    // Zolang de rapporttabel er niet is, kan een versie niet bewaard worden. De PDF zelf kan
    // wel: die komt dan rechtstreeks terug. Bekijken en downloaden werkt zo gewoon; alleen
    // versturen en de geschiedenis wachten op de database.
    if (state.database && !state.database.klaar) {
      const blob = await haalPdf('download', verzoekLichaam());
      if (state.voorvertoning?.url) URL.revokeObjectURL(state.voorvertoning.url);
      state.verouderd = false;
      state.voorvertoning = {
        url: URL.createObjectURL(blob), blob, bytes: blob.size, paginas: null, bewaard: false,
        bestandsnaam: `mdk-voortgangsrapport-${(state.klant.voornaam || 'klant').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${state.periode.van}-tot-${state.periode.tot}.pdf`,
      };
      meld(null); state.bezig = false; teken(); return;
    }
    const data = await api('preview', { body: verzoekLichaam() });
    const antwoord = await fetch(`/api/v2/coach/report/pdf?report=${encodeURIComponent(data.id)}`, { headers: { Authorization: `Bearer ${await sessieToken()}` } });
    if (!antwoord.ok) throw new Error('De voorvertoning kon niet worden opgehaald.');
    if (state.voorvertoning?.url) URL.revokeObjectURL(state.voorvertoning.url);
    const blob = await antwoord.blob();
    state.verouderd = false;
    state.voorvertoning = { ...data, bewaard: true, blob, url: URL.createObjectURL(blob) };
    state.concept = null;
    state.mail = data.mail?.klaar !== undefined ? data.mail : state.mail;
    meld(null);
    await laadGeschiedenis();
  } catch (probleem) {
    meld(probleem.message, 'fout');
  } finally { state.bezig = false; teken(); }
}

/** Bouwt de PDF en biedt hem als bestand aan. Bewaart niets en verstuurt niets. */
async function downloadPdf() {
  if (!state.selectie.length) { meld('Kies minstens één grafiek.', 'fout'); teken(); return; }
  if (state.teveel) { meld(`Vink eerst ${state.teveel} ${state.teveel === 1 ? 'grafiek' : 'grafieken'} uit; dit sjabloon draagt er ${templateVan(state.template).grafieken}.`, 'fout'); teken(); return; }
  state.bezig = true; meld('PDF maken…', 'info'); teken();
  try {
    const blob = await haalPdf('download', verzoekLichaam());
    const naam = `mdk-voortgangsrapport-${(state.klant.voornaam || 'klant').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${state.periode.van}-tot-${state.periode.tot}.pdf`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = naam; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    meld(`${naam} is gedownload. Je kunt hem nu zelf versturen.`, 'ok');
  } catch (probleem) { meld(probleem.message, 'fout'); }
  finally { state.bezig = false; teken(); }
}

async function akkoordEnVersturen() {
  const v = state.voorvertoning;
  if (!v) return;
  state.bezig = true; meld('Versturen…', 'info'); teken();
  try {
    // Een tweede poging na een mislukte verzending gaat over een rapport dat al goedgekeurd is.
    // Goedkeuren mag dan niet meer, versturen wel: de server bewaakt zelf of dat toegestaan is
    // en welke bijlage meegaat. Zonder deze uitzondering bleef een mislukking onherstelbaar.
    try { await api('approve', { body: { report: v.id, bericht: state.mailBericht } }); }
    catch (probleem) { if (probleem.code !== 'REPORT_NOT_DRAFT') throw probleem; }
    const uitkomst = await api('send', { body: { report: v.id } });
    meld(uitkomst.alVerstuurd
      ? 'Dit rapport was al verstuurd; er is geen tweede mail vertrokken.'
      : `Verstuurd naar ${state.klant.email}. De mailserver heeft het bericht aanvaard.`, 'ok');
    toast('Het rapport is verstuurd.');
  } catch (probleem) {
    if (probleem.code === 'MAIL_UNCERTAIN') meld(`${probleem.message} Het rapport staat als onzeker in de geschiedenis.`, 'fout');
    else if (probleem.code === 'MAIL_CONFIG_REQUIRED') meld(`Er is niets verstuurd: de mailinstellingen ontbreken (${(probleem.ontbreekt || []).join(', ')}).`, 'fout');
    else meld(probleem.message, 'fout');
  } finally {
    state.bezig = false;
    await laadGeschiedenis();
    teken();
  }
}

// --- opstarten ----------------------------------------------------------------------------
try {
  await mountShell({ role: 'coach' });
  const sessie = await requireSession({ coach: true });
  if (sessie) {
    if (!klantId) throw new Error('Kies eerst een klant via het klantenoverzicht.');
    await laad();
  }
} catch (probleem) {
  container.innerHTML = renderError(probleem.message);
}
