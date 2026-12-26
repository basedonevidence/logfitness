// Een grafiek van Progressie aantikken (23/12/2026): een tik op een staaf of een lijn toont de waarde en de dag, en nog eens
// tikken haalt het vakje weg. Met het toetsenbord of een schermlezer stap je met de pijltjes van waarde naar waarde; Esc
// haalt het vakje weg. Wat er te lezen valt, staat al bij de figuur (progressie-grafiek.js).
import {keuzeLaag,kiesbaar,leesPunt} from './progressie-grafiek.js';

const bekend=new WeakMap();
function gegevensVan(figuur){
 if(!bekend.has(figuur))bekend.set(figuur,JSON.parse(figuur.dataset.punten));
 return bekend.get(figuur);
}
const keuzeVan=figuur=>figuur.dataset.keuze===undefined?null:Number(figuur.dataset.keuze);
const tekeningVan=figuur=>figuur.querySelector('.prog-staven,.prog-vlak');

// Kies punt `i`, of niets (null). De gekozen staaf krijgt de volle kleur; zonder keuze is dat weer de laatste.
function kies(figuur,i){
 const gegevens=gegevensVan(figuur),tekening=tekeningVan(figuur),stap=figuur.querySelector('.prog-stap');
 tekening.querySelector('.prog-gekozen')?.remove();
 for(const soort of ['.prog-staaf','.prog-top'])tekening.querySelectorAll(soort).forEach((el,nr)=>el.classList.toggle('is-gekozen',nr===i));
 if(i===null)delete figuur.dataset.keuze;
 else{
  figuur.dataset.keuze=i;tekening.insertAdjacentHTML('beforeend',keuzeLaag(gegevens,i));
  // Het vakje blijft binnen de grafiek (progress.css): daarvoor moet het zijn eigen breedte kennen.
  const laag=tekening.querySelector('.prog-gekozen');
  laag.style.setProperty('--w',`${Math.ceil(laag.lastElementChild.getBoundingClientRect().width)}px`);
 }
 const nu=i??kiesbaar(gegevens).at(-1);
 stap.setAttribute('aria-valuenow',nu+1);stap.setAttribute('aria-valuetext',leesPunt(gegevens,nu));
}
// Welk punt bij een plaats op het scherm hoort. Bij staven is de hele kolom het tikvlak, bij een lijn het punt dat het
// dichtst bij de vinger ligt.
function raak(figuur,plek){
 const gegevens=gegevensVan(figuur),vlak=tekeningVan(figuur).getBoundingClientRect(),aantal=gegevens.bij.length;
 if(!gegevens.x)return Math.min(aantal-1,Math.max(0,Math.floor((plek-vlak.left)*aantal/(vlak.width+2))));
 const x=100*(plek-vlak.left)/vlak.width,ver=i=>Math.abs(gegevens.x[i]-x);
 return kiesbaar(gegevens).reduce((beste,i)=>ver(i)<ver(beste)?i:beste);
}

// Eén keer koppelen volstaat voor elke grafiek op de pagina, ook die in een venster en die er later bij komen.
export function koppelGrafieken(){
 let muis=false;
 document.addEventListener('pointerdown',event=>{muis=event.pointerType==='mouse';},{capture:true,passive:true});
 // Een klik en niet het neerzetten van de vinger: wie over een grafiek veegt of rolt, kiest niets.
 document.addEventListener('click',event=>{
  const figuur=event.target.closest?.('.prog-plaat')?.closest('.prog-grafiek');if(!figuur)return;
  const stap=event.target.closest('.prog-stap'),nu=keuzeVan(figuur);
  // Een schermlezer tikt op de stap zelf, zonder plaats op het scherm: dan gaat het over de waarde die hij net voorlas.
  const i=stap?nu??kiesbaar(gegevensVan(figuur)).at(-1):raak(figuur,event.clientX);
  kies(figuur,i===nu?null:i);
  // Na een klik met de muis werken de pijltjes meteen. De rand rond de grafiek komt pas als iemand die ook gebruikt.
  if(muis){const doel=figuur.querySelector('.prog-stap');doel.classList.add('is-geklikt');doel.focus({preventScroll:true});}
 });
 document.addEventListener('focusout',event=>event.target.classList?.remove('is-geklikt'));
 document.addEventListener('keydown',event=>{
  const figuur=event.target.closest?.('.prog-stap')?.closest('.prog-grafiek');
  if(!figuur||event.metaKey||event.ctrlKey||event.altKey)return;
  event.target.classList.remove('is-geklikt');
  const keuze=keuzeVan(figuur);
  if(event.key==='Escape'){if(keuze===null)return;kies(figuur,null);}
  else{
   const punten=kiesbaar(gegevensVan(figuur)),nu=punten.indexOf(keuze??punten.at(-1)),naar={ArrowLeft:nu-1,ArrowDown:nu-1,ArrowRight:nu+1,ArrowUp:nu+1,Home:0,End:punten.length-1}[event.key];
   if(naar===undefined)return;
   kies(figuur,punten[Math.min(punten.length-1,Math.max(0,naar))]);
  }
  // Ook niet rollen, en Esc laat een venster rond de grafiek open.
  event.preventDefault();
 });
}
// Schrijf een grafiek opnieuw. Gaat ze over dezelfde dagen (een andere stof in dezelfde periode), dan blijft staan wat de
// klant aantikte.
export function vervangGrafiek(houder,html){
 const oud=houder.querySelector('.prog-grafiek'),keuze=oud?keuzeVan(oud):null,dagen=oud&&String(gegevensVan(oud).bij);
 houder.innerHTML=html;
 const nieuw=houder.querySelector('.prog-grafiek');
 if(keuze!==null&&nieuw&&String(gegevensVan(nieuw).bij)===dagen)kies(nieuw,keuze);
}
