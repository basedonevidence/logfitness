// De opslag van de telefoonversie.
//
// Alle rijen staan in één IndexedDB-databank op het toestel. Elke handeling is één transactie: eerst worden de
// nodige tabellen gelezen, dan beslist `werk` (zonder te wachten) wat er verandert, dan wordt alles samen bewaard.
// Valt het toestel halverwege uit, dan staat er ofwel alles, ofwel niets van die handeling.
//
// Er zijn twee opslagen met dezelfde vorm: IndexedDB voor het toestel en het geheugen voor een proef in Node.
export const DATABANK = 'logfit-toestel';

// Wat `werk` in handen krijgt: de gelezen tabellen, de meta (gebruiker en teller) en wat er bewaard moet worden.
function maakStand(tabellen, meta) {
  const wijzigingen = [];
  let metaGewijzigd = false;
  return {
    rijen: naam => tabellen.get(naam) || [],
    get meta() { return meta; },
    zetMeta(deel) { Object.assign(meta, deel); metaGewijzigd = true; },
    volgnummer() { meta.teller = (meta.teller || 0) + 1; metaGewijzigd = true; return meta.teller; },
    zet(naam, sleutel, rij) {
      const lijst = tabellen.get(naam) || tabellen.set(naam, []).get(naam);
      const plek = lijst.findIndex(oud => oud.__sleutel === sleutel);
      const bewaard = { ...rij, __sleutel: sleutel };
      if (plek < 0) lijst.push(bewaard); else lijst[plek] = bewaard;
      wijzigingen.push({ naam, sleutel, rij: bewaard });
    },
    wis(naam, sleutel) {
      const lijst = tabellen.get(naam) || [];
      const plek = lijst.findIndex(oud => oud.__sleutel === sleutel);
      if (plek >= 0) lijst.splice(plek, 1);
      wijzigingen.push({ naam, sleutel, rij: null });
    },
    klaar: () => ({ wijzigingen, meta: metaGewijzigd ? meta : null }),
  };
}

export function geheugenOpslag() {
  const rijen = new Map();
  let meta = {};
  const doe = werk => {
    const tabellen = new Map([...rijen].map(([naam, lijst]) => [naam, structuredClone([...lijst.values()])]));
    const stand = maakStand(tabellen, structuredClone(meta));
    const uitkomst = werk(stand);
    const { wijzigingen, meta: nieuw } = stand.klaar();
    for (const { naam, sleutel, rij } of wijzigingen) {
      const lijst = rijen.get(naam) || rijen.set(naam, new Map()).get(naam);
      if (rij) lijst.set(sleutel, structuredClone(rij)); else lijst.delete(sleutel);
    }
    if (nieuw) meta = structuredClone(nieuw);
    return structuredClone(uitkomst);
  };
  return {
    lees: async (namen, werk) => doe(werk),
    verander: async (namen, werk) => doe(werk),
    alles: async () => ({ meta: structuredClone(meta), tabellen: Object.fromEntries([...rijen].map(([naam, lijst]) => [naam, structuredClone([...lijst.values()])])) }),
    vervang: async inhoud => { rijen.clear(); meta = structuredClone(inhoud.meta || {}); for (const [naam, lijst] of Object.entries(inhoud.tabellen || {})) rijen.set(naam, new Map(lijst.map(rij => [rij.__sleutel, structuredClone(rij)]))); },
    wisAlles: async () => { rijen.clear(); meta = {}; },
  };
}

// De fout van de browser zelf is Engels en technisch. Een scherm toont deze zinnen.
const antwoordtNiet = oorzaak => new Error('De gegevens op dit toestel antwoorden niet.', { cause: oorzaak });
const afgebroken = oorzaak => new Error(oorzaak?.name === 'QuotaExceededError' ? 'Er is geen plaats meer op dit toestel.' : 'Bewaren op het toestel is afgebroken.', { cause: oorzaak });

