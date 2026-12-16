// Het MDK’tje van de coach (25/11/2026): gedeelde, pure regels voor het paneel op het coachdashboard.
// Geen DOM en geen netwerk, zodat alles hier met een unittest te bewaken is.
import {gesprekTitel,voorOpslag,uitOpslag,knipGesprek,INGEKORT_NOTITIE} from '../client/vraag-model.js';
export {gesprekTitel,voorOpslag,uitOpslag,knipGesprek,INGEKORT_NOTITIE};

export const COACH_MDKTJE=Object.freeze({klantenInLijst:40,gesprekkenInLijst:30,vraagTekens:1200});

// De naam waaronder de coach een klant kent: de voornaam, anders het deel van het e-mailadres voor de @.
export function klantNaam(klant){
 const voornaam=String(klant?.voornaam??'').trim();
 return voornaam||String(klant?.email??'').split('@')[0]||'Klant';
}

// Zoekt in de klantenlijst op naam of e-mailadres, zonder onderscheid tussen hoofd- en kleine letters of accenten.
const plat=tekst=>String(tekst??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
export function zoekKlanten(klanten,tekst,max=COACH_MDKTJE.klantenInLijst){
 const lijst=(Array.isArray(klanten)?klanten:[]).filter(k=>k&&typeof k.id==='string');
 const zoek=plat(tekst);
 const gevonden=zoek?lijst.filter(k=>plat(k.voornaam).includes(zoek)||plat(k.email).includes(zoek)):lijst;
 return [...gevonden].sort((a,b)=>klantNaam(a).localeCompare(klantNaam(b),'nl',{sensitivity:'base'})).slice(0,max);
}

// De datum van een bewaard gesprek, kort: "25/11" of, van een ander jaar, "25/11/2025".
export function gesprekDag(iso,nu=Date.now()){
 const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';
 const dag=new Intl.DateTimeFormat('nl-BE',{timeZone:'Europe/Brussels',day:'2-digit',month:'2-digit',year:'numeric'}).format(d);
 const jaarNu=new Intl.DateTimeFormat('nl-BE',{timeZone:'Europe/Brussels',year:'numeric'}).format(new Date(nu));
 return dag.endsWith(`/${jaarNu}`)?dag.slice(0,5):dag;
}

// --- een klant coachen in de chat (25/11/2026, wens Maxime) --------------------------------------------------------
// De coach typt "ik wil nu Anton coachen" of tikt op de knop: het paneel toont dan de workouts van de klant en
// daarna oefening per oefening. De sets vult de coach in; bij het afronden komt de training in het logboek van de
// klant. Het MDK’tje schrijft zelf niets: de coach bevestigt.

// Vraagt de coach om een training te starten? Een vraag over trainingen ("Wat valt op in de trainingen?") is dat niet.
const COACH_START=/\b(coachen|coach ik|trainen|training starten|workout starten|start(en)? (de |een |met de |met een )?(training|workout|sessie)|sessie starten)\b/;
export function wilCoachen(tekst){
 const zin=plat(tekst);
 return Boolean(zin)&&!zin.endsWith('?')&&zin.length<=120&&COACH_START.test(zin);
}
// Zoekt in een zin de ene klant die bedoeld is: "ik wil nu anton coachen" vindt Anton. Twee of meer klanten die
// passen, of geen, geeft null: dan kiest de coach zelf uit de lijst.
// Alle klanten die in een zin genoemd worden (voornaam, e-mailadres of het deel ervan voor de @).
const woordenVan=tekst=>plat(tekst).split(/[^a-z0-9@._-]+/).filter(w=>w.length>=2);
const naamDelen=k=>[...plat(k.voornaam).split(/\s+/),plat(k.email),plat(k.email).split('@')[0]].filter(Boolean);
export function klantenInZin(klanten,tekst){
 const woorden=new Set(woordenVan(tekst));
 if(!woorden.size)return [];
 return (Array.isArray(klanten)?klanten:[]).filter(k=>k&&typeof k.id==='string'&&naamDelen(k).some(deel=>woorden.has(deel)));
}
export function zoekKlantInZin(klanten,tekst){
 const raak=klantenInZin(klanten,tekst);
 return raak.length===1?raak[0]:null;
}
// De chat van de coach begint zonder klant (26/11/2026, wens Maxime): wat de coach typt, wordt zo gelezen.
//  - "Anton"                          -> die klant openen;
//  - "ik wil nu Anton coachen"        -> die klant openen en de training starten;
//  - "Hoe ging de voeding van Anton?" -> die klant openen en de vraag meteen stellen;
//  - twee of meer klanten passen      -> kiezen ('kiezen', met de kandidaten);
//  - niemand past                     -> 'geen'.
export function leesStartzin(klanten,tekst){
 const zin=String(tekst??'').trim();
 if(!zin)return {soort:'leeg'};
 const coachen=wilCoachen(zin);
 const genoemd=klantenInZin(klanten,zin),direct=zoekKlanten(klanten,zin,8);
 const klant=genoemd.length===1?genoemd[0]:!genoemd.length&&direct.length===1?direct[0]:null;
 if(klant){
  const delen=new Set(naamDelen(klant));
  const rest=woordenVan(zin).filter(w=>!delen.has(w));
  return {soort:'klant',klant,coachen,vraag:!coachen&&rest.length>=2?zin:null};
 }
 const kandidaten=genoemd.length>1?zoekKlanten(genoemd,'',8):direct.length>1?direct:[];
 return kandidaten.length?{soort:'kiezen',kandidaten,coachen}:{soort:'geen'};
}
// De regel die na het afronden in het gesprek blijft staan (en zo ook bewaard wordt en naar de AI-dienst gaat).
export function trainingRegel(naam,resultaat,volumeTekst){
 const sets=Number(resultaat?.sets)||0;
 return `Training gelogd voor ${naam}: ${String(resultaat?.naam||'Workout')} · ${sets} ${sets===1?'set':'sets'} · ${volumeTekst} volume.`;
}

// Het figuurtje in de kop van het paneel leeft zoals in de chat van de klant (27/11/2026, wens Maxime). Zijn basis
// volgt het gesprek: hij denkt na zolang een antwoord of het overzicht van een klant onderweg is, leest mee terwijl
// de coach typt, en staat anders in zijn rust.
export const botjeBasis=({bezig=false,laadt=false,tekst=''}={})=>bezig||laadt?'denkt':String(tekst??'').trim()?'typen':'rust';
// Wat hij op het beginscherm doet na een zin van de coach: bij meerdere klanten die passen toont hij de keuze,
// bij geen enkele haalt hij zijn schouders op.
export const startGebaar=soort=>soort==='kiezen'?'voorstel':'storing';
// Een training die de coach met een klant afrondt, viert hij met de animatie van een workout; de rest speelt
// zoals de kaart het vraagt.
export const kaartGebaar=naam=>naam==='toegepast'?'workout':naam;
// Waar de knop op het dashboard onthoudt wat het figuurtje vandaag al deed (begint met mdk2-: uitloggen wist het).
export const COACH_GEZIEN_SLEUTEL='mdk2-mdktje-gezien-coach';
