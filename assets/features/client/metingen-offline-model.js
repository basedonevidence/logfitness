// Metingen zonder verbinding (10/12/2026). Zuivere functies: geen databank, geen scherm, geen taal.
//
// Een meting is één rij per dag: bewaren overschrijft de rij van die dag. Daarom heeft elke dag één plaats in de
// wachtrij (assets/services/outbox.js) en vervangt een nieuwe meting van dezelfde dag de vorige die nog wacht.
export const wachtSleutelVoorMeting = datum => `metingen-${datum}`;

// De wachtende metingen als rijen, één per dag.
export function wachtendeMetingen(wachtenden) {
  return (Array.isArray(wachtenden) ? wachtenden : [])
    .filter(entry => entry && !entry.invalid && !entry.saved && entry.table === 'body_metrics' && /^\d{4}-\d{2}-\d{2}$/.test(String(entry.row?.log_date || '')) && entry.row.data && typeof entry.row.data === 'object')
    .map(entry => ({ log_date: entry.row.log_date, data: entry.row.data, wacht: true, sleutel: entry.key }));
}

// De lijst zoals de klant ze ziet: wat de server (of de kopie) gaf, met de wachtende metingen eroverheen. Een
// wachtende meting vervangt de rij van dezelfde dag, want dat doet ze ook zodra ze verstuurd is. Nieuwste eerst.
export function metWachtende(rijen, wachtenden) {
  const perDag = new Map();
  for (const rij of Array.isArray(rijen) ? rijen : []) if (rij?.log_date && !perDag.has(rij.log_date)) perDag.set(rij.log_date, rij);
  for (const rij of wachtendeMetingen(wachtenden)) perDag.set(rij.log_date, rij);
  return [...perDag.values()].sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)));
}
