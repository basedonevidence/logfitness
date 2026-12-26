// De taalkeuze rechtsboven (19/11/2026, vraag van Maxime: "de taal selector mag boven in de rechter hoek").
// Twee korte knoppen, NL en EN, waarvan de gekozen taal aangeduid is. Ze staan in het rechtervak van de merkbalk op
// elke klantpagina (de schil zet ze er bij het starten in) en rechtsboven op het inlogscherm van de klant. Niet in
// het coachportaal: dat blijft Nederlands.
//
// Wisselen werkt zoals op de pagina Meer: zetTaal() bewaart de keuze en de pagina herlaadt, zodat een pagina nooit
// half in twee talen staat. De keuze gaat daarna ook naar het account (taal-account.js).
//
// Niet-bewaarde invoer. Herladen wist wat de klant typte en nog niet bewaarde. Daarom:
//   - het Dagboek, een meting en de workout bewaren zelf wat de klant typt, in de browser, en tonen het na het herladen
//     terug: daar wisselt de taal zonder vraag;
//   - op elke andere pagina komt er eerst een bevestiging, maar alleen als de klant zelf een veld aanraakte dat nu
//     anders staat dan toen het getekend werd. Een zoekveld of een datumkiezer telt niet mee. Een pagina die haar
//     formulier na het bewaren laat staan, meldt met de gebeurtenis mdk:bewaard dat er niets meer openstaat.
import {t,taal,zetTaal,TALEN,TAALNAMEN} from './taal.js';

export const TAAL_KORT=Object.freeze({nl:'NL',en:'EN'});
// De namen van de talen staan elk in hun eigen taal (lang) en worden niet vertaald. De volledige naam staat in het
// aria-label, met de korte code erbij zodat ook spraakbediening de knop vindt.
export const taalknopHtml=({actief=taal(),inlog=false}={})=>`<span class="taalknop${inlog?' taalknop--inlog':''}" role="group" aria-label="${t('Taal')}">${TALEN.map(code=>`<button type="button" data-taal="${code}" lang="${code}" title="${TAALNAMEN[code]}" aria-label="${TAALNAMEN[code]} (${TAAL_KORT[code]})" aria-pressed="${code===actief}">${TAAL_KORT[code]}</button>`).join('')}</span>`;

// Pagina's die zelf bewaren wat de klant typt en het na herladen terug tonen.
export const CONCEPT_PAGINAS=Object.freeze(['/app/daglog.html','/app/metingen.html','/app/workout.html']);
// Zo lang na de laatste toets wacht het herladen, zodat de pagina eerst kan bewaren. Het Dagboek (sinds 22/12/2026
// een kaart die vanzelf bewaart) doet dat ook nog bij het verlaten van de pagina.
export const CONCEPT_WACHT_MS=600;

