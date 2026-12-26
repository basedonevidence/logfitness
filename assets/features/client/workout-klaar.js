// Het blad na een afgeronde training (16/11/2026). Wens van Maxime: "de lichaams voorstelling die nu bij progressie
// staat, zou ik graag hebben dat mensen dit zien wanneer ze klaar zijn met een workout en dan als ze dit scherm
// wegklikken dat ze terug bij de main menu komen". De figuur is die van Progressie; ze kleurt naar wat de klant
// in deze ene workout trainde. Zuivere functies: het openen en sluiten doet de workoutpagina.
import {spierSets,niveauBinnen,kaartSvg,setsTekst} from './spieren-model.js';
import {recordTekst,nl,setTekst} from './records-model.js';
import {recordsVanTraining,oefeningenVanTraining} from '../../services/training-rekenen.js';
import {bijeen} from './set-regels.js';
import {escapeHtml as e} from '../../ui/shell.js';
// Taalkeuze (fase 2, 18/11/2026): de vaste tekst van het blad gaat door t(), die in het Nederlands exact de
// Nederlandse tekst teruggeeft. Het coachportaal gebruikt dit blad ook; daar is de taal altijd Nederlands. De naam
// van de workout en van de oefeningen wordt niet vertaald. De namen van de spieren komen in het Nederlands uit
// spieren-model.js en gaan hier door t(); hun vertaling staat in het woordenboek van Progressie, niet in dat van
// de workoutpagina. De tekst van een record (recordTekst, nl) en setsTekst volgen zelf de taal.
import {t,meervoud} from '../../ui/taal.js';

// Hoeveel spieren er onder de figuur bij naam staan; de figuur zelf toont ze allemaal.
export const KLAAR_RIJEN=6;

// Wat deze ene workout trainde: de spieren met sets, de meest getrainde eerst, en hun niveau op de figuur.
export function spierenVanWorkout(rij,oefeningen){
 const datum=String(rij?.log_date??rij?.data?.datum??'');
 const {spieren}=spierSets([rij],oefeningen,{vanaf:datum,tot:datum});
 const getraind=spieren.filter(spier=>spier.sets>0),meeste=getraind[0]?.sets||0;
 return {getraind,meeste,niveaus:Object.fromEntries(getraind.map(spier=>[spier.spier,niveauBinnen(spier.sets,meeste)]))};
}

// Hoeveel verschillende oefeningen er in deze workout zitten (ook cardio).
export const oefeningenVanWorkout=oefeningenVanTraining;

// De records van deze ene workout (18/11/2026, wens van Maxime: "de pr's, volume pr of gewicht pr, eronder vermeld
// met een kleine confetti animatie en dan pas het aantal sets"). Per oefening van deze workout: het zwaarste
// gewicht en het meeste volume in één training; op lichaamsgewicht de meeste herhalingen. Een record telt alleen
// als het ook nu nog het beste ooit is: wie een oude training nalogt, viert geen record dat intussen verbeterd is.
// De eerste keer dat een oefening gelogd wordt, zet de lat en is zelf geen record (regel van records-model.js).
// `eerder` zijn de andere workouts van dezelfde klant; de volgorde is die van de oefeningen in de workout.
export const KLAAR_RECORDS=6;
// Sinds 22/12/2026 (werklijst nr. 5) staat een record er in een gewone zin: "Zwaarste set: 87,5 kg × 8. Je vorige record
// was 85 kg." Vroeger was dat "Gewicht 87,5 kg × 8 was 85 kg". Bleef het gewicht gelijk, dan staan de herhalingen er
// twee keer: "Zwaarste set: 87,5 kg × 8. Je vorige record was 87,5 kg × 7."
function recordZin(regel){
 const {soort,vorige,vorige_reps}=regel;
 if(soort==='gewicht')return t('Zwaarste set: {nieuw}. Je vorige record was {oud}.',{nieuw:recordTekst(soort,regel),oud:vorige===regel.kg&&vorige_reps?setTekst({kg:vorige,reps:vorige_reps}):`${nl(vorige)} kg`});
 if(soort==='volume')return t('Meeste volume: {nieuw}. Je vorige record was {oud}.',{nieuw:recordTekst(soort,regel),oud:`${nl(Math.round(vorige))} kg`});
 return t('Meeste herhalingen: {nieuw}. Je vorige record was {oud}.',{nieuw:nl(regel.waarde),oud:nl(vorige)});
}
export function recordsVanWorkout(eerder,rij){
 // De cijfers komen van de gedeelde regels; hier komt alleen de tekst erbij, in de taal van de klant.
 return recordsVanTraining(eerder,rij).map(({sleutel,naam,regels})=>({sleutel,naam,regels:regels.map(v=>({soort:v.soort,tekst:recordZin(v)}))}));
}

