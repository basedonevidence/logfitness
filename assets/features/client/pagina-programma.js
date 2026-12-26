// Het script van app/programma.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
//
// De pagina Training. Sinds 22/12/2026 (versie 1.1, nr. 18 van de werklijst): heeft de klant één programma, dan staat
// zijn volgende training er meteen, met één knop, en daaronder de andere met de dag waarop hij ze het laatst deed. Bij
// meer programma's kiest hij er eerst een. Welke training aan de beurt is, staat in volgende-training.js.
// Sinds 23/12/2026 staan de programma's en de andere trainingen elk in een eigen blokje, zoals in de iPhone-app.
import { requireSession, listPrograms, listAllRecords, getKompasAccess, today } from '/assets/services/index.js';
import { mountShell, escapeHtml as e } from '/assets/ui/shell.js';
import { startSessie, toonStartFout } from '/assets/features/client/start.js';
import { availableProgram } from '/assets/features/client/program-availability.js';
import { trainingKeuze, trainingOmvang, laatstZin } from '/assets/features/client/volgende-training.js';
import { trainingAdres, PROGRAMMA_SLEUTEL } from '/assets/features/client/open-training-model.js';
import { t, taal, meervoud } from '/assets/ui/taal.js';

await mountShell({active:'training'});
const root = document.getElementById('inhoud'), titel = document.getElementById('titel'), onder = document.getElementById('subtitel'), terug = document.getElementById('terug');
// Taalkeuze (fase 2, 18/11/2026). Koos de klant Engels, dan krijgt de vaste tekst van de pagina hier haar vertaling.
// Dat gebeurt in dit script en niet met vertaalattributen in de HTML, want tests/taal.test.mjs houdt de opmaak van deze
// pagina vrij van zulke attributen. De naam van een schema en van een training, en de focus die de coach erbij schreef,
// worden niet vertaald.
if (taal() !== 'nl') {
  document.documentElement.lang = taal();
  document.title = t('Training · MDK Loggen');
  titel.textContent = t('Training');
  root.querySelector('.training-onder').textContent = t('Je programma’s laden…');
}

const PIJL = '<span class="training-pijl" aria-hidden="true">›</span>';
const ALLES = '/app/programma.html?alle=1';
const adres = (programma, workout) => e(trainingAdres(programma.program_id, workout.workout_id));

// Je volgende training, met daaronder de andere van hetzelfde programma.
function keuzeHtml(programma, logs) {
  const { volgende, andere } = trainingKeuze(programma, logs), focus = String(volgende?.workout_focus || '').trim();
  if (!volgende) return `<p class="training-leeg">${t('Je coach zet je trainingen hier klaar.')}</p>`;
  return `<section class="volgende-training" aria-labelledby="volgende-naam">
      <p class="k">${t('Je volgende training')}</p>
      <h2 id="volgende-naam">${e(volgende.workout_name)}</h2>
      ${focus ? `<p>${e(focus)}</p>` : ''}
      <p class="d">${e(trainingOmvang(volgende))}</p>
      <a class="knop" href="${adres(programma, volgende)}" aria-label="${e(t('Start {training}', { training: volgende.workout_name }))}">${t('Start')}</a>
    </section>
    ${andere.length ? `<h2 class="training-tussen">${t('Liever een andere?')}</h2>${andere.map(({ workout, laatst }) => {
      const regel = laatstZin(workout, laatst, today());
      return `<a class="workout-kaart" href="${adres(programma, workout)}"><span class="info"><span class="naam">${e(workout.workout_name)}</span>${regel ? `<span class="sub">${e(regel)}</span>` : ''}</span>${PIJL}</a>`;
    }).join('')}` : ''}`;
}
// Eén programma is één blokje: hoeveel trainingen erin zitten, en de naam. Een schermlezer hoort eerst de naam.
function lijstHtml(programmas) {
  return `<div class="programma-lijst">${programmas.map((p) => {
    const aantal = meervoud(p.workouts?.length || 0, '1 training', '{n} trainingen');
    return `<a class="prog-actief" href="/app/programma.html?id=${encodeURIComponent(p.program_id)}" aria-label="${e(`${p.program_name}, ${aantal}`)}"><span class="sub">${aantal}</span><span class="naam">${e(p.program_name)}</span></a>`;
  }).join('')}</div>`;
}
const leegHtml = (kompas) => kompas
  ? `<p class="training-leeg">${t('Je hebt nog geen schema.')}</p><a class="knop" id="kompas-schema-bouwen" href="/app/kompas.html">${t('Schema bouwen')}</a>`
  : `<p class="training-leeg">${t('Je coach zet je programma hier klaar.')}</p><a class="knop" href="/app/daglog.html">${t('Vul intussen je dagboek in')}</a>`;