const VELD='input,textarea,select,[contenteditable]:not([contenteditable="false"])';
// Velden waarin de klant bladert of zoekt, niet iets invult dat bewaard moet worden.
const GEEN_INVOER=new Set(['date','week','month','time','datetime-local','search','hidden','submit','button','reset','image']);
// Staat dit veld anders dan toen het getekend werd?
export function isGewijzigd(el){
 if(!el||el.isConnected===false||el.disabled)return false;
 const tag=String(el.tagName||'').toLowerCase(),soort=String(el.type||'').toLowerCase();
 if(tag==='select'){
  const opties=[...(el.options||[])];
  if(el.multiple)return opties.some(optie=>optie.selected!==optie.defaultSelected);
  const standaard=opties.findIndex(optie=>optie.defaultSelected);
  return el.selectedIndex!==(standaard<0?0:standaard);
 }
 if(tag==='input'&&GEEN_INVOER.has(soort))return false;
 if(soort==='checkbox'||soort==='radio')return el.checked!==el.defaultChecked;
 if(soort==='file')return (el.files?.length||0)>0;
 if(tag==='input'||tag==='textarea')return String(el.value??'')!==String(el.defaultValue??'');
 return String(el.textContent||'').trim()!=='';
}
// Een pagina die haar formulier na het bewaren laat staan (Over jou), meldt zelf dat alles bewaard is.
export const BEWAARD_GEBEURTENIS='mdk:bewaard';
// Houdt bij welke velden de klant zelf aanraakte. Wat een script invult (een bewaarde meting, een concept), telt
// dus niet mee; wat na het bewaren opnieuw getekend wordt of als bewaard gemeld is, ook niet meer.
// De kop van een klantpagina onthoudt al vanaf het begin welke velden aangeraakt zijn (window.__mdkInvoer, zie
// scripts/sync-klant-schil.mjs): deze knop wordt pas later geladen en neemt die lijst één keer over.
export function vroegeInvoer(bron=globalThis){
 const lijst=bron?.__mdkInvoer;
 if(!Array.isArray(lijst))return [];
 bron.__mdkInvoer=null;
 return lijst;
}
export function volgInvoer(doc,nu=()=>Date.now(),eerder=vroegeInvoer()){
 const geraakt=new Set((Array.isArray(eerder)?eerder:[]).filter(el=>el&&typeof el.matches==='function'&&el.matches(VELD)));
 let laatst=geraakt.size?nu():-Infinity;
 const noteer=gebeurtenis=>{const el=gebeurtenis?.target;if(el&&typeof el.matches==='function'&&el.matches(VELD)){geraakt.add(el);laatst=nu();}};
 doc.addEventListener('input',noteer,true);doc.addEventListener('change',noteer,true);
 doc.addEventListener(BEWAARD_GEBEURTENIS,()=>geraakt.clear(),true);
 return {nietBewaard:()=>[...geraakt].some(isGewijzigd),sindsInvoer:()=>nu()-laatst};
}

// Koppelt de twee knoppen. nietBewaard: is er invoer die bij herladen verloren gaat; sindsInvoer: hoeveel ms geleden
// de klant voor het laatst typte.
export function koppelTaalknop(groep,{nietBewaard=()=>false,sindsInvoer=()=>Infinity,bevestig=tekst=>confirm(tekst),meld=()=>{},herlaad=()=>location.reload(),straks=(fn,ms)=>setTimeout(fn,ms)}={}){
 let bezig=false;
 groep.addEventListener('click',gebeurtenis=>{
  const knop=gebeurtenis.target?.closest?.('button[data-taal]');
  if(!knop||bezig)return;
  const code=knop.dataset.taal;
  // De gekozen taal aantikken doet niets.
  if(code===taal())return;
  if(nietBewaard()&&!bevestig(t('Wat je op deze pagina invulde en nog niet bewaarde, gaat verloren als je van taal wisselt. Toch wisselen?')))return;
  if(!zetTaal(code)){meld(t('Je keuze kon niet worden bewaard.'));return;}
  bezig=true;
  for(const andere of groep.querySelectorAll('button[data-taal]'))andere.setAttribute('aria-pressed',String(andere===knop));
  groep.setAttribute('aria-busy','true');
  const wacht=Math.max(0,CONCEPT_WACHT_MS-sindsInvoer());
  if(wacht>0)straks(herlaad,wacht);else herlaad();
 });
 return groep;
}

// Zet de taalkeuze in het rechtervak van de merkbalk. Dat vak heeft zijn breedte al (de balk is drie kolommen), dus
// de balk verspringt niet en wordt niet hoger.
export function plaatsTaalknop(balk,{doc=typeof document!=='undefined'?document:null,pad=typeof location!=='undefined'?location.pathname:'',...opties}={}){
 const vak=balk?.querySelector?.('.brandbar-kant--rechts');
 if(!vak||!doc||vak.querySelector('.taalknop'))return null;
 vak.insertAdjacentHTML('beforeend',taalknopHtml());
 const invoer=volgInvoer(doc),conceptPagina=CONCEPT_PAGINAS.includes(pad);
 return koppelTaalknop(vak.querySelector('.taalknop'),{nietBewaard:()=>!conceptPagina&&invoer.nietBewaard(),sindsInvoer:invoer.sindsInvoer,...opties});
}
