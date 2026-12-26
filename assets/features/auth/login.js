const $ = id => document.getElementById(id);
const coach = location.pathname.startsWith('/coach/');
// De taal van de klant (assets/ui/taal.js). Tot die module geladen is, en altijd aan de coach-kant, geeft t() de
// Nederlandse tekst terug.
let t = tekst => tekst;
const message = (text, error = false) => {
  $('melding').textContent = text;
  $('melding').className = `melding melding--${error ? 'fout' : 'info'}`;
  $('melding').setAttribute('role', error ? 'alert' : 'status');
  // De melding staat onder het formulier en valt op een iPhone vaak net onder de rand.
  if (error && text) $('melding').scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
};
const show = id => { for (const el of document.querySelectorAll('[data-step]')) el.hidden = el.id !== id; };
// Het inlogscherm van de klant in de gekozen taal. Nederlands is de standaard; de twee knoppen rechtsboven (NL en
// EN, sinds 19/11/2026) wisselen. Mislukt dit, dan blijft het scherm Nederlands en werkt het inloggen gewoon.
async function startTaal() {
  if (coach) return;
  try {
    const { t: vertaal, taal, taalKlaar, vertaalPagina } = await import('../../ui/taal.js');
    await taalKlaar();
    t = vertaal;
    vertaalPagina(document);
    const groep = document.querySelector('.taalknop--inlog');
    if (!groep) return;
    const { koppelTaalknop } = await import('../../ui/taalknop.js');
    // De knoppen staan al in de HTML, met Nederlands aangeduid: hier krijgen ze de gekozen taal en hun werking.
    groep.setAttribute('aria-label', t('Taal'));
    for (const knop of groep.querySelectorAll('button[data-taal]')) knop.setAttribute('aria-pressed', String(knop.dataset.taal === taal()));
    koppelTaalknop(groep, { meld: tekst => message(tekst, true) });
  } catch { /* het scherm blijft Nederlands */ }
}
// De taal bij het account (19/11/2026). Na het aanmelden, voor de eerste pagina van de app: koos de klant op dit
// scherm zelf een taal, dan wordt dat de taal van zijn account; anders neemt deze browser de taal van het account
// over. Zo staat de app meteen in de juiste taal, zonder herladen. Lukt het niet binnen twee seconden (geen
// verbinding), dan gaat de klant gewoon verder en probeert de app het zelf opnieuw.
async function volgTaalVanAccount() {
  if (coach) return;
  try {
    const { volgAccountTaal } = await import('../../ui/taal-account.js');
    await Promise.race([volgAccountTaal({ magHerladen: false }), new Promise(klaar => setTimeout(klaar, 2000))]);
  } catch { /* de taal van de browser blijft gelden */ }
}
// De taal laadt naast de rest; het scherm wacht er pas op vlak voor de eerste melding.
const taalStart = startTaal();
// Een veeg naar rechts gaat van de code of het wachtwoord terug naar het e-mailadres, zoals in de rest van de app.
if (!coach) import('../../ui/terugveeg.js').then(({ startTerugveeg }) => startTerugveeg({ inlog: true })).catch(() => {});
async function initialize() {
  // Finish the async runtime/Supabase module before evaluating its consumers.
  // Consumers must not read the client until runtime initialization finishes.
  // Keep initialization inside the error boundary.
  const { huidigeSessie, runtime } = await import('../../supabase.js');
  const { vraagCode, verifieerCode, logInMetWachtwoord, kiesWachtwoord, tweedeFactor } = await import('../../auth.js');
  const { MELDINGEN, ICOON_TIP, toonIcoonTip, opslagWerkt, leesVeilig, bewaarWachtendeCode, markeerTerug, leesWachtendeCode, wisWachtendeCode, meldingVoorReden } = await import('../../services/login-state.js');
  await taalStart;
  // Bij "Blokkeer alle cookies" gooit Safari al een fout bij het aanspreken van de opslag zelf.
  const opslag = (() => { try { return window.localStorage; } catch { return null; } })();
  const sessieOpslag = (() => { try { return window.sessionStorage; } catch { return null; } })();
  const opslagOk = opslagWerkt(opslag);
  // Het inlogscherm staat op zichzelf: een uitgelogde bezoeker heeft niets aan de
  // navigatiebalk, en de knoppen erin leiden toch terug naar deze pagina.
  if (!document.body.classList.contains('inlog-body')) {
    const { mountShell } = await import('../../ui/shell.js');
    await mountShell({ role: coach ? 'coach' : 'client' });
  }
  let busy = false;
  function toonCodestap(email) {
    $('code-email').textContent = email;
    $('code').value = '';
    // Op het inlogscherm van de klant zegt de stap zelf wat er gebeurt, zonder te verklappen of het adres bekend is.
    if (!coach) $('inlog-intro').hidden = true;
    show('stap-code');
  }
  // Het wachtwoordpad (24/11/2026), alleen op het inlogscherm van de klant: aanmelden met een wachtwoord, en een
  // eigen wachtwoord kiezen. Dat laatste is verplicht na een tijdelijk wachtwoord en vrijwillig via Account en gegevens
  // (?wachtwoord=kiezen). auth-core.js geeft de code van een fout; de melding staat hier letterlijk in t(...),
  // zodat het Engelse woordenboek ze kent.
  const WACHTWOORD_MELDING = {
    WACHTWOORD_LEEG: () => t('Vul je wachtwoord in.'),
    INVALID_CREDENTIALS: () => t('E-mailadres of wachtwoord klopt niet.'),
    LOGIN_FAILED: () => t('Inloggen is mislukt. Probeer opnieuw.'),
    TE_KORT: () => t('Kies een wachtwoord van minstens 8 tekens.'),
    TE_LANG: () => t('Kies een wachtwoord van hoogstens 72 tekens.'),
    NIET_GELIJK: () => t('De twee wachtwoorden zijn niet gelijk.'),
    SAME_PASSWORD: () => t('Kies een ander wachtwoord dan je huidige.'),
    WEAK_PASSWORD: () => t('Dit wachtwoord is te zwak. Kies een langer wachtwoord.'),
    REAUTH: () => t('Log eerst opnieuw in en probeer het dan nog eens.'),
    SAVE_FAILED: () => t('Je wachtwoord kon niet worden bewaard. Probeer opnieuw.'),
  };
  const wachtwoordFout = error => Object.hasOwn(WACHTWOORD_MELDING, error?.code) ? new Error(WACHTWOORD_MELDING[error.code]()) : error;
  let wachtwoordGekozen = false, versIngelogd = false, metWachtwoordIn = false, factorId = null;
  const wilKiezen = () => new URLSearchParams(location.search).get('wachtwoord') === 'kiezen';
  function toonKiesstap(tijdelijk) {
    $('inlog-intro').hidden = true;
    $('kies-uitleg').textContent = tijdelijk ? t('Kies nu je eigen wachtwoord. Je tijdelijke wachtwoord werkt daarna niet meer.') : t('Kies een wachtwoord om voortaan ook zonder mailcode in te loggen.');
    $('knop-niet-nu').hidden = tijdelijk;
    $('nieuw-wachtwoord').value = ''; $('herhaal-wachtwoord').value = '';
    show('stap-kies-wachtwoord');
  }
  function toonCoachKiesstap(verplicht) {
    $('inlog-intro').hidden = true;
    $('kies-uitleg').textContent = verplicht ? 'Kies een wachtwoord. Daarmee log je voortaan in, samen met de code uit je app.' : 'Kies een nieuw wachtwoord.';
    $('knop-niet-nu').hidden = verplicht;
    $('nieuw-wachtwoord').value = ''; $('herhaal-wachtwoord').value = '';
    show('stap-kies-wachtwoord'); $('nieuw-wachtwoord').focus();
  }
  function toonFactorCode(id) {
    factorId = id; $('inlog-intro').hidden = true; $('app-code').value = '';
    show('stap-factor-code'); $('app-code').focus();
  }
  async function toonCodeInstellen() {
    const nieuw = await tweedeFactor.startInstellen();
    factorId = nieuw.factorId; $('inlog-intro').hidden = true;
    $('qr-code').src = nieuw.qr; $('qr-geheim').textContent = nieuw.geheim.replace(/(.{4})/g, '$1 ').trim(); $('nieuwe-code').value = '';
    show('stap-code-instellen'); $('nieuwe-code').focus();
  }
  async function next({ naLogin = false } = {}) {
    const session = await huidigeSessie();
    if (!session) {
      // Wie een code aanvroeg en ondertussen zijn mail opende, kan iOS een herstarte app teruggeven.
      // Dan blijft de codestap staan: een nieuwe code zou de vorige ongeldig maken.
      const wacht = leesWachtendeCode(opslag);
      if (wacht && !wacht.terug) { toonCodestap(wacht.email); message(coach ? 'Vul de code uit je nieuwste mail hierboven in.' : ''); return; }
      show('stap-email'); return;
    }
    $('knop-uitloggen').hidden = false;
    // Met een tijdelijk wachtwoord binnen, of gekomen om een wachtwoord in te stellen: eerst die stap.
    const tijdelijk = session.user?.user_metadata?.wachtwoord_tijdelijk === true;
    if (!coach && !wachtwoordGekozen && (tijdelijk || wilKiezen())) { toonKiesstap(tijdelijk); return; }
    // Na een verse code laat ?na=login de volgende pagina zien dat een verdwenen sessie geen gewone uitlog is.
    const na = naLogin ? '?na=login' : '';
    if (!coach) { await volgTaalVanAccount(); location.href = (leesVeilig(sessieOpslag, 'mdk2-shared-meal') ? '/app/maaltijden.html' : '/app/') + na; return; }
    if (!['coach', 'admin'].includes(session.role)) throw new Error('Dit account heeft geen coachtoegang. Gebruik de client-app of wissel van account.');
    // Coaches en beheerders (26/11/2026): eerst een eigen wachtwoord, daarna altijd de code uit een app. Wie met zijn
    // wachtwoord binnenkwam, heeft er al een; wie met de mailcode kwam en nog nooit koos, moet nu kiezen.
    const zonderWachtwoord = session.user?.user_metadata?.wachtwoord_gekozen !== true && !metWachtwoordIn;
    if (!wachtwoordGekozen && (zonderWachtwoord || wilKiezen())) { toonCoachKiesstap(zonderWachtwoord); return; }
    const stand = await tweedeFactor.stand();
    if (stand.niveau !== 'aal2') {
      if (stand.actief) toonFactorCode(stand.actief.id);
      else await toonCodeInstellen();
      return;
    }
    location.href = '/coach/' + na;
  }

  // De knoppen die van de code of het wachtwoord terug naar het e-mailadres gaan (data-veeg: een veeg naar rechts drukt ze
  // in). Terwijl er iets loopt, doen ze niets, en dan zijn ze ook uitgeschakeld.
  const terugKnoppen = document.querySelectorAll('[data-veeg]');
  function action(id, fn) {
    $(id).addEventListener('click', async () => {
      if (busy) return;
      busy = true; $(id).disabled = true;
      for (const knop of terugKnoppen) knop.disabled = true;
      try { await fn(); }
      catch (error) { message(error.message ? t(error.message) : t('Deze actie is mislukt. Probeer opnieuw.'), true); }
      finally { busy = false; $(id).disabled = false; for (const knop of terugKnoppen) knop.disabled = false; }
    });
  }
  action('knop-code', async () => {
    const email = $('email').value.trim();
    try { await vraagCode(email); }
    catch (error) {
      // Te snel opnieuw gevraagd terwijl er al een code onderweg is: laat die dan gewoon intypen.
      const bewaard = error?.code === 'RATE_LIMIT' ? leesWachtendeCode(opslag) : null;
      const wacht = bewaard?.email.toLowerCase() === email.toLowerCase() ? bewaard : null;
      // De klant leest hier precies hetzelfde als de eerste keer. Zowel "er is al een code onderweg" als "open eerst je
      // uitnodiging" komt enkel voor een adres dat bekend is, en een andere melding zou dat verklappen.
      const zwijg = !coach && (error?.onderweg === true || error?.code === 'INVITATION_REQUIRED');
      if (!wacht && !zwijg) throw error;
      bewaarWachtendeCode(opslag, wacht?.email || email, wacht?.op);
      toonCodestap(wacht?.email || email); message(coach ? 'Er is al een code onderweg. Vul de code uit je nieuwste mail hierboven in.' : ''); $('code').focus(); return;
    }
    bewaarWachtendeCode(opslag, email);
    toonCodestap(email);
    message(coach ? 'Als dit adres bekend is, ontvang je een code. Vul de code uit je nieuwste mail hierboven in.' : '');
    $('code').focus();
  });
  action('knop-verifieer', async () => {
    await verifieerCode($('code-email').textContent, $('code').value);
    $('code').value = ''; wisWachtendeCode(opslag);
    // Zonder werkende opslag zou de volgende pagina de sessie kwijt zijn en stil terugsturen.
    // De code is nu opgebruikt: terug naar het e-mailveld, zodat niemand dezelfde code opnieuw probeert.
    if (!opslagOk) { $('inlog-intro').hidden = false; show('stap-email'); message(t(MELDINGEN.opslag), true); return; }
    await next({ naLogin: true });
  });
  // Van de code of het wachtwoord terug naar het e-mailadres. Wat er al stond is weg, het adres blijft: ook als de app
  // intussen opnieuw startte en het veld nog leeg is, staat het er weer.
  function naarAdres(adres) {
    for (const veld of ['code', 'wachtwoord']) if ($(veld)) $(veld).value = '';
    if (!coach && !$('email').value) $('email').value = $(adres).textContent;
    $('inlog-intro').hidden = false; show('stap-email'); message(''); $('email').focus();
  }
  action('knop-terug', async () => { markeerTerug(opslag); naarAdres('code-email'); });
  action('knop-uitloggen', async () => {
    // Account switching also clears all application data, via the central sign-out service.
    const { signOut } = await import('../../services/index.js');
    await signOut();
  });
  if ($('stap-wachtwoord')) {
    action('knop-naar-wachtwoord', async () => {
      // Hetzelfde e-mailveld als voor de code: eerst het adres, dan de keuze tussen code en wachtwoord.
      const email = $('email').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('email').focus(); throw new Error(t('Vul een geldig e-mailadres in.')); }
      $('ww-email').textContent = email; $('wachtwoord').value = '';
      // De uitleg bovenaan zegt dat er geen wachtwoord nodig is; op deze stap zou dat verwarren.
      $('inlog-intro').hidden = true;
      show('stap-wachtwoord'); message(''); $('wachtwoord').focus();
    });
    action('knop-naar-code', async () => naarAdres('ww-email'));
    action('knop-wachtwoord', async () => {
      try { await logInMetWachtwoord($('ww-email').textContent, $('wachtwoord').value); }
      catch (error) { $('wachtwoord').value = ''; throw wachtwoordFout(error); }
      $('wachtwoord').value = ''; wisWachtendeCode(opslag); versIngelogd = true;
      // Zonder werkende opslag is de volgende pagina de sessie kwijt, net als bij een code.
      if (!opslagOk) { $('inlog-intro').hidden = false; show('stap-email'); message(t(MELDINGEN.opslag), true); return; }
      message('');
      await next({ naLogin: true });
    });
    action('knop-bewaar-wachtwoord', async () => {
      try { await kiesWachtwoord($('nieuw-wachtwoord').value, $('herhaal-wachtwoord').value); }
      catch (error) { throw wachtwoordFout(error); }
      $('nieuw-wachtwoord').value = ''; $('herhaal-wachtwoord').value = '';
      // De bewaarde sessie kent het merkteken van het tijdelijke wachtwoord nog; de volgende lezing moet vers zijn.
      wachtwoordGekozen = true; huidigeSessie.vergeet?.();
      message(t('Je wachtwoord is bewaard.'));
      await next({ naLogin: versIngelogd });
    });
    action('knop-niet-nu', async () => { location.href = '/app/account.html'; });
    for (const [input, button] of [['wachtwoord', 'knop-wachtwoord'], ['nieuw-wachtwoord', 'knop-bewaar-wachtwoord'], ['herhaal-wachtwoord', 'knop-bewaar-wachtwoord']]) {
      $(input).addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $(button).click(); } });
    }
  }
  // De coach-kant (26/11/2026): wachtwoord als eerste weg, de mailcode als reserve, dan de code uit de app.
  if (coach && $('stap-factor-code')) {
    action('knop-coach-wachtwoord', async () => {
      try { await logInMetWachtwoord($('email').value, $('coach-wachtwoord').value); }
      catch (error) { $('coach-wachtwoord').value = ''; throw wachtwoordFout(error); }
      $('coach-wachtwoord').value = ''; wisWachtendeCode(opslag); versIngelogd = true; metWachtwoordIn = true;
      if (!opslagOk) { message(MELDINGEN.opslag, true); return; }
      message('');
      await next({ naLogin: true });
    });
    action('knop-bewaar-wachtwoord', async () => {
      try { await kiesWachtwoord($('nieuw-wachtwoord').value, $('herhaal-wachtwoord').value); }
      catch (error) { throw wachtwoordFout(error); }
      $('nieuw-wachtwoord').value = ''; $('herhaal-wachtwoord').value = '';
      wachtwoordGekozen = true; huidigeSessie.vergeet?.();
      message('Je wachtwoord is bewaard.');
      await next({ naLogin: versIngelogd });
    });
    action('knop-niet-nu', async () => { wachtwoordGekozen = true; message(''); await next(); });
    const bevestigCode = veld => async () => {
      try { await tweedeFactor.bevestig(factorId, $(veld).value); }
      finally { $(veld).value = ''; }
      huidigeSessie.vergeet?.(); message('');
      await next({ naLogin: true });
    };
    action('knop-code-instellen', bevestigCode('nieuwe-code'));
    action('knop-app-code', bevestigCode('app-code'));
    for (const [input, button] of [['coach-wachtwoord', 'knop-coach-wachtwoord'], ['nieuw-wachtwoord', 'knop-bewaar-wachtwoord'], ['herhaal-wachtwoord', 'knop-bewaar-wachtwoord'], ['nieuwe-code', 'knop-code-instellen'], ['app-code', 'knop-app-code']]) {
      $(input).addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $(button).click(); } });
    }
  }
  // Op de coach-kant brengt Enter in het e-mailveld je naar het wachtwoord, niet naar een mailcode.
  if (coach && $('coach-wachtwoord')) $('email').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $('coach-wachtwoord').focus(); } });
  for (const [input, button] of (coach && $('coach-wachtwoord') ? [['code', 'knop-verifieer']] : [['email', 'knop-code'], ['code', 'knop-verifieer']])) {
    $(input).addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); $(button).click(); } });
  }
  if (!runtime.configured) {
    message(t('De lokale database is nog niet ingesteld. Volg de installatie-instructies voor deze testomgeving.'), true);
    $('knop-code').disabled = true;
  } else {
    message('');
    $('knop-code').disabled = false;
    if ($('knop-coach-wachtwoord')) $('knop-coach-wachtwoord').disabled = false;
    try {
      const tip = $('icoon-tip');
      if (tip && toonIcoonTip({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints, standalone: navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)')?.matches === true })) { tip.textContent = t(ICOON_TIP); tip.hidden = false; }
      const reden = opslagOk ? meldingVoorReden(location.search) : MELDINGEN.opslag;
      // Een reden betekent dat een eerdere code of link al opgebruikt is: begin dan bij het e-mailveld.
      if (reden) wisWachtendeCode(opslag);
      await next();
      if (reden) message(t(reden), true);
      if (new URLSearchParams(location.search).has('reden')) {
        // Zo blijft de melding niet hangen bij herladen of bij "Zet op beginscherm".
        try { history.replaceState(history.state, '', location.pathname + location.hash); } catch { /* adres blijft staan */ }
      }
    }
    catch (error) { $('knop-uitloggen').hidden = false; message(t(error.message), true); }
  }
}
initialize().catch(async error => {
  $('knop-code').disabled = true;
  await taalStart;
  message(error?.name === 'AppError' ? t(error.message) : t('De inlogpagina kon niet worden gestart. Herlaad de pagina en probeer opnieuw.'), true);
});
