// De tekst en de kleine bouwstenen die de schermen van Progressie delen (22/12/2026, werklijst nrs. 5, 11 en 16):
// getallen met een komma, datums, een verschil in gewone woorden, en de rijen, keuzes en lege schermen.
// Alles gaat door t(); namen van oefeningen en trainingen en wat de coach schreef, worden nooit vertaald.
import {t,getal,datum as inDatum} from '../../ui/taal.js';
import {escapeHtml as e,renderError} from '../../ui/shell.js';
import {adresVan} from './progressie-detail-model.js';

// ---- getallen en datums ------------------------------------------------------------------------------------------
export const cijfer=(n,decimalen=1)=>getal(n,{maximumFractionDigits:decimalen});
// "december", of "december 2025" als het niet dit jaar was. Een dag zelf schrijft assets/ui/datum.js.
export const maandTekst=(maand,vandaag)=>inDatum(new Date(`${maand}-15T12:00:00Z`),{month:'long',...(maand.slice(0,4)===vandaag.slice(0,4)?{}:{year:'numeric'}),timeZone:'Europe/Brussels'});
// "9 nov", of "9 nov 2025" als het niet dit jaar was: voor het vakje boven een grafiek, waar geen plaats is voor de maand
// voluit. Sommige toestellen zetten een punt achter de afkorting; die gaat eraf.
export const kortDag=(dag,vandaag)=>`${inDatum(new Date(`${dag}T12:00:00Z`),{day:'numeric',month:'short',timeZone:'UTC'}).replaceAll('.','')}${dag.slice(0,4)===vandaag.slice(0,4)?'':` ${dag.slice(0,4)}`}`;
export const weekTekst=(start,nu,vandaag)=>nu?t('deze week'):t('week van {datum}',{datum:kortDag(start,vandaag)});
// De keuzes boven een grafiek; 0 is alles wat de klant ooit bijhield.
export const periodeNaam=dagen=>({0:t('All time'),7:t('7 dagen'),30:t('30 dagen'),90:t('90 dagen'),365:t('1 jaar')})[dagen];
// Een woord vooraan een regel krijgt een hoofdletter; de datum zelf blijft klein in een zin.
export const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);

// ---- een verschil in woorden -------------------------------------------------------------------------------------
// "1,1 minder", "0,3 meer", "gelijk gebleven". Nooit een min- of plusteken: dat leest als goed of slecht.
export const verschilTekst=verschil=>verschil===null||verschil===undefined?'':verschil===0?t('gelijk gebleven'):verschil<0?t('{n} minder',{n:cijfer(-verschil)}):t('{n} meer',{n:cijfer(verschil)});
// "1,6 kg minder in 90 dagen". Begint de reeks pas later in de gekozen periode, dan staat er sinds wanneer, kort genoeg voor
// één regel: "7,2 kg minder sinds 29 okt 2025".
export function gewichtVerschil(stuk,dagen,vandaag){
 if(stuk.verschil===null)return '';
 const wanneer=stuk.heel?t('in {periode}',{periode:periodeNaam(dagen)}):t('sinds {datum}',{datum:kortDag(stuk.eerste.datum,vandaag)});
 return `${stuk.verschil===0?t('gelijk gebleven'):stuk.verschil<0?t('{n} kg minder',{n:cijfer(-stuk.verschil)}):t('{n} kg meer',{n:cijfer(stuk.verschil)})} ${wanneer}`;
}

// ---- bouwstenen --------------------------------------------------------------------------------------------------
export const pijl='<span class="prog-pijl" aria-hidden="true">›</span>';
// Een keuze uit een paar mogelijkheden (de periode). De tekst komt vertaald binnen.
export const keuzes=(soort,naam,opties,gekozen)=>`<div class="prog-keuzes" role="group" aria-label="${e(naam)}">${opties.map(([waarde,tekst])=>`<button type="button" class="prog-keuze" aria-pressed="${waarde===gekozen}" data-${soort}="${e(waarde)}">${e(tekst)}</button>`).join('')}</div>`;
// Een rij met een titel, een regel eronder en iets rechts. Met `naar` is het een link naar een ander deel van
// Progressie, met `data` een knop die een venster opent.
export function rij({naar=null,data='',titel,onder='',rechts='',toon=''}){
 const binnen=`<span class="prog-rij-tekst"><b>${e(titel)}</b>${onder?`<span>${e(onder)}</span>`:''}</span>${rechts===''?'':`<span class="prog-rij-rechts${toon?` prog-rij-rechts--${toon}`:''}">${e(rechts)}</span>`}${pijl}`;
 return naar?`<a class="prog-rij" href="${e(adresVan(naar))}">${binnen}</a>`:`<button type="button" class="prog-rij" ${data}>${binnen}</button>`;
}
export const kaart=(binnen,soort='')=>`<div class="prog-vak${soort?` prog-vak--${soort}`:''}">${binnen}</div>`;
export const groot=(getalTekst,zin='')=>`<p class="prog-groot"><strong>${e(getalTekst)}</strong>${zin?` <span>${e(zin)}</span>`:''}</p>`;
// Een leeg scherm: één zin en een knop naar de volgende stap.
export const leeg=(zin,knop,adres)=>`<div class="prog-leeg"><p>${e(zin)}</p><a class="knop" href="${e(adres)}">${e(knop)}</a></div>`;
// Lukt iets niet, dan zegt het scherm wat er scheelt en staat er een knop bij om het opnieuw te proberen.
export const mislukt=error=>`${renderError(error?.message||String(error))}<button type="button" class="knop knop--stil" id="opnieuw">${t('Opnieuw proberen')}</button>`;