export function indexedOpslag(fabriek, bereik, naam = DATABANK) {
  let verbinding = null;
  const open = () => {
    verbinding ||= new Promise((klaar, mis) => {
      // Safari laat een vraag soms onbeantwoord. Dan niet eindeloos wachten, maar opnieuw proberen of het zeggen.
      const klok = setTimeout(() => mis(), 6000);
      const vraag = fabriek.open(naam, 1);
      vraag.onupgradeneeded = () => { vraag.result.createObjectStore('rijen'); vraag.result.createObjectStore('meta'); };
      vraag.onsuccess = () => {
        clearTimeout(klok); const db = vraag.result;
        db.onversionchange = () => { db.close(); verbinding = null; };
        db.onclose = () => { verbinding = null; };
        klaar(db);
      };
      vraag.onerror = () => { clearTimeout(klok); mis(vraag.error); };
    }).catch(oorzaak => { verbinding = null; throw antwoordtNiet(oorzaak); });
    return verbinding;
  };
  // Een gsm sluit de databank soms als de app even op de achtergrond staat. Dan één keer opnieuw openen. Dat gebeurt
  // enkel als er nog niets aan de databank gevraagd is, zodat nooit iets dubbel bewaard wordt.
  async function met(soort, werk) {
    for (let keer = 0; ; keer++) {
      let begonnen = false;
      try {
        const db = await open();
        return await new Promise((klaar, mis) => {
          const tx = db.transaction(['rijen', 'meta'], soort, soort === 'readwrite' ? { durability: 'strict' } : undefined);
          begonnen = true; tx.onabort = () => mis(tx.__fout || afgebroken(tx.error));
          try { werk(tx, klaar); } catch (fout) { tx.__fout = fout; tx.abort(); }
        });
      } catch (fout) { if (keer || begonnen) throw fout; verbinding = null; }
    }
  }
  // Alle sleutels van één tabel: [naam, wat dan ook].
  const vanTabel = tabel => bereik.bound([tabel], [tabel, []]);

  // 'strict': een wijziging is pas klaar als de gegevens echt op de schijf staan.
  const doe = (soort, namen, werk) => met(soort, (tx, klaar) => {
    const rijen = tx.objectStore('rijen'), metaWinkel = tx.objectStore('meta');
    const tabellen = new Map(); let meta = {}, uitkomst, wacht = namen.length + 1;
    tx.oncomplete = () => klaar(uitkomst);
    const gelezen = () => {
      if (--wacht) return;
      try {
        const stand = maakStand(tabellen, meta);
        uitkomst = werk(stand);
        const { wijzigingen, meta: nieuw } = stand.klaar();
        if (soort === 'readonly') return;
        for (const { naam: tabel, sleutel, rij } of wijzigingen) { if (rij) rijen.put(rij, [tabel, sleutel]); else rijen.delete([tabel, sleutel]); }
        if (nieuw) metaWinkel.put(nieuw, 'stand');
      } catch (error) { tx.__fout = error; tx.abort(); }
    };
    for (const tabel of namen) { const vraag = rijen.getAll(vanTabel(tabel)); vraag.onsuccess = () => { tabellen.set(tabel, vraag.result); gelezen(); }; }
    const vraag = metaWinkel.get('stand'); vraag.onsuccess = () => { meta = vraag.result || {}; gelezen(); };
  });
  return {
    lees: (namen, werk) => doe('readonly', namen, werk),
    verander: (namen, werk) => doe('readwrite', namen, werk),
    alles: () => met('readonly', (tx, klaar) => {
      const sleutels = tx.objectStore('rijen').getAllKeys(), rijen = tx.objectStore('rijen').getAll(), meta = tx.objectStore('meta').get('stand');
      tx.oncomplete = () => {
        const tabellen = {};
        sleutels.result.forEach(([tabel], i) => { (tabellen[tabel] ||= []).push(rijen.result[i]); });
        klaar({ meta: meta.result || {}, tabellen });
      };
    }),
    vervang: inhoud => met('readwrite', (tx, klaar) => {
      const winkel = tx.objectStore('rijen'); winkel.clear();
      for (const [tabel, lijst] of Object.entries(inhoud.tabellen || {})) for (const rij of lijst) winkel.put(rij, [tabel, rij.__sleutel]);
      tx.objectStore('meta').put(inhoud.meta || {}, 'stand'); tx.oncomplete = () => klaar();
    }),
    wisAlles: () => met('readwrite', (tx, klaar) => { tx.objectStore('rijen').clear(); tx.objectStore('meta').clear(); tx.oncomplete = () => klaar(); }),
  };
}
