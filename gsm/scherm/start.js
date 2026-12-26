// Het eerste scherm van de telefoonversie. Geen account, geen wachtwoord.
//
// Op een iPhone heeft het icoon op het beginscherm een eigen opslag, los van Safari. Wie eerst in Safari begint te
// loggen, vindt dat niet terug onder het icoon. Daarom vraagt dit scherm eerst om de app op het beginscherm te
// zetten, en kan je pas onder het icoon beginnen.
import { supabase } from '/assets/supabase.js';
import { t, taal, taalKlaar, vertaalPagina } from '/assets/ui/taal.js';
import { koppelTaalknop } from '/assets/ui/taalknop.js';
import { dienstKlaar, toestel, vraagBlijvendeOpslag } from './verbinding.js';
import { maakStartschema, STARTKEUZES } from './startschemas.js';
import { welkToestel } from './welk-toestel.js';

const $ = id => document.getElementById(id);
const wat = welkToestel(navigator, matchMedia('(display-mode: standalone)').matches);
const meld = (tekst, fout = false) => { const vak = $('melding'); vak.hidden = !tekst; vak.textContent = tekst; vak.className = `melding${fout ? ' melding--fout' : ''}`; };

async function begin(voornaam, keuze) {
  const wie = await toestel.begin({ voornaam });
  await vraagBlijvendeOpslag();
  if (!STARTKEUZES.includes(keuze)) { location.replace('/app/kompas.html'); return; }
  const { exercises } = await (await fetch('/data/exercises.json')).json();
  const { error } = await supabase.from('programs').insert({ user_id: wie.id, data: maakStartschema(keuze, { lijst: exercises, t }) });
  if (error) throw new Error(error.message);
  location.replace('/app/');
}

// Een venster in een andere app bewaart niets, of enkel in die app. Op een iPhone kan enkel Safari het icoon maken.
function toonAndereBrowser() {
  $('stap-installeer').hidden = $('stap-begin').hidden = true; meld('');
  $('browser-uitleg').textContent = t('Open deze pagina in {browser}.', { browser: wat.iphone ? 'Safari' : wat.android ? 'Chrome' : t('een gewoon venster van Safari of Chrome') });
  $('browser-stappen').hidden = !wat.inAndereApp;
  $('stap-browser').hidden = false;
}
$('knop-kopieer').onclick = async () => {
  const link = `${location.origin}/`;
  try { await navigator.clipboard.writeText(link); meld(t('Link gekopieerd.')); } catch { meld(link); }
};
function toonInstalleer() {
  // De namen van de knoppen komen uit de handleiding van Apple (iOS 27) en de hulp van Chrome, nagekeken op 26/12/2026.
  const stappen = wat.iphone
    ? [t('Tik in Safari op de menuknop bij het adres en kies “Deel”. Zie je de deelknop al staan, tik dan daarop.'), t('Scrol omlaag en kies “Zet op beginscherm”. Laat “Open als webapp” aan staan en tik op “Voeg toe”.'), t('Open LogFitness met het nieuwe icoon.')]
    : [t('Tik in Chrome naast het adres op de drie puntjes.'), t('Kies “Installeren en snelkoppeling maken” en tik op “Installeren”.'), t('Open LogFitness met het nieuwe icoon.')];
  // Op Android delen Chrome en het icoon dezelfde opslag, dus daar mag je ook meteen in de browser beginnen.
  $('knop-nu-niet').hidden = wat.iphone;
  $('installeer-stappen').replaceChildren(...stappen.map(tekst => Object.assign(document.createElement('li'), { textContent: tekst })));
  $('stap-installeer').hidden = false;
}
// Chrome op Android biedt zelf een venster aan om de app te installeren; dan is het één knop.
addEventListener('beforeinstallprompt', gebeurtenis => {
  gebeurtenis.preventDefault();
  const knop = $('knop-installeer'); knop.hidden = false; $('installeer-stappen').hidden = true;
  knop.onclick = async () => { knop.disabled = true; await gebeurtenis.prompt(); knop.disabled = false; };
});
$('knop-nu-niet').onclick = () => { $('stap-installeer').hidden = true; $('stap-begin').hidden = false; };

$('stap-begin').onsubmit = async gebeurtenis => {
  gebeurtenis.preventDefault();
  const knop = $('knop-begin'); if (knop.disabled) return;
  knop.disabled = true; meld(t('App klaarzetten…'));
  try { await begin($('voornaam').value, new FormData($('stap-begin')).get('schema')); }
  catch (fout) { knop.disabled = false; meld(t('Dit lukte niet: {fout}', { fout: t(fout.message) }), true); }
};
$('knop-terugzetten').onclick = () => $('bestand').click();
$('bestand').onchange = async () => {
  const [bestand] = $('bestand').files; if (!bestand) return;
  try { await toestel.terugzetten(JSON.parse(await bestand.text())); await vraagBlijvendeOpslag(); location.replace('/app/'); }
  catch (fout) { $('bestand').value = ''; meld(t(fout instanceof SyntaxError ? 'Dit is geen back-up van deze app.' : fout.message), true); }
};
// Bij het eerste bezoek zet de app zich klaar; wie al op Beginnen tikte, ziet hoe ver ze is.
navigator.serviceWorker?.addEventListener('message', ({ data }) => { if (data?.klaarzetten && $('knop-begin').disabled) meld(t('App klaarzetten… {deel}%', { deel: Math.round(data.klaarzetten * 100) })); });

await taalKlaar(); vertaalPagina(document);
const talen = document.querySelector('.taalknop--inlog'); talen.setAttribute('aria-label', t('Taal'));
for (const knop of talen.querySelectorAll('[data-taal]')) knop.setAttribute('aria-pressed', String(knop.dataset.taal === taal()));
koppelTaalknop(talen, { meld: tekst => meld(tekst, true) });

if (!navigator.serviceWorker || wat.inAndereApp || wat.andereBrowser) toonAndereBrowser();
else {
  let kanHier = true;
  dienstKlaar().catch(fout => { if (fout.code === 'GEEN_DIENST') { kanHier = false; toonAndereBrowser(); } });
  if (await toestel.gebruiker()) location.replace('/app/');
  else if (!kanHier) { /* het scherm vraagt al om de gewone browser */ }
  else if ((wat.iphone || wat.android) && !wat.alsApp) toonInstalleer();
  else $('stap-begin').hidden = false;
}
