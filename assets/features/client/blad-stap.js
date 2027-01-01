// Een blad met stappen (23/12/2026, wens van Maxime): wat je achter de plus van een maaltijd kiest, ligt als een stap
// bovenop het blad met de vier keuzes. Bovenaan zo'n stap staat links "‹ Lunch", de naam van het scherm waar je vandaan
// komt, en rechts het kruisje. De knop brengt je één stap terug, het kruisje sluit het hele blad.
// Een veeg naar rechts drukt dezelfde knop in (assets/ui/terugveeg.js).
//
// De bladen van de voedingspagina zijn lagen in de pagina (.modal-achter). Beschrijf het en Foto zijn een <dialog>, want
// ook de chat en het dagboek gebruiken ze. Dit bestand geeft beide dezelfde knop en dezelfde beweging (nutrition.css).
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';

const zegt=naam=>t('Terug naar {naam}',{naam});
// De knop voor een blad dat zijn inhoud telkens opnieuw tekent. onder: de id van de laag die er echt onder ligt; zonder
// ligt daar niets te zien (de vorige stap stond in hetzelfde blad) en toont de veeg enkel de naam. klasse: de beweging van
// een stap die net kwam (vloei.css). uit: het blad bewaart net iets; dan gaat de klant nergens heen, ook niet met een veeg.
export const terugKnop=(naam,{onder='',klasse='',uit=false}={})=>naam?`<button type="button" class="blad-terug${klasse?` ${klasse}`:''}"${onder?` data-onder="${e(onder)}"`:''}${uit?' disabled':''} aria-label="${e(zegt(naam))}">${e(naam)}</button>`:'';
// Dezelfde knop, als hij al in de pagina staat. Zonder naam is er niets om naar terug te gaan: dan is hij weg.
export function zetTerugKnop(knop,naam,onder=''){
 if(!knop)return;
 knop.hidden=!naam;
 knop.textContent=naam||'';
 if(naam)knop.setAttribute('aria-label',zegt(naam));else knop.removeAttribute('aria-label');
 if(naam&&onder)knop.dataset.onder=onder;else delete knop.dataset.onder;
}

// Een <dialog> openen. stap: hij schuift van rechts over het blad van de pagina. meteen: hij staat er zonder beweging (de
// lijst die terugkomt na het kiezen van een ingrediënt).
export function openBlad(dialog,{stap=false,meteen=false}={}){
 dialog.classList.remove('stap-terug','omlaag');
 dialog.classList.toggle('stap',stap);
 dialog.classList.toggle('meteen',meteen);
 dialog.showModal();
}
// Een <dialog> sluiten. terug: de stap schuift naar rechts weg, het vorige blad komt weer vrij. Anders zakt hij weg, samen
// met het blad eronder.
export function sluitBlad(dialog,{terug=false}={}){
 if(!dialog.open)return;
 dialog.classList.toggle('stap-terug',terug);
 dialog.classList.toggle('omlaag',!terug);
 dialog.close();
}
// De focus gaat in het blad dat net opent. Op een aanraakscherm komt daar geen gele rand bij: na het kiezen van een foto, of
// als het blad vanaf een andere pagina opent, tekent de browser die anders rond het kruisje.
export const focusInBlad=element=>element?.focus({preventScroll:true,focusVisible:matchMedia('(hover:none)').matches?false:undefined});
// Een tik naast het blad. Een tik op een lege plek van het blad zelf komt ook op de <dialog> uit: die telt niet.
// De bladen gebruiken sinds 28/12/2026 bijTikNaast (assets/ui/tik-naast.js). Deze functie blijft staan voor een pagina van de vorige
// versie die zonder verbinding uit het geheugen van het toestel komt: die vraagt ernaar, en start anders niet.
export function naastBlad(dialog,event){
 if(event.target!==dialog)return false;
 const vak=dialog.getBoundingClientRect();
 return event.clientX<vak.left||event.clientX>vak.right||event.clientY<vak.top||event.clientY>vak.bottom;
}
