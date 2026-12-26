// De doelen van de klant zoals ze getoond worden (11/12/2026, vraag van Maxime): op Progressie een lijst met per doel
// de laatst gelogde stand, haar datum, het doel en hoe ver het nog is. De cijfers komen van de server (actie doelen,
// regels in assets/services/doelen-rekenen.js); dit bestand maakt er alleen tekst en opmaak van, in de taal van de
// klant. De naam van een oefening is van de klant of de coach en wordt niet vertaald.
// Op het beginscherm van de web-app blijft de knop naar Skool staan (beslissing van Maxime, 11/12/2026); de kaart
// met de doelen in de plaats van die knop is voor de app uit de App Store, die haar eigen scherm tekent met
// dezelfde serveractie.
import {t,getal} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {dagTekst} from '../../ui/datum.js';

export const DOEL_LABEL=Object.freeze({gewicht:'Gewicht',vet:'Vetpercentage',spier:'Spiermassa',workouts:'Trainingen {jaar}',stappen:'Stappen'});
export const doelLabel=d=>d.soort==='oefening'?String(d.naam||''):(DOEL_LABEL[d.soort]?t(DOEL_LABEL[d.soort],{jaar:d.jaar??''}):String(d.soort||''));
// "70 kg", "21 %", "8.200": het getal in de schrijfwijze van de taal, met de eenheid erachter.
export const waardeTekst=(waarde,eenheid)=>waarde===null||waarde===undefined?'':`${getal(waarde,{maximumFractionDigits:1})}${eenheid?` ${eenheid}`:''}`;
// Naast de naam: van wanneer de stand is ("vandaag", "14 december"). Bij de trainingen van dit jaar is er geen ene datum.
const wanneer=(d,vandaag)=>d.huidig===null?'':d.soort==='workouts'?t('dit jaar'):dagTekst(d.datum,vandaag);
// Hoe ver het nog is, achter het doel: "doel 78,2 kg, nog 3,1 kg".
export function restTekst(d){
 if(d.huidig===null)return t('nog niets gelogd');
 if(d.richting==='gehaald')return t('gehaald');
 return t('nog {rest}',{rest:waardeTekst(d.rest,d.eenheid)});
}

// De lijst op Progressie: elk doel met zijn stand, zijn doel en hoe ver het nog is. Waar meer beter is (een
// oefening, trainingen, stappen) staat er een balk bij.
export function doelenLijstHtml(stand,vandaag){
 const doelen=Array.isArray(stand?.doelen)?stand.doelen:[];
 return doelen.map(d=>`<div class="doel-rij doel-rij--${e(d.soort)}"><div class="doel-hoofd"><strong>${e(doelLabel(d))}</strong><span class="doel-wanneer">${e(wanneer(d,vandaag))}</span></div><p class="doel-cijfers">${d.huidig===null?'':`<b>${e(waardeTekst(d.huidig,d.eenheid))}</b> `}<span>${e(`${t('doel {doel}',{doel:waardeTekst(d.doel,d.eenheid)})}, ${restTekst(d)}`)}</span></p>${d.deel===null||d.deel===undefined?'':`<div class="doel-balk" role="img" aria-label="${e(t('{procent} % van je doel',{procent:Math.round(d.deel*100)}))}"><i style="width:${Math.round(d.deel*100)}%"></i></div>`}</div>`).join('');
}
