// Keep the persisted workout shape; reject invalid input instead of converting it to zero.
// Taalkeuze (fase 2, 18/11/2026): de meldingen gaan door t(), die in het Nederlands exact de Nederlandse tekst
// teruggeeft. Het coachportaal gebruikt deze controles ook; daar is de taal altijd Nederlands.
// Sinds 22/12/2026 (nr. 5 van de werklijst) zegt een melding wat je moet doen, met een voorbeeld; de iPhone-app
// gebruikt dezelfde zinnen.
import {t} from '../../ui/taal.js';
const VELDEN={
 reps:{min:1,max:1000,geheel:true,uitleg:()=>t('Typ de herhalingen als een heel getal, bijvoorbeeld 10.')},
 kg:{min:0,max:1500,uitleg:()=>t('Typ het gewicht in kg, bijvoorbeeld 42,5.')},
 min:{min:0.1,max:1440,uitleg:()=>t('Typ het aantal minuten, bijvoorbeeld 20.')},
 km:{min:0,max:1000,magLeeg:true,uitleg:()=>t('Typ de afstand in km, bijvoorbeeld 4,2.')},
 rpe:{min:1,max:10,magLeeg:true,uitleg:()=>t('Typ hoe zwaar het was, van 1 tot 10.')},
};
// Het getal uit een vak, of null als het vak leeg mag blijven en leeg is. Gooit een fout met `field` erbij als het niet
// klopt. Een komma en een punt mogen allebei; een leeg vak wordt nooit stil een nul.
export function leesVeld(veld,waarde){
 const {min,max,geheel=false,magLeeg=false,uitleg}=VELDEN[veld],text=String(waarde??'').trim().replace(',','.');
 if(text===''&&magLeeg)return null;
 const number=/^\d+(?:\.\d+)?$/.test(text)?Number(text):NaN;
 if(!Number.isFinite(number)||number<min||number>max||(geheel&&!Number.isInteger(number))){const error=new Error(uitleg());error.field=veld;throw error;}
 return number;
}
export function validateWorkoutSet(set){return {reps:leesVeld('reps',set.reps),weight_kg:leesVeld('kg',set.kg??set.weight_kg),rpe:leesVeld('rpe',set.rpe)};}
// Een cardio-set (lopen, fietsen, roeien ...): minuten zijn verplicht, kilometers mogen leeg blijven. De set
// krijgt duration_min en distance_km in plaats van reps en weight_kg; nul kilometer is geen afstand.
export function validateCardioSet(set){
 const km=leesVeld('km',set.km??set.distance_km);
 return {duration_min:leesVeld('min',set.min??set.duration_min),distance_km:km||null,rpe:leesVeld('rpe',set.rpe)};
}
export function prescriptionDetails(slot){
 const optional=(value,min,max,integer=false)=>{if(value===null||value===undefined||value==='')return null;const number=Number(value);return Number.isFinite(number)&&number>=min&&number<=max&&(!integer||Number.isInteger(number))?number:null;};
 return {notes:typeof slot.notes==='string'?slot.notes:'',restSeconds:optional(slot.rest_seconds,0,1800,true),rpeTarget:optional(slot.rpe_target,1,10)};
}