// Enkel voor een Kompas-lid (nr. 26): zijn cijfers staan op Progressie, de bouwer en het advies blijven hier. Het
// advies zelf komt uit data-panel.js; alleen een lid haalt dat bestand op.
async function kompasDeel(userId, metBouwer) {
  const deel = document.createElement('section');
  deel.className = 'training-kompas'; deel.setAttribute('aria-label', 'Kompas');
  deel.innerHTML = `<a class="training-rij" href="/app/progressie.html?deel=training&van=training"><span class="info"><span class="naam">${t('Mijn training-data')}</span></span>${PIJL}</a>
    ${metBouwer ? `<a class="training-rij" id="kompas-schema-bouwen" href="/app/kompas.html"><span class="info"><span class="naam">${t('Schema bouwen')}</span></span>${PIJL}</a>` : ''}
    <div class="mdk-dp-actions"><button type="button" class="mdk-dp-btn" data-advice="training">${t('AI-advies')}</button><a class="mdk-dp-btn mdk-dp-vraag" href="/app/vraag.html">${t('Jouw MDK’tje')}</a></div>
    <div class="mdk-dp-card mdk-dp-advies kompas-section-answer" data-section="training" hidden></div>`;
  root.append(deel);
  const [{ wireAdvice }, { latestKompasPrograms }] = await Promise.all([import('/assets/features/client/data-panel.js'), import('/assets/features/client/kompas-model.js')]);
  wireAdvice({ section: 'training', userId, button: deel.querySelector('[data-advice]'), box: deel.querySelector('.mdk-dp-advies') });
  // Staat er een schema dat nog niet af is? Lukt die lezing niet, dan blijft de rij gewoon staan.
  const bouwer = deel.querySelector('#kompas-schema-bouwen .info');
  if (!bouwer) return;
  const concept = latestKompasPrograms(await listAllRecords('programs', { userId }).catch(() => [])).some((rij) => rij.data?.status === 'concept');
  if (concept) bouwer.insertAdjacentHTML('beforeend', `<span class="sub">${t('Je hebt een schema in concept.')}</span>`);
}

const sessie = await startSessie(requireSession, root);
try {
  const params = new URLSearchParams(location.search), id = params.get('id'), userId = sessie.user.id;
  // De vorige trainingen en Kompas zijn extra: laden ze niet, dan staat het programma er toch.
  const [rijen, logs, kompas] = await Promise.all([listPrograms(userId), listAllRecords('workout_logs', { userId, to: today() }).catch(() => []), getKompasAccess(userId).catch(() => null)]);
  const programmas = rijen.map((rij) => rij.data).filter(availableProgram);
  const gekozen = id ? programmas.find((p) => p.program_id === id) : programmas.length === 1 && !params.has('alle') ? programmas[0] : null;
  if (id && programmas.length > 1 || params.has('alle')) { terug.textContent = t('Training'); terug.hidden = false; }
  if (gekozen) {
    // Eén programma: het heet gewoon Training, met de naam van het programma eronder. Bij meer staat die naam bovenaan.
    const alleen = programmas.length === 1;
    titel.textContent = alleen ? t('Training') : gekozen.program_name;
    onder.textContent = alleen ? gekozen.program_name : '';
    root.innerHTML = `${keuzeHtml(gekozen, logs)}${alleen ? `<a class="training-link alle-programmas" href="${ALLES}">${t('Alle programma’s')}</a>` : ''}`;
    // De knop terug van de training noemt dit programma (workout.html); zo weet ze de naam meteen, zonder te wachten.
    try { sessionStorage.setItem(PROGRAMMA_SLEUTEL, JSON.stringify(alleen ? null : { id: gekozen.program_id, naam: gekozen.program_name })); } catch { /* dan staat de naam er na het laden */ }
  } else if (id) {
    root.innerHTML = `<p class="training-leeg">${t('Dit programma staat niet meer klaar.')}</p><a class="knop" href="${ALLES}">${t('Alle programma’s')}</a>`;
  } else {
    if (params.has('alle')) titel.textContent = t('Alle programma’s');
    root.innerHTML = programmas.length ? lijstHtml(programmas) : leegHtml(kompas?.enabled);
  }
  if (kompas?.enabled && !params.has('alle')) await kompasDeel(userId, programmas.length > 0).catch(() => {});
} catch (error) {
  toonStartFout(root, t('Je programma laadt niet. {reden}', { reden: error.message }));
}
