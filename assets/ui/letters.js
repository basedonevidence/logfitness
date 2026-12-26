// Letters die de instelling van de telefoon volgen (nr. 11 van de werklijst, 22/12/2026). Wie op zijn iPhone grotere
// letters koos, kreeg in de app toch de gewone maat: een webpagina volgt die instelling niet uit zichzelf. Dit stukje
// meet ze (de lettersoort -apple-system-body is 17 px in de gewone stand) en vergroot alle letters van de pagina in
// dezelfde verhouding, met -webkit-text-size-adjust. Dat werkt ook voor maten in px, dus geen enkel stijlblad hoeft
// ervoor te veranderen.
// - Nooit kleiner dan de gewone maat: daaronder zou een deel van de letters te klein worden.
// - Hoogstens een derde groter, zodat knoppen, tegels en tabellen blijven passen. Wie nog groter wil, zoomt in: dat
//   mag sinds dezelfde dag weer op elke pagina.
// - Alleen Safari op iPhone en iPad (en de app op hun beginscherm). Op een Mac is -apple-system-body 13 px en verandert
//   er niets; andere browsers kennen die lettersoort niet en houden hun eigen instelling.
export const GEWONE_LETTER=17,GROOTSTE_FACTOR=1.3;
export function letterFactor(px,gewoon=GEWONE_LETTER,grootst=GROOTSTE_FACTOR){
 return px>gewoon?Math.min(grootst,Math.round(px/gewoon*100)/100):1;
}
// Het script voor de kop van een klantpagina (scripts/sync-klant-schil.mjs), zodat de maat er is voor de pagina voor
// het eerst getekend wordt. Komt de klant terug uit de instellingen van zijn telefoon, dan meet het opnieuw.
export function letterScript(){
 return `(function(){var h=document.documentElement,nu=1;${letterFactor.toString()}
function meet(){if(!window.CSS||!CSS.supports||!CSS.supports('font','-apple-system-body'))return;
var p=document.createElement('span');p.style.cssText='position:absolute;visibility:hidden;font:-apple-system-body;-webkit-text-size-adjust:100%';
h.appendChild(p);var f=letterFactor(parseFloat(getComputedStyle(p).fontSize),${GEWONE_LETTER},${GROOTSTE_FACTOR});h.removeChild(p);
if(f===nu)return;nu=f;if(f>1)h.style.setProperty('-webkit-text-size-adjust',Math.round(f*100)+'%');else h.style.removeProperty('-webkit-text-size-adjust')}
function straks(){try{if(document.visibilityState!=='hidden')meet()}catch(e){}}
straks();addEventListener('pageshow',straks);document.addEventListener('visibilitychange',straks)})();`;
}
