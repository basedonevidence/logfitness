// Records en verloop per oefening, berekend uit de eigen workoutlogs van de klant. De rekenregels zelf staan
// sinds 11/12/2026 in assets/services/training-rekenen.js (ook de server rekent ermee); dit bestand geeft ze door
// en houdt de tekst: de labels en hoe een set of een record gelezen wordt.
//
// Niets wordt geschat behalve de 1RM, en die volgt dezelfde regel als het coachscherm
// (assets/features/coach/client-progress-model.js, estimateOneRepMax): Epley, gewicht × (1 + reps / 30), alleen
// voor 2 tot 10 herhalingen; één herhaling telt zoals ze gelogd is. Een test bewaakt dat beide gelijk blijven.
//
// Taalkeuze (fase 2, 18/11/2026): de constanten (SOORT_LABEL, STATUS_LABEL) blijven Nederlands; wie ze toont, haalt
// ze door t(). Alleen de functies onderaan die tekst maken (nl, setTekst, recordTekst) volgen de taal van de klant.
// Op de coach-kant en op de server is die taal altijd Nederlands.
import {t,getal as inTaal} from '../../ui/taal.js';
export {geschatte1RM,oefenSleutel,sessiesPerOefening,soortenVan,besteVan,recordVerloop,nieuweRecords,VERLOOP,verloopVan,oefenOverzicht} from '../../services/training-rekenen.js';

// Welke records een oefening kent. Gewogen: zwaarste set, geschat maximum (1RM) en het meeste volume in één training.
// Op lichaamsgewicht: de meeste herhalingen in één set.
// Sinds 22/12/2026 in gewone taal (werklijst nrs. 5 en 16): "1RM" las niemand, en "Plateau" en "Terugval" klonken als
// een verwijt. De regels erachter zijn dezelfde.
export const SOORT_LABEL=Object.freeze({gewicht:'Zwaarste set',e1rm:'Geschat maximum',volume:'Meeste volume',reps:'Meeste herhalingen'});
export const STATUS_LABEL=Object.freeze({sterker:'Gaat vooruit',plateau:'Blijft gelijk',terugval:'Iets minder'});

// Getallen zoals de klant ze leest: een komma als decimaalteken, een punt per duizend (nl-BE); in het Engels een
// punt als decimaalteken en een komma per duizend (en-GB).
export const nl=n=>inTaal(n,{maximumFractionDigits:2});
// "8 herhalingen", en sinds 22/12/2026 ook in het Nederlands "1 herhaling" (werklijst nr. 5).
const herhalingen=n=>n===1?t('1 herhaling'):t('{n} herhalingen',{n});
export const setTekst=({kg,reps})=>kg>0?`${nl(kg)} kg × ${reps}`:herhalingen(reps);
export function recordTekst(soort,record){
 if(soort==='gewicht')return setTekst({kg:record.kg,reps:record.reps});
 if(soort==='e1rm')return `${nl(record.waarde)} kg`;
 if(soort==='volume')return `${nl(Math.round(record.waarde))} kg`;
 return herhalingen(record.waarde);
}
// Een record in een gewone zin (22/12/2026, werklijst nr. 5): "87,5 kg, 8 keer. Je vorige record was 85 kg." Bleef het
// gewicht gelijk, dan staan de herhalingen er twee keer: "87,5 kg, 8 keer. Je vorige record was 87,5 kg, 7 keer."
// `record` komt uit recordsMetVorige (progressie-detail-model.js): het nieuwe beste, en wat het ervoor was.
const keer=n=>n===1?t('1 keer'):t('{n} keer',{n:nl(n)}),vooraan=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);
const heelKg=kg=>`${nl(Math.round(kg))} kg`,schatting=kg=>inTaal(kg,{maximumFractionDigits:1});
export function recordZin({soort,waarde,kg,reps,ervoor=null}){
 const nieuw={gewicht:()=>`${nl(kg)} kg, ${keer(reps)}.`,e1rm:()=>t('Geschat maximum: {kg} kg.',{kg:schatting(waarde)}),volume:()=>t('In totaal {volume} in één training.',{volume:heelKg(waarde)}),reps:()=>vooraan(`${keer(waarde)}.`)}[soort]();
 if(!ervoor)return nieuw;
 const oud={gewicht:()=>ervoor.kg===kg?`${nl(ervoor.kg)} kg, ${keer(ervoor.reps)}`:`${nl(ervoor.kg)} kg`,e1rm:()=>`${schatting(ervoor.waarde)} kg`,volume:()=>heelKg(ervoor.waarde),reps:()=>keer(ervoor.waarde)}[soort]();
 return `${nieuw} ${t('Je vorige record was {oud}.',{oud})}`;
}
