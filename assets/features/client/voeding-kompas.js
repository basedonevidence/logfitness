// Wat een Kompas-lid extra ziet op Voeding (22/12/2026, nr. 26): één rij naar zijn cijfers, AI-advies en Jouw MDK'tje.
// Het blok "Mijn voeding-data" zelf (dagkiezer, tabellen, grafiek) staat sindsdien op Progressie, bij Voeding.
// De voedingspagina haalt dit bestand alleen op voor een lid.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {wireAdvice} from './data-panel.js';
import {SECTION_META} from './kompas-advice-model.js';

export function tekenVoedingKompas(root,{userId}){
 root.innerHTML=`<section class="voeding-kompas" aria-label="Kompas">
  <a class="kompas-rij" href="/app/progressie.html?deel=voeding&van=voeding"><span>${t('Mijn voeding-data')}</span><span class="kompas-pijl" aria-hidden="true">›</span></a>
  <div class="mdk-dp-actions"><button type="button" class="mdk-dp-btn" data-advice="voeding" title="${e(t(SECTION_META.voeding.hint))}">${t('AI-advies')}</button><a class="mdk-dp-btn mdk-dp-vraag" href="/app/vraag.html">${t('Jouw MDK’tje')}</a></div>
  <div class="mdk-dp-card mdk-dp-advies kompas-section-answer" data-section="voeding" hidden></div>
 </section>`;
 wireAdvice({section:'voeding',userId,button:root.querySelector('[data-advice]'),box:root.querySelector('.mdk-dp-advies')});
}
