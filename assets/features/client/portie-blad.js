// De hoeveelheid kiezen (22/12/2026, nrs. 2, 10 en 25): een − en een + rond "1 stuk", met het gewicht eronder en
// "Liever in gram". Het blad voor iets nieuws en het blad om iets te wijzigen gebruiken deze bediening allebei, zodat
// ze overal hetzelfde rekent. De regels staan in voeding-maten.js en voeding-portie-model.js; hier staat het scherm.
import {t,getal} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {aantalVoor,gramVoor,halvenVan,volgendeHalve,volgendGewicht,maatTekst,maatMeervoud,gramTekst,portiesTekst} from './voeding-maten.js';
import {binnenGrenzen,leesHoeveel,GRAM_MAX,PORTIES_MAX} from './voeding-portie-model.js';
import {decimaal} from './macro-tekst.js';

// Onder de titel van het blad: bij welke maaltijd het hoort en wat het telt. "Bij je ontbijt, 105 kcal".
export const bijJe=(maaltijd,kcal)=>t('Bij je {maaltijd}, {kcal} kcal',{maaltijd:maaltijd.toLowerCase(),kcal:getal(Math.round(Number(kcal)||0))});
// De titel van een blad is de naam van het product. Een lange naam staat kleiner: anders bestaat het blad uit titel.
export const bladTitel=naam=>`<h2 class="blad-titel${naam.length>22?' blad-titel--lang':''}">${e(naam)}</h2>`;

// vak: het element waarin de bediening komt. basis: waar elke andere hoeveelheid van vertrekt (voeding-portie-model.js).
// maat: de gewone maat van het product, of null. inGram: wat de klant de vorige keer koos. id: het begin van de id's.
// opWijzig(hoeveel) na elke wijziging, opVoorkeur(inGram) na "Liever in gram" of "Liever in stuks", opEnter() na Enter.
export function maakPortieKiezer({vak,basis,hoeveel,maat=null,eenheid='g',inGram=false,id='portie',opWijzig=()=>{},opVoorkeur=()=>{},opEnter=()=>{}}){
 const metGewicht=basis.soort==='gram',ml=eenheid==='ml';
 let nu=hoeveel;
 // Komt het gewicht niet uit op een halve maat (137 g brood), dan opent het blad in gram: "3,9 sneetjes" zegt niemand.
 let inGewicht=metGewicht&&(!maat||inGram||halvenVan(nu,maat)===null);

 vak.innerHTML=`<div class="portie-stap" role="group" aria-label="${t('Hoeveelheid')}">
  <button type="button" class="portie-knop" data-stap="-1" aria-label="${t('Minder')}">−</button>
  <div class="portie-midden"><output class="portie-aantal" id="${id}-aantal"></output><span class="portie-gewicht"><input type="text" inputmode="decimal" autocomplete="off" maxlength="7" id="${id}-getal" aria-label="${ml?t('Hoeveelheid in milliliter'):t('Gewicht in gram')}"><span aria-hidden="true">${ml?'ml':'g'}</span></span></div>
  <button type="button" class="portie-knop" data-stap="1" aria-label="${t('Meer')}">+</button>
 </div>
 <p class="portie-onder"><span></span><button type="button" class="portie-wissel"></button></p>`;
 const vind=wat=>vak.querySelector(wat);
 const min=vind('[data-stap="-1"]'),plus=vind('[data-stap="1"]'),tekst=vind('.portie-aantal'),gewicht=vind('.portie-gewicht'),invoer=vind('input'),onder=vind('.portie-onder'),ernaast=vind('.portie-onder span'),wissel=vind('.portie-wissel');

 const volgende=richting=>!metGewicht?volgendeHalve(nu,richting):inGewicht?volgendGewicht(nu,richting,GRAM_MAX):gramVoor(volgendeHalve(aantalVoor(nu,maat),richting),maat);
 function zetInvoer(){
  invoer.value=decimaal(nu);
  invoer.style.width=`${Math.max(2,invoer.value.length)+.4}ch`;
 }
 function teken({typt=false}={}){
  gewicht.hidden=!inGewicht;tekst.hidden=inGewicht;
  if(inGewicht){if(!typt)zetInvoer();}
  else tekst.textContent=metGewicht?maatTekst(aantalVoor(nu,maat),maat):portiesTekst(nu);
  // Onder de hoeveelheid: het gewicht bij een maat, en andersom. Zonder maat is er niets om naar te wisselen.
  onder.hidden=!metGewicht||!maat;
  if(!onder.hidden){
   const halven=halvenVan(nu,maat);
   ernaast.textContent=inGewicht?(halven===null?'':maatTekst(halven,maat)):gramTekst(nu,eenheid);
   wissel.textContent=inGewicht?t('Liever in {maat}',{maat:maatMeervoud(maat)}):ml?t('Liever in milliliter'):t('Liever in gram');
  }
  min.disabled=Math.abs(volgende(-1)-nu)<1e-9||(!inGewicht&&metGewicht&&aantalVoor(nu,maat)<=0.5+1e-6);
  plus.disabled=metGewicht?volgende(1)>GRAM_MAX||nu>=GRAM_MAX:nu>=PORTIES_MAX;
 }
 function zet(waarde,opties){nu=binnenGrenzen(basis,waarde);teken(opties);opWijzig(nu);}

 for(const knop of [min,plus])knop.addEventListener('click',()=>{
  zet(volgende(Number(knop.dataset.stap)));
  // Is de grens bereikt, dan gaat de knop uit; de focus blijft in de bediening.
  if(knop.disabled)(knop===min?plus:min).focus({preventScroll:true});
 });
 // Tijdens het typen blijft staan wat de klant typt; een leeg of onaf vak verandert niets aan de hoeveelheid.
 invoer.addEventListener('input',()=>{
  invoer.style.width=`${Math.max(2,invoer.value.length)+.4}ch`;
  const getypt=leesHoeveel(invoer.value);if(getypt!==null)zet(getypt,{typt:true});
 });
 invoer.addEventListener('focus',()=>invoer.select());
 invoer.addEventListener('blur',()=>{if(inGewicht)zetInvoer();});
 invoer.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();opEnter();}});
 wissel.addEventListener('click',()=>{inGewicht=!inGewicht;teken();opVoorkeur(inGewicht);});
 teken();
 return {get hoeveel(){return nu;}};
}
