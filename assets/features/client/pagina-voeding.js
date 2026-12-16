// Het script van app/voeding.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
    import { requireSession as vereisSessie, outbox, listAllRecords, getTargets, deleteRecord, saveRecord, getKompasAccess, saveKompasTargets, listCustomFoods, today, geenVerbinding, meldStandOpToestel } from '/assets/services/index.js';
    import { wachtRijen, isWachtRij, wachtSleutelVan, dagenVan, perDag, standBijwerken } from '/assets/features/client/voeding-offline-model.js';
    import { voegCatalogusSamen } from '/assets/features/catalog-items.js';
    import { mountDataPanel } from '/assets/features/client/data-panel.js';
    import { KOMPAS_TARGET_FIELDS, currentTargetValue, targetsAuthoredByClient } from '/assets/features/client/kompas-targets-model.js';
    import { doelFout } from '/assets/features/client/kompas-tekst.js';
    import {createPhotoFlow} from '/assets/features/client/photo-flow.js';
    import {createMealTextFlow} from '/assets/features/client/meal-text-flow.js';
    import { createPhotoDeleteConfirmation } from '/assets/features/client/photo-delete-confirmation.js';
    import { deleteMealWithPhoto } from '/assets/services/media.js';
    import { nutritionTargets } from '/assets/features/client/training-helpers.js';
    import { somVan, dagStand, per100Van, portieVan } from '/assets/services/voeding-rekenen.js';
    import { mountShell } from '/assets/ui/shell.js';
    import { vloeiWissel, vloeiWacht, markeerNieuw } from '/assets/ui/vloei.js';
    import { startSessie } from '/assets/features/client/start.js';
    import { verstuurWachtende, wachtenden, toonWachtrij } from '/assets/features/client/wachtrij.js';
    import { savePersonalMeal } from '/assets/services/meals.js';
    import { bereidVoor, zoekVoeding } from '/assets/features/client/food-search.js';
    import { searchBrandFoods, lookupBarcode } from '/assets/services/food.js';
    import { schoneCode, geldigeStreepjescode } from '/assets/features/client/barcode.js';
    import { leesStreepjescode } from '/assets/features/client/barcode-scan.js';
    import { loadCookbookRecipes } from '/assets/services/kookboek.js';
    import { leesRecepten, receptZoekItems } from '/assets/features/client/kookboek-loggen-model.js';
    import { toonReceptPortie } from '/assets/features/client/recept-portie.js';
    import { createMijnMaaltijdenFlow } from '/assets/features/client/mijn-maaltijden-flow.js';
    import { volgZoekBladen, toonResultatenBovenaan } from '/assets/features/client/zoek-blad.js';
    import { t, meervoud, taal, locale, getal as toonGetal, vertaalPagina } from '/assets/ui/taal.js';
    import { vertaalVasteTekst } from '/assets/features/client/vaste-tekst.js';
    import { laadEngelseLijst, metEngels, toonNaam, gelogdeNaam } from '/assets/features/client/voedingslijst-taal.js';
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
      verberg: [document.getElementById('ondertitel'), document.getElementById('totalen'), document.querySelector('.dag-nav'), document.getElementById('naar-kookboek'), ...document.querySelectorAll('.nutrition-library')],
    });

    // --- constanten + state --------------------------------------------------
    const MAALTIJDEN = ['ontbijt', 'lunch', 'diner', 'snack'];
    // De sleutels (ontbijt, lunch, ...) zijn wat bewaard wordt; alleen de naam op het scherm volgt de taal.
    const MAALTIJD_LABEL = { ontbijt: t('Ontbijt'), lunch: t('Lunch'), diner: t('Diner'), snack: t('Snacks') };

    // Alleen doelen die de coach daadwerkelijk heeft ingesteld.
    const TARGETS = nutritionTargets(null);
    let targetsLoaded = false;
    let targetsRow = null;
    let kompasEnabled = false;

    // Datum = LOKALE dag (BOUWSPEC 0.6: data onder de data-datum, geen UTC-schuif).
    const vandaag = today();

    // Dag-wissel (okt '26, wens Max): klanten konden alleen vandaag loggen.
    // `dag` stuurt lezen, schrijven, de cache én de foto-/beschrijf-lade.
    // Verleden vrij (inhalen), toekomst tot en met morgen (vooruit plannen).
    // Lokale datum-rekenkunde — geen UTC-schuif (BOUWSPEC 0.6).
    function dagPlus(iso, n) {
      const [j, m, d] = iso.split('-').map(Number);
      const dt = new Date(j, m - 1, d + n);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
    const MORGEN = dagPlus(vandaag, 1);
    // Zoveel dagen terug komen bij het openen mee op het toestel, ook als de klant ze niet opent (09/12/2026).
    const DAGEN_OP_TOESTEL = 7;
    let dag = vandaag;

    // Server = bron van de dag. dagRijen spiegelt nutrition_logs van vandaag:
    // [{ id, log_date, data: { datum, maaltijd, items: [...], photoUrl } }]
    let dagRijen = [];
    let dagRefreshRequired = false;
    const photoDeletions = new Set();
    const photoDeleteConfirmation = createPhotoDeleteConfirmation(verwijderBevestigdeFotoMaaltijd);
    let pendingMaaltijd = raadMaaltijd();

    const $ = (id) => document.getElementById(id);

    // --- meldingen -----------------------------------------------------------
    let meldTimer = null;
    function meld(tekst, soort = 'info') {
      clearTimeout(meldTimer);
      const m = $('melding');
      if (!tekst) { m.className = 'melding'; m.textContent = ''; return; }
      m.textContent = tekst;
      m.className = `melding melding--${soort}`;
      if (soort === 'ok') meldTimer = setTimeout(() => { m.className = 'melding'; }, 2600);
    }

    // --- localStorage: concept/cache per datum (server blijft de bron) -------
    // Per gebruiker gescopet (zoals metingen.html): op een gedeeld toestel mag
    // de dagcache van klant A niet bij klant B renderen. Datum blijft achteraan
    // zodat de opruimloop op datum kan vergelijken.
    const CACHE_PREFIX = `mdk2-voeding-${sessie.user.id}-`;
    function bewaarCache() {
      try { localStorage.setItem(CACHE_PREFIX + dag, JSON.stringify(dagRijen)); } catch { /* vol/uit */ }
    }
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
    function leesCache() {
      try { const r = localStorage.getItem(CACHE_PREFIX + dag); return r ? JSON.parse(r) : null; }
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

    // --- helpers -------------------------------------------------------------
    const rond = (n) => Math.round(n);
    const rond1 = (n) => Math.round(n * 10) / 10;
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
    function icoonVoor(naam) { // icoon-emoji mag; klant-copy blijft emoji-vrij
      const n = (naam || '').toLowerCase();
      if (/kip|chicken|kalkoen/.test(n)) return '🍗';
      if (/zalm|vis|tonijn|kabeljauw|forel|haring|sardien|makreel|garna|scampi/.test(n)) return '🐟';
      if (/rijst|risotto|quinoa|couscous|bulgur/.test(n)) return '🍚';
      if (/brood|toast|panini|wrap|pita|beschuit|crack/.test(n)) return '🍞';
      if (/pasta|spaghetti|macaroni|carbonara|bolognese|noedel|penne/.test(n)) return '🍝';
      if (/pizza/.test(n)) return '🍕';
      if (/burger|hamburger/.test(n)) return '🍔';
      if (/salade|sla|rucola/.test(n)) return '🥗';
      if (/melk|yoghurt|skyr|kwark|kaas/.test(n)) return '🥛';
      if (/whey|prote|shake/.test(n)) return '🥤';
      if (/koffie|espresso|cappucc|thee/.test(n)) return '☕';
      if (/bier|wijn|spritz|cocktail/.test(n)) return '🍷';
      if (/banaan|appel|peer|kiwi|fruit|mango|aardbei|bes|druif|sinaas/.test(n)) return '🍌';
      if (/groente|broccoli|spinazie|wortel|courgette|paprika|tomaat|komkommer|champ|kool|boon|erwt/.test(n)) return '🥦';
      if (/\bei\b|eieren|omelet|roerei/.test(n)) return '🍳';
      if (/noten|amandel|cashew|pinda|walnoot/.test(n)) return '🥜';
      if (/choc|praline|koek|cake|snoep|wafel/.test(n)) return '🍫';
      if (/aardappel|friet|patat|puree/.test(n)) return '🥔';
      if (/haver|muesli|granola|cornflakes/.test(n)) return '🥣';
      return '🍽️';
    }

    // --- targets (nieuwste rij per valid_from) -------------------------------
    async function laadTargets() {
      const row = await getTargets(sessie.user.id);
      targetsRow = row;
      Object.assign(TARGETS, nutritionTargets(row?.data));
      targetsLoaded = true;
    }

    // --- dag laden (server = bron) -------------------------------------------
    // Het antwoord telt alleen als de klant intussen niet naar een andere dag is gegaan: anders zou de ene dag
    // onder de naam van de andere bewaard worden.
    async function laadDag() {
      const voor = dag;
      const rijen = (await listAllRecords('nutrition_logs', {userId:sessie.user.id,from:voor,to:voor})).reverse();
      if (voor !== dag) return false;
      dagRijen = rijen;
      dagRefreshRequired = false;
      bewaarCache();
      bewaarStand([voor]);
      return true;
    }

    // Wat nog op verbinding wacht, staat al in de dag en telt mee in de totalen (09/12/2026). Zodra de server de
    // registratie heeft, valt ze hier weg en staat ze als gewone rij in dagRijen.
    function wachtendeRijen() {
      try { return wachtRijen(wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }), dag, dagRijen); } catch { return []; }
    }
    // Eén platte lijst items met verwijzing naar hun rij (voor delete).
    function alleItems() {
      const uit = [];
      for (const rij of [...dagRijen, ...wachtendeRijen()]) {
        const d = rij.data || {};
        const items = Array.isArray(d.items) ? d.items : [];
        const maaltijd = MAALTIJDEN.includes(d.maaltijd) ? d.maaltijd : 'snack';
        items.forEach((it, i) => uit.push({ ...it, rijId: rij.id, itemIndex: i, maaltijd, logDate:rij.log_date, photoAssetId:d.asset_id || null, wacht: rij.wacht === true }));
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
    // weigerde de app daarna elk ander product van die dag. Dezelfde inhoud opnieuw versturen hergebruikt de
    // aanvraag, zodat er geen dubbele rij komt.
    const wachtSleutel = (data) => `nutrition-${dag}-${outbox.fingerprint(data)}`;
    async function voegRijToe(data) {
      const operationKey = wachtSleutel(data);
      let rij;
      try { rij = await outbox.submit('nutrition_logs', { user_id:sessie.user.id,log_date:dag,data }, operationKey); }
      catch (fout) {
        toonWachtend();
        // Geen verbinding en de registratie staat veilig in de wachtrij: dat is geen fout. Ze staat al in de dag.
        if (await staatTeWachten(operationKey)) { netToegevoegd = data.maaltijd; return true; }
        throw fout;
      }
      // De maaltijd die er net iets bij kreeg, licht bij het volgende tekenen even op.
      netToegevoegd = data.maaltijd;
      dagRijen = [...dagRijen.filter(r=>r.id!==rij.id),rij];
      outbox.acknowledge(sessie.user.id,outbox.key(sessie.user.id,operationKey));
      bewaarCache();
      toonWachtend();
      return false;
    }
    // Waar als deze registratie in de wachtrij staat en de server onbereikbaar is.
    async function staatTeWachten(operationKey) {
      const sleutel = outbox.key(sessie.user.id, operationKey);
      return wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).some(entry => entry.key === sleutel) && await zonderVerbinding();
    }
    // De melding na het bewaren: "opgeslagen", of dat het op het toestel wacht.
    const meldBewaard = (wacht, tekst) => wacht ? meld(t('Geen verbinding. Dit staat op dit toestel en wordt verstuurd zodra je weer verbinding hebt.'), 'info') : meld(tekst, 'ok');
    const voegItemToe = (item, maaltijd, remember=true) => voegRijToe({ datum: dag, maaltijd, items: [item], photoUrl: null, remember });
    // Een maaltijd uit Mijn maaltijden: alle ingrediënten in één registratie, onder de naam van de maaltijd.
    // Ze staat al in de bibliotheek, dus ze wordt niet opnieuw bewaard.
    let maaltijdWacht = false;
    const voegMaaltijdToe = ({ naam, items }, maaltijd) => voegRijToe({ datum: dag, maaltijd, items, photoUrl: null, remember: false, name: naam });

    // Delete = echt verwijderen op de server (BOUWSPEC K3/Q11). Rijen met één
    // item (het normale geval) worden gedelete; oudere rijen met meerdere items
    // (foto-flow uit loggen 1) worden bijgewerkt zonder dat ene item.
    async function verwijderItem(rijId, itemIndex) {
      // Een registratie die nog wacht, staat alleen op dit toestel: ze gaat uit de wachtrij. Had ze meer items,
      // dan gaat de rest opnieuw in de wachtrij als een nieuwe registratie.
      if (isWachtRij(rijId)) {
        const wachtend = wachtendeRijen().find((r) => r.id === rijId);
        if (!wachtend) return;
        const rest = (Array.isArray(wachtend.data?.items) ? wachtend.data.items : []).filter((_, i) => i !== itemIndex);
        outbox.acknowledge(sessie.user.id, wachtSleutelVan(rijId));
        if (rest.length) await voegRijToe({ ...wachtend.data, items: rest });
        toonWachtend();
        return;
      }
      const rij = dagRijen.find((r) => r.id === rijId);
      if (!rij) return;
      const items = Array.isArray(rij.data?.items) ? rij.data.items : [];
      if (items.length <= 1) {
        await deleteRecord('nutrition_logs', rijId, {userId:sessie.user.id});
        dagRijen = dagRijen.filter((r) => r.id !== rijId);
      } else {
        const nieuw = { ...rij.data, items: items.filter((_, i) => i !== itemIndex) };
        const saved = await saveRecord('nutrition_logs', {id:rijId,user_id:sessie.user.id,log_date:rij.log_date,data:nieuw});
        rij.data = saved.data;
      }
      bewaarCache();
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
        dagRijen=dagRijen.filter(row=>String(row.id)!==key);bewaarCache();
        try {await laadDag();render();meld(t('Maaltijd en foto verwijderd.'), 'ok');}
        catch {dagRefreshRequired=true;render();meld(t('Maaltijd en foto zijn verwijderd, maar het overzicht kon niet worden vernieuwd. De totalen zijn daarom tijdelijk verborgen.'), 'fout');voegVernieuwKnopToe();}
      } catch(error) {meld(t('Verwijderen niet bevestigd: {fout}. Probeer dezelfde maaltijd en foto opnieuw te verwijderen.', {fout:error.message}), 'fout');}
      finally {photoDeletions.delete(key);document.querySelectorAll('[data-photo-delete-log]').forEach(button=>{if(button.dataset.photoDeleteLog===key)button.disabled=false;});}
    }
    // Registraties die nog niet bij de server zijn (de verbinding viel weg tijdens het bewaren): de pagina zegt
    // hoeveel er wachten en verstuurt ze vanzelf opnieuw bij het openen en zodra de verbinding terug is.
    function toonWachtend() {
      toonWachtrij($('wachtrij'), wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).length, () => werkWachtrijBij());
    }
    let wachtrijBezig = null;
    function werkWachtrijBij({ stil = false } = {}) {
      wachtrijBezig ||= (async () => {
        try {
          const { klaar, open } = await verstuurWachtende(outbox, sessie.user.id, { tabel: 'nutrition_logs' });
          if (klaar.some((entry) => entry.row?.log_date === dag)) {
            try { await laadDag(); } catch { dagRefreshRequired = true; }
            render();
          }
          if (klaar.length && !stil) meld(open.length ? t('Nog niet alles is verstuurd.') : t('Verstuurd.'), open.length ? 'info' : 'ok');
          else if (!klaar.length && open.length && !stil) meld(t('Versturen mislukt. Probeer het zo meteen opnieuw.'), 'fout');
        } finally { wachtrijBezig = null; toonWachtend(); }
      })();
      return wachtrijBezig;
    }
    function voegVernieuwKnopToe(){
      const button=document.createElement('button');button.type='button';button.className='knop knop--stil';button.textContent=t('Overzicht vernieuwen');
      button.onclick=async()=>{button.disabled=true;try{await laadDag();render();meld(t('Je overzicht is vernieuwd.'), 'ok');}catch(error){button.disabled=false;meld(t('Overzicht vernieuwen mislukt: {fout}', {fout:error.message}), 'fout');voegVernieuwKnopToe();}};
      $('melding').append(button);
    }

    // --- render --------------------------------------------------------------
    function zetOndertitel() {
      // De datum staat al in de dagtitel (Vandaag/Gisteren/…); hier alleen nog status.
      const configured = Object.values(TARGETS).some(v => v !== null);
      const status = !targetsLoaded ? t('Doelen laden…')
        : configured ? ''
        : kompasEnabled ? t('Nog geen voedingsdoelen. Stel ze hieronder zelf in.')
        : t('Nog geen voedingsdoelen van je coach');
      $('ondertitel').textContent = status;
      $('ondertitel').hidden = !status;
      zetDagKop();
    }

    // --- dag-wissel ----------------------------------------------------------
    function zetDagKop() {
      const titel = dag === vandaag ? t('Vandaag')
        : dag === dagPlus(vandaag, -1) ? t('Gisteren')
        : dag === MORGEN ? t('Morgen')
        : (() => {
            const kort = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone:'Europe/Brussels' })
              .format(new Date(dag + 'T12:00:00'));
            return kort.charAt(0).toUpperCase() + kort.slice(1);
          })();
      $('dag-titel').textContent = titel;
      $('dag-verder').disabled = dag >= MORGEN;
      $('dag-vandaag').hidden = dag === vandaag;
    }

    // Een andere dag (13/11): de lijst schuift in beeld van de kant waar de klant naartoe gaat. Is er van die dag
    // nog niets bekend, dan blijft de vorige gedimd staan tot de server antwoordt; zo flitst er geen lege dag
    // voorbij. Duurt dat antwoord te lang, dan komt de lege dag er toch, zoals vroeger. De totalen blijven staan
    // en lopen door naar hun nieuwe stand.
    const DAG_WACHT_MS = 1200;
    let dagBeurt = 0;
    async function gaNaarDag(doel) {
      if (doel > MORGEN || doel === dag) return;
      const kant = doel > dag ? 1 : -1, beurt = ++dagBeurt;
      const lijst = $('maaltijden'), top = $('totalen');
      dag = doel;
      dagRefreshRequired = false;
      meld('');
      const cache = leesCache();
      dagRijen = cache || [];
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
      if (!getoond) toon();
      else if (gelukt) render();
      if (!gelukt && cache && await zonderVerbinding()) {
        // Zonder verbinding en de dag staat op het toestel: de balk bovenaan zegt van wanneer, geen foutmelding.
        if (beurt === dagBeurt) meldDagVanToestel();
      } else if (!gelukt) {
        meld(cache
          ? t('Kon deze dag niet verversen — je ziet de laatst bekende gegevens.')
          : t('Dag laden mislukt. Controleer je verbinding en probeer opnieuw.'), 'fout');
        voegVernieuwKnopToe();
      }
    }
    $('dag-terug').addEventListener('click', () => gaNaarDag(dagPlus(dag, -1)));
    $('dag-verder').addEventListener('click', () => gaNaarDag(dagPlus(dag, 1)));
    $('dag-vandaag').addEventListener('click', () => gaNaarDag(vandaag));

    const BALK_LABEL = { eiwit: t('Eiwit'), kh: t('Koolhydraten'), vet: t('Vet'), vezels: t('Vezels') };
    const KCAL_OMTREK = Math.round(2 * Math.PI * 52 * 100) / 100;
    function renderTotalen(items) {
      // De getallen in de ring volgen de taal: 1.850 in het Nederlands, 1,850 in het Engels.
      const tot = dagRefreshRequired ? null : totalen(items);
      const stand = tot ? dagStand(tot, TARGETS) : null;
      const doelK = TARGETS.kcal, dial = $('kcal-dial'), vul = $('kcal-vul');
      if (!stand) {
        $('kcal-groot').textContent = '—'; $('kcal-label').textContent = t('totaal onbekend');
        $('kcal-doel').textContent = doelK === null ? '—' : toonGetal(rond(doelK));
        $('kcal-gegeten').textContent = '—';
        dial.dataset.tone = 'neutral';
        dial.setAttribute('aria-label', t('Kcal: totaal tijdelijk onbekend'));
        vul.style.strokeDashoffset = KCAL_OMTREK;
      } else {
        const { gegeten, doel, rest, deel, toon } = stand.kcal;
        $('kcal-gegeten').textContent = toonGetal(gegeten);
        if (doel === null) {
          $('kcal-doel').textContent = t('geen doel');
          $('kcal-groot').textContent = toonGetal(gegeten);
          $('kcal-label').textContent = t('kcal gegeten');
          dial.dataset.tone = 'neutral';
          dial.setAttribute('aria-label', t('Kcal: {gegeten} gegeten, geen doel ingesteld', { gegeten }));
          vul.style.strokeDashoffset = KCAL_OMTREK;
        } else {
          $('kcal-doel').textContent = toonGetal(doel);
          $('kcal-groot').textContent = toonGetal(Math.abs(rest));
          $('kcal-label').textContent = rest >= 0 ? t('kcal over') : t('kcal te veel');
          dial.dataset.tone = toon;
          dial.setAttribute('aria-label', rest >= 0
            ? t('Kcal: {gegeten} van {doel} gegeten, {rest} over', { gegeten, doel, rest: Math.abs(rest) })
            : t('Kcal: {gegeten} van {doel} gegeten, {rest} te veel', { gegeten, doel, rest: Math.abs(rest) }));
          vul.style.strokeDashoffset = KCAL_OMTREK * (1 - deel);
        }
      }
      for (const k of ['eiwit', 'kh', 'vet', 'vezels']) {
        const balk = $(`balk-${k}`), tekst = $(`bt-${k}`), vulEl = $(`bv-${k}`);
        if (!stand) { tekst.textContent = '—'; vulEl.style.width = '0%'; balk.dataset.tone = 'neutral'; continue; }
        const { gegeten: w, doel, procent, toon } = stand[k];
        tekst.textContent = doel === null ? `${w} g` : `${w} / ${doel} g`;
        vulEl.style.width = `${procent}%`;
        // Vezels boven het doel is goed (groen); de andere macro's kleuren pas als ze erover gaan.
        balk.dataset.tone = toon === 'neutraal' ? 'neutral' : toon;
        balk.setAttribute('aria-label', doel === null
          ? t('{naam}: {gram} gram, geen doel ingesteld', { naam: BALK_LABEL[k], gram: w })
          : t('{naam}: {gram} gram van {doel} gram', { naam: BALK_LABEL[k], gram: w, doel }));
      }
    }

    let netToegevoegd = null;
    function renderMaaltijden(items) {
      const root = $('maaltijden');
      const oplichten = netToegevoegd; netToegevoegd = null;
      let nieuweKaart = null;
      root.innerHTML = '';
      // De eerstvolgende lege maaltijd krijgt de gouden plus (opstelling van Max, 31/10).
      const eersteLeeg = MAALTIJDEN.find((m) => !items.some((it) => it.maaltijd === m));
      for (const m of MAALTIJDEN) {
        const mItems = items.filter((it) => it.maaltijd === m);
        const tot = totalen(mItems);
        const sectie = document.createElement('section');
        sectie.className = 'kaart maaltijd-kaart';
        const sub = dagRefreshRequired ? t('Totaal onbekend') : mItems.length ? meervoud(mItems.length, '{kcal} kcal · {n} item', '{kcal} kcal · {n} items', { kcal: rond(tot.kcal) }) : t('Nog te loggen');
        const namen = mItems.map((it) => it.name || '?').join(' · ');
        const plus = (accent) => `<button type="button" class="maaltijd-plus${accent ? ' accent' : ''}" data-toevoegen="${m}" aria-label="${t('Toevoegen aan {maaltijd}', { maaltijd: MAALTIJD_LABEL[m].toLowerCase() })}">+</button>`;
        sectie.innerHTML = mItems.length
          ? `<details>
              <summary class="maaltijd-kop">
                <span class="maaltijd-info"><span class="maaltijd-naam">${MAALTIJD_LABEL[m]}</span><span class="maaltijd-sub">${sub}</span><span class="maaltijd-items">${escapeHtml(namen)}</span></span>
                ${plus(false)}
              </summary>
              <div data-items></div>
            </details>`
          : `<div class="maaltijd-kop">
              <span class="maaltijd-info"><span class="maaltijd-naam">${MAALTIJD_LABEL[m]}</span><span class="maaltijd-sub leeg">${sub}</span></span>
              ${plus(m === eersteLeeg)}
            </div>`;
        // Engels: de items uit de voedingslijst met hun Engelse naam (de regel hierboven blijft de Nederlandse).
        if (lijstInEngels && mItems.length) sectie.querySelector('.maaltijd-items').textContent = mItems.map((it) => gelogdeNaam(it) || '?').join(' · ');
        if (m === oplichten) nieuweKaart = sectie;
        const lijst = sectie.querySelector('[data-items]');
        if (!lijst) { root.appendChild(sectie); continue; }
        for (const it of mItems) {
          const bronKey = String(it.source || '').toLowerCase();
          const bron = {mdk:'MDK-voedingsdatabase',off:'Open Food Facts',manual:'Zelf ingevuld',openai:'Fotoschatting',saved:'Mijn maaltijden',claude:'Fotoschatting',scherm:'Schermafbeelding',kookboek:'MDK-kookboek'}[bronKey] || 'Bron onbekend';
          const rij = document.createElement('div');
          rij.className = it.wacht ? 'item-rij item-rij--wacht' : 'item-rij';
          rij.innerHTML = `
            <div class="item-icoon">${icoonVoor(it.name)}</div>
            <div class="item-info">
              <div class="item-naam">${escapeHtml(it.name || '?')}</div>
              <div class="item-meta">
                <span>${it.grams ? `${rond(it.grams)}g` : t('1 portie')}</span><span>·</span>
                <span>${t('{eiwit}g E', { eiwit: rond1(it.eiwit || 0) })}</span><span>·</span>
                <span class="bron-badge ${bronKey === 'mdk' ? 'mdk' : ''}">${escapeHtml(t(bron))}</span>
                ${it.photoAssetId ? `<a href="/app/foto.html?log=${encodeURIComponent(it.rijId)}&amp;date=${encodeURIComponent(it.logDate)}&amp;item=${it.itemIndex}" aria-label="${it.name ? t('Bekijk foto van {naam}', { naam: escapeHtml(it.name) }) : t('Bekijk foto van deze maaltijd')}" style="color:var(--accent);min-height:44px;display:inline-flex;align-items:center;">${t('Foto bekijken')}</a>` : ''}
              </div>
            </div>
            <div class="item-kcal">${rond(it.kcal || 0)}</div>
            <button class="item-del" data-del ${it.photoAssetId ? `data-photo-delete-log="${escapeHtml(String(it.rijId))}" ${photoDeletions.has(String(it.rijId))?'disabled':''}` : ''} aria-label="${it.photoAssetId ? t('Verwijder {naam} en foto', { naam: escapeHtml(it.name || t('item')) }) : t('Verwijder {naam}', { naam: escapeHtml(it.name || t('item')) })}">&times;</button>
          `;
          if (lijstInEngels && it.name && gelogdeNaam(it) !== it.name) {
            rij.querySelector('.item-naam').textContent = gelogdeNaam(it);
            if (!it.photoAssetId) rij.querySelector('[data-del]').setAttribute('aria-label', t('Verwijder {naam}', { naam: gelogdeNaam(it) }));
          }
          rij.querySelector('[data-del]').addEventListener('click', async (e) => {
            if (it.photoAssetId) { await verwijderFotoMaaltijd(it); return; }
            const knop = e.currentTarget;
            knop.disabled = true;
            try {
              await verwijderItem(it.rijId, it.itemIndex);
              render();
              meld(t('Item verwijderd.'), 'ok');
            } catch (err) {
              knop.disabled = false;
              if (await zonderVerbinding()) meld(t('Geen verbinding. Verwijderen kan zodra je weer verbinding hebt.'), 'info');
              else meld(t('Verwijderen mislukt: {fout}', { fout: err.message }), 'fout');
            }
          });
          lijst.appendChild(rij);
        }
        root.appendChild(sectie);
      }
      // De maaltijd die er net iets bij kreeg, licht even op (de kaart moet daarvoor op de pagina staan).
      if (nieuweKaart) markeerNieuw(nieuweKaart);
      root.querySelectorAll('[data-toevoegen]').forEach((b) => {
        // De plus zit in een <summary>: zonder preventDefault klapt de kaart ook open.
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openActies(b.dataset.toevoegen); });
      });
    }

    function render() {
      const items = alleItems();
      renderTotalen(items);
      renderMaaltijden(items);
    }

    // Accessible stacked dialogs: only the top dialog remains interactive.
    const modalStack = [];
    const modalTriggers = new Map();
    const previousInert = new Map();
    let previousOverflow = '';
    const modalLabels = {'modal-acties': 'Toevoegen aan maaltijd', 'modal-zoek': 'Voeding zoeken', 'modal-maaltijden': 'Mijn maaltijden', 'modal-eigen': 'Eigen maaltijd toevoegen', 'modal-portie': 'Portie aanpassen', 'modal-photo-delete':'Maaltijd en foto verwijderen', 'modal-doelen':'Voedingsdoelen aanpassen'};
    // De namen van de vensters hierboven staan in het Nederlands; ze gaan door t() waar ze op het venster komen.
    const focusable = modal => [...modal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')].filter(el => el.getClientRects().length);
    function syncModals() {
      const top = modalStack.at(-1);
      document.querySelectorAll('.modal-achter').forEach(modal => {
        const active = modal.id === top;
        modal.setAttribute('aria-hidden',String(!active));
        modal.querySelector('.modal').setAttribute('aria-modal',String(active));
      });
      for(const child of document.body.children) {
        if(top) {if(!previousInert.has(child))previousInert.set(child,child.inert);child.inert=child.id !== top;}
        else if(previousInert.has(child))child.inert=previousInert.get(child);
      }
      if(!top){previousInert.clear();document.body.style.overflow=previousOverflow;}
    }
    function focusModal(modal) {
      const first=focusable(modal)[0] || modal.querySelector('.modal');
      first.focus({preventScroll:true});
    }
    function openModal(id) {
      const modal=document.getElementById(id);
      if(!modalStack.includes(id)) {
        if(!modalStack.length)previousOverflow=document.body.style.overflow;
        const trigger=document.activeElement;
        modalTriggers.set(id,{element:trigger,exerciseIndex:trigger?.dataset?.exerciseIndex});
        modalStack.push(id);
      }
      const dialog=modal.querySelector('.modal');
      dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label',t(modalLabels[id]));dialog.tabIndex=-1;
      document.activeElement?.blur();
      modal.classList.add('actief');
      document.body.style.overflow='hidden';
      syncModals();focusModal(modal);
    }
    function sluitModal(id) {
      const index=modalStack.indexOf(id);if(index===-1)return;
      document.activeElement?.blur();
      const closing=modalStack.splice(index);
      if(closing.includes('modal-photo-delete'))photoDeleteConfirmation.cancel();
      closing.forEach(key=>document.getElementById(key).classList.remove('actief'));
      const trigger=modalTriggers.get(id);closing.forEach(key=>modalTriggers.delete(key));
      syncModals();
      queueMicrotask(()=>{
        const top=modalStack.at(-1);
        let target=trigger?.element;
        if(!target?.isConnected && trigger?.exerciseIndex !== undefined)target=document.querySelector(`[data-exercise-index="${trigger.exerciseIndex}"]`);
        if(target?.isConnected && !target.closest('[inert]') && (!top || document.getElementById(top).contains(target)))target.focus({preventScroll:true});
        else if(top)focusModal(document.getElementById(top));
        else {const main=document.querySelector('main');main.tabIndex=-1;main.focus({preventScroll:true});}
      });
      // Een ingrediënt kiezen (kiesIngredient): staat er na dit sluiten geen venster van het zoeken meer, dan koos de
      // klant niets. Pas een tel later nakijken: een tik op een resultaat sluit het zoekvenster en opent meteen het
      // portievenster.
      if(keuze)queueMicrotask(()=>{if(keuze&&modalStack.length<=keuze.diepte)rondKeuzeAf(null);});
    }
    // Zoeken en Mijn maaltijden blijven boven het toetsenbord staan (zoek-blad.js).
    volgZoekBladen([document.getElementById('modal-zoek'),document.getElementById('modal-maaltijden')]);
    document.querySelectorAll('.modal-achter').forEach(modal=>{
      modal.querySelector('.modal').setAttribute('role','dialog');
      modal.querySelector('.modal').setAttribute('aria-label',t(modalLabels[modal.id]));
      modal.addEventListener('click',event=>{
        if(event.target===modal || event.target.closest('[data-sluit]')){sluitModal(modal.id);}
      });
    });
    document.addEventListener('keydown',event=>{
      const id=modalStack.at(-1);if(!id)return;
      if(event.key==='Escape'){event.preventDefault();sluitModal(id); return;}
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
            .then((r) => { if (!r.ok) throw new Error(t('voedingsdatabase niet bereikbaar')); return r.json(); }),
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
    function heropenZoek() {
      $('zoek-invoer').value = '';
      $('zoek-resultaten').innerHTML = '';
      tekenOpbouw();
      openModal('modal-zoek');
      setTimeout(() => $('zoek-invoer').focus(), 60);
    }
    function tekenOpbouw() {
      const el = $('opbouw-banner');
      // Tijdens het samenstellen is dit het maaltijd-tabblad: de eigen-maaltijdknop hoort er dan niet.
      // Kiest de klant een ingrediënt voor een maaltijd die hij nakijkt (keuze), dan geldt hetzelfde, en een
      // maaltijd in opbouw wacht onzichtbaar tot hij daarmee klaar is.
      $('knop-eigen-maaltijd').hidden = Boolean(opbouw) || Boolean(keuze);
      if (!opbouw || keuze) { el.hidden = true; el.innerHTML = ''; return; }
      const kcal = rond(opbouw.items.reduce((n, it) => n + (Number(it.kcal) || 0), 0));
      el.hidden = false;
      el.innerHTML = `
        <p class="opbouw-kop">${meervoud(opbouw.items.length, 'Maaltijd in opbouw · {n} item · {kcal} kcal', 'Maaltijd in opbouw · {n} items · {kcal} kcal', { kcal })}</p>
        <div class="opbouw-items">${opbouw.items.map((it) => `<div class="opbouw-item"><span>${escapeHtml(it.name)}</span><span class="opbouw-item-meta">${it.grams ? `${escapeHtml(String(it.grams))} g` : '1 portie'} · ${rond(it.kcal)} kcal</span></div>`).join('')}</div>
        <label for="opbouw-naam">${t('Naam van je maaltijd')}</label>
        <input type="text" id="opbouw-naam" maxlength="200" placeholder="${t('Bv. ontbijtbowl')}" autocomplete="off">
        <label class="remember-meal"><input id="opbouw-bewaren" type="checkbox" ${opbouw.bewaren !== false ? 'checked' : ''}> ${t('Bewaar ook in Mijn maaltijden')}</label>
        <button class="knop" type="button" id="opbouw-opslaan">${t('Maaltijd toevoegen aan dag')}</button>
        <button class="knop knop--stil" type="button" id="opbouw-stop">${t('Maaltijd annuleren')}</button>`;
      // Een test leest de regel met '1 portie' hierboven letterlijk. In het Engels komt de vertaling er daarom
      // hier in; de naam van het item ernaast blijft onaangeroerd.
      if (taal() !== 'nl') el.querySelectorAll('.opbouw-item-meta').forEach((meta) => {
        if (meta.textContent.startsWith('1 portie ·')) meta.textContent = t('1 portie') + meta.textContent.slice('1 portie'.length);
      });
      // Een item uit de voedingslijst staat in het Engels met zijn Engelse naam in het mandje; bewaard blijft de Nederlandse.
      if (lijstInEngels) el.querySelectorAll('.opbouw-item').forEach((rij, i) => { rij.firstElementChild.textContent = gelogdeNaam(opbouw.items[i]); });
      const naam = $('opbouw-naam');
      naam.value = opbouw.naam || '';
      naam.addEventListener('input', () => { opbouw.naam = naam.value; });
      $('opbouw-bewaren').addEventListener('change', (e) => { opbouw.bewaren = e.target.checked; });
      $('opbouw-stop').addEventListener('click', () => { opbouw = null; tekenOpbouw(); });
      $('opbouw-opslaan').addEventListener('click', bewaarOpbouw);
    }
    async function bewaarOpbouw() {
      if (!opbouw || !opbouw.items.length) return;
      const knop = $('opbouw-opslaan');
      knop.disabled = true;
      knop.textContent = t('Bezig…');
      const naam = (opbouw.naam || '').trim() || opbouw.items.map((it) => it.name).join(', ').slice(0, 200);
      const data = { datum: dag, maaltijd: opbouw.maaltijd, items: opbouw.items, photoUrl: null, remember: opbouw.bewaren !== false, name: naam };
      try {
        const wacht = await voegRijToe(data);
        opbouw = null;
        tekenOpbouw();
        sluitModal('modal-zoek');
        render();
        meldBewaard(wacht, t('Maaltijd opgeslagen.'));
      } catch (err) {
        knop.disabled = false;
        knop.textContent = t('Maaltijd toevoegen aan dag');
        meld(t('Opslaan mislukt: {fout}', { fout: err.message }), 'fout');
      } finally { toonWachtend(); }
    }

    // --- een ingrediënt kiezen voor een maaltijd die de klant nakijkt (30/11/2026) ---------------------------
    // Na een foto of een beschrijving kijkt de klant de herkende ingrediënten na. Met "Ingrediënt toevoegen" opent
    // dat blad dit zoekvenster: wat de klant hier kiest (een voedingsmiddel, een merkproduct of een recept, met zijn
    // portie), gaat terug naar die lijst in plaats van naar de dag. `keuze` is de lopende vraag van het blad: wie
    // het antwoord krijgt (klaar) en hoeveel vensters er al openstonden toen het zoeken begon (diepte, gewoonlijk 0).
    // Sluit de klant het zoeken zonder te kiezen, dan krijgt het blad null en staat de lijst er weer zoals ze was.
    let keuze = null;
    function kiesIngredient() {
      if (keuze) return Promise.resolve(null);
      return new Promise((klaar) => {
        keuze = { klaar, diepte: modalStack.length };
        // Het zoekvenster neemt de plaats in van het blad dat net sloot: zijn achtergrond staat er meteen (vloei.css).
        $('modal-zoek').classList.add('na-blad');
        heropenZoek();
        if (db && !receptenGeladen) dbBelofte = null;
        laadDb().catch(() => {});
      });
    }
    // Rondt de keuze af: wat er van het zoeken nog openstaat gaat dicht, en het blad krijgt het ingrediënt (of null).
    function rondKeuzeAf(item) {
      const lopend = keuze;
      if (!lopend) return;
      keuze = null;
      $('modal-zoek').classList.remove('na-blad');
      if (modalStack.length > lopend.diepte) sluitModal(modalStack[lopend.diepte]);
      lopend.klaar(item);
    }

    // --- zoekflow ------------------------------------------------------------
    let zoekDebounce = null;
    function openZoek(maaltijd) {
      pendingMaaltijd = maaltijd || raadMaaltijd();
      $('zoek-invoer').value = '';
      $('zoek-resultaten').innerHTML = '';
      tekenOpbouw();
      openModal('modal-zoek');
      setTimeout(() => $('zoek-invoer').focus(), 60);
      // Laadden de recepten eerder niet, dan nu opnieuw; intussen zoekt de klant in wat er al is.
      if (db && !receptenGeladen) dbBelofte = null;
      laadDb().catch(() => {}); // alvast warm; fouten tonen we pas bij een echte zoekopdracht
    }

    // --- acties achter de plus (opstelling Max, 31/10) -----------------------
    // Foto, zoeken en beschrijven verschijnen pas na een tik op de plus van een
    // maaltijd. De keuze sluit dit venster voor de gekozen flow opent (capture).
    let actieMaaltijd = null;
    function openActies(maaltijd) {
      actieMaaltijd = maaltijd || raadMaaltijd();
      $('acties-titel').textContent = t('Toevoegen aan {maaltijd}', { maaltijd: MAALTIJD_LABEL[actieMaaltijd].toLowerCase() });
      openModal('modal-acties');
    }
    document.getElementById('modal-acties').addEventListener('click', (e) => {
      if (e.target.closest('.knop')) sluitModal('modal-acties');
    }, true);
    $('knop-zoek').addEventListener('click', () => openZoek(actieMaaltijd || raadMaaltijd()));
    $('knop-zoek').disabled=false;

    // --- eigen maaltijd ------------------------------------------------------
    // Staat los van de zoekdatabank: dit blijft in de persoonlijke bibliotheek van deze klant.
    const eigenVelden = ['naam','gram','kcal','eiwit','kh','vet','vezels'];
    function openEigen() {
      for (const veld of eigenVelden) $(`eigen-${veld}`).value = '';
      $('eigen-melding').textContent = '';
      $('eigen-melding').className = 'melding';
      openModal('modal-eigen');
      setTimeout(() => $('eigen-naam').focus(), 60);
    }
    $('knop-eigen-maaltijd').addEventListener('click', openEigen);
    // Wie een veld corrigeert, hoort de oude foutmelding niet meer te zien staan.
    for (const veld of eigenVelden) $(`eigen-${veld}`).addEventListener('input', () => {
      const melding = $('eigen-melding');
      if (melding.classList.contains('melding--fout')) { melding.textContent = ''; melding.className = 'melding'; }
    });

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
      const melding = $('eigen-melding');
      if (gelezen.fout) { melding.className = 'melding melding--fout'; melding.textContent = gelezen.fout; return; }
      const knoppen = [$('eigen-bewaar'), $('eigen-bewaar-log')];
      knoppen.forEach(knop => knop.disabled = true);
      melding.className = 'melding melding--info';
      melding.textContent = t('Bewaren…');
      try {
        await savePersonalMeal({ name: gelezen.naam, items: [gelezen.item] });
        sluitModal('modal-eigen');
        if (daarnaLoggen) {
          const item = gelezen.item;
          openPortie({
            name: item.name,
            portie: { grams: item.grams, unit: 'g', display: `${item.grams} g` },
            macros: { kcal: item.kcal, eiwit: item.eiwit, vet: item.vet, kh: item.kh, vezels: item.vezels ?? 0 },
          });
        } else {
          sluitModal('modal-zoek');
          meld(t('{naam} staat nu in Mijn maaltijden.', { naam: gelezen.naam }), 'ok');
        }
      } catch (error) {
        melding.className = 'melding melding--fout';
        melding.textContent = error.message;
      } finally {
        knoppen.forEach(knop => knop.disabled = false);
      }
    }
    $('eigen-bewaar').addEventListener('click', () => bewaarEigen(false));
    $('eigen-bewaar-log').addEventListener('click', () => bewaarEigen(true));

    $('zoek-invoer').addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(zoekDebounce);
      if (q.length < 2) {
        $('zoek-resultaten').innerHTML = '';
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
      const eerste = $('zoek-resultaten').querySelector('.zoek-rij') || $('knop-merk');
      if (eerste) eerste.click();
    });

    async function doeZoek(q) {
      const el = $('zoek-resultaten');
      try {
        if (!db) {
          el.innerHTML = `<div class="zoek-leeg">${t('Database laden…')}</div>`;
          await laadDb();
        }
        toonResultaten(q);
        // Tijdens het typen staan de resultaten meteen onder het zoekvak, niet onder de knoppen erboven.
        toonResultatenBovenaan($('zoek-lijst'), el);
      } catch (err) {
        el.innerHTML = `<div class="zoek-leeg">${t('Zoeken mislukt: {fout}', { fout: escapeHtml(err.message) })}</div>`;
      }
    }

    function zoekRij(item) {
      const merk = item.source === 'off', recept = item.source === 'kookboek';
      const kies = () => recept ? openReceptPortie(item.recept) : openPortie(item);
      const rij = document.createElement('div');
      rij.className = 'zoek-rij';rij.tabIndex=0;rij.setAttribute('role','button');const wat = { naam: toonNaam(item), kcal: rond(item.macros.kcal) };
      rij.setAttribute('aria-label',merk ? t('{naam}, {kcal} kcal, uit Open Food Facts, portie kiezen', wat) : recept ? t('{naam}, {kcal} kcal, recept uit het MDK-kookboek, portie kiezen', wat) : t('{naam}, {kcal} kcal, portie kiezen', wat));
      rij.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();kies();}});
      rij.innerHTML = `
        <div class="item-icoon">${icoonVoor(item.name)}</div>
        <div class="zoek-info">
          <div class="zoek-naam">${escapeHtml(item.name)}</div>
          <div class="zoek-meta">${t('{portie} · {kcal} kcal · {eiwit}g E', { portie: escapeHtml(item.portie?.display || ''), kcal: rond(item.macros.kcal), eiwit: rond1(item.macros.eiwit) })}</div>
        </div>
        <span class="bron-badge ${merk ? '' : 'mdk'}">${merk ? 'off' : recept ? 'kookboek' : 'mdk'}</span>
      `;
      // Het merkje van een recept: een test leest de regel hierboven letterlijk, dus de vertaling komt hier.
      if (recept) rij.querySelector('.bron-badge').textContent = t('kookboek');
      // Een item uit de voedingslijst toont in het Engels zijn Engelse naam; het pictogram volgt de Nederlandse.
      if (item.en) rij.querySelector('.zoek-naam').textContent = toonNaam(item);
      rij.addEventListener('click', kies);
      return rij;
    }

    // --- merkproducten: Open Food Facts via onze server, pas na een tik -------
    // OFF laat maar 10 zoekopdrachten per minuut toe voor alle klanten samen; zoeken tijdens het typen
    // zou ons laten blokkeren. Daarom een knop, en elk antwoord blijft in deze pagina bewaard.
    const merkGeheugen = new Map();
    const MERK_DRUK = t('Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw of vul het etiket zelf in.');
    function kop(tekst) { const p = document.createElement('p'); p.className = 'zoek-kop'; p.textContent = tekst; return p; }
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
      if (treffers.length) {
        if (merk) el.appendChild(kop(t('MDK-voedingsdatabank')));
        for (const item of treffers) el.appendChild(zoekRij(item));
      } else if (!merk) {
        el.innerHTML = `<div class="zoek-leeg">${t('Geen resultaten in de MDK-voedingsdatabank.')}</div>`;
      }
      if (!merk) { el.appendChild(merkKnop(q)); return; }
      el.appendChild(kop(t('Merkproducten')));
      if (merk.bezig) { el.appendChild(merkMelding(t('Merkproducten zoeken…'))); return; }
      if (merk.fout) { el.appendChild(merkMelding(merk.fout)); el.appendChild(merkKnop(q, t('Opnieuw proberen'))); return; }
      const status = merk.data.status;
      if (status === 'busy' || status === 'down') { el.appendChild(merkMelding(MERK_DRUK)); el.appendChild(merkKnop(q, t('Opnieuw proberen'))); return; }
      if (!merkItems.length) { el.appendChild(merkMelding(t('Geen merkproduct gevonden voor "{q}". Probeer de streepjescode, of vul het etiket zelf in.', { q }))); return; }
      for (const item of merkItems) el.appendChild(zoekRij(item));
      const noot = document.createElement('p');
      noot.className = 'merk-noot';
      noot.textContent = t('Uit Open Food Facts (ODbL), ingevuld door gebruikers. Kijk de waarden na op het etiket.');
      el.appendChild(noot);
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
    function openStreepjescode() {
      $('streepjescode-invoer').value = '';
      $('streepjescode-foto').value = '';
      streepjesMelding('');
      openModal('modal-streepjescode');
    }
    let streepjesBezig = false;
    function streepjesKnoppen(aan) {
      streepjesBezig = !aan;
      $('streepjescode-scan').disabled = !aan;
      $('streepjescode-zoek').disabled = !aan;
    }
    async function zoekStreepjescode(invoer) {
      if (streepjesBezig) return;
      const code = schoneCode(invoer);
      if (!geldigeStreepjescode(code)) { streepjesMelding(t('Deze streepjescode klopt niet. Kijk de cijfers na.'), 'fout'); return; }
      streepjesKnoppen(false);
      streepjesMelding(t('Product opzoeken…'));
      try {
        const data = await lookupBarcode(code);
        if (data.status === 'ok' && data.item) {
          sluitModal('modal-streepjescode');
          openPortie(data.item);
          return;
        }
        if (data.status === 'not_found') streepjesMelding(t('Dit product staat niet in Open Food Facts. Vul het etiket zelf in.'), 'info', true);
        else if (data.status === 'incomplete') streepjesMelding(t('Dit product staat in Open Food Facts zonder bruikbare voedingswaarden. Vul het etiket zelf in.'), 'info', true);
        else streepjesMelding(MERK_DRUK, 'fout', true);
      } catch (err) {
        streepjesMelding(err.message, 'fout', true);
      } finally {
        streepjesKnoppen(true);
      }
    }
    $('knop-streepjescode').addEventListener('click', openStreepjescode);
    $('streepjescode-zoek').addEventListener('click', () => zoekStreepjescode($('streepjescode-invoer').value));
    $('streepjescode-invoer').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); zoekStreepjescode(e.target.value); } });
    $('streepjescode-invoer').addEventListener('input', () => { if ($('streepjescode-melding').classList.contains('melding--fout')) streepjesMelding(''); });
    $('streepjescode-eigen').addEventListener('click', () => { sluitModal('modal-streepjescode'); openEigen(); });
    $('streepjescode-scan').addEventListener('click', () => $('streepjescode-foto').click());
    $('streepjescode-foto').addEventListener('change', async (e) => {
      const bestand = e.target.files?.[0];
      e.target.value = '';
      if (!bestand || streepjesBezig) return;
      streepjesKnoppen(false);
      streepjesMelding(t('Streepjescode lezen…'));
      let code = null;
      try {
        code = await leesStreepjescode(bestand);
      } catch {
        streepjesKnoppen(true);
        streepjesMelding(t('De foto kon niet gelezen worden. Typ de cijfers onder de streepjes over.'), 'fout');
        return;
      }
      streepjesKnoppen(true);
      if (!code) { streepjesMelding(t('Geen streepjescode gevonden op de foto. Neem de foto dichterbij en scherp, of typ de cijfers over.'), 'fout'); return; }
      $('streepjescode-invoer').value = code;
      await zoekStreepjescode(code);
    });

    // --- recept uit het MDK-kookboek: portie kiezen, toevoegen of bewaren ------
    // Zelfde opslag als een los item uit Zoeken, dus niet vanzelf in Mijn maaltijden: dat doet de knop
    // "Bewaar in Mijn maaltijden" in dit venster.
    function openReceptPortie(recept) {
      // Kiest de klant een ingrediënt voor een maaltijd die hij nakijkt (kiesIngredient), dan gaat het recept naar
      // die lijst. Dat ligt vast zolang dit venster openstaat: een tweede tik kan zo nooit nog iets naar de dag sturen.
      const voorLijst = Boolean(keuze);
      sluitModal('modal-zoek');
      toonReceptPortie({ inhoud: $('portie-inhoud'), recept, maaltijden: MAALTIJDEN, maaltijdLabels: MAALTIJD_LABEL, moment: pendingMaaltijd, inOpbouw: Boolean(opbouw) || voorLijst, zonderMoment: voorLijst,
        opMoment: (m) => { pendingMaaltijd = m; },
        opToevoegen: async (item, maaltijd) => {
          if (voorLijst) { rondKeuzeAf(item); return; }
          if (opbouw) {
            // Maaltijd in opbouw: het recept gaat in het mandje, terug naar zoeken voor het volgende.
            opbouw.items.push(item);
            opbouw.maaltijd = maaltijd;
            sluitModal('modal-portie');
            heropenZoek();
            return;
          }
          const wacht = await voegItemToe(item, maaltijd, false);
          sluitModal('modal-portie');
          render();
          meldBewaard(wacht, t('Opgeslagen.'));
        },
        opBewaren: (maaltijd) => savePersonalMeal(maaltijd) });
      openModal('modal-portie');
    }

    // --- portie-editor met live macro-herschaling ----------------------------
    function openPortie(item) {
      // Kiest de klant een ingrediënt voor een maaltijd die hij nakijkt (kiesIngredient), dan gaat dit product naar
      // die lijst. Dat ligt vast zolang dit venster openstaat: een tweede tik kan zo nooit nog iets naar de dag sturen.
      const voorLijst = Boolean(keuze);
      sluitModal('modal-zoek');
      const basisGram = Number(item.portie?.grams) || 100;
      const eenheid = item.portie?.unit === 'ml' ? 'ml' : 'g';
      // Baseline per 100: een merkproduct geeft die zelf mee (exact), anders volgen ze uit de standaardportie.
      const merk = item.source === 'off';
      const per100 = per100Van(item);
      const bewerk = {
        name: item.name,
        grams: basisGram,
        kcal: item.macros.kcal,
        eiwit: item.macros.eiwit,
        vet: item.macros.vet,
        kh: item.macros.kh,
        vezels: item.macros.vezels || 0,
        edited: false,
      };

      const inhoud = $('portie-inhoud');
      inhoud.innerHTML = `
        <p class="kicker">${escapeHtml(item.portie?.display || `${basisGram}${eenheid}`)} = ${rond(item.macros.kcal)} kcal</p>
        <div class="portie-kop">
          <h2>${escapeHtml(item.name)}</h2>
          <span class="portie-kcal" id="portie-kcal">${rond(bewerk.kcal)}</span>
        </div>
        <p class="portie-meta" id="portie-meta"></p>
        ${merk ? `<p class="merk-noot" style="margin:6px 0 0;">${t('Uit Open Food Facts. Kijk de waarden na op het etiket.')}</p>` : ''}
        <div class="portie-invoer">
          <input type="range" aria-label="${t('Portiegrootte in gram')}" id="portie-slider" min="10" max="500" step="5" value="${Math.min(500, Math.max(10, basisGram))}">
          <input type="number" aria-label="${t('Exact gewicht in gram')}" id="portie-getal" min="1" max="2000" step="1" inputmode="numeric" value="${basisGram}">
          <span class="portie-eenheid">${eenheid}</span>
        </div>
        <p class="modal-label">${t('Maaltijd')}</p>
        <div class="pills" id="portie-pills" role="group" aria-label="${t('Maaltijd')}">
          ${MAALTIJDEN.map((m) => `<button type="button" style="background:transparent;font:inherit;" aria-pressed="${m === pendingMaaltijd}" class="pill ${m === pendingMaaltijd ? 'actief' : ''}" data-maaltijd="${m}">${MAALTIJD_LABEL[m]}</button>`).join('')}
        </div>
        ${opbouw || voorLijst
          ? `<button class="knop" id="portie-opslaan">${t('Toevoegen aan maaltijd')}</button>`
          : `<button class="knop" id="portie-opslaan">${t('Toevoegen aan dag')}</button><button class="knop knop--stil" type="button" id="portie-maaltijd">${t('Maak een maaltijd')}</button>`}
      `;

      // Voor de lijst die de klant nakijkt: welke maaltijd dat is (ontbijt, lunch, ...), kiest hij in dat blad. De
      // keuze hier valt dus weg.
      if (voorLijst) { inhoud.querySelector('.modal-label').remove(); $('portie-pills').remove(); }
      // Engels: de Engelse naam in de kop. bewerk.name hierboven blijft de Nederlandse: die wordt bewaard.
      if (item.en) inhoud.querySelector('.portie-kop h2').textContent = toonNaam(item);

      const slider = $('portie-slider');
      const getal = $('portie-getal');
      const zetMeta = () => {
        $('portie-kcal').textContent = rond(bewerk.kcal);
        $('portie-meta').textContent =
          t('{eiwit}g eiwit · {kh}g KH · {vet}g vet · {vezels}g vezels', { eiwit: rond1(bewerk.eiwit), kh: rond1(bewerk.kh), vet: rond1(bewerk.vet), vezels: rond1(bewerk.vezels) });
      };
      const pasGramToe = (nieuw, bron) => {
        const portie = portieVan(per100, nieuw);
        nieuw = portie.grams;
        if (bron !== 'slider') slider.value = Math.min(500, Math.max(10, nieuw));
        if (bron !== 'getal') getal.value = nieuw;
        Object.assign(bewerk, portie);
        bewerk.edited = nieuw !== basisGram;
        zetMeta();
      };
      zetMeta();

      slider.addEventListener('input', () => pasGramToe(parseInt(slider.value, 10), 'slider'));
      getal.addEventListener('input', () => { if (getal.value !== '') pasGramToe(parseInt(getal.value, 10), 'getal'); });
      getal.addEventListener('blur', () => {
        if (getal.value === '' || parseInt(getal.value, 10) < 1) pasGramToe(bewerk.grams, 'blur');
      });
      getal.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('portie-opslaan').click(); });

      inhoud.querySelectorAll('#portie-pills .pill').forEach((p) => {
        p.addEventListener('click', () => {
          inhoud.querySelectorAll('#portie-pills .pill').forEach((x) => {x.classList.remove('actief');x.setAttribute('aria-pressed','false');});
          p.classList.add('actief');p.setAttribute('aria-pressed','true');
          pendingMaaltijd = p.dataset.maaltijd;
        });
      });

      // Item-vorm exact zoals loggen 1 (api/voeding-log normalised-items).
      const leesPortieItem = () => ({
        name: bewerk.name,
        grams: bewerk.grams,
        kcal: bewerk.kcal,
        eiwit: bewerk.eiwit,
        vet: bewerk.vet,
        kh: bewerk.kh,
        vezels: bewerk.vezels,
        source: merk ? 'off' : 'mdk',
        // OFF wordt door gebruikers ingevuld: minder zeker dan de eigen databank.
        confidence: merk ? 'medium' : 'high',
        edited: bewerk.edited,
        sourceId: merk ? item.code : null,
      });
      $('portie-opslaan').addEventListener('click', async () => {
        const knop = $('portie-opslaan');
        if (voorLijst) { rondKeuzeAf(leesPortieItem()); return; }
        if (opbouw) {
          // Maaltijd in opbouw: het item gaat in het mandje, terug naar zoeken voor het volgende.
          opbouw.items.push(leesPortieItem());
          opbouw.maaltijd = pendingMaaltijd;
          sluitModal('modal-portie');
          heropenZoek();
          return;
        }
        knop.disabled = true;
        knop.textContent = t('Bezig…');
        try {
          // Losse items niet meer in Mijn maaltijden; alleen 'Maak een maaltijd' bewaart daar.
          const wacht = await voegItemToe(leesPortieItem(), pendingMaaltijd, false);
          sluitModal('modal-portie');
          render();
          meldBewaard(wacht, t('Opgeslagen.'));
        } catch (err) {
          knop.disabled = false;
          knop.textContent = t('Toevoegen aan dag');
          meld(t('Opslaan mislukt: {fout}', { fout: err.message }), 'fout');
        }
      });
      // Whiteboard 31/10: vanuit dit scherm een maaltijd samenstellen en daarna
      // extra voedingsmiddelen blijven toevoegen.
      $('portie-maaltijd')?.addEventListener('click', () => {
        opbouw = { items: [leesPortieItem()], maaltijd: pendingMaaltijd, naam: '', bewaren: true };
        sluitModal('modal-portie');
        heropenZoek();
      });

      openModal('modal-portie');
      setTimeout(() => getal.focus(), 60);
    }

    // --- Kompas: datapaneel "Mijn voeding-data" met eigen doelen -------------
    let kompasPaneel = null;
    function doelenStatus() {
      const data = targetsRow?.data || {};
      const parts = KOMPAS_TARGET_FIELDS.map((field) => { const v = currentTargetValue(data, field); return v === '' ? null : `${t(field.label.split(' (')[0])} ${rond1(Number(v))} ${field.unit}`; }).filter(Boolean);
      return parts.length
        ? `${parts.join(' · ')} · ${targetsAuthoredByClient(targetsRow) ? t('door jou ingesteld') : t('ingesteld door je coach')}`
        : t('Nog geen voedingsdoelen. Stel ze zelf in; je coach ziet ze ook.');
    }
    function openDoelen() {
      const data = targetsRow?.data || {};
      $('kompas-targets-fields').innerHTML = KOMPAS_TARGET_FIELDS.map((field) => `<label>${escapeHtml(t(field.label))}<input name="${field.key}" type="number" inputmode="decimal" min="0" max="${field.max}" step="${field.step}" value="${escapeHtml(String(currentTargetValue(data, field)))}" placeholder="${t('Geen doel')}"></label>`).join('');
      const st = $('kompas-targets-status'); st.textContent = ''; delete st.dataset.error;
      $('kompas-targets-save').disabled = false;
      openModal('modal-doelen');
    }
    $('kompas-targets-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const knop = $('kompas-targets-save'), st = $('kompas-targets-status');
      if (knop.disabled) return;
      knop.disabled = true; st.textContent = t('Doelen opslaan…'); delete st.dataset.error;
      try {
        await saveKompasTargets(Object.fromEntries(new FormData($('kompas-targets-form'))));
        await laadTargets();
        sluitModal('modal-doelen');
        zetOndertitel(); render(); await kompasPaneel?.refresh();
        meld(t('Doelen opgeslagen. Je coach ziet de nieuwe versie ook.'), 'ok');
      } catch (err) {
        st.textContent = doelFout(err.message); st.dataset.error = 'true'; knop.disabled = false;
      }
    });
    async function initKompas() {
      const kompas = await getKompasAccess(sessie.user.id).catch(() => null);
      kompasEnabled = Boolean(kompas?.enabled);
      if (!kompasEnabled) return;
      kompasPaneel = await mountDataPanel({ root: $('kompas-datapaneel'), session: sessie, section: 'voeding', targets: { row: () => targetsRow, status: doelenStatus, onEdit: openDoelen } });
      $('doelen-boven').hidden = false;
      $('doelen-boven').addEventListener('click', openDoelen);
      if (location.hash === '#doelen') openDoelen();
    }

    // --- init ----------------------------------------------------------------
    zetOndertitel();
    const cache = leesCache();
    if (cache) { dagRijen = cache; render(); } // instant render, server ververst zo
    else render();
    // Wat nog wacht, staat er meteen bij: niet pas nadat de server geantwoord heeft (of niet antwoordde).
    toonWachtend();
    // Engels: zodra de Engelse namen van de voedingslijst er zijn, tekent de dag opnieuw met die namen.
    if (lijstInEngels) laadEngelseLijst().then((lijst) => { if (lijst) render(); });

    const [targetsRes, dagRes] = await Promise.allSettled([laadTargets(), laadDag()]);
    const weg = (targetsRes.status === 'rejected' || dagRes.status === 'rejected') && await zonderVerbinding();
    if (targetsRes.status === 'rejected') {
      meld(t('Doelen ophalen mislukt. Je dagtotalen blijven zichtbaar zonder doelvergelijking.'), 'fout');
    }
    // Zonder verbinding en de dag staat op het toestel: de balk bovenaan zegt van wanneer, geen foutmelding.
    if (dagRes.status === 'rejected' && cache && weg) meldDagVanToestel();
    else if (dagRes.status === 'rejected') {
      meld(cache
        ? t('Kon de dag niet verversen — je ziet de laatst bekende gegevens.')
        : t('Dag laden mislukt: {fout}', { fout: dagRes.reason?.message || t('onbekende fout') }), 'fout');
      voegVernieuwKnopToe();
    }
    zetOndertitel();
    render();
    // Wat nog in de wachtrij zit, gaat nu mee; komt de verbinding later terug, dan opnieuw.
    toonWachtend();
    if (wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).length) werkWachtrijBij({ stil: true });
    addEventListener('online', () => { if (wachtenden(outbox, sessie.user.id, { tabel: 'nutrition_logs' }).length) werkWachtrijBij({ stil: true }); });
    initKompas().then(zetOndertitel).catch(() => {});
    // De laatste dagen op het toestel (09/12/2026): één vraag voor het hele venster, zodat de klant zonder
    // verbinding ook de dagen ziet die hij niet opende. Het gebeurt na het laden en houdt niets tegen. De dag die
    // open staat, blijft van laadDag: zo overschrijft een trager antwoord geen wijziging van de klant.
    async function haalDagenOp() {
      const dagen = dagenVan(dagPlus(vandaag, -(DAGEN_OP_TOESTEL - 1)), MORGEN);
      const rijen = await listAllRecords('nutrition_logs', { userId: sessie.user.id, from: dagen[0], to: MORGEN });
      const klaar = [];
      for (const [eenDag, lijst] of Object.entries(perDag(rijen, dagen))) {
        if (eenDag === dag) continue;
        try { localStorage.setItem(CACHE_PREFIX + eenDag, JSON.stringify(lijst)); klaar.push(eenDag); } catch { /* vol/uit */ }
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
    if (dagRes.status === 'fulfilled') setTimeout(() => { haalDagenOp().catch(() => {}); haalLijstOp().catch(() => {}); }, 1500);
    const fotoBlad=createPhotoFlow({session:sessie,trigger:$('knop-foto'),datum:()=>dag,maaltijd:()=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,onSaved:async()=>{
      try{await laadDag();render();meld(t('Maaltijd en foto zijn opgeslagen.'), 'ok');}
      catch{dagRefreshRequired=true;render();meld(t('Maaltijd opgeslagen. Vernieuw het overzicht om je nieuwe totalen te zien.'), 'info');voegVernieuwKnopToe();}
    },onDeleted:()=>meld(t('Foto verwijderd. Er is niets aan je dag toegevoegd.'), 'ok')});
    // Zelfde afhandeling als de foto: dag herladen en de totalen meteen bijwerken.
    // Beide flows krijgen de maaltijd van de aangetikte plus mee (opstelling 31/10), en het zoekvenster van deze
    // pagina om een ingrediënt toe te voegen aan de lijst die de klant nakijkt (kiesIngredient).
    createMealTextFlow({session:sessie,trigger:$('knop-beschrijf'),datum:()=>dag,maaltijd:()=>actieMaaltijd,kiesIngredient,ingredientNaam:gelogdeNaam,onSaved:async()=>{
      try{await laadDag();render();meld(t('Maaltijd toegevoegd aan je dag.'), 'ok');}
      catch{dagRefreshRequired=true;render();meld(t('Maaltijd opgeslagen. Vernieuw het overzicht om je nieuwe totalen te zien.'), 'info');voegVernieuwKnopToe();}
    }});
    $('knop-beschrijf').disabled=false;
    // Mijn maaltijden: een bewaarde maaltijd kiezen en toevoegen aan de aangetikte maaltijd. Van hieruit kan de
    // klant ook een eigen maaltijd maken; die komt na het bewaren in deze lijst.
    createMijnMaaltijdenFlow({trigger:$('knop-maaltijden'),inhoud:$('maaltijden-inhoud'),maaltijden:MAALTIJDEN,maaltijdLabels:MAALTIJD_LABEL,maaltijd:()=>actieMaaltijd,
      open:()=>openModal('modal-maaltijden'),sluit:()=>{sluitModal('modal-maaltijden');render();meldBewaard(maaltijdWacht, t('Opgeslagen.'));},voegToe:async(...args)=>{maaltijdWacht=await voegMaaltijdToe(...args);return maaltijdWacht;},
      eigenMaaltijd:()=>{sluitModal('modal-maaltijden');pendingMaaltijd=actieMaaltijd||raadMaaltijd();openEigen();}});
    $('knop-maaltijden').disabled=false;
    const pageQuery=new URLSearchParams(location.search);
    // Een foto die elders begon (het MDK’tje, de check-in, de fotopagina) en waar de klant een ingrediënt bij wil: de
    // lijst opent hier met het zoekvenster erbij. Het adres wordt meteen opgeruimd, zodat vernieuwen dat niet herhaalt.
    if(pageQuery.get('foto')==='ingredient'){history.replaceState(null,'',location.pathname);fotoBlad.hervatIngredient();}
    if(pageQuery.get('foto')==='opgeslagen')meld(t('Maaltijd en foto zijn opgeslagen.'), 'ok');
    if(pageQuery.get('maaltijd')==='verwijderd')meld(dagRes.status==='rejected'?t('Maaltijd en foto verwijderd. Vernieuw de pagina voor je actuele totalen.'):t('Maaltijd en foto verwijderd. Je totalen zijn bijgewerkt.'), 'ok');
    ruimCacheOp();
    laadDb().catch(() => {}); // zoek-DB alvast op de achtergrond
  
