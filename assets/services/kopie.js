// De kopie op het toestel (08/12/2026): wat de klant met verbinding ophaalde, blijft staan zodat het schema en de
// vorige trainingen ook zonder verbinding te zien zijn (vraag van Maxime: in een sportzaal zonder bereik).
//
// Wat hier staat, is een kopie van wat de databank al gaf aan deze klant: nooit meer dan dat, en nooit van een
// andere klant (elke sleutel begint met het id van de gebruiker). De server blijft de bron: met verbinding komt
// het antwoord altijd van de server en wordt de kopie overschreven. De kopie gaat weg bij uitloggen, bij een
// verlopen sessie en zodra een ander account zich op dit toestel aanmeldt.
//
// Dit bestand is zuiver: de opslag, de sessie en de verbindingsproef komen van buiten, zodat de tests het zonder
// browser kunnen draaien. assets/services/index.js zet de echte stukken erin.
import { AppError } from './core.js';

export const KOPIE_DATABANK = 'mdk2-kopie';
export const SESSIEKOPIE_SLEUTEL = 'mdk2-sessiekopie';
// Zo lang blijft een bevestigde aanmelding zonder verbinding bruikbaar. Daarna vraagt de app opnieuw verbinding.
export const SESSIEKOPIE_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export const GEEN_KOPIE = 'Geen verbinding. Dit staat nog niet op dit toestel: open het een keer met verbinding.';

// --- De opslag: IndexedDB, met een geheugenversie voor de tests en voor een browser die niets mag bewaren. ---
export function geheugenKopie() {
  const rijen = new Map();
  return {
    async lees(sleutel) { return rijen.has(sleutel) ? structuredClone(rijen.get(sleutel)) : null; },
    async bewaar(sleutel, waarde) { rijen.set(sleutel, structuredClone(waarde)); },
    async wisAlles() { rijen.clear(); },
  };
}
export function indexedKopie(fabriek) {
  const WINKEL = 'antwoorden';
  const open = () => new Promise((klaar, mis) => {
    let vraag;
    try { vraag = fabriek.open(KOPIE_DATABANK, 1); } catch (fout) { mis(fout); return; }
    vraag.onupgradeneeded = () => { if (!vraag.result.objectStoreNames.contains(WINKEL)) vraag.result.createObjectStore(WINKEL); };
    vraag.onsuccess = () => klaar(vraag.result);
    vraag.onerror = () => mis(vraag.error);
    vraag.onblocked = () => mis(new Error('Opslag bezet'));
  });
  const doe = async (soort, werk) => {
    const db = await open();
    try {
      return await new Promise((klaar, mis) => {
        const tx = db.transaction(WINKEL, soort); let uitkomst = null;
        const vraag = werk(tx.objectStore(WINKEL));
        if (vraag) vraag.onsuccess = () => { uitkomst = vraag.result ?? null; };
        tx.oncomplete = () => klaar(uitkomst); tx.onerror = tx.onabort = () => mis(tx.error);
      });
    } finally { db.close(); }
  };
  return {
    lees: sleutel => doe('readonly', winkel => winkel.get(sleutel)),
    bewaar: (sleutel, waarde) => doe('readwrite', winkel => winkel.put(waarde, sleutel)),
    // De hele databank weg, niet alleen de rijen: er blijft dan ook geen lege schil met de naam van de app staan.
    wisAlles: () => new Promise(klaar => {
      let vraag;
      try { vraag = fabriek.deleteDatabase(KOPIE_DATABANK); } catch { klaar(); return; }
      vraag.onsuccess = vraag.onerror = vraag.onblocked = () => klaar();
    }),
  };
}
// Elke toegang mag mislukken (Safari met "Blokkeer alle cookies", een volle schijf): dan is er gewoon geen kopie.
export function veiligeKopie(opslag) {
  return {
    async lees(sleutel) { try { return await opslag.lees(sleutel); } catch { return null; } },
    async bewaar(sleutel, waarde) { try { await opslag.bewaar(sleutel, waarde); return true; } catch { return false; } },
    async wisAlles() { try { await opslag.wisAlles(); } catch { /* niets te wissen */ } },
  };
}

