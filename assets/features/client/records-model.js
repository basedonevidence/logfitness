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
import {t,getal as inTaal,heeftVertaling} from '../../ui/taal.js';
export {geschatte1RM,oefenSleutel,sessiesPerOefening,soortenVan,besteVan,recordVerloop,nieuweRecords,VERLOOP,verloopVan,oefenOverzicht} from '../../services/training-rekenen.js';

// Welke records een oefening kent. Gewogen: zwaarste set, geschatte 1RM en het meeste volume in één training.
// Op lichaamsgewicht: de meeste herhalingen in één set.
export const SOORT_LABEL=Object.freeze({gewicht:'Zwaarste set',e1rm:'Geschatte 1RM',volume:'Meeste volume',reps:'Meeste herhalingen'});
export const STATUS_LABEL=Object.freeze({sterker:'Sterker',plateau:'Plateau',terugval:'Terugval'});

// Getallen zoals de klant ze leest: een komma als decimaalteken, een punt per duizend (nl-BE); in het Engels een
// punt als decimaalteken en een komma per duizend (en-GB).
export const nl=n=>inTaal(n,{maximumFractionDigits:2});
// "8 herhalingen". Het Nederlands kent hier geen enkelvoud en blijft zoals het was; het Engels zegt bij één "1 rep".
const herhalingen=n=>n===1&&heeftVertaling('1 herhaling')?t('1 herhaling'):t('{n} herhalingen',{n});
export const setTekst=({kg,reps})=>kg>0?`${nl(kg)} kg × ${reps}`:herhalingen(reps);
export function recordTekst(soort,record){
 if(soort==='gewicht')return setTekst({kg:record.kg,reps:record.reps});
 if(soort==='e1rm')return `${nl(record.waarde)} kg`;
 if(soort==='volume')return `${nl(Math.round(record.waarde))} kg`;
 return herhalingen(record.waarde);
}
