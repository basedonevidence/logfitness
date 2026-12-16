// De brug tussen de datalaag en de taalkeuze van de klant-app (taalkeuze fase 3, 19/11/2026). Pure logica, zonder
// DOM en zonder netwerk, dus in Node te testen.
//
// 1. Foutmeldingen. De datalaag (assets/services/) en de server gooien en sturen hun meldingen in het Nederlands.
//    Dat blijft zo: de Nederlandse tekst is de sleutel van het woordenboek (assets/i18n/en-fouten.js), het
//    coachportaal toont ze ongewijzigd en de server blijft Nederlands sturen. Een melding wordt vertaald op de
//    plek waar ze de datalaag verlaat: elke functie die de klant-app uit de datalaag oproept, is omhuld met
//    metVertaling(). Zo hoeft geen enkel scherm zelf aan vertalen te denken, en een nieuw scherm kan het niet
//    vergeten. Een melding van de server komt langs dezelfde weg binnen en wordt op haar exacte Nederlandse tekst
//    vertaald. Staat een tekst niet in het woordenboek, dan blijft ze Nederlands.
//
//    In het Nederlands (en dus altijd op de coachkant, zie opCoachKant in assets/ui/taal.js) geeft metVertaling()
//    de functie zelf terug: daar verandert er niets, ook de functie niet. De taal staat vast per paginalading.
//
// 2. AI-antwoorden. Bij Engels gaat taal:'en' mee met elk verzoek naar een AI-route van de klant, zodat de server
//    het model om Engels vraagt (lib/server/ai-taal.mjs). Bij Nederlands gaat er niets extra mee: het verzoek is
//    byte voor byte wat het was. De programma-assistent van de coach krijgt het veld nooit.
import {t,taal,heeftVertaling,STANDAARD_TAAL} from '../ui/taal.js';

// De melding van een fout in de gekozen taal. De fout zelf blijft dezelfde (naam, code, status), alleen de tekst
// verandert. Een fout die al vertaald is, blijft staan: haar Engelse tekst is geen sleutel van het woordenboek.
export function vertaalFout(fout){
 try{if(fout&&typeof fout.message==='string'&&heeftVertaling(fout.message))fout.message=t(fout.message);}
 catch{/* een melding die niet te wijzigen is, blijft Nederlands */}
 return fout;
}
// Omhult een functie van de datalaag: wat ze gooit of afwijst, krijgt zijn melding in de gekozen taal. Werkt voor
// gewone functies en voor functies die een belofte teruggeven; eigenschappen van de functie (zoals vergeet() van
// de sessielezer) blijven bereikbaar.
export function metVertaling(fn){
 if(typeof fn!=='function'||taal()===STANDAARD_TAAL)return fn;
 const omhuld=function(...args){
  let uit;
  try{uit=fn.apply(this,args);}catch(fout){throw vertaalFout(fout);}
  return uit&&typeof uit.then==='function'?uit.then(undefined,fout=>{throw vertaalFout(fout);}):uit;
 };
 return Object.assign(omhuld,fn);
}
// Hetzelfde voor elk van de functies van een object (de diensten van createServices, de wachtrij, de foto's).
export function metVertalingAlle(diensten){
 if(taal()===STANDAARD_TAAL)return diensten;
 return Object.fromEntries(Object.entries(diensten).map(([naam,waarde])=>[naam,metVertaling(waarde)]));
}

// Het verzoek aan een AI-route, met de taal erbij als de klant Engels koos.
export function aiVerzoek(action,payload,code=taal()){
 return action!=='program'&&code!==STANDAARD_TAAL?{...payload,taal:code}:payload;
}