// --- De aanmelding zonder verbinding. ---
// Wat van een bevestigde sessie bewaard wordt: wie het is en welke rol de server gaf. Geen sleutel, geen token.
export function sessieKopieVan(sessie, nu) {
  if (!sessie?.user?.id || sessie.role !== 'client') return null;
  const { id, email, voornaam, role, coach_id } = sessie.profile || {};
  return { userId: sessie.user.id, email: sessie.email || '', aal: sessie.aal, profile: { id, email, voornaam, role, coach_id }, metadata: sessie.user.user_metadata || {}, op: nu };
}
// Het id van de gebruiker in de sleutel van de aanmelddienst. Die sleutel verdwijnt bij uitloggen en zodra de
// server de sessie weigert: staat hij er niet meer (of noemt hij iemand anders), dan is er geen terugval.
export function gebruikerInAanmelding(tekst) {
  try { const id = JSON.parse(tekst || 'null')?.user?.id; return typeof id === 'string' && id ? id : null; } catch { return null; }
}
export function maakSessieKopie({ opslag, authSleutel, nu = () => Date.now(), maxMs = SESSIEKOPIE_MAX_MS, bijWissel = () => {} }) {
  const lees = () => { try { return JSON.parse(opslag?.getItem(SESSIEKOPIE_SLEUTEL) || 'null'); } catch { return null; } };
  return {
    // Na elke bevestiging door de server. Meldt een ander account zich aan, dan gaat eerst de kopie van het vorige weg.
    bewaar(sessie) {
      const nieuw = sessieKopieVan(sessie, nu());
      try {
        const vorig = lees();
        if (vorig?.userId && vorig.userId !== sessie?.user?.id) bijWissel();
        if (nieuw) opslag?.setItem(SESSIEKOPIE_SLEUTEL, JSON.stringify(nieuw)); else opslag?.removeItem(SESSIEKOPIE_SLEUTEL);
      } catch { /* opslag geblokkeerd: dan is er zonder verbinding geen aanmelding */ }
    },
    // De sessie zoals een pagina ze verwacht, met offline: true. Alleen voor een klant, alleen zolang de aanmelding
    // van hetzelfde account nog op het toestel staat en de laatste bevestiging niet te oud is.
    lees() {
      const kopie = lees();
      if (!kopie?.userId || kopie.profile?.role !== 'client' && kopie.profile?.role !== 'klant') return null;
      if (!Number.isFinite(kopie.op) || nu() - kopie.op > maxMs || nu() < kopie.op - 60000) return null;
      let aangemeld = null;
      try { aangemeld = gebruikerInAanmelding(opslag?.getItem(authSleutel)); } catch { return null; }
      if (aangemeld !== kopie.userId) return null;
      const user = { id: kopie.userId, email: kopie.email, user_metadata: kopie.metadata || {} };
      return { session: null, user, email: kopie.email, role: 'client', aal: kopie.aal || 'aal1', profile: kopie.profile, offline: true, bevestigdOp: kopie.op };
    },
  };
}

// --- De verbindingsproef. ---
// navigator.onLine zegt alleen of er een netwerk is, niet of de server bereikbaar is. Daarom een klein verzoek
// naar de eigen server, met een vraagteken erin zodat de service worker het niet uit zijn cache beantwoordt.
// vertrekt: de pagina wordt verlaten of herladen. De browser breekt dan elk lopend verzoek af; dat is geen
// verbindingsverlies, en een proef zou zelf ook afgebroken worden.
export function maakVerbindingsproef({ haal, isOnline = () => true, wachtMs = 4000, adres = '/runtime-config.json?verbinding=1', vertrekt = () => false }) {
  return async function zonderVerbinding() {
    if (vertrekt()) return false;
    if (isOnline() === false) return true;
    try {
      const antwoord = await Promise.race([haal(adres, { cache: 'no-store' }), new Promise((_, mis) => setTimeout(() => mis(new Error('tijd')), wachtMs))]);
      return !antwoord?.ok;
    } catch { return true; }
  };
}

