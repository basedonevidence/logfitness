// Het eerste scherm van de telefoonversie. Geen account, geen wachtwoord.
//
// Op een iPhone heeft het icoon op het beginscherm een eigen opslag, los van Safari. Wie eerst in Safari begint te
// loggen, vindt dat niet terug onder het icoon. Daarom vraagt dit scherm eerst om de app op het beginscherm te
// zetten, en kan je pas onder het icoon beginnen.
import { t, taal, taalKlaar, vertaalPagina } from '/assets/ui/taal.js';
import { koppelTaalknop } from '/assets/ui/taalknop.js';
import { dienstKlaar, magWeg, toestel, vraagBlijvendeOpslag, wachtOpDienst } from './verbinding.js';
import { maakStartschema, STARTKEUZES } from './startschemas.js';
import { welkToestel } from './welk-toestel.js';

const $ = id => document.getElementById(id), talen = document.querySelector('.taalknop--inlog');
$('knop-nood').remove();
const wat = welkToestel(navigator, matchMedia('(display-mode: standalone)').matches);
const meld = (tekst, fout = false) => { const vak = $('melding'); vak.hidden = !tekst; vak.textContent = tekst; vak.className = `melding${fout ? ' melding--fout' : ''}`; };

async function begin(voornaam, keuze) {
  const schema = STARTKEUZES.includes(keuze) ? maakStartschema(keuze, { lijst: (await (await fetch('/data/exercises.json')).json()).exercises, taal: taal(), t }) : null;
  await toestel.begin({ voornaam, schema });
  // Niet op wachten: Firefox vraagt het aan de gebruiker, en geeft pas antwoord als die iets koos.
  void vraagBlijvendeOpslag();
  location.replace(schema ? '/app/' : '/app/kompas.html');
}

// Een venster in een andere app bewaart niets, of enkel in die app. Op een iPhone kan enkel Safari het icoon maken. Op
// Android werkt de app ook in een andere browser, maar elke browser bewaart apart: daarom vraagt dit scherm eerst om Chrome.
function toonAndereBrowser(magHier = false) {
  $('stap-installeer').hidden = $('stap-begin').hidden = true; $('knop-nu-niet').hidden = !magHier; meld('');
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
$('knop-nu-niet').onclick = () => { $('stap-installeer').hidden = $('stap-browser').hidden = $('knop-nu-niet').hidden = true; meld(''); $('stap-begin').hidden = false; klaarzetten(); };
$('knop-opnieuw').onclick = () => location.reload();
// Al binnenhalen terwijl iemand zijn naam typt. Lukt dat niet, dan zegt het scherm waarom na een tik op Beginnen. Kent de
// browser de app niet meer maar staan haar gegevens er nog, dan gaat het scherm vanzelf verder zodra ze weer klaarstaat.
const klaarzetten = () => { dienstKlaar().then(async () => { if (await toestel.gebruiker() && !$('knop-begin').disabled) location.replace('/app/'); }).catch(fout => { if (fout.code === 'GEEN_DIENST' && !wat.alsApp) toonAndereBrowser(); }); };

const mislukt = fout => meld(t('Dit lukte niet: {fout}', { fout: t(fout.message) }), true);
// Van taal wisselen herlaadt het scherm. Dat en beginnen sluiten elkaar uit.
async function doe(werk) {
  const knoppen = [$('knop-begin'), $('knop-terugzetten')]; if (knoppen[0].disabled) return;
  for (const knop of knoppen) knop.disabled = true;
  talen.inert = true;
  meld(t('App klaarzetten…'));
  // Staan er toch al gegevens, dan gaat het verder in de app. Een back-up terugzetten kan pas als die gewist zijn.
  try { await wachtOpDienst(() => meld(t('Dit duurt lang. Sluit de app en open ze opnieuw.'))); await werk(); } catch (fout) { if (await toestel.gebruiker().catch(() => null)) return location.replace('/app/'); for (const knop of knoppen) knop.disabled = false; talen.inert = false; mislukt(fout); }
}
$('stap-begin').onsubmit = gebeurtenis => { gebeurtenis.preventDefault(); void doe(() => begin($('voornaam').value, new FormData($('stap-begin')).get('schema'))); };
// Eerst leegmaken: Safari zegt niets als iemand na een mislukte poging hetzelfde bestand nog eens kiest.
$('knop-terugzetten').onclick = () => { $('bestand').value = ''; $('bestand').click(); };
$('bestand').onchange = () => {
  const [bestand] = $('bestand').files; if (!bestand) return;
  void doe(async () => {
    const tekst = await bestand.text();
    let inhoud = null; try { inhoud = JSON.parse(tekst); } catch { /* geen back-up: dat zegt de databank */ }
    await toestel.terugzetten(inhoud); void vraagBlijvendeOpslag(); location.replace('/app/');
  });
};
// Bij het eerste bezoek zet de app zich klaar; wie al tikte, ziet hoe ver ze is.
navigator.serviceWorker?.addEventListener('message', ({ data }) => { if (data?.klaarzetten && $('knop-begin').disabled) meld(t('App klaarzetten… {deel}%', { deel: Math.round(data.klaarzetten * 100) })); });

await taalKlaar(); vertaalPagina(document);
talen.setAttribute('aria-label', t('Taal'));
for (const knop of talen.querySelectorAll('[data-taal]')) knop.setAttribute('aria-pressed', String(knop.dataset.taal === taal()));
koppelTaalknop(talen, { meld: tekst => meld(tekst, true), herlaad: () => { $('stap-begin').inert = true; void magWeg().then(() => location.reload()); } });

try {
  if (await toestel.gebruiker()) location.replace('/app/');
  else if (!navigator.serviceWorker || wat.inAndereApp || wat.andereBrowser) toonAndereBrowser(wat.android && wat.andereBrowser);
  // In Safari op een iPhone hoeft er niets klaar te staan: onder het icoon komt toch alles opnieuw binnen.
  else if (wat.iphone && !wat.alsApp) toonInstalleer();
  else { if (wat.android && !wat.alsApp) toonInstalleer(); else $('stap-begin').hidden = false; klaarzetten(); }
} catch (fout) { mislukt(fout); $('knop-opnieuw').hidden = false; }