// De kleine keuze Man / Vrouw onder de figuur, zoals op Progressie (19/11/2026): de klant zet het lichaam op het
// moment zelf recht. `lichaam` is het lichaam dat nu getoond wordt.
const lichaamKnop=(model,label,actief)=>`<button type="button" data-lichaam="${model}" aria-pressed="${actief}">${label}</button>`;
const lichaamKeuzeHtml=lichaam=>`<div class="klaar-lichaam" role="group" aria-label="${t('Lichaam')}">${lichaamKnop('man',t('Man'),lichaam==='man')}${lichaamKnop('vrouw',t('Vrouw'),lichaam==='vrouw')}</div>`;

// De inhoud van het blad: de naam van de workout, hoeveel oefeningen, de figuur van voren en van achteren, dan de
// nieuwe records (met een korte confetti), dan pas de sets per spier, en één knop. Geen uitleg. Zonder figuur
// (het coachportaal als de tekening niet laadt) blijft de rest staan. Met `lichaam` ('man' of 'vrouw', alleen de
// klant-app geeft het mee) staat onder de figuur de keuze van het lichaam; het coachportaal zet er zijn eigen
// keuze bij.
// `volume` (24/11/2026): het totale volume van de workout in kg (gewicht maal herhalingen, alle sets samen);
// staat onder het aantal oefeningen. Zonder volume (alleen lichaamsgewicht of cardio) staat de regel er niet.
// De knop staat in een eigen voet (1/12/2026, wens van Maxime: "zet de knop Klaar vast onderaan"): met een record
// erbij is het blad hoger dan een iPhone 13 en viel de knop onder de rand. De voet blijft onderaan het blad staan
// en de rijen schuiven eronder door (workout-klaar.css).
export function klaarHtml({naam,kaart,getraind,meeste,niveaus,records=[],oefeningen=0,lichaam=null,volume=0}){
 const rijen=getraind.slice(0,KLAAR_RIJEN).map(spier=>`<div class="klaar-rij"><span class="klaar-spier">${e(t(spier.label))}</span><span class="spier-balk" aria-hidden="true"><i style="width:${Math.max(4,Math.round(100*spier.sets/meeste))}%"></i></span><span class="spier-sets">${e(setsTekst(spier.sets))}</span></div>`).join('');
 const toon=records.slice(0,KLAAR_RECORDS),meer=records.length-toon.length;
 const recordBlok=toon.length?`<section class="klaar-records" aria-label="${records.length===1?t('Nieuw record'):t('Nieuwe records')}"><span class="klaar-confetti" aria-hidden="true">${'<i></i>'.repeat(14)}</span><p class="klaar-records-kop">${meervoud(records.length,'Nieuw record','{n} nieuwe records')}</p>${toon.map(record=>`<div class="klaar-record"><strong>${e(record.naam)}</strong>${record.regels.map(regel=>`<span class="klaar-record-regel" data-soort="${e(regel.soort)}">${e(bijeen(regel.tekst))}</span>`).join('')}</div>`).join('')}${meer>0?`<p class="klaar-records-meer">${meervoud(meer,'en nog {n} oefening met een record','en nog {n} oefeningen met een record')}</p>`:''}</section>`:'';
 return `<p class="eyebrow">${t('Training afgerond')}</p><h2 class="titel" id="klaar-titel">${e(naam||t('Training'))}</h2>${oefeningen>0?`
  <p class="klaar-aantal">${meervoud(oefeningen,'{n} oefening gedaan','{n} oefeningen gedaan')}</p>`:''}${volume>0?`
  <p class="klaar-volume">${t('Totaal volume')} <strong>${e(nl(Math.round(volume)))} kg</strong></p>`:''}${kaart?`
  <div class="spierkaart">${kaartSvg(kaart.kanten.voor,niveaus,t('Voorkant van het lichaam'))}${kaartSvg(kaart.kanten.achter,niveaus,t('Achterkant van het lichaam'))}</div>${lichaam==='man'||lichaam==='vrouw'?`
  ${lichaamKeuzeHtml(lichaam)}`:''}`:''}${recordBlok}
  <div class="klaar-rijen">${rijen}</div>
  <div class="klaar-voet"><button type="button" class="knop" data-sluit id="klaar-knop">${t('Klaar')}</button></div>`;
}