// --- Welke lijsten van de klant een kopie krijgen (09/12/2026: ook het dagboek, de metingen en de feedback). ---
// Een lijst zonder begindatum (alle trainingen, alle feedback) staat onder de naam van de tabel. Een lijst met een
// begindatum krijgt alleen een kopie als ze tot vandaag loopt: de sleutel is dan de lengte van het venster ("de
// laatste 90 dagen"), zodat ze niet elke dag anders is en een pagina met een korter venster de kopie van een
// langer venster niet overschrijft. De grenzen zelf worden bij het lezen op de kopie toegepast.
export const LIJSTEN_MET_KOPIE = ['workout_logs', 'daily_logs', 'body_metrics', 'feedback'];
const dagNummer = tekst => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tekst || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN; };
export function sleutelVoorLijst(naam, opties = {}, vandaag) {
  if (!LIJSTEN_MET_KOPIE.includes(naam) || opties.limit !== undefined || opties.offset !== undefined) return null;
  if (!opties.from) return naam;
  if (opties.to && String(opties.to).slice(0, 10) !== vandaag) return null;
  const dagen = dagNummer(vandaag) - dagNummer(opties.from);
  return Number.isInteger(dagen) && dagen >= 0 ? `${naam}|${dagen}d` : null;
}
export function lijstBinnenGrenzen(rijen, opties = {}) {
  if (!Array.isArray(rijen) || !opties.from && !opties.to) return rijen;
  const van = opties.from ? String(opties.from).slice(0, 10) : null, tot = opties.to ? String(opties.to).slice(0, 10) : null;
  return rijen.filter(rij => { const dag = String(rij?.log_date || ''); return (!van || dag >= van) && (!tot || dag <= tot); });
}

// --- De leeslaag: een leesfunctie van de datalaag met een kopie erachter. ---
// sleutelVan(args, sessie) geeft de naam waaronder dit antwoord bewaard wordt, of null als deze oproep geen kopie
// krijgt (een coach die een klant leest, een deel van de geschiedenis). naKopie(data, args) past het bewaarde
// antwoord aan de vraag aan, bijvoorbeeld "tot en met vandaag".
// Sinds 22/12/2026 mogen het ook meer namen zijn: het antwoord komt dan onder elk daarvan te staan, en zonder
// verbinding telt de eerste kopie die past. naKopie(data, args, naam) zegt met undefined dat een kopie niet past.
export function maakLeeslaag({ opslag, getSession, zonderVerbinding, nu = () => Date.now(), meld = () => {} }) {
  return function metKopie(fn, sleutelVan, naKopie = data => data) {
    return async (...args) => {
      let sessie = null;
      try { sessie = await getSession(); } catch { return fn(...args); }
      const namen = sessie?.role === 'client' && sessie.user?.id ? [sleutelVan(args, sessie)].flat().filter(Boolean) : [];
      if (!namen.length) return fn(...args);
      const sleutel = naam => `${sessie.user.id}|${naam}`;
      const uitKopie = async () => {
        for (const naam of namen) {
          const rij = await opslag.lees(sleutel(naam));
          if (!rij || !Number.isFinite(rij.op)) continue;
          const data = naKopie(rij.data, args, naam);
          if (data === undefined) continue;
          meld(rij.op);
          return { data };
        }
        return null;
      };
      if (sessie.offline) {
        const kopie = await uitKopie();
        if (kopie) return kopie.data;
        throw new AppError(GEEN_KOPIE, 'OFFLINE');
      }
      let data;
      try { data = await fn(...args); }
      catch (fout) {
        // De server zei nee (geen toegang, ongeldige vraag): dat is een antwoord, geen storing.
        if (fout instanceof AppError && ['42501', 'VALIDATION', 'FORBIDDEN', 'AUTH_REQUIRED', 'PGRST116'].includes(fout.code)) throw fout;
        if (await zonderVerbinding()) { const kopie = await uitKopie(); if (kopie) return kopie.data; }
        throw fout;
      }
      for (const naam of namen) opslag.bewaar(sleutel(naam), { op: nu(), data });
      return data;
    };
  };
}
