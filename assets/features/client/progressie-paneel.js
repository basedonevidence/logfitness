// De datablokken van een Kompas-lid op Progressie (22/12/2026, werklijst nr. 26). "Mijn voeding-data", "Mijn
// training-data" en "Mijn dagboek-data" stonden onder Voeding, Training en het dagboek; ze horen bij de cijfers. Het
// blok zelf is data-panel.js; enkel een Kompas-lid haalt het op.
import {t} from '../../ui/taal.js';
import {requireSession} from '../../services/index.js';

export const paneelPlek=soort=>`<div class="prog-paneel" data-paneel="${soort}"></div>`;
export async function vulPaneel(root,soort,bron,signal){
 const plek=root.querySelector(`[data-paneel="${soort}"]`);
 if(!plek)return;
 plek.innerHTML=`<p class="prog-stil">${t('Je data laden…')}</p>`;
 try{
  const [{mountDataPanel},session,doelRij]=await Promise.all([import('./data-panel.js'),requireSession(),bron.doelRij().catch(()=>null)]);
  if(signal?.aborted||!session)return;
  await mountDataPanel({root:plek,session,section:soort,targets:{row:()=>doelRij}});
 }catch{
  if(!signal?.aborted)plek.innerHTML=`<p class="prog-stil">${t('Je data laden lukt even niet. Probeer straks opnieuw.')}</p>`;
 }
}

// Het dagboek heeft geen eigen kaart: het is geen grafiek maar een lijst per dag.
export async function dagboekScherm({bron}){
 const lid=await bron.kompas();
 return {html:lid?paneelPlek('dagboek'):`<div class="prog-leeg"><p>${t('Wat je per dag invult, staat in je dagboek.')}</p><a class="knop" href="/app/dagboek.html">${t('Naar je dagboek')}</a></div>`,klaar:(root,signal)=>vulPaneel(root,'dagboek',bron,signal)};
}
