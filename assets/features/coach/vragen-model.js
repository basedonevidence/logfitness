// De extra vragen in het dagboek die de coach per klant kiest (22/12/2026, nr. 24 van de werklijst): de schakelaars en
// hun namen. Vrije keuze, geen grens. Welke vragen er bestaan en hoe ze in de doelenrij komen, staat in
// assets/services/dagboek-vragen.js; daar leest de server ook. Geen DOM, geen databank.
import {coachVragenVan,dagboekVragenUit} from '../../services/dagboek-vragen.js';

export const VAST='Hoe voel je je, slaap, stappen, gewicht en iets voor je coach';
// Eén schakelaar kan meer dan één vraag dragen. Een vraag die niet bij iemands geslacht past, laat de app zelf weg.
export const VRAGEN=Object.freeze([
 {sleutel:'stress',naam:'Stress',ids:['stress']},
 {sleutel:'stemming',naam:'Stemming',ids:['stemming']},
 {sleutel:'slaap',naam:'Slaap in detail',ids:['inslapen','doorslapen','wakker','slaapScore']},
 {sleutel:'water',naam:'Water',ids:['water']},
 {sleutel:'honger',naam:'Honger',ids:['honger']},
 {sleutel:'spierherstel',naam:'Spierherstel',ids:['spierherstel']},
 {sleutel:'stoelgang',naam:'Stoelgang',ids:['stoelgang']},
 {sleutel:'ochtenderectie',naam:'Ochtenderectie',onder:'niet bij vrouwen',ids:['morningWood']},
 {sleutel:'cyclus',naam:'Cyclus',onder:'niet bij mannen',ids:['cyclus']},
 {sleutel:'hartslag',naam:'Hartslag',ids:['rhr','hrv']},
 {sleutel:'training',naam:'Training buiten het schema',ids:['training']},
]);

export const isAan=(ids,vraag)=>vraag.ids.some(id=>ids.includes(id));
// Een schakelaar omzetten: al haar vragen erbij, of allemaal weg.
export function zetVraag(ids,sleutel,aan){
 const vraag=VRAGEN.find(v=>v.sleutel===sleutel);if(!vraag)return ids;
 return dagboekVragenUit([...ids.filter(id=>!vraag.ids.includes(id)),...(aan?vraag.ids:[])]);
}
export const zelfdeVragen=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
// Voor de regel onder Meer: "Stress, water en hartslag".
export function vragenTekst(data){
 const ids=coachVragenVan(data),namen=VRAGEN.filter(vraag=>isAan(ids,vraag)).map(({naam},i)=>i?naam.toLowerCase():naam);
 return !namen.length?'Geen extra vragen':namen.length===1?namen[0]:`${namen.slice(0,-1).join(', ')} en ${namen.at(-1)}`;
}
