// Rapportgeschiedenis in het klantprofiel: periode, sjabloon, aanmaakdatum, goedkeuring,
// verzendstatus en de PDF. Leest via de serverroute die de toegang controleert; de browser
// komt nooit rechtstreeks bij de bewaarde bestanden.
import { escapeHtml as e, formatDate } from '../../ui/shell.js';

export const STATUS_LABEL = { concept: 'Concept', verzenden: 'Bezig met verzenden', geaccepteerd: 'Aanvaard door de mailserver', mislukt: 'Mislukt', onzeker: 'Onzeker' };
const SJABLOON = { highlights: 'Highlights', verdieping: 'Verdieping', compleet: 'Compleet' };

/** Zuiver: bouwt de HTML voor een lijst rapportversies. Apart gehouden zodat het te testen is. */
export function historyHtml(rapporten = [], { klantId = '' } = {}) {
  if (!rapporten.length) return '<p class="coach-empty">Nog geen rapport voor deze klant.</p>';
  return `<ul class="rapport-geschiedenis rapport-geschiedenis--profiel">${rapporten.map(r => {
    const stand = r.status === 'concept' && r.superseded_at ? 'Concept (vervangen)' : STATUS_LABEL[r.status] || r.status;
    const goedgekeurd = r.approved_at ? `goedgekeurd ${e(formatDate(String(r.approved_at).slice(0, 10)))}` : 'niet goedgekeurd';
    return `<li>
      <span class="datum">${e(formatDate(String(r.created_at).slice(0, 10)))}</span>
      <span class="periode">${e(formatDate(r.period_from))} – ${e(formatDate(r.period_to))}</span>
      <span class="sjabloon">${e(SJABLOON[r.template] || r.template)}</span>
      <span class="stand stand--${e(r.status)}">${e(stand)}</span>
      <span class="rapport-goedkeuring">${goedgekeurd}${r.recipient ? ` · ${e(r.recipient)}` : ''}</span>
      ${r.send_error ? `<span class="fout">${e(r.send_error)}</span>` : ''}
      ${r.pdf_bytes ? `<button type="button" class="action-link rapport-pdf-knop" data-rapport-pdf="${e(r.id)}">PDF openen ↗</button>` : ''}
      ${r.status === 'concept' && !r.superseded_at && !r.approved_at ? `<a class="action-link" href="/coach/rapport.html?id=${encodeURIComponent(klantId)}&hervat=${encodeURIComponent(r.id)}">Concept hervatten</a>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

/** Vult `wortel` met de geschiedenis van `klantId`. Faalt stil naar een korte melding. */
export async function mountReportHistory(wortel, klantId) {
  if (!wortel) return;
  wortel.innerHTML = '<p class="coach-muted">Rapportgeschiedenis laden…</p>';
  try {
    const { supabase } = await import('../../supabase.js');
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.access_token) throw new Error('Log opnieuw in.');
    const token = data.session.access_token;
    const antwoord = await fetch(`/api/v2/coach/report/history?client=${encodeURIComponent(klantId)}`, { headers: { Authorization: `Bearer ${token}` } });
    const inhoud = await antwoord.json().catch(() => ({}));
    if (!antwoord.ok || inhoud?.ok === false) throw new Error(inhoud?.error?.message || 'De rapportgeschiedenis kon niet worden geladen.');
    wortel.innerHTML = historyHtml(inhoud.data?.rapporten || [], { klantId });
    wortel.querySelectorAll('[data-rapport-pdf]').forEach(knop => knop.onclick = async () => {
      knop.disabled = true;
      try {
        const pdf = await fetch(`/api/v2/coach/report/pdf?report=${encodeURIComponent(knop.dataset.rapportPdf)}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!pdf.ok) throw new Error('Deze PDF kon niet worden geopend.');
        const url = URL.createObjectURL(await pdf.blob());
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (probleem) { wortel.insertAdjacentHTML('beforeend', `<p class="coach-load-error">${e(probleem.message)}</p>`); }
      finally { knop.disabled = false; }
    });
  } catch (probleem) {
    wortel.innerHTML = `<p class="coach-muted">${e(probleem.message || 'De rapportgeschiedenis is nu niet beschikbaar.')}</p>`;
  }
}
