// De doelen van de klant zoals ze getoond worden (11/12/2026, vraag van Maxime): op Progressie een lijst met per doel
// de laatst gelogde stand, haar datum, het doel en hoe ver het nog is. De cijfers komen van de server (actie doelen,
// regels in assets/services/doelen-rekenen.js); dit bestand maakt er alleen tekst en opmaak van, in de taal van de
// klant. De naam van een oefening is van de klant of de coach en wordt niet vertaald.
// Op het beginscherm van de web-app blijft de knop naar Skool staan (beslissing van Maxime, 11/12/2026); de kaart
// met de doelen in de plaats van die knop is voor de app uit de App Store, die haar eigen scherm tekent met
// dezelfde serveractie.
import {t,getal,datum as inDatum} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';

export const DOEL_LABEL=Object.freeze({gewicht:'Gewicht',vet:'Vetpercentage',spier:'Spiermassa',workouts:'Workouts {jaar}',stappen:'Stappen'});
export const doelLabel=d=>d.soort==='oefening'?String(d.naam||''):(DOEL_LABEL[d.soort]?t(DOEL_LABEL[d.soort],{jaar:d.jaar??''}):String(d.soort||''));
// "70 kg", "21 %", "8.200": het getal in de schrijfwijze van de taal, met de eenheid erachter.
export const waardeTekst=(waarde,eenheid)=>waarde===null||waarde===undefined?'':`${getal(waarde,{maximumFractionDigits:1})}${eenheid?` ${eenheid}`:''}`;
export const kortDatum=iso=>inDatum(new Date(`${iso}T12:00:00Z`),{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
// De regel onder de stand: wanneer ze gelogd is. Bij de workouts van dit jaar is er geen ene datum.
const wanneer=d=>d.huidig===null?t('Nog niets gelogd'):d.soort==='workouts'?t('dit jaar'):t('gelogd {datum}',{datum:kortDatum(d.datum)});
// Hoe ver het nog is, voor de lijst op Progressie.
export function restTekst(d){
 if(d.huidig===null)return '';
 if(d.richting==='gehaald')return t('Doel gehaald');
 return t('Nog {rest}',{rest:waardeTekst(d.rest,d.eenheid)});
}

// De lijst op Progressie: elk doel met zijn stand, zijn doel en hoe ver het nog is. Waar meer beter is (een
// oefening, workouts, stappen) staat er een balk bij.
export function doelenLijstHtml(stand){
 const doelen=Array.isArray(stand?.doelen)?stand.doelen:[];
 return doelen.map(d=>`<div class="doel-rij doel-rij--${e(d.soort)}"><div class="doel-hoofd"><strong>${e(doelLabel(d))}</strong><span class="doel-wanneer">${e(wanneer(d))}</span></div><div class="doel-cijfers"><b>${e(d.huidig===null?'–':waardeTekst(d.huidig,d.eenheid))}</b><span>${e(t('Doel {doel}',{doel:waardeTekst(d.doel,d.eenheid)}))}</span></div>${d.deel===null||d.deel===undefined?'':`<div class="doel-balk" role="img" aria-label="${e(t('{procent} % van je doel',{procent:Math.round(d.deel*100)}))}"><i style="width:${Math.round(d.deel*100)}%"></i></div>`}${restTekst(d)?`<p class="doel-rest">${e(restTekst(d))}</p>`:''}</div>`).join('');
}
