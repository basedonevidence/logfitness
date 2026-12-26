// Wat onder de vier kaarten van Progressie staat (gevraagd door Max op 23/12/2026): één lijn van begin tot nu, de figuur met
// je spieren en je drie deelkaarten. Elk deel laadt apart, na de kaarten. Het zijn extra's: lukt er een niet, dan blijft dat
// deel weg.
//
// Een blok geeft {html, klaar(vak)} terug, of niets als er niets te tonen valt.
import {t} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {reeksVan} from './progressie-model.js';
import {langGewicht,langTraining} from './progressie-grafiek-model.js';
import {langeLijnen} from './progressie-grafiek.js';
import {cijfer,keuzes,kortDag} from './progressie-tekst.js';
import {spierBlok} from './progressie-spieren.js';
import {deelBlok} from './progressie-delen.js';

// ---- van begin tot nu --------------------------------------------------------------------------------------------
let gekozenLijn='';
async function vanBeginBlok({bron,vandaag,verborgen}){
 // Wie de kaart Gewicht verbergt, ziet zijn gewicht hier ook niet.
 const [gewicht,training]=await Promise.all([
  verborgen?[]:Promise.all([bron.metingen(),bron.heelDagboek()]).then(([metingen,dagboek])=>langGewicht(reeksVan('gewicht',{metingen,dagboek},vandaag),vandaag)).catch(()=>[]),
  bron.trainingen().then(rijen=>langTraining(rijen,vandaag)).catch(()=>({volume:[],aantal:[]})),
 ]);
 const soorten=[
  // De schaal van je gewicht begint niet bij nul: daar zou de lijn plat liggen.
  {id:'gewicht',naam:t('Gewicht'),punten:gewicht,eenheid:'kg',vanNul:false,schrijf:w=>`${cijfer(w)} kg`},
  {id:'volume',naam:t('Volume'),punten:training.volume,eenheid:t('kg per week'),schrijf:w=>t('{kg} kg per week',{kg:cijfer(w,0)})},
  {id:'trainingen',naam:t('Trainingen'),punten:training.aantal,eenheid:t('per week'),schrijf:w=>t('{n} per week',{n:cijfer(w)})},
 ].filter(s=>s.punten.length);
 if(!soorten.length)return null;
 let soort=soorten.find(s=>s.id===gekozenLijn)||soorten[0];
 const beeld=()=>langeLijnen([{id:soort.id,naam:soort.naam,kleur:'var(--accent)',waarden:soort.punten.map(p=>p.waarde)}],{
  bij:soort.punten.map(p=>kortDag(p.datum,vandaag)),eenheid:soort.eenheid,label:`${soort.naam}, ${t('Van begin tot nu')}`,links:dagTekst(soort.punten[0].datum,vandaag),rechts:t('vandaag'),
  vanNul:soort.vanNul!==false,verbind:true,getal:cijfer,schrijf:soort.schrijf,
 });
 return {
  html:`<h2 class="prog-kopje">${t('Van begin tot nu')}</h2>${keuzes('lijn',t('Wat je wil zien'),soorten.map(s=>[s.id,s.naam]),soort.id)}<div class="prog-begin">${beeld()}</div>`,
  klaar(vak){
   const knoppen=vak.querySelectorAll('[data-lijn]');
   knoppen.forEach(knop=>knop.addEventListener('click',()=>{
    gekozenLijn=knop.dataset.lijn;soort=soorten.find(s=>s.id===gekozenLijn);
    knoppen.forEach(ander=>ander.setAttribute('aria-pressed',String(ander===knop)));
    vak.querySelector('.prog-begin').innerHTML=beeld();
   }));
  },
 };
}

// ---- de drie blokken samen ---------------------------------------------------------------------------------------
const BLOKKEN=Object.entries({begin:vanBeginBlok,spieren:spierBlok,delen:deelBlok});
// Start alle blokken tegelijk. Wat al in het geheugen zit (de klant komt terug van een detailpagina), staat meteen in de
// pagina, zodat hij weer op dezelfde plaats uitkomt. De rest verschijnt zodra het er is.
export async function onderKaarten(invoer){
 const delen=BLOKKEN.map(([naam,maak])=>{
  const deel={naam,blok:null};
  deel.klaar=maak(invoer).catch(()=>null).then(blok=>{deel.blok=blok;});
  return deel;
 });
 await new Promise(verder=>setTimeout(verder));
 return {
  html:delen.map(({naam,blok})=>`<section class="prog-onder" data-onder="${e(naam)}"${blok?'':' hidden'}>${blok?.html||''}</section>`).join(''),
  klaar(root,signal){
   for(const deel of delen){
    const vak=root.querySelector(`[data-onder="${deel.naam}"]`);
    if(deel.blok){deel.blok.klaar(vak);continue;}
    deel.klaar.then(()=>{
     if(!deel.blok||signal.aborted)return;
     vak.innerHTML=deel.blok.html;deel.blok.klaar(vak);vak.hidden=false;
    });
   }
  },
 };
}
