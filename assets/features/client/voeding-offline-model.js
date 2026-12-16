// Voeding zonder verbinding (09/12/2026). Zuivere functies: geen databank, geen scherm, geen taal.
//
// De voedingspagina bewaart elke dag die de klant opent al op het toestel (mdk2-voeding-<gebruiker>-<dag>), en een
// maaltijd die niet verstuurd raakt, wacht in de wachtrij (assets/services/outbox.js). Wat hier bijkomt:
// - een maaltijd die nog wacht, staat al in de dag en telt mee in de totalen;
// - de laatste dagen komen in één keer op het toestel, ook de dagen die de klant niet opende.
export const WACHT_VOORVOEGSEL = 'wacht:';
export const isWachtRij = id => typeof id === 'string' && id.startsWith(WACHT_VOORVOEGSEL);
export const wachtSleutelVan = id => isWachtRij(id) ? id.slice(WACHT_VOORVOEGSEL.length) : null;

// De wachtende registraties van één dag als rijen zoals de dag ze kent. Een registratie die de server al heeft
// (hetzelfde aanvraagnummer staat in de dag) telt niet nog eens mee. Oudste eerst, zoals de dag zelf.
export function wachtRijen(wachtenden, dag, dagRijen = []) {
  const bekend = new Set((Array.isArray(dagRijen) ? dagRijen : []).map(rij => rij?.request_id).filter(Boolean));
  return (Array.isArray(wachtenden) ? wachtenden : [])
    .filter(entry => entry && !entry.invalid && !entry.saved && entry.table === 'nutrition_logs' && entry.row?.log_date === dag && !bekend.has(entry.row.request_id))
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .map(entry => ({ id: WACHT_VOORVOEGSEL + entry.key, log_date: entry.row.log_date, request_id: entry.row.request_id, data: entry.row.data, wacht: true }));
}

// De dagen van een venster, oudste eerst, grenzen inbegrepen. Lokale datums als tekst (JJJJ-MM-DD), geen tijdzone.
export function dagenVan(van, tot) {
  const uit = [], lees = tekst => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tekst || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
  const begin = lees(van), einde = lees(tot);
  if (!Number.isFinite(begin) || !Number.isFinite(einde) || einde < begin || einde - begin > 60 * 86400000) return uit;
  for (let t = begin; t <= einde; t += 86400000) uit.push(new Date(t).toISOString().slice(0, 10));
  return uit;
}

// Eén antwoord van de server voor een heel venster, verdeeld per dag. Een dag zonder rijen krijgt een lege lijst:
// dat is ook kennis ("die dag at je niets in de app"). De server geeft nieuwste eerst; de dag toont oudste eerst.
export function perDag(rijen, dagen) {
  const uit = Object.fromEntries(dagen.map(dag => [dag, []]));
  for (const rij of Array.isArray(rijen) ? rijen : []) if (Object.prototype.hasOwnProperty.call(uit, rij?.log_date)) uit[rij.log_date].unshift(rij);
  return uit;
}

// Van wanneer de kopie van een dag is: een kleine lijst dag -> tijdstip. Dagen buiten het venster vallen eruit.
export function standBijwerken(stand, dagen, nu, houVanaf) {
  const uit = {};
  for (const [dag, op] of Object.entries(stand && typeof stand === 'object' ? stand : {})) if (/^\d{4}-\d{2}-\d{2}$/.test(dag) && dag >= houVanaf && Number.isFinite(op)) uit[dag] = op;
  for (const dag of dagen) uit[dag] = nu;
  return uit;
}
