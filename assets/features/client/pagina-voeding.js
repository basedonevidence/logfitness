// Het script van app/voeding.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    // Versie 1.1 (22/12/2026, werklijst nrs. 2, 5, 10, 11, 25, 26 en 27): één blad om toe te voegen, een tik op een
    // product om het te wijzigen, maten naast gram, en "Zet terug" na elke tik die meteen iets doet. De rekenregels
    // staan in eigen bestanden zonder scherm: voeding-maten.js, voeding-portie-model.js, eten-vaak-model.js en
    // terugzetten.js. Hier staat wat de pagina ermee doet.
    import { requireSession as vereisSessie, outbox, listAllRecords, getTargets, deleteRecord, saveRecord, getKompasAccess, saveKompasTargets, listCustomFoods, today, geenVerbinding, meldStandOpToestel, getEtenVaak, bewaarVoorkeur } from '/assets/services/index.js';
    import { wachtRijen, isWachtRij, wachtSleutelVan, dagenVan, perDag, standBijwerken } from '/assets/features/client/voeding-offline-model.js';
    import { voegCatalogusSamen } from '/assets/features/catalog-items.js';
    import { KOMPAS_TARGET_FIELDS, currentTargetValue } from '/assets/features/client/kompas-targets-model.js';
    import { doelFout } from '/assets/features/client/kompas-tekst.js';
    import {createPhotoFlow} from '/assets/features/client/photo-flow.js';
    import {createMealTextFlow} from '/assets/features/client/meal-text-flow.js';
    import { createPhotoDeleteConfirmation } from '/assets/features/client/photo-delete-confirmation.js';
    import { deleteMealWithPhoto } from '/assets/services/media.js';
    import { nutritionTargets } from '/assets/features/client/training-helpers.js';
    import { somVan, dagStand } from '/assets/services/voeding-rekenen.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { vloeiWissel, vloeiWacht, markeerNieuw } from '/assets/ui/vloei.js';
    import { bijTikNaast } from '/assets/ui/tik-naast.js';
    import { startSessie } from '/assets/features/client/start.js';
    import { verstuurWachtende, wachtenden, toonWachtrij } from '/assets/features/client/wachtrij.js';
    import { savePersonalMeal } from '/assets/services/meals.js';
    import { bereidVoor, zoekVoeding } from '/assets/features/client/food-search.js';
    import { searchBrandFoods, lookupBarcode } from '/assets/services/food.js';
    import { schoneCode, geldigeStreepjescode } from '/assets/features/client/barcode.js';
    import { leesStreepjescode } from '/assets/features/client/barcode-scan.js';
    import { loadCookbookRecipes } from '/assets/services/kookboek.js';
    import { leesRecepten, receptZoekItems, receptItem, standaardPortie, portieLabel } from '/assets/features/client/kookboek-loggen-model.js';
    import { toonReceptPortie } from '/assets/features/client/recept-portie.js';
    import { createMijnMaaltijdenFlow } from '/assets/features/client/mijn-maaltijden-flow.js';
    import { decimaal, macroTekst, kcalTekst } from '/assets/features/client/macro-tekst.js';
    import { volgZoekBladen, toonResultatenBovenaan } from '/assets/features/client/zoek-blad.js';
    import { leesMaten, gewoneMaat, portieMaat, portieTekst, portiesTekst, naamZonderMaat } from '/assets/features/client/voeding-maten.js';
    import { basisVanItem, basisVanProduct, startGram, itemMet, nieuwItem, rijMetItem, portiesUitNaam } from '/assets/features/client/voeding-portie-model.js';
    import { klaarOmTeBewaren, gisterenVanToestel, vaakVanToestel, maakVaakBron, vorigeKeer, delenVanTitel, productUitItem } from '/assets/features/client/eten-vaak-model.js';
    import { haalWeg, haalAllesWeg, naMislukt, plaatsInWachtrij, opnieuwMetItem } from '/assets/features/client/terugzetten.js';
    import { maakTerugzetBalk } from '/assets/features/client/terugzet-balk.js';
    import { opsomming } from '/assets/features/client/voeding-namen.js';
    import { maakGramVoorkeur } from '/assets/features/client/gram-voorkeur.js';
    import { maakPortieKiezer, bijJe, bladTitel } from '/assets/features/client/portie-blad.js';
    import { etenRij, tekenSnel } from '/assets/features/client/eten-blad.js';
    import { zetTerugKnop, focusInBlad } from '/assets/features/client/blad-stap.js';
    import { vraagStoppen } from '/assets/features/client/stop-vraag.js';
    import { volgDag } from '/assets/features/client/dagwissel.js';
    import { t, meervoud, taal, locale, getal as toonGetal, vertaalPagina } from '/assets/ui/taal.js';
    import { vertaalVasteTekst } from '/assets/features/client/vaste-tekst.js';
    import { laadEngelseLijst, metEngels, toonNaam, gelogdeNaam, maaltijdNaam } from '/assets/features/client/voedingslijst-taal.js';
    await mountShell({active:'voeding'});
    // Taalkeuze (fase 2). Koos de klant Engels, dan krijgt de vaste tekst van de pagina hier haar vertaling, voor
    // de pagina er zelf iets in tekent. Het merkteken dat vertaalPagina() zoekt, draagt deze pagina niet (tests
    // lezen haar HTML letterlijk); vaste-tekst.js loopt daarom door de vaste HTML en vervangt wat letterlijk in
    // het woordenboek staat. Alle tekst die het script hieronder tekent, gaat door t(): in het Nederlands geeft
    // die exact de Nederlandse tekst terug.
    // Niet vertaald: de namen van voedingsmiddelen en recepten, wat de klant typte en wat de AI terugstuurt.
    vertaalPagina(document);
    vertaalVasteTekst(document, [document.querySelector('main'), ...document.querySelectorAll('.modal-achter')]);
    // Fase 4: de namen van de voedingslijst zijn er ook in het Engels. Wie Engels koos, haalt die lijst hier al op
    // (in het Nederlands gebeurt er niets). Bewaard wordt altijd de Nederlandse naam; alleen het scherm volgt de taal.
    const lijstInEngels = taal() !== 'nl';
    laadEngelseLijst();

    // --- sessie-gate ---------------------------------------------------------
    // Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop in plaats van "Laden…".
    const sessie = await startSessie(vereisSessie, document.getElementById('maaltijden'), {
      verberg: [document.getElementById('totalen'), document.querySelector('.dag-nav'), document.getElementById('naar-kookboek')],
    });

    // --- constanten + state --------------------------------------------------
    const MAALTIJDEN = ['ontbijt', 'lunch', 'diner', 'snack'];
    // De sleutels (ontbijt, lunch, ...) zijn wat bewaard wordt; alleen de naam op het scherm volgt de taal.
    const MAALTIJD_LABEL = { ontbijt: t('Ontbijt'), lunch: t('Lunch'), diner: t('Diner'), snack: t('Snacks') };

    // Alleen doelen die de coach daadwerkelijk heeft ingesteld.
    const TARGETS = nutritionTargets(null);
    let targetsLoaded = false;
    let targetsFout = false;
    let targetsRow = null;
    let kompasEnabled = false;

    // Datum = LOKALE dag (BOUWSPEC 0.6: data onder de data-datum, geen UTC-schuif).
    let vandaag = today();

    // Dag-wissel (okt '26, wens Max): klanten konden alleen vandaag loggen.
    // `dag` stuurt lezen, schrijven, de cache én de foto-/beschrijf-lade.
    // Verleden vrij (inhalen), toekomst tot en met morgen (vooruit plannen).
    // Lokale datum-rekenkunde — geen UTC-schuif (BOUWSPEC 0.6).
    function dagPlus(iso, n) {
      const [j, m, d] = iso.split('-').map(Number);
      const dt = new Date(j, m - 1, d + n);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
    const morgen = () => dagPlus(vandaag, 1);
    // Zoveel dagen terug komen bij het openen mee op het toestel, ook als de klant ze niet opent (09/12/2026).
    const DAGEN_OP_TOESTEL = 7;
    let dag = vandaag;

    // Server = bron van de dag. dagRijen spiegelt nutrition_logs van de open dag:
    // [{ id, log_date, data: { datum, maaltijd, items: [...], photoUrl } }]
    let dagRijen = [];
    // Wat we van de open dag weten (22/12/2026, nr. 5):
    // 'laden'    de server antwoordde nog niet, en op dit toestel staat niets;
    // 'bekend'   de rijen kloppen: van de server, of de kopie op dit toestel;
    // 'onbekend' de dag kwam niet binnen. Dan staan er geen getallen: een 0 zou lezen als "je at nog niets".
    let dagStaat = 'laden';
    // Wat de klant schreef of weghaalde terwijl een antwoord van de server al onderweg was, wint van dat antwoord.
    const versGeschreven = new Map();
    const weggehaald = new Set();
    // Producten die net van het scherm gingen, terwijl de server het nog moet bevestigen: sleutel -> hoeveel.
    const verborgen = new Map();
    const photoDeletions = new Set();
    const photoDeleteConfirmation = createPhotoDeleteConfirmation(verwijderBevestigdeFotoMaaltijd);
    // De maaltijd waar de klant iets bij zet: die van de plus waar hij op tikte.
    let pendingMaaltijd = raadMaaltijd();
    let actieMaaltijd = null;

    const $ = (id) => document.getElementById(id);

    // --- meldingen -----------------------------------------------------------
    // Bovenaan: iets wat blijft staan tot het opgelost is. Onderaan (de balk): wat er net gebeurde, met "Zet terug".
    function meld(tekst, soort = 'info') {
      const m = $('melding');
      m.className = tekst ? `melding melding--${soort}` : 'melding';
      m.textContent = tekst;
    }
    // Wat er misging, met de ene tik die het opnieuw probeert.
    function meldMetKnop(tekst, soort, opnieuw) {
      meld(tekst, soort);
      const knop = document.createElement('button');
      knop.type = 'button'; knop.className = 'knop knop--stil'; knop.textContent = t('Opnieuw proberen');
      knop.addEventListener('click', async () => { knop.disabled = true; try { await opnieuw(); } finally { knop.disabled = false; } });
      $('melding').append(knop);
    }
    // Ligt er een venster open, dan staat de balk daarin: de pagina eronder is dan niet aan te tikken.
    const balk = maakTerugzetBalk({ plaats: () => {
      // Achter het blad van een beschrijving of een foto zou niemand hem zien: dan wacht hij tot dat dicht is.
      if (document.querySelector('dialog.photo-sheet[open]')) return null;
      const top = modalStack.at(-1);
      return top ? document.querySelector(`#${top} [data-terugzet]`) : $('terugzet-pagina');
    } });
    document.addEventListener('close', () => balk.verplaats(), true);
    // Een korte bevestiging, of iets wat niet lukte en waarvoor de klant niets hoeft te doen.
    const kort = (tekst, ms = 2600) => balk.toon({ tekst, ms });
    const LANG_MS = 6000, FOUT_MS = 12000;

    // --- localStorage: concept/cache per datum (server blijft de bron) -------
    // Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag
    // de dagcache van klant A niet bij klant B renderen. Datum blijft achteraan
    // zodat de opruimloop op datum kan vergelijken.
    const CACHE_PREFIX = `mdk2-voeding-${sessie.user.id}-`;
    function schrijfCache(welkeDag, rijen) {
      try { localStorage.setItem(CACHE_PREFIX + welkeDag, JSON.stringify(rijen)); return true; } catch { return false; /* vol/uit */ }
    }
    // Alleen een dag die we echt kennen: een halve dag bewaren zou later als de hele dag lezen.
    function bewaarCache() { if (dagStaat === 'bekend') schrijfCache(dag, dagRijen); }
    // Van wanneer de kopie van een dag is (09/12/2026): zo kan de balk bovenaan zonder verbinding zeggen welke
    // stand de klant ziet. Alleen een antwoord van de server zet dit tijdstip, niet een eigen wijziging.
    const STAND_SLEUTEL = `mdk2-voedingstand-${sessie.user.id}`;
    const leesStand = () => { try { return JSON.parse(localStorage.getItem(STAND_SLEUTEL) || '{}') || {}; } catch { return {}; } };
    function bewaarStand(dagen) {
      try { localStorage.setItem(STAND_SLEUTEL, JSON.stringify(standBijwerken(leesStand(), dagen, Date.now(), dagPlus(vandaag, -DAGEN_OP_TOESTEL)))); } catch { /* vol/uit */ }
    }
    // Zonder verbinding: de aanmelding kwam al van het toestel, of de server antwoordt nu niet.
    const zonderVerbinding = async () => { try { return sessie.offline === true || await geenVerbinding(); } catch { return false; } };
    // De klant ziet een dag van het toestel: de balk bovenaan zegt van wanneer, als dat bekend is.
    function meldDagVanToestel() { const op = leesStand()[dag]; if (Number.isFinite(op)) meldStandOpToestel(op); }
    function leesCache(welkeDag = dag) {
      try { const r = localStorage.getItem(CACHE_PREFIX + welkeDag); return r ? JSON.parse(r) : null; }
      catch { return null; }
    }
    function ruimCacheOp() { // caches ouder dan 7 dagen weg
      const grens = new Date(Date.now() - 7 * 86400000);
      const grensIso = `${grens.getFullYear()}-${String(grens.getMonth() + 1).padStart(2, '0')}-${String(grens.getDate()).padStart(2, '0')}`;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX) && k.slice(CACHE_PREFIX.length) < grensIso) localStorage.removeItem(k);
      }
    }
    // De dagen die op dit toestel staan, nieuwste eerst: voor de portie van vorige keer, en voor "Zelfde als
    // gisteren" en "Vaak bij je lunch" als de server niet antwoordt.
    function dagenOpToestel() {
      return dagenVan(dagPlus(vandaag, -DAGEN_OP_TOESTEL), morgen()).reverse()
        .map((datum) => ({ datum, rijen: [...(datum === dag ? dagRijen : leesCache(datum) || []), ...wachtRijenVan(datum)] }));
    }

    // --- helpers -------------------------------------------------------------
    const rond = (n) => Math.round(n);
    function escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function raadMaaltijd() {
      const h = new Date().getHours();
      if (h < 10) return 'ontbijt';
      if (h < 15) return 'lunch';
      if (h < 21) return 'diner';
      return 'snack';
    }

    // --- maten: "1 stuk", "4 sneetjes" of gram (22/12/2026, nr. 25) ------------
    // Laadt de lijst met maten niet, dan staat alles in gram en werkt de rest gewoon.
    let maten = null;
    fetch('/data/voeding-maten.json')
      .then((r) => { if (!r.ok) throw new Error('maten'); return r.json(); })
      .then((json) => { maten = leesMaten(json); hertekenPorties(); })
      .catch(() => {});
    // Leest de klant liever in gram? Dat hoort bij zijn account, zodat het ook op zijn telefoon geldt.
    const gramVoorkeur = maakGramVoorkeur({ userId: sessie.user.id, uitAccount: sessie.user.user_metadata?.porties_in_gram, bewaar: (inGram) => bewaarVoorkeur('porties_in_gram', inGram) });
    // Wisselde de klant net van gram naar maten of omgekeerd, dan kloppen de teksten van de server nog niet.
    let eigenTekst = gramVoorkeur.inGram !== (sessie.user.user_metadata?.porties_in_gram === true);
    function kiesGram(inGram) {
      eigenTekst = true;
      vaakBron.vergeet();
      gramVoorkeur.zet(inGram).then(() => vaakBron.vergeet());
      hertekenPorties();
    }
    const maatVan = (item) => gewoneMaat(maten, item.name);
    // Een merkproduct draagt zelf zijn portie; de 100 g die er staat als er geen bekend is, is er geen.
    const maatVanProduct = (product) => product.source !== 'off' ? maatVan(product) : /portie/i.test(product.portie?.display || '') ? portieMaat(product.portie.grams) : null;
    // Een drank telt in milliliter. Dat weet alleen de voedingslijst; bij wat gelogd is, staat enkel het gewicht.
    let lijstOpNaam = new Map();
    const inMl = (product) => /^(?:ml|l)$/i.test(product?.portie?.unit || '');
    const eenheidVan = (product) => inMl(product) || inMl(lijstOpNaam.get(product?.name)) ? 'ml' : 'g';
    // Hoe een gelogd product op het scherm heet, en hoeveel het is: "Banaan" en "1 stuk", "120 g" of "1½ portie".
    // De maat die in de naam zelf staat ("Volkoren brood (sneetje)") valt dan weg.
    const schermNaam = (item) => naamZonderMaat(portiesUitNaam(gelogdeNaam(item) || '?').naam, maatVan(item));
    const hoeveelVan = (item) => Number(item.grams) > 0
      ? portieTekst(item.grams, { maat: maatVan(item), inGram: gramVoorkeur.inGram, eenheid: eenheidVan(item) })
      : portiesTekst(portiesUitNaam(item.name).porties);
    const onderVan = (item) => `${hoeveelVan(item)}, ${kcalTekst(item.kcal)}`;
    // Waar een product vandaan komt, enkel als dat iets zegt over hoe zeker de cijfers zijn (nr. 5): bij de eigen
    // lijst en bij Mijn maaltijden staat er niets.
    const BRON = { off: 'Open Food Facts', manual: t('zelf ingevuld'), openai: t('fotoschatting'), claude: t('fotoschatting'), scherm: t('schermafbeelding'), kookboek: t('recept') };

    // --- targets (nieuwste rij per valid_from) -------------------------------
    async function laadTargets() {
      try {
        const row = await getTargets(sessie.user.id);
        targetsRow = row;
        Object.assign(TARGETS, nutritionTargets(row?.data));
        targetsLoaded = true; targetsFout = false;
      } catch (fout) { targetsFout = true; throw fout; }
    }

    // --- dag laden (server = bron) -------------------------------------------
    // Het antwoord telt alleen als de klant intussen niet naar een andere dag is gegaan: anders zou de ene dag
    // onder de naam van de andere bewaard worden.
    async function laadDag() {
      const sinds = performance.now();
      const voor = dag;
      const rijen = (await listAllRecords('nutrition_logs', {userId:sessie.user.id,from:voor,to:voor})).reverse();
      if (voor !== dag) return false;
      dagRijen = metEigenWijzigingen(rijen, voor, sinds);
      dagStaat = 'bekend';
      bewaarCache();
      bewaarStand([voor]);
      return true;
    }
    function metEigenWijzigingen(rijen, welkeDag, sinds) {
      const eigen = new Map([...versGeschreven].filter(([, { rij, op }]) => op >= sinds && rij.log_date === welkeDag).map(([id, { rij }]) => [id, rij]));
      const uit = rijen.map((rij) => eigen.get(rij.id) || rij);
      for (const [id, rij] of eigen) if (!uit.some((een) => een.id === id)) uit.push(rij);
      return uit.filter((rij) => !weggehaald.has(rij.id));
    }
    // Eén rij van een dag bijwerken of weghalen: in de open dag, of in de kopie van een dag die de klant al verliet.
    function zetInDag(rij) {
      versGeschreven.set(rij.id, { rij, op: performance.now() });
      wijzigDag(rij.log_date, (rijen) => rijen.some((een) => een.id === rij.id) ? rijen.map((een) => een.id === rij.id ? rij : een) : [...rijen, rij]);
    }
    function haalUitDag(id, welkeDag) {
      weggehaald.add(id);
      wijzigDag(welkeDag, (rijen) => rijen.filter((rij) => rij.id !== id));
    }
    function wijzigDag(welkeDag, werk) {
      if (welkeDag === dag) { dagRijen = werk(dagRijen); bewaarCache(); }
      else { const kopie = leesCache(welkeDag); if (kopie) schrijfCache(welkeDag, werk(kopie)); }
      vaakBron.vergeet(welkeDag);
      vaakBron.vergeet(dagPlus(welkeDag, 1));
    }

    // De dag kwam niet binnen: in één zin wat de klant kan doen. De pagina toont dan geen getallen.
    const DAG_FOUT = t('Deze dag kon niet laden. Probeer het zo meteen opnieuw.');
    function zetDagFout(tekst) { dagStaat = 'onbekend'; $('dag-fout-tekst').textContent = tekst; }
    $('dag-fout-knop').addEventListener('click', async () => {
      const knop = $('dag-fout-knop'), voor = dag;
      knop.disabled = true; knop.textContent = t('Bezig…');
      try {
        if (!targetsLoaded) await laadTargets().catch(() => {});
        await laadDag();
        if (voor === dag) { zetOndertitel(); render(); focusNaBalk(raadMaaltijd()); }
      } catch { if (voor === dag) { zetDagFout(DAG_FOUT); zegWaaromGeenDag(false); } }
      finally { knop.disabled = false; knop.textContent = t('Opnieuw proberen'); }
    });
    // Ligt het aan de verbinding? Staat de dag op het toestel, dan zegt de balk bovenaan van wanneer ze is; anders zegt
    // de fout dat toevoegen wel kan. Ligt het aan iets anders, dan is er een knop om het opnieuw te proberen.
    async function zegWaaromGeenDag(vanToestel) {
      const voor = dag, weg = await zonderVerbinding();
      if (voor !== dag) return;
      if (vanToestel) { if (weg) meldDagVanToestel(); else meldVerouderd(); }
      else if (weg && dagStaat === 'onbekend') $('dag-fout-tekst').textContent = t('Geen verbinding, en deze dag staat nog niet op dit toestel. Toevoegen kan wel: het wordt verstuurd zodra je weer verbinding hebt.');
    }
    // De dag staat er, maar is niet ververst: de klant ziet wat er het laatst stond.
    function meldVerouderd() {
      meldMetKnop(t('Deze dag kon niet vernieuwen. Je ziet wat er het laatst stond.'), 'info', async () => {
        try {
          if (!targetsLoaded) await laadTargets().catch(() => {});
          if (await laadDag()) { meld(''); zetOndertitel(); render(); }
        } catch { meldVerouderd(); }
      });
    }
    // Enkel de doelen kwamen niet binnen: wat de klant at, staat er wel, zonder vergelijking.
    function meldGeenDoelen() {
      meldMetKnop(t('Je doelen laden nu niet. Je ziet wel wat je at.'), 'info', async () => {
        try { await laadTargets(); meld(''); } catch { meldGeenDoelen(); }
        zetOndertitel(); render();
      });
    }

    // Wat nog op verbinding wacht, staat al in de dag en telt mee in de totalen (09/12/2026). Zodra de server de
    // registratie heeft, valt ze hier weg en staat ze als gewone rij in dagRijen.
    const opWachtrij = () => wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' });
    function wachtRijenVan(welkeDag) {
      try { return wachtRijen(opWachtrij(), welkeDag, welkeDag === dag ? dagRijen : []); } catch { return []; }
    }
    // Eén platte lijst items met verwijzing naar hun rij (voor wijzigen en verwijderen). `rauw` is het item zoals het
    // in de rij staat: daaraan herkennen we het later, ook als de rij intussen veranderde.
    const verborgenSleutel = (rijId, item) => `${rijId}|${JSON.stringify(item)}`;
    function alleItems() {
      const uit = [], nogWeg = new Map(verborgen);
      for (const rij of [...dagRijen, ...wachtRijenVan(dag)]) {
        const d = rij.data || {};
        const items = Array.isArray(d.items) ? d.items : [];
        const maaltijd = MAALTIJDEN.includes(d.maaltijd) ? d.maaltijd : 'snack';
        items.forEach((it, i) => {
          if (!it || typeof it !== 'object') return;
          const sleutel = verborgenSleutel(rij.id, it), weg = nogWeg.get(sleutel) || 0;
          if (weg) { nogWeg.set(sleutel, weg - 1); return; }
          uit.push({ ...it, rauw: it, rijId: rij.id, aanvraag: rij.request_id || null, itemIndex: i, maaltijd, logDate:rij.log_date, photoAssetId:d.asset_id || null, wacht: rij.wacht === true });
        });
      }
      return uit;
    }

    // Het totaal en de stand tegenover de doelen: de regels staan in assets/services/voeding-rekenen.js, dezelfde
    // waarmee de server rekent.
    function totalen(items) { return somVan(items); }

    // --- schrijven -----------------------------------------------------------
    // Insert (append) — rijvorm exact zoals loggen 1's mirror voor type 'voeding':
    // { user_id, log_date, data: { datum, maaltijd, items, photoUrl } }.
    // Geen e-mail in de payload: identiteit = sessie (RLS).
    // Elke registratie krijgt haar eigen plaats in de wachtrij (de dag plus een vingerafdruk van de inhoud).
    // Vroeger deelden alle registraties van een dag één plaats: viel de verbinding weg bij het bewaren, dan
    // weigerde de app daarna elk ander product van die dag. Dezelfde inhoud opnieuw versturen na een fout hergebruikt
    // de aanvraag, zodat er geen dubbele rij komt; een tweede tik op + is een tweede portie en krijgt haar eigen plaats
    // (plaatsInWachtrij, 22/12/2026).
    const wachtSleutel = (data) => `nutrition-${data.datum}-${outbox.fingerprint(data)}`;
    const misluktePlaatsen = new Set();
    const inWachtrij = (operationKey) => outbox.pending(sessie.user.id).find((entry) => entry.key === outbox.key(sessie.user.id, operationKey)) || null;
    const rijVan = (items, maaltijd, extra = {}) => ({ datum: dag, maaltijd, items, photoUrl: null, remember: false, ...extra });
    // Bewaart één rij op de dag die in de rij staat. Geeft terug of ze op verbinding wacht, en wat "Zet terug" nodig
    // heeft om precies deze rij weer weg te halen. `mislukt` is een poging die niet lukte, {inhoud, toevoeging}: stond die
    // toch al op de server, dan is er niets meer te doen; is de inhoud intussen anders, dan gaat ze eerst weg (naMislukt).
    async function voegRijToe(data, mislukt = null) {
      const inhoud = JSON.stringify(data), { er, weg } = await naMislukt(mislukt, inhoud, terugHulp);
      if (weg) haalUitDag(weg, mislukt.toevoeging.dag);
      if (er) {
        misluktePlaatsen.delete(mislukt.toevoeging.sleutel);
        netToegevoegd = data.maaltijd;
        zetInDag(er);
        toonWachtend();
        return { wacht: false, toevoeging: { ...mislukt.toevoeging, id: er.id } };
      }
      const operationKey = plaatsInWachtrij(wachtSleutel(data), { bezet: (plaats) => Boolean(inWachtrij(plaats)), mislukt: misluktePlaatsen });
      const toevoeging = { sleutel: operationKey, aanvraag: null, id: null, dag: data.datum };
      const bewaren = outbox.submit('nutrition_logs', { user_id:sessie.user.id,log_date:data.datum,data }, operationKey);
      // De wachtrij schrijft de rij op voor ze verstuurt: het aanvraagnummer staat er dus al.
      toevoeging.aanvraag = inWachtrij(operationKey)?.row?.request_id || null;
      let rij;
      try { rij = await bewaren; }
      catch (fout) {
        toonWachtend();
        // Geen verbinding en de registratie staat veilig in de wachtrij: dat is geen fout. Ze staat al in de dag.
        if (await staatTeWachten(operationKey)) { misluktePlaatsen.delete(operationKey); netToegevoegd = data.maaltijd; return { wacht: true, toevoeging }; }
        misluktePlaatsen.add(operationKey);
        fout.mislukt = { inhoud, toevoeging };
        throw fout;
      }
      misluktePlaatsen.delete(operationKey);
      // De maaltijd die er net iets bij kreeg, licht bij het volgende tekenen even op.
      netToegevoegd = data.maaltijd;
      zetInDag(rij);
      outbox.acknowledge(sessie.user.id,outbox.key(sessie.user.id,operationKey));
      toonWachtend();
      // Kwam de dag eerder niet binnen, dan antwoordt de server nu weer: haal ze opnieuw op.
      if (dagStaat === 'onbekend') laadDag().then((geladen) => { if (geladen) { zetOndertitel(); render(); } }).catch(() => {});
      return { wacht: false, toevoeging: { ...toevoeging, id: rij.id } };
    }
    // Waar als deze registratie in de wachtrij staat en de server onbereikbaar is.
    async function staatTeWachten(operationKey) {
      const entry = inWachtrij(operationKey);
      return Boolean(entry && !entry.invalid && !entry.saved) && await zonderVerbinding();
    }

    // --- toevoegen met één tik, en "Zet terug" (22/12/2026, nrs. 2 en 10) ------
    // Eén of meer rijen, een voor een. Lukt er een niet, dan stopt het daar; `open` is wat nog moet. `mislukt` is de vorige
    // poging voor de eerste rij, als die niet lukte.
    async function bewaarRijen(rijen, mislukt = null) {
      const uit = { toevoegingen: [], open: [], wacht: false, fout: null };
      for (const data of rijen) {
        if (uit.fout) { uit.open.push(data); continue; }
        try { const { wacht, toevoeging } = await voegRijToe(data, mislukt); mislukt = null; uit.toevoegingen.push(toevoeging); uit.wacht ||= wacht; }
        catch (fout) { fout.mislukt ||= mislukt; uit.fout = fout; uit.open.push(data); }
      }
      return uit;
    }
    // Een tik op een plus: het blad blijft open en de balk staat erin. Geeft true als alles erbij kwam (dan toont de
    // plus een vinkje). `al` is wat bij een eerdere poging wel lukte: "Zet terug" haalt ook dat weg.
    async function voegToeMetTerug(rijen, al = [], mislukt = null) {
      const uit = await bewaarRijen(rijen, mislukt);
      uit.toevoegingen.unshift(...al);
      render();
      if (!uit.fout) { meldToegevoegd(uit); return true; }
      balk.toon({
        tekst: uit.toevoegingen.length ? t('Niet alles is toegevoegd. Probeer het opnieuw.') : t('Toevoegen lukt niet: {fout}', { fout: uit.fout.message }),
        knop: { label: t('Opnieuw proberen'), doe: () => voegToeMetTerug(uit.open, uit.toevoegingen, uit.fout.mislukt) }, ms: FOUT_MS,
      });
      return false;
    }
    function meldToegevoegd({ toevoegingen, wacht }) {
      balk.toon({ tekst: wacht ? t('Toegevoegd, wacht op verbinding') : t('Toegevoegd'), knop: { label: t('Zet terug'), doe: (metFocus) => zetTerug(toevoegingen, metFocus) } });
    }
    // "Toevoegen aan dag" in een venster: lukt het, dan gaan de vensters dicht en staat de balk op de pagina. Lukt het
    // niet, dan zegt het venster zelf waarom. Elk venster heeft zijn eigen bewaarder: past de klant na een fout de
    // hoeveelheid aan, dan gaat de mislukte poging eerst weg, anders staan ze straks allebei in zijn dag (naMislukt).
    function maakBewaarder() {
      let mislukt = null;
      return async (data) => {
        const uit = await bewaarRijen([data], mislukt);
        mislukt = uit.fout?.mislukt || null;
        render();
        if (uit.fout) throw uit.fout;
        return uit;
      };
    }
    const voegToeEnSluit = (data, bewaar) => metVastBlad(async (blad) => {
      const uit = await bewaar(data);
      if (blad.nog()) sluitAlles();
      meldToegevoegd(uit);
    }, (fout) => t('Toevoegen lukt niet: {fout}', { fout: fout.message }));

    const terugHulp = {
      outbox, userId: sessie.user.id,
      verwijder: (id) => deleteRecord('nutrition_logs', id, { userId: sessie.user.id }),
      zoekRij: async ({ dag: opDag, aanvraag }) => (await listAllRecords('nutrition_logs', { userId: sessie.user.id, from: opDag, to: opDag })).find((rij) => aanvraag && rij.request_id === aanvraag) || null,
    };
    // Haalt precies de rijen weg die net bijkwamen, ook als ze nog op verbinding wachten.
    async function zetTerug(toevoegingen, metFocus) {
      const { weg, open } = await haalAllesWeg(toevoegingen, terugHulp);
      for (const een of weg) if (een.id) haalUitDag(een.id, een.dag);
      toonWachtend();
      render();
      if (!open.length) kort(t('Teruggezet.'));
      else balk.toon({
        tekst: await zonderVerbinding() ? t('Geen verbinding. Terugzetten kan zodra je weer verbinding hebt.') : t('Terugzetten lukt niet. Probeer het opnieuw.'),
        knop: { label: t('Opnieuw proberen'), doe: (focus) => zetTerug(open, focus) }, ms: FOUT_MS,
      });
      if (metFocus) focusNaBalk();
    }
    // De knop waarop de klant net drukte, is weg: de focus gaat naar het venster dat openstaat, of naar de plus van de
    // maaltijd waar hij mee bezig was.
    function focusNaBalk(maaltijd = actieMaaltijd) {
      const top = modalStack.at(-1);
      if (top) focusModal($(top));
      else document.querySelector(`[data-toevoegen="${maaltijd}"]`)?.focus({ preventScroll: true });
    }

    // --- wijzigen en verwijderen ----------------------------------------------
    // Wijzigingen aan bestaande rijen gaan een voor een naar de server. Twee producten uit dezelfde rij die kort na
    // elkaar weg moeten, schrijven anders elk hun eigen versie, en dan komt het eerste terug.
    let rijWerk = Promise.resolve();
    function naElkaar(werk) { const uit = rijWerk.then(werk); rijWerk = uit.catch(() => {}); return uit; }
    const veranderd = () => new Error(t('Dit is intussen gewijzigd. Sluit dit venster en probeer het opnieuw.'));
    // De rij waar een product in staat, en zijn plaats erin, zoals ze nu zijn. Een registratie die op verbinding wachtte
    // toen de pagina ze tekende, kan intussen verstuurd zijn: haar aanvraagnummer wijst dan de rij aan.
    function vindRij(it) {
      const wachtend = isWachtRij(it.rijId) ? wachtRijenVan(it.logDate).find((rij) => rij.id === it.rijId) : null;
      const rijen = it.logDate === dag ? dagRijen : leesCache(it.logDate) || [];
      const rij = wachtend || rijen.find((een) => isWachtRij(it.rijId) ? it.aanvraag && een.request_id === it.aanvraag : een.id === it.rijId);
      const plaats = (Array.isArray(rij?.data?.items) ? rij.data.items : []).findIndex((item) => JSON.stringify(item) === JSON.stringify(it.rauw));
      return plaats < 0 ? null : { rij, plaats, wachtend: Boolean(wachtend) };
    }
    // Een registratie die nog wacht, staat alleen op dit toestel: ze gaat uit de wachtrij, en wat ervan overblijft gaat er
    // als een nieuwe registratie weer in.
    async function vervangWachtende(rij, data) {
      const sleutel = wachtSleutelVan(rij.id).slice(outbox.key(sessie.user.id, '').length);
      const { id } = await haalWeg({ sleutel, aanvraag: rij.request_id, id: null, dag: rij.log_date }, terugHulp);
      if (id) haalUitDag(id, rij.log_date);
      if (data) await voegRijToe(data);
      toonWachtend();
    }
    async function bewaarRij(rij, data) {
      const saved = await saveRecord('nutrition_logs', {id:rij.id,user_id:sessie.user.id,log_date:rij.log_date,data});
      zetInDag({ ...rij, data: saved.data });
    }

    // Verwijderen: het product gaat meteen van het scherm, de server volgt. Rijen met één item (het normale geval)
    // worden echt gewist (BOUWSPEC K3/Q11); rijen met meer items worden bijgewerkt zonder dat ene item. Geeft terug wat
    // "Zet terug" opnieuw moet bewaren.
    async function haalItemWeg(it) {
      const gevonden = vindRij(it);
      if (!gevonden) return null;
      const { rij, plaats, wachtend } = gevonden, terug = opnieuwMetItem(rij, plaats), rest = rij.data.items.filter((_, i) => i !== plaats);
      const data = rest.length ? { ...rij.data, items: rest } : null;
      if (wachtend) await vervangWachtende(rij, data);
      else if (data) await bewaarRij(rij, data);
      else {
        // Staat ze er niet meer (gewist op een ander toestel), dan is ze weg zoals gevraagd.
        try { await terugHulp.verwijder(rij.id); } catch (fout) { if (fout?.code !== 'WRITE_UNCONFIRMED') throw fout; }
        haalUitDag(rij.id, rij.log_date);
      }
      return terug;
    }
    async function verwijder(it) {
      const sleutel = verborgenSleutel(it.rijId, it.rauw), toonWeer = () => { const over = (verborgen.get(sleutel) || 1) - 1; if (over) verborgen.set(sleutel, over); else verborgen.delete(sleutel); };
      verborgen.set(sleutel, (verborgen.get(sleutel) || 0) + 1);
      render();
      let terug;
      try { terug = await naElkaar(() => haalItemWeg(it)); }
      catch (fout) {
        toonWeer(); render();
        kort(await zonderVerbinding() ? t('Geen verbinding. Verwijderen kan zodra je weer verbinding hebt.') : t('Verwijderen lukt niet: {fout}', { fout: fout.message }), LANG_MS);
        return;
      }
      toonWeer(); render();
      const tekst = t('{naam} verwijderd', { naam: schermNaam(it) });
      if (terug) balk.toon({ tekst, knop: { label: t('Zet terug'), doe: (metFocus) => zetItemTerug(terug, metFocus) } });
      else kort(tekst);
    }
    async function zetItemTerug(data, metFocus, mislukt = null) {
      const { fout } = await bewaarRijen([data], mislukt);
      render();
      if (fout) balk.toon({ tekst: t('Terugzetten lukt niet. Probeer het opnieuw.'), knop: { label: t('Opnieuw proberen'), doe: (focus) => zetItemTerug(data, focus, fout.mislukt) }, ms: FOUT_MS });
      else kort(t('Teruggezet.'));
      if (metFocus) focusNaBalk(data.maaltijd);
    }

    // Een andere hoeveelheid: dezelfde rij, met dat ene product aangepast. Een foto en de naam van de maaltijd blijven.
    async function wijzigItem(it, nieuw) {
      const gevonden = vindRij(it), data = gevonden && rijMetItem(gevonden.rij.data, gevonden.plaats, it.rauw, nieuw);
      if (!data) throw veranderd();
      if (gevonden.wachtend) await vervangWachtende(gevonden.rij, data);
      else await bewaarRij(gevonden.rij, data);
    }

    function verwijderFotoMaaltijd(item) {
      const key=String(item.rijId);if(photoDeletions.has(key))return;
      const original=dagRijen.find(row=>String(row.id)===key);
      if(!original){meld(t('Deze maaltijd staat niet meer in je overzicht. Vernieuw de pagina.'), 'fout');return;}
      const names=(original.data?.items||[]).map(value=>value.name||t('Maaltijd')).join(', ');
      if(!photoDeleteConfirmation.request({assetId:original.data.asset_id,logId:original.id}))return;
      $('photo-delete-description').textContent=t('Je staat op het punt maaltijd “{namen}” en de bijbehorende foto te verwijderen.', {namen:names});
      $('photo-delete-confirm').disabled=false;
      openModal('modal-photo-delete');
      $('photo-delete-cancel').focus();
    }
    $('photo-delete-confirm').addEventListener('click',async()=>{
      const button=$('photo-delete-confirm');if(button.disabled)return;button.disabled=true;
      const confirmed=photoDeleteConfirmation.confirm();
      sluitModal('modal-photo-delete');
      await confirmed;
    });
    async function verwijderBevestigdeFotoMaaltijd({assetId,logId}) {
      const key=String(logId);if(photoDeletions.has(key))return;
      photoDeletions.add(key);
      document.querySelectorAll('[data-photo-delete-log]').forEach(button=>{if(button.dataset.photoDeleteLog===key)button.disabled=true;});
      try {
        await deleteMealWithPhoto(assetId,logId);
        // Exact tombstone confirmed. Remove that row only; remaining totals await a fresh read.
        haalUitDag(dagRijen.find(row=>String(row.id)===key)?.id ?? logId, dag);
        try {await laadDag();render();kort(t('Maaltijd en foto verwijderd.'));}
        catch {zetDagFout(t('Maaltijd en foto zijn verwijderd, maar deze dag kon niet vernieuwen. Probeer het zo meteen opnieuw.'));render();}
      } catch(error) {meld(t('Verwijderen niet bevestigd: {fout}. Probeer dezelfde maaltijd en foto opnieuw te verwijderen.', {fout:error.message}), 'fout');}
      finally {photoDeletions.delete(key);document.querySelectorAll('[data-photo-delete-log]').forEach(button=>{if(button.dataset.photoDeleteLog===key)button.disabled=false;});}
    }
    // Registraties die nog niet bij de server zijn (de verbinding viel weg tijdens het bewaren): de pagina zegt
    // hoeveel er wachten en verstuurt ze vanzelf opnieuw bij het openen en zodra de verbinding terug is.
    function toonWachtend() {
      toonWachtrij($('wachtrij'), opWachtrij().length, () => werkWachtrijBij());
    }
    let wachtrijBezig = null;
    function werkWachtrijBij({ stil = false } = {}) {
      wachtrijBezig ||= (async () => {
        try {
          const { klaar, open } = await verstuurWachtende(outbox, sessie.user.id, { tabel: 'nutrition_logs' });
          for (const entry of klaar) if (entry.saved?.id && entry.saved.data) zetInDag(entry.saved);
          if (klaar.some((entry) => entry.row?.log_date === dag)) {
            try { await laadDag(); } catch { /* wat verstuurd is, staat al in de dag */ }
            zetOndertitel(); render();
          }
          if (klaar.length && !stil) kort(open.length ? t('Nog niet alles is verstuurd.') : t('Verstuurd.'));
          else if (!klaar.length && open.length && !stil) kort(t('Versturen lukt niet. Probeer het zo meteen opnieuw.'), LANG_MS);
        } finally { wachtrijBezig = null; toonWachtend(); }
      })();
      return wachtrijBezig;
    }

    // --- render --------------------------------------------------------------
    function zetOndertitel() {
      // De datum staat al in de dagtitel (Vandaag/Gisteren/…); hier alleen nog status.
      const configured = Object.values(TARGETS).some(v => v !== null);
      const status = dagStaat === 'laden' || (!targetsLoaded && !targetsFout) ? t('Laden…')
        : configured || !targetsLoaded ? ''
        : kompasEnabled ? t('Nog geen voedingsdoelen. Stel ze hieronder zelf in.')
        : t('Nog geen voedingsdoelen van je coach');
      $('ondertitel').textContent = status;
      $('ondertitel').hidden = !status;
      zetDagKop();
    }

    // --- dag-wissel ----------------------------------------------------------
    function zetDagKop() {
      // Een datum staat voluit: "20 december" (22/12/2026, nr. 5).
      const titel = dag === vandaag ? t('Vandaag')
        : dag === dagPlus(vandaag, -1) ? t('Gisteren')
        : dag === morgen() ? t('Morgen')
        : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', timeZone:'Europe/Brussels' }).format(new Date(dag + 'T12:00:00'));
      $('dag-titel').textContent = titel;
      $('dag-verder').disabled = dag >= morgen();
      $('dag-vandaag').hidden = dag === vandaag;
    }

    // Een andere dag (13/11): de lijst schuift in beeld van de kant waar de klant naartoe gaat. Is er van die dag
    // nog niets bekend, dan blijft de vorige gedimd staan tot de server antwoordt; zo flitst er geen lege dag
    // voorbij. Duurt dat antwoord te lang, dan komt de lege dag er toch, zoals vroeger. De totalen blijven staan
    // en lopen door naar hun nieuwe stand.
    const DAG_WACHT_MS = 1200;
    let dagBeurt = 0;
    async function gaNaarDag(doel) {
      if (doel > morgen() || doel === dag) return;
      const kant = doel > dag ? 1 : -1, beurt = ++dagBeurt;
      const lijst = $('maaltijden'), top = $('totalen');
      dag = doel;
      balk.weg();
      openKaarten.clear();
      if (targetsFout) meldGeenDoelen(); else meld('');
      const cache = leesCache();
      dagRijen = cache || [];
      dagStaat = cache ? 'bekend' : 'laden';
      zetOndertitel();
      let getoond = false;
      const toon = () => {
        getoond = true;
        vloeiWacht(lijst, false); vloeiWacht(top, false);
        render();
        vloeiWissel(lijst, kant);
      };
      let klok = 0;
      if (cache) toon();
      else {
        vloeiWacht(lijst, true); vloeiWacht(top, true);
        klok = setTimeout(() => { if (beurt === dagBeurt && !getoond) toon(); }, DAG_WACHT_MS);
      }
      let gelukt = true;
      try { await laadDag(); } catch { gelukt = false; }
      clearTimeout(klok);
      if (beurt !== dagBeurt) return; // de klant ging intussen nog een dag verder
      if (!gelukt && !cache) zetDagFout(DAG_FOUT);
      zetOndertitel();
      if (!getoond) toon();
      else render();
      if (!gelukt) zegWaaromGeenDag(Boolean(cache));
    }
    $('dag-terug').addEventListener('click', () => gaNaarDag(dagPlus(dag, -1)));
    $('dag-verder').addEventListener('click', () => gaNaarDag(dagPlus(dag, 1)));
    $('dag-vandaag').addEventListener('click', () => gaNaarDag(vandaag));
    // De app bleef openstaan en het werd een andere dag (27/12/2026). Wie op vandaag stond, staat op de nieuwe vandaag; lag er
    // nog een blad open waar niets in gekozen of ingevuld is, dan gaat dat dicht (een zoekterm telt niet). Is de klant nog
    // ergens mee bezig (een portie, een maaltijd in opbouw, een foto), dan maakt hij dat af bij de dag waarop hij begon, en
    // zegt de kop welke dag dat is.
    const nogNietsIn = {
      'modal-zoek': () => !opbouw && !keuze,
      'modal-maaltijden': () => !$('maaltijden-kiezer'),
      'modal-streepjescode': () => !streepjesBezig,
      'modal-eigen': () => eigenVelden.every((veld) => !$(`eigen-${veld}`).value.trim()),
      'modal-doelen': () => !$('modal-doelen').hasAttribute('data-vraagt'),
      'meal-text-dialog': () => $('meal-text-input')?.value.trim() === '',
    };
    volgDag(vandaag, (nu) => {
      const open = [...modalStack, ...[...document.querySelectorAll('dialog[open]')].map((blad) => blad.id)];
      const mee = dag === vandaag && open.every((id) => nogNietsIn[id]?.());
      vandaag = nu;
      if (mee) { beschrijfBlad?.close(); sluitAlles(); gaNaarDag(nu); } else zetDagKop();
    });

    const BALK_LABEL = { eiwit: t('Eiwit'), kh: t('Koolhydraten'), vet: t('Vet'), vezels: t('Vezels') };
    const KCAL_OMTREK = Math.round(2 * Math.PI * 57 * 100) / 100;
    // Een zin uit het woordenboek met een getal erin dat zijn eigen element krijgt: de plaats van het getal volgt zo de taal.
    const zinMet = (zin, waarden) => Object.entries(waarden).reduce((uit, [naam, html]) => uit.replace(`{${naam}}`, () => html), escapeHtml(zin));
    function renderTotalen(items) {
      // De getallen in de ring volgen de taal: 1.850 in het Nederlands, 1,850 in het Engels.
      const stand = dagStaat === 'bekend' ? dagStand(totalen(items), TARGETS) : null;
      const dial = $('kcal-dial'), vul = $('kcal-vul'), regel = $('kcal-regel');
      // Kwam de dag niet binnen, dan staat hier de fout met een knop, en geen getal.
      $('totalen').hidden = dagStaat === 'onbekend';
      $('dag-fout').hidden = dagStaat !== 'onbekend';
      regel.hidden = !stand || stand.kcal.doel === null;
      if (!stand) {
        $('kcal-groot').textContent = ''; $('kcal-label').textContent = '';
        dial.dataset.tone = 'neutral'; dial.dataset.leeg = '';
        dial.setAttribute('aria-label', t('Kcal: nog niet bekend'));
        vul.style.strokeDashoffset = KCAL_OMTREK;
      } else {
        const { gegeten, doel, rest, deel, toon } = stand.kcal;
        dial.dataset.tone = toon === 'neutraal' ? 'neutral' : toon;
        if (doel !== null && deel > 0) delete dial.dataset.leeg; else dial.dataset.leeg = '';
        const at = `<b id="kcal-gegeten">${toonGetal(gegeten)}</b>`;
        if (doel === null) {
          $('kcal-groot').textContent = toonGetal(gegeten);
          $('kcal-label').textContent = t('kcal gegeten');
          dial.setAttribute('aria-label', t('Kcal: {gegeten} gegeten, geen doel ingesteld', { gegeten }));
          vul.style.strokeDashoffset = KCAL_OMTREK;
        } else {
          const naar = `<b id="kcal-doel">${toonGetal(doel)}</b>`;
          $('kcal-groot').textContent = toonGetal(Math.abs(rest));
          $('kcal-label').textContent = rest >= 0 ? t('kcal over') : t('kcal te veel');
          regel.innerHTML = rest >= 0
            ? `<p>${zinMet(t('Gegeten {gegeten} van {doel}'), { gegeten: at, doel: naar })}</p>`
            : `<p class="dof">${zinMet(t('Doel {doel}'), { doel: naar })}</p><p class="dof">${zinMet(t('Gegeten {gegeten}'), { gegeten: at })}</p>`;
          dial.setAttribute('aria-label', rest >= 0
            ? t('Kcal: {gegeten} van {doel} gegeten, {rest} over', { gegeten, doel, rest: Math.abs(rest) })
            : t('Kcal: {gegeten} van {doel} gegeten, {rest} te veel', { gegeten, doel, rest: Math.abs(rest) }));
          vul.style.strokeDashoffset = KCAL_OMTREK * (1 - deel);
        }
      }
      for (const k of ['eiwit', 'kh', 'vet', 'vezels']) {
        const balkEl = $(`balk-${k}`), tekst = $(`bt-${k}`), vulEl = $(`bv-${k}`);
        if (!stand) { tekst.textContent = ''; vulEl.style.width = '0%'; balkEl.dataset.tone = 'neutral'; balkEl.setAttribute('aria-label', BALK_LABEL[k]); continue; }
        const { gegeten: w, doel, procent, toon } = stand[k];
        tekst.textContent = doel === null ? t('{gegeten} g', { gegeten: toonGetal(rond(w)) }) : t('{gegeten} van {doel} g', { gegeten: toonGetal(rond(w)), doel: toonGetal(doel) });
        vulEl.style.width = `${procent}%`;
        // Vezels boven het doel is goed (groen); de andere macro's kleuren pas als ze erover gaan.
        balkEl.dataset.tone = toon === 'neutraal' ? 'neutral' : toon;
        // Op het scherm hele grammen (daar telt de plaats); een schermlezer hoort het juiste getal, zoals in de iPhone-app.
        balkEl.setAttribute('aria-label', doel === null
          ? t('{naam}: {gram} gram, geen doel ingesteld', { naam: BALK_LABEL[k], gram: decimaal(w) })
          : t('{naam}: {gram} gram van {doel} gram', { naam: BALK_LABEL[k], gram: decimaal(w), doel }));
      }
    }

    let netToegevoegd = null;
    // De maaltijden die de klant openklapte: bij elk tekenen staan ze er weer zo.
    const openKaarten = new Set();
    function renderMaaltijden(items) {
      const root = $('maaltijden'), bekend = dagStaat === 'bekend';
      const oplichten = netToegevoegd; netToegevoegd = null;
      let nieuweKaart = null;
      // Stond de focus van een toetsenbord of schermlezer in de lijst, dan komt ze na het tekenen op dezelfde plaats terug.
      const had = root.contains(document.activeElement) ? document.activeElement : null, hadTerug = had?.dataset.terug, hadMaaltijd = had?.closest('section')?.querySelector('[data-toevoegen]')?.dataset.toevoegen;
      root.innerHTML = '';
      for (const m of MAALTIJDEN) {
        const mItems = items.filter((it) => it.maaltijd === m);
        const sectie = document.createElement('section');
        sectie.className = `kaart maaltijd-kaart${mItems.length ? '' : ' maaltijd-kaart--leeg'}`;
        // Kwam de dag niet binnen, dan is een som van wat er wel staat geen dagtotaal: dan staat er geen getal.
        const kcal = bekend && mItems.length ? `<span class="maaltijd-sub">${kcalTekst(totalen(mItems).kcal)}</span>` : '';
        const wat = mItems.length ? escapeHtml(opsomming(mItems.map((it) => ({ naam: gelogdeNaam(it) || '?', bron: it.source })))) : bekend ? t('Nog niets') : '&nbsp;';
        const regels = `<span class="maaltijd-regel"><span class="maaltijd-naam">${MAALTIJD_LABEL[m]}</span>${kcal}</span><span class="maaltijd-items">${wat}</span>`;
        const plus = `<button type="button" class="maaltijd-plus" data-toevoegen="${m}" aria-label="${t('Toevoegen aan {maaltijd}', { maaltijd: MAALTIJD_LABEL[m].toLowerCase() })}">+</button>`;
        sectie.innerHTML = mItems.length
          ? `<details${openKaarten.has(m) ? ' open' : ''}><summary class="maaltijd-kop">${regels}</summary><div class="maaltijd-lijst" data-items></div></details>${plus}`
          : `<div class="maaltijd-kop">${regels}</div>${plus}`;
        if (m === oplichten) nieuweKaart = sectie;
        const lijst = sectie.querySelector('[data-items]');
        if (!lijst) { root.appendChild(sectie); continue; }
        sectie.querySelector('details').addEventListener('toggle', (e) => { if (e.target.open) openKaarten.add(m); else openKaarten.delete(m); });
        mItems.forEach((it, i) => {
          lijst.appendChild(itemRij(it));
          // Eén link per maaltijd met een foto, onder haar laatste product.
          if (it.photoAssetId && mItems[i + 1]?.rijId !== it.rijId) lijst.appendChild(fotoLink(mItems.filter((een) => een.rijId === it.rijId)));
        });
        root.appendChild(sectie);
      }
      // De maaltijd die er net iets bij kreeg, licht even op (de kaart moet daarvoor op de pagina staan).
      if (nieuweKaart) markeerNieuw(nieuweKaart);
      root.querySelectorAll('[data-toevoegen]').forEach((b) => b.addEventListener('click', () => openEten(b.dataset.toevoegen)));
      if (had) ((hadTerug && root.querySelector(`[data-terug="${CSS.escape(hadTerug)}"]`)) || root.querySelector(`[data-toevoegen="${hadMaaltijd}"]`))?.focus({ preventScroll: true });
    }
    // Eén gelogd product: een tik opent het blad om het te wijzigen, het kruisje haalt het meteen weg (nr. 2).
    function itemRij(it) {
      const rij = document.createElement('div'), naam = schermNaam(it);
      const onder = [hoeveelVan(it), kcalTekst(it.kcal), t('{eiwit} g eiwit', { eiwit: decimaal(Number(it.eiwit) || 0) }), BRON[String(it.source || '').toLowerCase()], it.wacht && t('wacht op verbinding')].filter(Boolean).join(', ');
      rij.className = it.wacht ? 'item-rij item-rij--wacht' : 'item-rij';
      rij.innerHTML = `<button type="button" class="item-info" data-terug="item-${escapeHtml(`${it.rijId}-${it.itemIndex}`)}" aria-label="${escapeHtml(t('{naam}, {onder}. Wijzigen', { naam, onder }))}"><span class="item-naam">${escapeHtml(naam)}</span><span class="item-meta">${escapeHtml(onder)}</span></button><button type="button" class="item-del" data-del data-terug="weg-${escapeHtml(`${it.rijId}-${it.itemIndex}`)}" ${it.photoAssetId ? `data-photo-delete-log="${escapeHtml(String(it.rijId))}" ${photoDeletions.has(String(it.rijId)) ? 'disabled' : ''}` : ''} aria-label="${escapeHtml(it.photoAssetId ? t('Verwijder {naam} en foto', { naam }) : t('Verwijder {naam}', { naam }))}">&times;</button>`;
      rij.querySelector('.item-info').addEventListener('click', () => openWijzig(it));
      // Een maaltijd met een foto gaat als geheel weg, na een vraag.
      rij.querySelector('[data-del]').addEventListener('click', () => it.photoAssetId ? verwijderFotoMaaltijd(it) : verwijder(it));
      return rij;
    }
    // De foto van een hele maaltijd: de link opent bij haar eerste product, en een schermlezer hoort welke maaltijd het is.
    function fotoLink(samen) {
      const [eerste] = samen, link = document.createElement('a');
      link.className = 'item-foto';
      link.href = `/app/foto.html?log=${encodeURIComponent(eerste.rijId)}&date=${encodeURIComponent(eerste.logDate)}&item=${eerste.itemIndex}`;
      link.textContent = t('Foto bekijken');
      link.setAttribute('aria-label', t('Foto bekijken: {naam}', { naam: opsomming(samen.map((it) => ({ naam: gelogdeNaam(it) || '?', bron: it.source }))) }));
      return link;
    }

    function render() {
      const items = alleItems();
      renderTotalen(items);
      renderMaaltijden(items);
    }
    // De maten kwamen binnen, of de klant leest liever in gram: alles waar een portie staat, komt er opnieuw.
    function hertekenPorties() {
      if (openKaarten.size) render();
      if (!modalStack.includes('modal-zoek')) return;
      const q = $('zoek-invoer').value.trim();
      if (q.length >= 2 && db) toonResultaten(q);
      if (snelStand) tekenVaak(snelStand);
      tekenOpbouw();
    }

    // Accessible stacked dialogs: only the top dialog remains interactive.
    const modalStack = [];
    const modalTriggers = new Map();
    const previousInert = new Map();
    let previousOverflow = '';
    const modalLabels = {'modal-zoek': 'Voeding toevoegen', 'modal-maaltijden': 'Mijn maaltijden', 'modal-eigen': 'Eigen maaltijd toevoegen', 'modal-streepjescode': 'Streepjescode', 'modal-portie': 'Hoeveelheid kiezen', 'modal-wijzig': 'Hoeveelheid wijzigen', 'modal-photo-delete':'Maaltijd en foto verwijderen', 'modal-doelen':'Voedingsdoelen aanpassen'};
    // De namen van de vensters hierboven staan in het Nederlands; ze gaan door t() waar ze op het venster komen.
    // Wat je achter de plus kiest, ligt als een stap op het blad met de vier keuzes, en dat blad blijft eronder open. Op
    // de knop bovenaan een stap ("‹ Lunch") staat de naam van het blad waar ze op ligt (23/12/2026).
    const stapNaam = {'modal-zoek': () => keuze || opbouw ? zoekNaam() : MAALTIJD_LABEL[actieMaaltijd], 'modal-maaltijden': () => t('Mijn maaltijden'), 'modal-streepjescode': () => t('Streepjescode'), 'modal-eigen': () => t('Eigen maaltijd')};
    function zetStapKnop(id) {
      const onder = modalStack[modalStack.indexOf(id) - 1] || '';
      // Zoekt de klant een ingrediënt voor de lijst die hij nakijkt, dan gaat het zoekblad terug naar die lijst.
      const naam = id === 'modal-zoek' && keuze ? keuze.van : stapNaam[onder]?.() || '';
      zetTerugKnop(document.querySelector(`#${id} .blad-terug`), naam, onder);
    }
    const focusable = modal => [...modal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(el => el.getClientRects().length && !el.closest('.modal > [inert]'));
    function syncModals() {
      const top = modalStack.at(-1);
      document.querySelectorAll('.modal-achter').forEach(modal => {
        const active = modal.id === top;
        modal.setAttribute('aria-hidden',String(!active));
        modal.querySelector('.modal').setAttribute('aria-modal',String(active));
      });
      for(const child of document.body.children) {
        // De bladen voor een beschrijving en een foto zijn een <dialog>: ze liggen bovenop een blad van de pagina, en de
        // browser houdt dan zelf de rest buiten bereik.
        if(child.tagName==='DIALOG')continue;
        if(top) {if(!previousInert.has(child))previousInert.set(child,child.inert);child.inert=child.id !== top;}
        else if(previousInert.has(child))child.inert=previousInert.get(child);
      }
      if(!top){previousInert.clear();document.body.style.overflow=previousOverflow;}
      // "Toegevoegd · Zet terug" gaat mee naar het venster dat nu bovenop ligt, of naar de pagina.
      balk.verplaats();
    }
    function focusModal(modal) {
      const first=focusable(modal)[0] || modal.querySelector('.modal');
      focusInBlad(first);
    }
    function openModal(id) {
      const modal=document.getElementById(id);
      if(!modalStack.includes(id)) {
        if(!modalStack.length){previousOverflow=document.body.style.overflow;bladBeurt+=1;}
        if(vast.delete(id))zetVast(id,false);
        const trigger=document.activeElement;
        modalTriggers.set(id,{element:trigger,terug:trigger?.dataset?.terug,maaltijd:trigger?.dataset?.toevoegen});
        modalStack.push(id);
        modal.classList.remove('omlaag','na-blad');modal.classList.toggle('stap',modalStack.length>1);
      }
      zetStapKnop(id);
      const dialog=modal.querySelector('.modal');
      dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label',t(modalLabels[id]));dialog.tabIndex=-1;
      document.activeElement?.blur();
      modal.classList.add('actief');
      dialog.scrollTop=0;
      document.body.style.overflow='hidden';
      syncModals();focusModal(modal);
    }
    function sluitModal(id) {
      const index=modalStack.indexOf(id);if(index===-1)return;
      document.activeElement?.blur();
      const closing=modalStack.splice(index);
      if(closing.includes('modal-photo-delete'))photoDeleteConfirmation.cancel();
      // Eén stap terug schuift naar rechts weg. Sluit het hele blad, dan zakken de stappen mee omlaag (nutrition.css).
      closing.forEach(key=>{const laag=document.getElementById(key);laag.classList.toggle('omlaag',!modalStack.length);laag.classList.remove('actief');});
      const trigger=modalTriggers.get(id);closing.forEach(key=>modalTriggers.delete(key));
      syncModals();
      queueMicrotask(()=>{
        const top=modalStack.at(-1);
        let target=trigger?.element;
        // De dag is intussen misschien opnieuw getekend: dan staat dezelfde knop er als een nieuw element.
        if(!target?.isConnected && trigger?.terug)target=document.querySelector(`[data-terug="${CSS.escape(trigger.terug)}"]`);
        if(!target?.isConnected && (trigger?.maaltijd || trigger?.terug))target=document.querySelector(`[data-toevoegen="${trigger.maaltijd || actieMaaltijd}"]`);
        if(target?.isConnected && !target.closest('[inert]') && (!top || document.getElementById(top).contains(target)))target.focus({preventScroll:true});
        else if(top)focusModal(document.getElementById(top));
        else {const main=document.querySelector('main');main.tabIndex=-1;main.focus({preventScroll:true});}
      });
      // Een ingrediënt kiezen (kiesIngredient): is het zoekvenster na dit sluiten weg, dan koos de klant niets.
      if(keuze)queueMicrotask(()=>{if(keuze&&!modalStack.includes('modal-zoek'))rondKeuzeAf(null);});
    }
    const sluitAlles = () => { if (modalStack.length) sluitModal(modalStack[0]); };
    // Zolang iets bewaard wordt, staat zijn venster vast: teruggaan of iets wijzigen kan dan even niet, het kruisje wel.
    // Elke keer dat het blad opengaat, is een nieuwe beurt: sloot de klant het en opende hij het voor iets anders, dan
    // raakt wat er nog liep dat nieuwe blad niet, en leest hij een fout op de pagina.
    let bladBeurt = 0;
    const vast = new Map();
    function zetVast(id, aan) {
      for (const deel of document.querySelector(`#${id} .modal`).children) {
        if (deel.matches('.blad-terug')) deel.disabled = aan;
        else if (!deel.matches('.modal-sluit')) deel.inert = aan;
      }
    }
    function houdVast() {
      const id = modalStack.at(-1), beurt = bladBeurt, teken = {}, had = document.activeElement;
      vast.set(id, teken); zetVast(id, true);
      return {
        nog: () => beurt === bladBeurt && modalStack.includes(id),
        los() {
          if (vast.get(id) !== teken) return;
          vast.delete(id); zetVast(id, false);
          // Wie met het toetsenbord werkt, staat na een fout weer op zijn knop.
          setTimeout(() => { if (modalStack.at(-1) === id && document.activeElement === document.body) had?.focus?.({ preventScroll: true }); }, 0);
        },
      };
    }
    async function metVastBlad(werk, zin = (fout) => fout.message) {
      const blad = houdVast();
      try { return await werk(blad); }
      catch (fout) { if (!blad.nog()) kort(zin(fout), FOUT_MS); throw fout; }
      finally { blad.los(); }
    }
    // Staat er in dit venster iets wat nog niet bewaard is (data-vraagt), dan komt eerst de vraag. Bij "Niet bewaren" gaat
    // de klant alsnog.
    function eerstVragen(ga) {
      const laag = document.getElementById(modalStack.at(-1));
      if (!laag?.hasAttribute('data-vraagt')) return false;
      vraagStoppen('blad').then((stopt) => { if (stopt) { laag.removeAttribute('data-vraagt'); ga(); } });
      return true;
    }
    // Eén stap terug: de knop bovenaan, Escape, een tik naast het blad en een veeg naar rechts. Wie een ingrediënt zocht,
    // komt terug bij zijn lijst; wie in Mijn maaltijden een portie koos, bij zijn maaltijden.
    function stapTerug() {
      const id = modalStack.at(-1);
      if (!id || vast.has(id) || eerstVragen(stapTerug)) return;
      if (id === 'modal-zoek' && keuze) rondKeuzeAf(null);
      else if (id !== 'modal-maaltijden' || !mijnMaaltijden?.stapTerug()) sluitModal(id);
    }
    // Het kruisje: het hele blad weg, met alle stappen. Ook hier: wie een ingrediënt zocht, komt terug bij zijn lijst.
    const kruis = () => { if (keuze) rondKeuzeAf(null); else if (!eerstVragen(kruis)) sluitAlles(); };
    let mijnMaaltijden = null, beschrijfBlad = null;
    // Zoeken en Mijn maaltijden blijven boven het toetsenbord staan (zoek-blad.js).
    volgZoekBladen([document.getElementById('modal-zoek'),document.getElementById('modal-maaltijden')]);
    document.querySelectorAll('.modal-achter').forEach(modal=>{
      modal.querySelector('.modal').setAttribute('role','dialog');
      modal.querySelector('.modal').setAttribute('aria-label',t(modalLabels[modal.id]));
      bijTikNaast(modal,stapTerug);
      modal.addEventListener('click',event=>{
        if(event.target.closest('.blad-terug'))stapTerug();
        else if(event.target.closest('[data-sluit]'))kruis();
      });
    });
    document.addEventListener('keydown',event=>{
      // Ligt er een <dialog> bovenop (een beschrijving, een foto), dan zorgt die voor zichzelf.
      const id=modalStack.at(-1);if(!id||document.querySelector('dialog[open]'))return;
      if(event.key==='Escape'){event.preventDefault();stapTerug(); return;}
      if(event.key!=='Tab')return;
      const modal=document.getElementById(id);const items=focusable(modal);
      if(!items.length){event.preventDefault();focusModal(modal);return;}
      const first=items[0],last=items.at(-1);
      if(event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))){event.preventDefault();last.focus();}
      else if(!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))){event.preventDefault();first.focus();}
    });

    // --- zoek-DB: /data/voedingsmiddelen.json + eigen items van de coach + recepten uit het MDK-kookboek ----
    let db = null;
    let dbBelofte = null;
    let receptenGeladen = false;
    function laadDb() {
      if (!dbBelofte) {
        // De eigen items van de coach en de recepten uit het kookboek zijn een aanvulling: lukt die
        // lezing niet, dan zoekt de klant gewoon in de vaste lijst.
        dbBelofte = Promise.all([
          fetch('/data/voedingsmiddelen.json')
            .then((r) => { if (!r.ok) throw new Error(t('de lijst met voeding laadt niet')); return r.json(); }),
          listCustomFoods().catch(() => []),
          loadCookbookRecipes().then(leesRecepten).catch(() => null),
          // Engels: de Engelse namen en zoekwoorden van de vaste lijst (niets in het Nederlands, of als het niet lukt).
          laadEngelseLijst(),
        ])
          .then(([j, eigen, recepten]) => {
            receptenGeladen = recepten !== null;
            // Een recept staat als gewoon zoekresultaat tussen de voedingsmiddelen (wens Max, 11/11).
            // Engels: elk item van de vaste lijst krijgt zijn Engelse naam en zoekwoorden erbij (metEngels doet niets in het Nederlands).
            j.items = metEngels(j.items);
            db = bereidVoor([...voegCatalogusSamen(j.items, eigen), ...receptZoekItems(recepten || [])]);
            // Bij wat gelogd is, zegt de lijst of het een drank is ("250 ml").
            lijstOpNaam = new Map(db.filter(inMl).map((item) => [item.name, item]));
            if (openKaarten.size) render();
            return db;
          })
          .catch((err) => { dbBelofte = null; throw err; });
      }
      return dbBelofte;
    }
    // Score en volgorde staan in food-search.js, met unittests.
    function zoekInDb(q) {
      return zoekVoeding(db, q, 30);
    }

    // --- maaltijd in opbouw ---------------------------------------------------
    // Whiteboard 31/10: "Maak een maaltijd" in de portie-sheet. De items verzamelen
    // zich in dit mandje; de banner in de zoekmodal rondt af als één dagregistratie
    // (zelfde rijvorm als de tekstflow: items + name + remember voor Mijn maaltijden).
    let opbouw = null;
    // Een maaltijd die niet bewaard raakte nadat de klant het blad al sloot en iets anders begon: ze komt terug zodra hij
    // het blad opnieuw opent.
    let opbouwTerug = null;
    // Terug naar het zoekblad: ligt er nog een stap op, dan gaat die eerst weg.
    function heropenZoek() {
      const erop = modalStack[modalStack.indexOf('modal-zoek') + 1];
      if (modalStack.includes('modal-zoek') && erop) sluitModal(erop);
      leegZoek();
      zetSoort();
      tekenOpbouw();
      openModal('modal-zoek');
      $('modal-zoek').querySelector('.modal').setAttribute('aria-label', zoekNaam());
      setTimeout(() => $('zoek-invoer').focus(), 60);
    }
    // In het mandje, met "Zet terug" zoals bij een tik die iets aan de dag toevoegt.
    function inMandje(item) {
      const dit = opbouw;
      dit.items.push(item);
      tekenOpbouw();
      balk.toon({ tekst: t('Toegevoegd'), knop: { label: t('Zet terug'), doe: (metFocus) => {
        dit.items = dit.items.filter((een) => een !== item);
        tekenOpbouw(); kort(t('Teruggezet.'));
        if (metFocus) focusNaBalk();
      } } });
      return true;
    }
    function tekenOpbouw() {
      const el = $('opbouw-banner');
      // Tijdens het samenstellen is dit het maaltijd-tabblad: de eigen-maaltijdknop hoort er dan niet.
      // Kiest de klant een ingrediënt voor een maaltijd die hij nakijkt (keuze), dan geldt hetzelfde, en een
      // maaltijd in opbouw wacht onzichtbaar tot hij daarmee klaar is.
      $('knop-eigen-maaltijd').hidden = Boolean(opbouw) || Boolean(keuze);
      if (!opbouw || keuze) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      el.innerHTML = `
        <p class="opbouw-kop">${meervoud(opbouw.items.length, 'Maaltijd in opbouw: {n} product', 'Maaltijd in opbouw: {n} producten')}, ${kcalTekst(somVan(opbouw.items).kcal)}</p>
        <div class="opbouw-items">${opbouw.items.map((it) => `<div class="opbouw-item"><span>${escapeHtml(schermNaam(it))}</span><span class="opbouw-item-meta">${escapeHtml(onderVan(it))}</span></div>`).join('')}</div>
        <label for="opbouw-naam">${t('Naam van je maaltijd')}</label>
        <input type="text" id="opbouw-naam" maxlength="200" placeholder="${t('Bv. ontbijtbowl')}" autocomplete="off">
        <label class="remember-meal"><input id="opbouw-bewaren" type="checkbox" ${opbouw.bewaren !== false ? 'checked' : ''}> ${t('Bewaar ook in Mijn maaltijden')}</label>
        <p class="melding melding--fout" id="opbouw-melding" role="alert"></p>
        <button class="knop" type="button" id="opbouw-opslaan" ${opbouw.items.length ? '' : 'disabled'}>${t('Maaltijd toevoegen aan dag')}</button>
        <button class="tekst-knop" type="button" id="opbouw-stop">${t('Maaltijd annuleren')}</button>`;
      const naam = $('opbouw-naam');
      naam.value = opbouw.naam || '';
      naam.addEventListener('input', () => { opbouw.naam = naam.value; });
      $('opbouw-bewaren').addEventListener('change', (e) => { opbouw.bewaren = e.target.checked; });
      $('opbouw-stop').addEventListener('click', () => { opbouw = null; balk.weg(); openEten(actieMaaltijd); });
      $('opbouw-opslaan').addEventListener('click', bewaarOpbouw);
    }
    async function bewaarOpbouw() {
      const dit = opbouw;
      if (!dit?.items.length || dit.bezig) return;
      const knop = $('opbouw-opslaan');
      knop.disabled = true;
      knop.textContent = t('Bezig…');
      dit.bezig = true;
      dit.bewaar ||= maakBewaarder();
      const naam = (dit.naam || '').trim() || dit.items.map((it) => it.name).join(', ').slice(0, 200);
      try {
        await voegToeEnSluit(rijVan(dit.items, dit.maaltijd, { remember: dit.bewaren !== false, name: naam }), dit.bewaar);
        if (opbouw === dit) { opbouw = null; tekenOpbouw(); }
      } catch (err) {
        dit.bezig = false;
        if (opbouw !== dit) opbouwTerug = dit;
        if (!knop.isConnected) return;
        knop.disabled = false;
        knop.textContent = t('Maaltijd toevoegen aan dag');
        $('opbouw-melding').textContent = t('Toevoegen lukt niet: {fout}', { fout: err.message });
      } finally { toonWachtend(); }
    }

    // --- een ingrediënt kiezen voor een maaltijd die de klant nakijkt (30/11/2026) ---------------------------
    // Na een foto of een beschrijving kijkt de klant de herkende ingrediënten na. Met "Ingrediënt toevoegen" opent
    // dat blad dit zoekvenster: wat de klant hier kiest (een voedingsmiddel, een merkproduct of een recept, met zijn
    // portie), gaat terug naar die lijst in plaats van naar de dag. `keuze` is de lopende vraag van het blad: wie
    // het antwoord krijgt (klaar), hoe het blad heet ("‹ Klopt dit?"), hoeveel bladen er daarna open blijven (diepte) en
    // wat er in het zoekveld stond. Gewoonlijk ligt het blad met de vier keuzes er nog onder: dat wordt zolang het
    // zoekvenster. Sluit de klant het zonder te kiezen, dan krijgt het blad null en staat de lijst er weer zoals ze was.
    let keuze = null;
    function kiesIngredient(van = '') {
      if (keuze) return Promise.resolve(null);
      return new Promise((klaar) => {
        const lag = modalStack.includes('modal-zoek');
        keuze = { klaar, van, diepte: lag ? modalStack.indexOf('modal-zoek') + 1 : modalStack.length, term: $('zoek-invoer').value };
        heropenZoek();
        // Lag het blad er al, dan schuift enkel zijn inhoud binnen. Anders neemt het de plaats in van het blad dat net
        // sloot: zijn achtergrond staat er meteen (vloei.css).
        if (lag) schuifInhoud(1);
        else $('modal-zoek').classList.add('na-blad');
        if (db && !receptenGeladen) dbBelofte = null;
        laadDb().catch(() => {});
      });
    }
    // Rondt de keuze af: wat er van het zoeken nog openstaat gaat dicht, en het blad krijgt het ingrediënt (of null).
    function rondKeuzeAf(item) {
      const lopend = keuze;
      if (!lopend) return;
      keuze = null;
      if (modalStack.length > lopend.diepte) sluitModal(modalStack[lopend.diepte]);
      // Het zoekvenster is weer het blad met de vier keuzes, zoals de klant het verliet.
      if (modalStack.includes('modal-zoek')) {
        leegZoek(); $('zoek-invoer').value = lopend.term;
        zetSoort(); tekenOpbouw(); zetStapKnop('modal-zoek');
        $('modal-zoek').querySelector('.modal').setAttribute('aria-label', zoekNaam());
      }
      lopend.klaar(item);
    }
    const schuifInhoud = (richting) => { for (const deel of $('modal-zoek').querySelector('.modal').children) if (!deel.matches('.modal-sluit')) vloeiWissel(deel, richting); };

    // --- zoekflow ------------------------------------------------------------
    // Eén blad achter de plus van een maaltijd (22/12/2026, nr. 10): zoeken, vier andere wegen, en wat de klant gisteren
    // en vaak at. Het blad dient ook om een maaltijd samen te stellen (opbouw) en om een ingrediënt te kiezen (keuze).
    let zoekDebounce = null;
    const zoekNaam = () => keuze ? t('Ingrediënt toevoegen') : opbouw ? t('Maaltijd samenstellen') : t('Toevoegen aan {maaltijd}', { maaltijd: MAALTIJD_LABEL[actieMaaltijd].toLowerCase() });
    function zetSoort() {
      $('modal-zoek').dataset.soort = keuze ? 'keuze' : opbouw ? 'opbouw' : 'dag';
      $('zoek-titel').textContent = keuze || opbouw ? zoekNaam() : MAALTIJD_LABEL[actieMaaltijd];
      $('zoek-titel').classList.toggle('blad-titel--lang', Boolean(keuze || opbouw));
    }
    function leegZoek() {
      clearTimeout(zoekDebounce);
      $('zoek-invoer').value = '';
      $('zoek-resultaten').innerHTML = '';
      $('modal-zoek').classList.remove('zoekt');
      $('zoek-lijst').scrollTop = 0;
    }
    function openEten(maaltijd) {
      actieMaaltijd = pendingMaaltijd = maaltijd || raadMaaltijd();
      // Stelde de klant een maaltijd samen en sloot hij het blad, dan gaat hij hier verder, bij deze maaltijd. Wordt ze
      // nog bewaard, dan begint hij iets nieuws.
      if (opbouw?.bezig) opbouw = null;
      if (!opbouw && opbouwTerug) { opbouw = opbouwTerug; opbouwTerug = null; }
      if (opbouw) opbouw.maaltijd = actieMaaltijd;
      if (opbouw) { heropenZoek(); }
      else {
        leegZoek();
        zetSoort();
        tekenOpbouw();
        openModal('modal-zoek');
        $('modal-zoek').querySelector('.modal').setAttribute('aria-label', zoekNaam());
        toonVaak();
      }
      // Laadden de recepten eerder niet, dan nu opnieuw; intussen zoekt de klant in wat er al is.
      if (db && !receptenGeladen) dbBelofte = null;
      laadDb().catch(() => {}); // alvast warm; fouten tonen we pas bij een echte zoekopdracht
    }

    // --- "Zelfde als gisteren" en "Vaak bij je lunch" --------------------------
    const vaakBron = maakVaakBron({
      haal: (opDag, maaltijd) => getEtenVaak(opDag, maaltijd),
      vanToestel: (opDag, maaltijd) => { const dagen = dagenOpToestel(); return { gisteren: gisterenVanToestel(dagen, dagPlus(opDag, -1), maaltijd), vaak: vaakVanToestel(dagen, maaltijd) }; },
    });
    let snelStand = null, snelBeurt = 0;
    async function toonVaak() {
      const beurt = ++snelBeurt;
      snelStand = null;
      $('eten-lijst').replaceChildren();
      const stand = await vaakBron.lees(dag, actieMaaltijd, (later) => { if (beurt === snelBeurt) tekenVaak(later); });
      if (beurt === snelBeurt) tekenVaak(stand);
    }
    // Een tekst van de server staat er letterlijk. In het Engels, en zolang de server een nieuwe keuze voor gram niet
    // kent, schrijft de app hem zelf, met dezelfde regels.
    const letterlijk = () => taal() === 'nl' && !eigenTekst;
    function tekenVaak(stand) {
      snelStand = stand;
      const maaltijd = actieMaaltijd, opDag = dag;
      const klaar = (data) => klaarOmTeBewaren(data, { dag: opDag, maaltijd });
      tekenSnel($('eten-lijst'), stand, {
        kopGisteren: opDag === vandaag ? t('Zelfde als gisteren') : opDag === morgen() ? t('Zelfde als vandaag') : t('Zelfde als de dag ervoor'),
        kopVaak: t('Vaak bij je {maaltijd}', { maaltijd: MAALTIJD_LABEL[maaltijd].toLowerCase() }),
        kopElders: t('Vaak gegeten'),
        leeg: t('Wat je vaak eet, komt hier te staan. Eén tik en het staat erbij.'),
        noem: (een) => letterlijk() && een.naam && een.onder ? { naam: een.naam, onder: een.onder } : { naam: schermNaam(een.data.items[0]), onder: onderVan(een.data.items[0]) },
        noemAlles: ({ titel, rijen, kcal }) => ({
          naam: letterlijk() && titel || opsomming(delenVanTitel(rijen).map(({ naam, bron, heel }) => ({ naam: heel ? maaltijdNaam(naam) : gelogdeNaam({ name: naam, source: bron }), bron, heel }))),
          onder: kcalTekst(kcal),
        }),
        opAlles: ({ rijen }) => voegToeMetTerug(rijen.map(klaar)),
        opPlus: (een) => voegToeMetTerug([klaar(een.data)]),
        opNaam: (een) => openGelogd(een.data.items[0]),
      });
    }
    // Het portieblad voor iets wat de klant eerder logde: een recept uit het kookboek met zijn porties, al de rest met
    // de hoeveelheid van toen.
    function openGelogd(item) {
      const [id, portie] = item.source === 'kookboek' ? String(item.sourceId || '').split(':') : [];
      const recept = id && db?.find((een) => een.recept?.id === id)?.recept;
      if (recept) openReceptPortie(recept, portie);
      else openPortie(productUitItem(item) || { name: item.name, source: item.source, gelogd: item });
    }
    // Eén tik op de plus van een zoekresultaat: naar de dag, naar de maaltijd in opbouw, of naar de lijst die de klant
    // nakijkt.
    function voegMeteen(item) {
      if (keuze) { rondKeuzeAf(item); return true; }
      if (opbouw) return inMandje(item);
      return voegToeMetTerug([rijVan([item], actieMaaltijd)]);
    }

    // --- eigen maaltijd ------------------------------------------------------
    // Staat los van de zoekdatabank: dit blijft in de persoonlijke bibliotheek van deze klant.
    const eigenVelden = ['naam','gram','kcal','eiwit','kh','vet','vezels'];
    // Wat er het laatst bewaard is: gaat de klant van de portie terug en wijzigt hij niets, dan komt er geen tweede bij.
    // Loopt het bewaren nog, dan wacht een tweede tik op dezelfde aanvraag.
    let eigenBewaard = '', eigenLoopt = null;
    function bewaarEigenMaaltijd({ naam, item }) {
      const inhoud = JSON.stringify(item);
      if (inhoud === eigenBewaard) return Promise.resolve();
      if (eigenLoopt?.inhoud !== inhoud) {
        const dit = eigenLoopt = { inhoud };
        dit.klaar = savePersonalMeal({ name: naam, items: [item] })
          .then(() => { eigenBewaard = inhoud; mijnMaaltijden?.ververs(); })
          .finally(() => { if (eigenLoopt === dit) eigenLoopt = null; });
      }
      return eigenLoopt.klaar;
    }
    // Wat de klant invulde, blijft staan als hij teruggaat of het blad sluit, tot het bewaard is. Dan begint hij opnieuw.
    function wisEigenAlsBewaard() {
      const { item } = leesEigen();
      if (!item || JSON.stringify(item) !== eigenBewaard) return;
      eigenBewaard = '';
      for (const veld of eigenVelden) $(`eigen-${veld}`).value = '';
    }
    function eigenMelding(tekst, soort = '') { $('eigen-melding').className = soort ? `melding melding--${soort}` : 'melding'; $('eigen-melding').textContent = tekst; }
    function openEigen() {
      wisEigenAlsBewaard();
      eigenMelding('');
      openModal('modal-eigen');
      if (!$('eigen-naam').value) setTimeout(() => $('eigen-naam').focus(), 60);
    }
    $('knop-eigen-maaltijd').addEventListener('click', openEigen);
    // Wie een veld corrigeert, hoort de oude foutmelding niet meer te zien staan.
    for (const veld of eigenVelden) $(`eigen-${veld}`).addEventListener('input', () => { if ($('eigen-melding').classList.contains('melding--fout')) eigenMelding(''); });

    // Leest het formulier uit. Geeft een tekst terug bij een fout, anders het maaltijditem.
    function leesEigen() {
      const naam = $('eigen-naam').value.trim();
      if (!naam) return { fout: t('Geef je maaltijd een naam.') };
      const getal = (veld, verplicht) => {
        const rauw = $(`eigen-${veld}`).value.trim().replace(',', '.');
        if (rauw === '') return verplicht ? NaN : null;
        const n = Number(rauw);
        return Number.isFinite(n) && n >= 0 && n <= 50000 ? n : NaN;
      };
      const gram = getal('gram', true), kcal = getal('kcal', true);
      const eiwit = getal('eiwit', true), kh = getal('kh', true), vet = getal('vet', true);
      const vezels = getal('vezels', false) ?? 0;
      if ([gram, kcal, eiwit, kh, vet, vezels].some(Number.isNaN)) return { fout: t('Vul portie, kcal, eiwit, koolhydraten en vet in met een getal van 0 of meer.') };
      if (!(gram > 0)) return { fout: t('De portie moet groter zijn dan 0 gram.') };
      return { naam, item: { name: naam, grams: gram, kcal, eiwit, kh, vet, vezels } };
    }

    async function bewaarEigen(daarnaLoggen) {
      const gelezen = leesEigen();
      if (gelezen.fout) { eigenMelding(gelezen.fout, 'fout'); return; }
      const blad = houdVast();
      eigenMelding(t('Bewaren…'), 'info');
      try { await bewaarEigenMaaltijd(gelezen); }
      catch (fout) { if (blad.nog()) eigenMelding(fout.message, 'fout'); else kort(fout.message, FOUT_MS); return; }
      finally { blad.los(); }
      // Sloot de klant het blad intussen, dan blijft het dicht en hoort hij het op de pagina.
      if (!daarnaLoggen || !blad.nog()) {
        if (blad.nog()) sluitAlles();
        kort(t('{naam} staat nu in Mijn maaltijden.', { naam: gelezen.naam }), LANG_MS);
        return;
      }
      eigenMelding('');
      const { item } = gelezen;
      openPortie({
        name: item.name,
        portie: { grams: item.grams, unit: 'g', display: `${item.grams} g` },
        macros: { kcal: item.kcal, eiwit: item.eiwit, vet: item.vet, kh: item.kh, vezels: item.vezels ?? 0 },
      });
    }
    $('eigen-bewaar').addEventListener('click', () => bewaarEigen(false));
    $('eigen-bewaar-log').addEventListener('click', () => bewaarEigen(true));

    $('zoek-invoer').addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(zoekDebounce);
      if (q.length < 2) {
        $('zoek-resultaten').innerHTML = '';
        $('modal-zoek').classList.remove('zoekt');
        return;
      }
      zoekDebounce = setTimeout(() => doeZoek(q), 250);
    });
    // Enter wacht niet op de vertraging: eerst zoeken, dan het eerste resultaat of de merkproductenknop.
    $('zoek-invoer').addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = e.target.value.trim();
      if (q.length < 2) return;
      clearTimeout(zoekDebounce);
      await doeZoek(q);
      const eerste = $('zoek-resultaten').querySelector('.eten-naam') || $('knop-merk');
      if (eerste) eerste.click();
    });

    async function doeZoek(q) {
      const el = $('zoek-resultaten');
      // Tijdens het zoeken maken de vier knoppen en de vaste lijst plaats voor de resultaten.
      $('modal-zoek').classList.add('zoekt');
      try {
        if (!db) {
          el.innerHTML = `<div class="zoek-leeg">${t('Lijst laden…')}</div>`;
          await laadDb();
          // De klant wiste intussen wat hij typte, of ging verder.
          if ($('zoek-invoer').value.trim() !== q) return;
        }
        toonResultaten(q);
        // Tijdens het typen staan de resultaten meteen onder het zoekvak, niet onder de knoppen erboven.
        toonResultatenBovenaan($('zoek-lijst'), el);
      } catch (err) {
        el.innerHTML = `<div class="zoek-leeg">${escapeHtml(t('Zoeken lukt nu niet: {fout}. Probeer het zo meteen opnieuw.', { fout: err.message }))}</div>`;
      }
    }

    // Wat de klant de vorige keer van een product nam, bij om het even welke maaltijd.
    let vorigeBron = null;
    const vorigeVan = (product) => vorigeKeer(product, vorigeBron || leesVorigeBron());
    const leesVorigeBron = () => ({ dagen: dagenOpToestel(), vaak: vaakBron.vaak(dag, actieMaaltijd) });
    // Een zoekresultaat staat er met de portie van vorige keer, of met de gewone portie. De plus voegt die meteen toe,
    // de naam opent het portieblad.
    function zoekRij(product) {
      const vorige = vorigeVan(product);
      if (product.source === 'kookboek') {
        const { recept } = product, laatste = String(vorige?.sourceId || '').split(':')[1], portie = recept.porties[laatste] ? laatste : standaardPortie(recept);
        return etenRij({ naam: product.name, onder: `${portieLabel(portie)}, ${kcalTekst(recept.porties[portie].kcal)}, ${t('recept')}`, opNaam: () => openReceptPortie(recept, portie), opPlus: () => voegMeteen(receptItem(recept, portie)) });
      }
      const maat = maatVanProduct(product), { inGram } = gramVoorkeur, gram = startGram(product, { vorige, maat, inGram });
      const item = nieuwItem({ ...basisVanProduct(product), start: gram }, gram);
      return etenRij({ naam: naamZonderMaat(toonNaam(product), maat), onder: `${portieTekst(gram, { maat, inGram, eenheid: eenheidVan(product) })}, ${kcalTekst(item.kcal)}`, opNaam: () => openPortie(product), opPlus: () => voegMeteen(item) });
    }

    // --- merkproducten: Open Food Facts via onze server, pas na een tik -------
    // OFF laat maar 10 zoekopdrachten per minuut toe voor alle klanten samen; zoeken tijdens het typen
    // zou ons laten blokkeren. Daarom een knop, en elk antwoord blijft in deze pagina bewaard.
    const merkGeheugen = new Map();
    const MERK_DRUK = t('Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.');
    function kop(tekst) { const p = document.createElement('h3'); p.className = 'zoek-kop'; p.textContent = tekst; return p; }
    function merkKnop(q, tekst) {
      const knop = document.createElement('button');
      knop.type = 'button'; knop.className = 'knop-merk'; knop.id = 'knop-merk';
      knop.textContent = tekst || t('Zoek "{q}" bij merkproducten', { q });
      knop.addEventListener('click', () => zoekMerk(q));
      return knop;
    }
    function merkMelding(tekst) { const p = document.createElement('p'); p.className = 'merk-melding'; p.setAttribute('role','status'); p.textContent = tekst; return p; }

    function toonResultaten(q) {
      const el = $('zoek-resultaten');
      const treffers = zoekInDb(q);
      const merk = merkGeheugen.get(q.toLowerCase());
      const merkItems = merk?.data?.items || [];
      el.innerHTML = '';
      vorigeBron = leesVorigeBron();
      try {
        for (const item of treffers) el.appendChild(zoekRij(item));
        if (!treffers.length && !merk) el.innerHTML = `<div class="zoek-leeg">${escapeHtml(t('Niets gevonden voor "{q}".', { q }))}</div>`;
        if (!merk) { el.appendChild(merkKnop(q)); return; }
        el.appendChild(kop(t('Merkproducten')));
        if (merk.bezig) { el.appendChild(merkMelding(t('Merkproducten zoeken…'))); return; }
        if (merk.fout) { el.appendChild(merkMelding(merk.fout)); el.appendChild(merkKnop(q, t('Opnieuw proberen'))); return; }
        const status = merk.data.status;
        if (status === 'busy' || status === 'down') { el.appendChild(merkMelding(MERK_DRUK)); el.appendChild(merkKnop(q, t('Opnieuw proberen'))); return; }
        if (!merkItems.length) {
          el.appendChild(merkMelding(t('Geen merkproduct gevonden voor "{q}". Probeer de streepjescode, of vul het etiket zelf in.', { q })));
          const knop = document.createElement('button');
          knop.type = 'button'; knop.className = 'knop-merk'; knop.textContent = t('Streepjescode');
          knop.addEventListener('click', openStreepjescode);
          el.appendChild(knop);
          return;
        }
        for (const item of merkItems) el.appendChild(zoekRij(item));
        const noot = document.createElement('p');
        noot.className = 'merk-noot';
        noot.textContent = t('Uit Open Food Facts (ODbL), ingevuld door gebruikers. Kijk de waarden na op het etiket.');
        el.appendChild(noot);
      } finally { vorigeBron = null; }
    }

    async function zoekMerk(q) {
      const sleutel = q.toLowerCase();
      if (merkGeheugen.get(sleutel)?.bezig) return;
      merkGeheugen.set(sleutel, { bezig: true });
      const nogActueel = () => $('zoek-invoer').value.trim().toLowerCase() === sleutel;
      if (nogActueel()) toonResultaten(q);
      try {
        const data = await searchBrandFoods(q);
        // Druk of storing niet bewaren: de klant mag het zo opnieuw proberen.
        merkGeheugen.set(sleutel, { data });
      } catch (err) {
        merkGeheugen.set(sleutel, { fout: err.message });
      }
      if (nogActueel()) toonResultaten(q);
    }

    // --- streepjescode: foto of cijfers, opzoeken in Open Food Facts ----------
    function streepjesMelding(tekst, soort = 'info', eigen = false) {
      const m = $('streepjescode-melding');
      m.className = tekst ? `melding melding--${soort}` : 'melding';
      m.textContent = tekst;
      $('streepjescode-eigen').hidden = !eigen;
    }
    // Elke keer dat het venster opengaat, begint het opnieuw: wat er van de vorige keer nog liep, telt dan niet meer.
    let streepjesBezig = false, streepjesBeurt = 0;
    function openStreepjescode() {
      streepjesBeurt += 1;
      streepjesKnoppen(true);
      $('streepjescode-invoer').value = '';
      $('streepjescode-foto').value = '';
      streepjesMelding('');
      openModal('modal-streepjescode');
    }
    function streepjesKnoppen(aan) {
      streepjesBezig = !aan;
      $('streepjescode-scan').disabled = !aan;
      $('streepjescode-zoek').disabled = !aan;
    }
    async function zoekStreepjescode(invoer) {
      if (streepjesBezig) return;
      const beurt = streepjesBeurt, code = schoneCode(invoer);
      if (!geldigeStreepjescode(code)) { streepjesMelding(t('Deze streepjescode klopt niet. Kijk de cijfers na.'), 'fout'); return; }
      streepjesKnoppen(false);
      streepjesMelding(t('Product opzoeken…'));
      try {
        const data = await lookupBarcode(code);
        if (beurt !== streepjesBeurt) return;
        if (data.status === 'ok' && data.item) {
          streepjesMelding('');
          // Het portieblad komt als stap bovenop. Ging de klant intussen terug, dan springt er niets meer open.
          if (modalStack.at(-1) === 'modal-streepjescode') openPortie(data.item);
          return;
        }
        if (data.status === 'not_found') streepjesMelding(t('Dit product staat niet in Open Food Facts. Vul het etiket zelf in.'), 'info', true);
        else if (data.status === 'incomplete') streepjesMelding(t('Dit product staat in Open Food Facts zonder bruikbare voedingswaarden. Vul het etiket zelf in.'), 'info', true);
        else streepjesMelding(MERK_DRUK, 'fout', true);
      } catch (err) {
        if (beurt === streepjesBeurt) streepjesMelding(err.message, 'fout', true);
      } finally {
        if (beurt === streepjesBeurt) streepjesKnoppen(true);
      }
    }
    $('knop-streepjescode').addEventListener('click', openStreepjescode);
    $('streepjescode-zoek').addEventListener('click', () => zoekStreepjescode($('streepjescode-invoer').value));
    $('streepjescode-invoer').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); zoekStreepjescode(e.target.value); } });
    $('streepjescode-invoer').addEventListener('input', () => { if ($('streepjescode-melding').classList.contains('melding--fout')) streepjesMelding(''); });
    $('streepjescode-eigen').addEventListener('click', openEigen);
    $('streepjescode-scan').addEventListener('click', () => $('streepjescode-foto').click());
    $('streepjescode-foto').addEventListener('change', async (e) => {
      const bestand = e.target.files?.[0];
      e.target.value = '';
      if (!bestand || streepjesBezig) return;
      const beurt = streepjesBeurt;
      streepjesKnoppen(false);
      streepjesMelding(t('Streepjescode lezen…'));
      let code = null;
      try {
        code = await leesStreepjescode(bestand);
        if (beurt !== streepjesBeurt) return;
      } catch {
        if (beurt !== streepjesBeurt) return;
        streepjesKnoppen(true);
        streepjesMelding(t('De foto kon niet gelezen worden. Typ de cijfers onder de streepjes over.'), 'fout');
        return;
      }
      streepjesKnoppen(true);
      if (!code) { streepjesMelding(t('Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over.'), 'fout'); return; }
      $('streepjescode-invoer').value = code;
      await zoekStreepjescode(code);
    });

    // --- een product of recept toevoegen: hoeveel? -----------------------------
    // Het venster komt bovenop het blad om toe te voegen: sluit de klant het, dan staan zijn resultaten er nog. Bij welke
    // maaltijd het hoort, koos hij al met de plus; dat staat onder de titel.
    //
    // Waar het product naartoe gaat, ligt vast bij het openen. Kiest de klant een ingrediënt voor een maaltijd die hij
    // nakijkt (kiesIngredient), dan gaat het naar die lijst: een tweede tik kan zo nooit nog iets naar de dag sturen.
    function naarBestemming() {
      if (keuze) return async (item) => rondKeuzeAf(item);
      if (opbouw) return async (item) => {
        // Maaltijd in opbouw: het product gaat in het mandje, terug naar zoeken voor het volgende.
        heropenZoek();
        inMandje(item);
      };
      const maaltijd = actieMaaltijd, bewaar = maakBewaarder();
      return (item) => voegToeEnSluit(rijVan([item], maaltijd), bewaar);
    }
    // Zelfde opslag als een los item uit Zoeken, dus niet vanzelf in Mijn maaltijden: dat doet de knop
    // "Bewaar in Mijn maaltijden" in dit venster.
    function openReceptPortie(recept, portie = null) {
      const losOp = !keuze && !opbouw;
      toonReceptPortie({ inhoud: $('portie-inhoud'), recept, portie, maaltijd: losOp ? MAALTIJD_LABEL[actieMaaltijd] : '', inOpbouw: !losOp,
        opToevoegen: naarBestemming(),
        opBewaren: (maaltijd) => metVastBlad(() => savePersonalMeal(maaltijd)) });
      openModal('modal-portie');
    }
    // Een product uit de lijst, een merkproduct, of iets wat de klant eerder logde (`gelogd`: dan vertrekt het van de
    // waarden van toen, met de hoeveelheid van toen).
    function openPortie(product) {
      const losOp = !keuze && !opbouw, voegToe = naarBestemming(), maaltijd = losOp ? MAALTIJD_LABEL[actieMaaltijd] : '';
      const maat = maatVanProduct(product), eenheid = eenheidVan(product), merk = product.source === 'off';
      const basis = product.gelogd ? basisVanItem(product.gelogd) : basisVanProduct(product);
      const begin = product.gelogd ? basis.hoeveel : startGram(product, { vorige: vorigeVan(product), maat, inGram: gramVoorkeur.inGram });
      if (!product.gelogd) basis.start = begin;
      const itemBij = (hoeveel) => product.gelogd ? itemMet(basis, hoeveel) : nieuwItem(basis, hoeveel);
      const naam = product.gelogd ? schermNaam(product.gelogd) : naamZonderMaat(toonNaam(product), maat);

      $('portie-inhoud').innerHTML = `
        ${bladTitel(naam)}
        <p class="blad-uitleg" id="portie-kcal"></p>
        <div id="portie-kiezer"></div>
        <p class="portie-macro" id="portie-meta"></p>
        ${merk ? `<p class="merk-noot">${t('Uit Open Food Facts. Kijk de waarden na op het etiket.')}</p>` : ''}
        <p class="melding melding--fout" id="portie-melding" role="alert"></p>
        ${losOp
          ? `<button class="knop" type="button" id="portie-opslaan">${t('Toevoegen aan dag')}</button><button class="tekst-knop" type="button" id="portie-maaltijd">${t('Maak een maaltijd')}</button>`
          : `<button class="knop" type="button" id="portie-opslaan">${t('Toevoegen aan maaltijd')}</button>`}
      `;
      const knop = $('portie-opslaan');
      const toon = (hoeveel) => {
        const item = itemBij(hoeveel);
        $('portie-kcal').textContent = maaltijd ? bijJe(maaltijd, item.kcal) : kcalTekst(item.kcal);
        $('portie-meta').textContent = macroTekst(item, { vezels: item.source !== 'kookboek' });
      };
      const kiezer = maakPortieKiezer({ vak: $('portie-kiezer'), basis, hoeveel: begin, maat, eenheid, inGram: gramVoorkeur.inGram, id: 'portie', opWijzig: toon, opVoorkeur: kiesGram, opEnter: () => knop.click() });
      toon(begin);

      let bezig = false;
      knop.addEventListener('click', async () => {
        if (bezig) return;
        const label = knop.textContent;
        bezig = true; knop.disabled = true; knop.textContent = t('Bezig…'); $('portie-melding').textContent = '';
        try { await voegToe(itemBij(kiezer.hoeveel)); }
        catch (err) { if (knop.isConnected) $('portie-melding').textContent = t('Toevoegen lukt niet: {fout}', { fout: err.message }); }
        finally { bezig = false; knop.disabled = false; knop.textContent = label; }
      });
      // Whiteboard 31/10: vanuit dit scherm een maaltijd samenstellen en daarna
      // extra voedingsmiddelen blijven toevoegen.
      $('portie-maaltijd')?.addEventListener('click', () => {
        opbouw = { items: [itemBij(kiezer.hoeveel)], maaltijd: actieMaaltijd, naam: '', bewaren: true };
        heropenZoek();
      });
      openModal('modal-portie');
    }

    // --- wijzigen: een tik op iets wat er al staat (22/12/2026, nr. 2) ----------
    function openWijzig(it) {
      const basis = basisVanItem(it.rauw), maaltijd = MAALTIJD_LABEL[it.maaltijd], foto = Boolean(it.photoAssetId);
      actieMaaltijd = it.maaltijd;
      $('wijzig-inhoud').innerHTML = `
        ${bladTitel(schermNaam(it))}
        <p class="blad-uitleg" id="wijzig-kcal"></p>
        <div id="wijzig-kiezer"></div>
        <p class="portie-macro" id="wijzig-meta"></p>
        <p class="melding melding--fout" id="wijzig-melding" role="alert"></p>
        <button class="knop" type="button" id="wijzig-opslaan">${t('Bewaren')}</button>
        <button class="tekst-knop" type="button" id="wijzig-weg">${foto ? t('Maaltijd en foto verwijderen') : t('Verwijderen')}</button>
      `;
      const knop = $('wijzig-opslaan'), weg = $('wijzig-weg');
      const toon = (hoeveel) => {
        const item = itemMet(basis, hoeveel);
        $('wijzig-kcal').textContent = bijJe(maaltijd, item.kcal);
        $('wijzig-meta').textContent = macroTekst(item, { vezels: item.source !== 'kookboek' });
      };
      const kiezer = maakPortieKiezer({ vak: $('wijzig-kiezer'), basis, hoeveel: basis.hoeveel, maat: maatVan(it), eenheid: eenheidVan(it), inGram: gramVoorkeur.inGram, id: 'wijzig', opWijzig: toon, opVoorkeur: kiesGram, opEnter: () => knop.click() });
      toon(basis.hoeveel);

      let bezig = false;
      knop.addEventListener('click', async () => {
        if (bezig) return;
        if (Math.abs(kiezer.hoeveel - basis.hoeveel) < 1e-9) { sluitModal('modal-wijzig'); return; }
        const blad = houdVast();
        bezig = true; knop.disabled = weg.disabled = true; knop.textContent = t('Bezig…'); $('wijzig-melding').textContent = '';
        try {
          await naElkaar(() => wijzigItem(it, itemMet(basis, kiezer.hoeveel)));
          render();
          if (blad.nog()) sluitModal('modal-wijzig');
          kort(t('Bewaard.'));
        } catch (err) {
          const tekst = await zonderVerbinding() ? t('Geen verbinding. Wijzigen kan zodra je weer verbinding hebt.') : t('Bewaren lukt niet: {fout}', { fout: err.message });
          if (blad.nog()) $('wijzig-melding').textContent = tekst; else kort(tekst, FOUT_MS);
        } finally { bezig = false; knop.disabled = weg.disabled = false; knop.textContent = t('Bewaren'); blad.los(); }
      });
      weg.addEventListener('click', () => {
        if (bezig) return;
        sluitModal('modal-wijzig');
        if (foto) verwijderFotoMaaltijd(it); else verwijder(it);
      });
      openModal('modal-wijzig');
    }

    // --- Kompas: eigen doelen, en een rij naar "Mijn voeding-data" (nr. 26) -----
    function openDoelen() {
      const data = targetsRow?.data || {};
      $('kompas-targets-fields').innerHTML = KOMPAS_TARGET_FIELDS.map((field) => `<label>${escapeHtml(t(field.label))}<input name="${field.key}" type="number" inputmode="decimal" min="0" max="${field.max}" step="${field.step}" value="${escapeHtml(String(currentTargetValue(data, field)))}" placeholder="${t('Geen doel')}"></label>`).join('');
      const st = $('kompas-targets-status'); st.textContent = ''; delete st.dataset.error;
      $('kompas-targets-save').disabled = false;
      doelenVragen();
      openModal('modal-doelen');
    }
    // Zolang een doel anders is dan bij het openen, gaat het venster niet zomaar dicht.
    function doelenVragen(aan = [...$('kompas-targets-fields').querySelectorAll('input')].some((veld) => veld.value !== veld.defaultValue)) { $('modal-doelen').toggleAttribute('data-vraagt', aan); }
    $('kompas-targets-fields').addEventListener('input', () => doelenVragen());
    $('kompas-targets-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const knop = $('kompas-targets-save'), st = $('kompas-targets-status');
      if (knop.disabled) return;
      const doelen = Object.fromEntries(new FormData($('kompas-targets-form'))), blad = houdVast();
      knop.disabled = true; st.textContent = t('Doelen opslaan…'); delete st.dataset.error; doelenVragen(false);
      try {
        await saveKompasTargets(doelen);
        await laadTargets();
        if (blad.nog()) sluitModal('modal-doelen');
        zetOndertitel(); render();
        kort(t('Doelen opgeslagen. Je coach ziet de nieuwe versie ook.'), LANG_MS);
      } catch (err) {
        const tekst = doelFout(err.message);
        if (!blad.nog()) { kort(tekst, FOUT_MS); return; }
        st.textContent = tekst; st.dataset.error = 'true'; knop.disabled = false; doelenVragen();
      } finally { blad.los(); }
    });
    // "Voedingsdoelen aanpassen" op Progressie komt hier uit met #doelen, ook als de klant al op Voeding was. Het adres
    // wordt meteen opgeruimd: wie de pagina vernieuwt, krijgt het venster niet nog eens.
    function doelenUitAdres() {
      if (location.hash !== '#doelen') return;
      history.replaceState(history.state, '', location.pathname + location.search);
      if (!modalStack.length) openDoelen();
    }
    async function initKompas() {
      const kompas = await getKompasAccess(sessie.user.id).catch(() => null);
      kompasEnabled = Boolean(kompas?.enabled);
      if (!kompasEnabled) return;
      $('doelen-boven').hidden = false;
      $('doelen-boven').addEventListener('click', openDoelen);
      doelenUitAdres();
      addEventListener('hashchange', doelenUitAdres);
      const { tekenVoedingKompas } = await import('/assets/features/client/voeding-kompas.js');
      tekenVoedingKompas($('kompas-datapaneel'), { userId: sessie.user.id });
    }

    // --- init ----------------------------------------------------------------
    const cache = leesCache();
    if (cache) { dagRijen = cache; dagStaat = 'bekend'; } // instant render, server ververst zo
    zetOndertitel();
    render();
    // Wat nog wacht, staat er meteen bij: niet pas nadat de server geantwoord heeft (of niet antwoordde).
    toonWachtend();
    // Engels: zodra de Engelse namen van de voedingslijst er zijn, tekent de dag opnieuw met die namen.
    if (lijstInEngels) laadEngelseLijst().then((lijst) => { if (lijst) render(); });

    const [, dagRes] = await Promise.allSettled([laadTargets(), laadDag()]);
    // Lukte de dag niet en staat ze niet op het toestel, dan komt er geen getal maar een zin met een knop. Kennen we de
    // dag nog van vroeger, dan staat die er; zonder verbinding zegt de balk bovenaan van wanneer, zonder foutmelding.
    if (dagRes.status === 'rejected' && dag === vandaag && dagStaat !== 'bekend') zetDagFout(DAG_FOUT);
    zetOndertitel();
    render();
    if (dagRes.status === 'rejected' && dag === vandaag) zegWaaromGeenDag(Boolean(cache));
    else if (targetsFout) meldGeenDoelen();
    // Wat nog in de wachtrij zit, gaat nu mee; komt de verbinding later terug, dan opnieuw.
    toonWachtend();
    if (wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).length) werkWachtrijBij({ stil: true });
    addEventListener('online', () => { if (wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).length) werkWachtrijBij({ stil: true }); });
    initKompas().then(zetOndertitel).catch(() => {});
    // De laatste dagen op het toestel (09/12/2026): één vraag voor het hele venster, zodat de klant zonder
    // verbinding ook de dagen ziet die hij niet opende. Het gebeurt na het laden en houdt niets tegen. De dag die
    // open staat, blijft van laadDag: zo overschrijft een trager antwoord geen wijziging van de klant.
    async function haalDagenOp() {
      const sinds = performance.now(), dagen = dagenVan(dagPlus(vandaag, -(DAGEN_OP_TOESTEL - 1)), morgen());
      const rijen = await listAllRecords('nutrition_logs', { userId: sessie.user.id, from: dagen[0], to: morgen() });
      const klaar = [];
      for (const [eenDag, lijst] of Object.entries(perDag(rijen, dagen))) {
        if (eenDag !== dag && schrijfCache(eenDag, metEigenWijzigingen(lijst, eenDag, sinds))) klaar.push(eenDag);
      }
      bewaarStand(klaar);
    }
    // De vaste voedingslijst één keer op het toestel, ook voor wie nog nooit zocht: de service worker bewaart ze
    // zodra ze opgehaald is. Staat ze er al, dan gebeurt er niets.
    async function haalLijstOp() {
      if (!('caches' in window)) return;
      if (await caches.match('/data/voedingsmiddelen.json')) return;
      await fetch('/data/voedingsmiddelen.json');
    }
    // Ook wat de klant bij deze maaltijd vaak eet, komt alvast binnen: dan staat het blad meteen vol.
    if (dagRes.status === 'fulfilled') setTimeout(() => { haalDagenOp().catch(() => {}); haalLijstOp().catch(() => {}); vaakBron.haalAlvast(dag, raadMaaltijd()); }, 1500);
    // Na een foto: de dag opnieuw laden. Lukt dat niet, dan is de maaltijd wel bewaard, maar klopt
    // het totaal niet meer: dan staat er geen.
    async function naBewaren(tekst) {
      vaakBron.vergeet();
      try { await laadDag(); zetOndertitel(); render(); kort(tekst); }
      catch { zetDagFout(t('Je maaltijd is bewaard, maar deze dag laadt niet. Probeer het zo meteen opnieuw.')); zetOndertitel(); render(); }
    }
    // Beide liggen als een stap op het blad met de vier keuzes: "‹ Lunch" brengt de klant daar terug, het kruisje sluit
    // ook dat blad. Een foto die elders begon, ligt nergens op en heeft enkel een kruisje.
    const vorig={id:'modal-zoek',naam:()=>modalStack.at(-1)==='modal-zoek'?stapNaam['modal-zoek']():'',sluit:sluitAlles};
    const fotoBlad=createPhotoFlow({session:sessie,trigger:$('knop-foto'),datum:()=>dag,maaltijd:()=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,vorig,onSaved:()=>naBewaren(t('Maaltijd en foto zijn opgeslagen.')),onFout:tekst=>kort(tekst,FOUT_MS),onDeleted:()=>kort(t('Foto verwijderd. Er is niets aan je dag toegevoegd.'), LANG_MS)});
    // Een beschreven maaltijd wordt bewaard zoals elk ander product: ze staat meteen in de dag, met "Zet terug" eronder.
    // Beide flows krijgen de maaltijd van de aangetikte plus mee (opstelling 31/10), en het zoekvenster van deze
    // pagina om een ingrediënt toe te voegen aan de lijst die de klant nakijkt (kiesIngredient).
    beschrijfBlad=createMealTextFlow({session:sessie,trigger:$('knop-beschrijf'),datum:()=>dag,maaltijd:()=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,vorig,maakBewaarder,
      onSaved:(data,uit)=>meldToegevoegd(uit),onFout:tekst=>kort(tekst,FOUT_MS)});
    $('knop-beschrijf').disabled=false;
    // Mijn maaltijden: een bewaarde maaltijd toevoegen aan de aangetikte maaltijd, met één tik op de plus of met een
    // gekozen aantal porties. Alle ingrediënten gaan in één registratie, onder de naam van de maaltijd; ze staat al in de
    // bibliotheek, dus ze wordt niet opnieuw bewaard. Van hieruit kan de klant ook een eigen maaltijd maken.
    const maaltijdRij = ({ naam, items }) => rijVan(items, actieMaaltijd, { name: naam });
    mijnMaaltijden=createMijnMaaltijdenFlow({trigger:$('knop-maaltijden'),inhoud:$('maaltijden-inhoud'),beheren:$('maaltijden-beheren'),maaltijd:()=>MAALTIJD_LABEL[actieMaaltijd],naamVan:schermNaam,
      open:()=>openModal('modal-maaltijden'),meteen:(keuzeUit)=>voegToeMetTerug([maaltijdRij(keuzeUit)]),maakVoegToe:()=>{const bewaar=maakBewaarder();return (keuzeUit)=>voegToeEnSluit(maaltijdRij(keuzeUit),bewaar);},
      eigenMaaltijd:openEigen});
    $('knop-maaltijden').disabled=false;
    const pageQuery=new URLSearchParams(location.search);
    // Een foto die elders begon (het MDK’tje, de check-in, de fotopagina) en waar de klant een ingrediënt bij wil: de
    // lijst opent hier met het zoekvenster erbij. Het adres wordt meteen opgeruimd, zodat vernieuwen dat niet herhaalt.
    if(pageQuery.get('foto')==='ingredient'){history.replaceState(null,'',location.pathname);fotoBlad.hervatIngredient();}
    if(pageQuery.get('foto')==='opgeslagen')kort(t('Maaltijd en foto zijn opgeslagen.'), LANG_MS);
    if(pageQuery.get('maaltijd')==='verwijderd')kort(t('Maaltijd en foto verwijderd.'), LANG_MS);
    ruimCacheOp();
    laadDb().catch(() => {}); // zoek-DB alvast op de achtergrond
