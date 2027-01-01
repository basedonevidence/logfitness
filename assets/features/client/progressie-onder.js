// Wat onder de vier kaarten van Progressie staat (gevraagd door Max op 23/12/2026): één lijn van begin tot nu, de figuur met
// je spieren en je drie deelkaarten. Elk deel laadt apart, na de kaarten. Het zijn extra's: lukt er een niet, dan blijft dat
// deel weg.
//
// Een blok geeft {html, klaar(vak)} terug, of niets als er niets te tonen valt.
import {t} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e,toast} from '../../ui/shell.js';
import {reeksVan} from './progressie-model.js';
import {langGewicht,langTraining} from './progressie-grafiek-model.js';
import {programmaLijst,programmaLijn,zoekIn} from './progressie-kalender-model.js';
import {openOefening} from './progressie-kracht.js';
import {oefenOverzicht} from './records-model.js';
import {langeLijnen} from './progressie-grafiek.js';
import {cijfer,keuzes,kortDag,pijl} from './progressie-tekst.js';
import {spierBlok} from './progressie-spieren.js';
import {deelBlok} from './progressie-delen.js';

// ---- van begin tot nu --------------------------------------------------------------------------------------------
let gekozenLijn='';
async function vanBeginBlok({bron,vandaag,verborgen,venster}){
 // Wie de kaart Gewicht verbergt, ziet zijn gewicht hier ook niet.
 const [gewicht,training,rijen,programmas]=await Promise.all([
  verborgen?[]:Promise.all([bron.metingen(),bron.heelDagboek()]).then(([metingen,dagboek])=>langGewicht(reeksVan('gewicht',{metingen,dagboek},vandaag),vandaag)).catch(()=>[]),
  bron.trainingen().then(rijen=>langTraining(rijen,vandaag)).catch(()=>({volume:[],aantal:[]})),
  bron.trainingen().catch(()=>[]),bron.programmas().catch(()=>[]),
 ]);
 const zoek=zoekBalk({rijen,programmas,vandaag,bron,venster});
 // Eerst je totale volume en je trainingen (schets van Max, 26/12/2026), dan pas je gewicht.
 const soorten=[
  {id:'volume',naam:t('Volume'),punten:training.volume,eenheid:t('kg per week'),schrijf:w=>t('{kg} kg per week',{kg:cijfer(w,0)})},
  {id:'trainingen',naam:t('Trainingen'),punten:training.aantal,eenheid:t('per week'),schrijf:w=>t('{n} per week',{n:cijfer(w)})},
  // De schaal van je gewicht begint niet bij nul: daar zou de lijn plat liggen.
  {id:'gewicht',naam:t('Gewicht'),punten:gewicht,eenheid:'kg',vanNul:false,schrijf:w=>`${cijfer(w)} kg`},
 ].filter(s=>s.punten.length);
 if(!soorten.length)return zoek?{html:`<h2 class="prog-kopje">${t('Van begin tot nu')}</h2>${zoek.html}`,klaar:zoek.klaar}:null;
 let soort=soorten.find(s=>s.id===gekozenLijn)||soorten[0];
 const beeld=()=>langeLijnen([{id:soort.id,naam:soort.naam,kleur:'var(--accent)',waarden:soort.punten.map(p=>p.waarde)}],{
  bij:soort.punten.map(p=>kortDag(p.datum,vandaag)),eenheid:soort.eenheid,label:`${soort.naam}, ${t('Van begin tot nu')}`,links:dagTekst(soort.punten[0].datum,vandaag),rechts:t('vandaag'),
  vanNul:soort.vanNul!==false,verbind:true,getal:cijfer,schrijf:soort.schrijf,
 });
 return {
  html:`<h2 class="prog-kopje">${t('Van begin tot nu')}</h2>${keuzes('lijn',t('Wat je wil zien'),soorten.map(s=>[s.id,s.naam]),soort.id)}<div class="prog-begin">${beeld()}</div>${zoek?.html||''}`,
  klaar(vak){
   const knoppen=vak.querySelectorAll('[data-lijn]');
   knoppen.forEach(knop=>knop.addEventListener('click',()=>{
    gekozenLijn=knop.dataset.lijn;soort=soorten.find(s=>s.id===gekozenLijn);
    knoppen.forEach(ander=>ander.setAttribute('aria-pressed',String(ander===knop)));
    vak.querySelector('.prog-begin').innerHTML=beeld();
   }));
   zoek?.klaar(vak);
  },
 };
}

