// Jouw MDK’tje in de taal van de klant (taalkeuze fase 3, 19/11/2026).
//
// De server schrijft altijd Nederlands. Wat het MODEL antwoordt, volgt de taal van de vraag en komt hier nooit
// langs. Maar een paar zinnen schrijft de server zelf in een antwoord: de zin bij een voorstel ("Kijk het na en tik
// op Toepassen als het klopt."), de reden waarom een voorstel niet kon, en de zin als de AI-dienst een vraag
// weigert. Die zinnen verwijzen naar de app (de knop Toepassen heet in het Engels Apply), dus horen ze in de taal
// van de app te staan. De keuze (19/11): de app herkent ze op hun exacte Nederlandse tekst en zet de vertaling in
// de plaats op het moment dat het antwoord binnenkomt; zo staat het ook vertaald in het bewaarde gesprek. De server
// en zijn antwoord veranderen niet, en een toestel met de vorige versie van de app merkt er niets van.
// De vaste zinnen zelf staan in mdktje-voorstel.js en vraag-model.js, die de server ook laadt: één bron.
// In het Nederlands geeft alles hier exact de invoer terug.
import {t,taal,heeftVertaling} from '../../ui/taal.js';
import {VOORSTEL_SLOT,VOORSTEL_AFGEWEZEN} from './mdktje-voorstel.js';

// De coach in een vaste zin: zijn voornaam blijft staan. Heeft hij geen naam in zijn profiel, dan schrijft de server "je coach".
const coach=naam=>naam==='je coach'?t('je coach'):naam;
// Redenen met een wisselend stuk (de naam van een oefening of een workout, zoals het model of de coach ze schreef, of
// de voornaam van de coach: één woord, zoals coachVoornaam in lib/server/vraag-coach.mjs ze geeft, of "je coach"). De
// volgorde telt: de zin over de oefenlijst past ook op het ruimere patroon eronder.
const PATRONEN=[
 [/^Vraag het opnieuw of bespreek het met (je coach|[\p{L}'’-]+)\.$/u,m=>t('Vraag het opnieuw of bespreek het met {coach}.',{coach:coach(m[1])})],
 [/^Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor\. Bespreek dat met (je coach|[\p{L}'’-]+)\.$/u,m=>t('Een doel onder 1200 of boven 6000 kcal stel ik hier niet voor. Bespreek dat met {coach}.',{coach:coach(m[1])})],
 [/^Meer dan 750 kcal verschil in één keer stel ik hier niet voor\. Bespreek dat met (je coach|[\p{L}'’-]+)\.$/u,m=>t('Meer dan 750 kcal verschil in één keer stel ik hier niet voor. Bespreek dat met {coach}.',{coach:coach(m[1])})],
 [/^Dat schema komt van je coach\. Een aanpassing daaraan bespreek je met (je coach|[\p{L}'’-]+)\.$/u,m=>t('Dat schema komt van je coach. Een aanpassing daaraan bespreek je met {coach}.',{coach:coach(m[1])})],
 [/^"(.+)" staat niet in de oefenlijst\.$/,m=>t('"{naam}" staat niet in de oefenlijst.',{naam:m[1]})],
 [/^"(.+)" past bij meerdere oefeningen, bijvoorbeeld (.+)\. Zeg welke je bedoelt\.$/,m=>t('"{naam}" past bij meerdere oefeningen, bijvoorbeeld {voorbeelden}. Zeg welke je bedoelt.',{naam:m[1],voorbeelden:m[2]})],
 [/^"(.*)" staat niet in (.+)\.$/,m=>t('"{oefening}" staat niet in {workout}.',{oefening:m[1],workout:m[2]})],
];
// Eén vaste zin van de server in de taal van de app, of null als de tekst er geen is. Alleen een volledige zin
// telt: een antwoord van het model dat toevallig één woord uit het woordenboek is, blijft staan.
function vasteZin(tekst){
 if(!/\s/.test(tekst)||!/[.?]$/.test(tekst))return null;
 if(heeftVertaling(tekst))return t(tekst);
 for(const [patroon,maak] of PATRONEN){const m=patroon.exec(tekst);if(m)return maak(m);}
 return null;
}

// Het antwoord zoals de klant het leest. Wat het model schreef, blijft staan; alleen de vaste zinnen van de server
// krijgen hun vertaling:
//   "<vaste zin>"                                       de hele tekst is een vaste zin
//   "Dat kan ik hier niet voorstellen. <reden>"         een voorstel dat niet kon
//   "<tekst>\n\n(<reden>)"                              een tweede voorstel dat niet kon, onder het antwoord
//   "<reden van het model> Kijk het na en tik op ..."   de zin die de server uit de reden van het voorstel maakt
export function antwoordInTaal(antwoord){
 const tekst=String(antwoord??'');
 if(taal()==='nl'||!tekst)return tekst;
 const heel=vasteZin(tekst);if(heel!==null)return heel;
 if(tekst.startsWith(`${VOORSTEL_AFGEWEZEN} `)){const reden=tekst.slice(VOORSTEL_AFGEWEZEN.length+1);return `${t(VOORSTEL_AFGEWEZEN)} ${vasteZin(reden)??reden}`;}
 let kop=tekst,staart='';
 const haakjes=/^([\s\S]+)\n\n\(([^\n]+)\)$/.exec(tekst),reden=haakjes?vasteZin(haakjes[2]):null;
 if(reden!==null){kop=haakjes[1];staart=`\n\n(${reden})`;}
 if(kop.endsWith(` ${VOORSTEL_SLOT}`))kop=`${kop.slice(0,-VOORSTEL_SLOT.length)}${t(VOORSTEL_SLOT)}`;
 else kop=vasteZin(kop)??kop;
 return kop+staart;
}
