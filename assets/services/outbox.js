import { AppError } from './core.js';
// Een korte vingerafdruk van de inhoud van een registratie (FNV-1a, 32 bit). Een pagina zet ze in de sleutel van
// de bewerking: twee keer dezelfde inhoud geeft dezelfde sleutel, zodat opnieuw proberen dezelfde aanvraag
// hergebruikt; andere inhoud krijgt een eigen plaats in de wachtrij. Zo houdt één registratie die nog wacht de
// volgende niet tegen (13/11).
export function fingerprint(value) {
  const text = JSON.stringify(value) ?? '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
// Save the request identity before sending; keep a receipt until the UI acknowledges it.
// Wat in de wachtrij mag. Voeding en trainingen zijn losse registraties met een eigen aanvraagnummer; een meting
// (sinds 10/12/2026) is één rij per dag, die bij het bewaren de rij van die dag overschrijft.
const HELE_RIJEN = Object.freeze(['nutrition_logs', 'workout_logs', 'body_metrics']);
// Het Dagboek (22/12/2026) bewaart per tik. Per dag is er één plaats, met alleen de velden die nog weg moeten: een
// dag zonder verbinding blijft zo één verzoek, en de server laat de rest van die dag staan (POST dagboek).
const DAGBOEK = 'daily_logs';
const TABELLEN = Object.freeze([...HELE_RIJEN, DAGBOEK]);
export function createOutbox({ storage, saveRecord, saveDagboek = null, randomUUID = () => crypto.randomUUID() }) {
  const prefix = userId => `mdk2-pending-${userId}-`;
  const validKey = value => typeof value === 'string' && value.length > 0;
  const inFlight = new Map();
  function read(key) {
    try { const value = storage.getItem(key); return value ? JSON.parse(value) : null; }
    catch { throw new AppError('Je bewaarde registratie kon niet worden gelezen.', 'STORAGE_ERROR'); }
  }
  function belongs(userId, key) {
    if (!validKey(userId) || !validKey(key) || !key.startsWith(prefix(userId))) throw new AppError('Geen toegang tot deze registratie.', 'FORBIDDEN');
  }
  function validateEntry(entry, userId) {
    if (!entry || !TABELLEN.includes(entry.table) || entry.row?.user_id !== userId || !validKey(entry.row.request_id)) throw new AppError('De bewaarde registratie is ongeldig.', 'VALIDATION');
  }
  function pending(userId) {
    if (!validKey(userId)) throw new AppError('Ongeldige gebruiker.', 'VALIDATION');
    return Object.keys(storage).filter(key => key.startsWith(prefix(userId))).map(key => {
      // One damaged entry must not hide all other recoverable records.
      try { const entry = read(key); validateEntry(entry, userId); return { ...entry, key }; }
      catch (error) { return { key, invalid: true, error: error.message }; }
    });
  }
  async function retry(userId, key) {
    belongs(userId, key);
    if (inFlight.has(key)) return inFlight.get(key);
    const entry = read(key); validateEntry(entry, userId);
    if (entry.saved) return entry.saved;
    const request = entry.table === DAGBOEK ? verstuurDagboek(key, entry.row) : (async () => {
      const saved = await saveRecord(entry.table, entry.row);
      if (!saved?.id) throw new AppError('Opslaan werd niet bevestigd. Probeer opnieuw.', 'WRITE_UNCONFIRMED');
      try { storage.setItem(key, JSON.stringify({ ...entry, saved })); } catch { /* The original entry keeps its same request_id for retry. */ }
      return saved;
    })();
    inFlight.set(key, request);
    try { return await request; } finally { inFlight.delete(key); }
  }
  // Verstuurt de wachtende velden van één dag. Wat ondertussen nog veranderde, blijft wachten; is alles weg, dan is
  // ook de plaats van die dag weg. Er blijft geen bewijs staan: opnieuw versturen van een veld geeft hetzelfde.
  async function verstuurDagboek(key, row) {
    if (!saveDagboek) throw new AppError('Opslaan werd niet bevestigd. Probeer opnieuw.', 'WRITE_UNCONFIRMED');
    const saved = await saveDagboek(row.log_date, row.data);
    if (!saved) throw new AppError('Opslaan werd niet bevestigd. Probeer opnieuw.', 'WRITE_UNCONFIRMED');
    laatVallen(row.user_id, key, row.data);
    return saved;
  }
  // Haalt velden uit de plaats van een dag, maar enkel als ze nog dezelfde waarde hebben: na het versturen, of als de
  // server een antwoord weigert.
  function laatVallen(userId, key, velden) {
    belongs(userId, key);
    const nu = read(key);
    if (!nu) return;
    validateEntry(nu, userId);
    const data = Object.fromEntries(Object.entries(nu.row.data || {}).filter(([veld, waarde]) => !(veld in velden && velden[veld] === waarde)));
    try { if (Object.keys(data).length) storage.setItem(key, JSON.stringify({ ...nu, row: { ...nu.row, data } })); else storage.removeItem(key); }
    catch { /* dan gaan dezelfde velden een volgende keer nog eens mee: dat verandert niets */ }
  }
  // Legt velden van één dag klaar, bij wat er van die dag al wacht. Geeft de sleutel terug; retry verstuurt.
  function voegSamen(row, operationKey) {
    if (!validKey(row?.user_id) || !validKey(row.log_date) || !validKey(operationKey) || !row.data || typeof row.data !== 'object' || Array.isArray(row.data)) throw new AppError('Ongeldige registratie.', 'VALIDATION');
    const key = prefix(row.user_id) + operationKey;
    let eerder = null;
    // Een onleesbare plaats is niet meer te redden: ze maakt ruimte voor wat er nu getikt wordt.
    try { eerder = read(key); if (eerder) validateEntry(eerder, row.user_id); } catch { eerder = null; }
    try { storage.setItem(key, JSON.stringify({ table: DAGBOEK, row: { user_id: row.user_id, log_date: row.log_date, data: { ...eerder?.row.data, ...row.data }, request_id: eerder?.row.request_id || randomUUID() }, createdAt: eerder?.createdAt || new Date().toISOString() })); }
    catch { throw new AppError('Je browser kan de registratie niet veilig bewaren. Maak browseropslag vrij en probeer opnieuw.', 'STORAGE_ERROR'); }
    return key;
  }
  async function submit(table, row, operationKey) {
    if (!HELE_RIJEN.includes(table) || !validKey(row?.user_id) || !validKey(operationKey)) throw new AppError('Ongeldige registratie.', 'VALIDATION');
    const key = prefix(row.user_id) + operationKey;
    const existing = read(key);
    if (existing) {
      validateEntry(existing, row.user_id);
      if (existing.table !== table || existing.row.log_date !== row.log_date || existing.row.id !== row.id || JSON.stringify(existing.row.data) !== JSON.stringify(row.data)) throw new AppError('Een eerdere registratie wacht nog op bevestiging. Herstel die eerst via Meer.', 'PENDING_WRITE');
    } else {
      try { storage.setItem(key, JSON.stringify({ table, row: { ...row, request_id: randomUUID() }, createdAt: new Date().toISOString() })); }
      catch { throw new AppError('Je browser kan de registratie niet veilig bewaren. Maak browseropslag vrij en probeer opnieuw.', 'STORAGE_ERROR'); }
    }
    return retry(row.user_id, key);
  }
  function acknowledge(userId, key) {
    belongs(userId, key);
    if (inFlight.has(key)) throw new AppError('Wacht tot het opslaan klaar is.', 'PENDING_WRITE');
    try { storage.removeItem(key); } catch { throw new AppError('De bewaarde registratie kon niet worden opgeruimd.', 'STORAGE_ERROR'); }
  }
  return { pending, retry, submit, acknowledge, voegSamen, laatVallen, fingerprint, key: (userId, operationKey) => prefix(userId) + operationKey };
}