// ---- zoeken ------------------------------------------------------------------------------------------------------
// Typ een oefening ("bench") en je opent haar blad; typ een programma en zijn lijn staat eronder. Zonder tekst staan er
// voorstellen: waar je het laatst mee trainde.
const HOOGSTENS=6;let gekozenProgramma='';
function zoekBalk({rijen,programmas,vandaag,bron,venster}){
 const schemas=programmaLijst(rijen,programmas,vandaag).map(p=>({...p,soort:'programma'})),oefeningen=oefenOverzicht(rijen,vandaag).map(o=>({id:o.sleutel,naam:o.naam,laatste:o.laatste,soort:'oefening'}));
 if(!schemas.length&&!oefeningen.length)return null;
 const voorstellen=tekst=>tekst.trim()?zoekIn([...schemas,...oefeningen],tekst).slice(0,HOOGSTENS):[...schemas.slice(0,2),...oefeningen].slice(0,HOOGSTENS);
 const lijst=tekst=>{
  const gevonden=voorstellen(tekst);
  return gevonden.length?gevonden.map(item=>`<button type="button" class="prog-rij" data-zoek="${item.soort}" data-id="${e(item.id)}"><span class="prog-rij-tekst"><b>${e(item.naam)}</b><span>${item.soort==='programma'?t('Programma'):t('Oefening')}, ${e(dagTekst(item.laatste,vandaag))}</span></span>${pijl}</button>`).join(''):`<p class="prog-stil">${t('Niets gevonden.')}</p>`;
 };
 const lijnHtml=()=>{
  const programma=schemas.find(p=>p.id===gekozenProgramma);
  if(!programma)return '';
  const {soort,punten}=programmaLijn(rijen,programma.id,vandaag),sets=soort==='sets',eenheid=sets?t('sets per week'):t('kg per week');
  const beeld=punten.length<2?`<p class="prog-stil">${t('Na twee weken trainen staat hier je lijn.')}</p>`:langeLijnen([{id:'programma',naam:programma.naam,kleur:'var(--accent)',waarden:punten.map(p=>p.waarde)}],{
   bij:punten.map(p=>t('week van {datum}',{datum:kortDag(p.datum,vandaag)})),eenheid,label:`${programma.naam}, ${eenheid}`,links:dagTekst(punten[0].datum,vandaag),rechts:dagTekst(punten.at(-1).datum,vandaag),verbind:true,getal:cijfer,
   schrijf:w=>sets?t('{n} sets',{n:cijfer(w,0)}):`${cijfer(w,0)} kg`,
  });
  return `<div class="prog-programma-kop"><h3>${e(programma.naam)}</h3><button type="button" class="prog-programma-weg" aria-label="${t('Sluiten')}">×</button></div>${beeld}`;
 };
 return {
  html:`<div class="prog-zoek"><label tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg><input type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${e(t('Zoek een oefening of programma'))}" aria-label="${e(t('Zoek een oefening of programma'))}" aria-controls="prog-voorstellen"></label><div class="prog-vak prog-voorstellen" id="prog-voorstellen" hidden></div><div class="prog-programma">${lijnHtml()}</div></div>`,
  klaar(vak){
   const houder=vak.querySelector('.prog-zoek'),veld=houder.querySelector('input'),keuze=houder.querySelector('.prog-voorstellen'),lijn=houder.querySelector('.prog-programma');
   const open=()=>{keuze.innerHTML=lijst(veld.value);keuze.hidden=false;},dicht=()=>{keuze.hidden=true;};
   veld.addEventListener('focus',open);veld.addEventListener('input',open);
   veld.addEventListener('keydown',event=>{
    if(event.key==='Escape'){dicht();veld.blur();}
    else if(event.key==='Enter'){event.preventDefault();if(veld.value.trim())keuze.querySelector('button')?.click();}
   });
   // Een tik ernaast sluit de voorstellen; een tik op een voorstel niet voor hij telt.
   houder.addEventListener('focusout',event=>{if(!houder.contains(event.relatedTarget))setTimeout(()=>{if(!houder.contains(document.activeElement))dicht();},120);});
   keuze.addEventListener('pointerdown',event=>{if(event.pointerType==='mouse')event.preventDefault();});
   keuze.addEventListener('click',event=>{
    const knop=event.target.closest('[data-zoek]');if(!knop)return;
    dicht();veld.value='';veld.blur();
    // Na het blad komt de aandacht bij de zoekbalk, niet in het veld: anders staan het toetsenbord en de voorstellen er weer.
    if(knop.dataset.zoek==='oefening'){openOefening(knop.dataset.id,veld.parentElement,bron,venster).catch(error=>toast(error.message,{error:true}));return;}
    gekozenProgramma=knop.dataset.id;lijn.innerHTML=lijnHtml();lijn.scrollIntoView({block:'nearest',behavior:'smooth'});
   });
   lijn.addEventListener('click',event=>{if(event.target.closest('.prog-programma-weg')){gekozenProgramma='';lijn.innerHTML='';}});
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
