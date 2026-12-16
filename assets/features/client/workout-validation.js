// Keep the persisted workout shape; reject invalid input instead of converting it to zero.
// Taalkeuze (fase 2, 18/11/2026): de meldingen gaan door t(), die in het Nederlands exact de Nederlandse tekst
// teruggeeft. Het coachportaal gebruikt deze controles ook; daar is de taal altijd Nederlands.
import {t,taal} from '../../ui/taal.js';
function invalid(message,field){const error=new Error(message);error.field=field;return error;}
function numeric(value,{field,label,min,max,integer=false,optional=false}){
 if(value===null||value===undefined||String(value).trim()===''){if(optional)return null;throw invalid(t('{label}: vul een waarde in.',{label}),field);}
 const text=String(value).trim().replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(text))throw invalid(t('{label}: gebruik een geldig positief getal.',{label}),field);
 const number=Number(text);if(!Number.isFinite(number)||number<min||number>max||(integer&&!Number.isInteger(number)))throw invalid(integer?t('{label}: gebruik een geheel getal tussen {min} en {max}.',{label,min:komma(min),max:komma(max)}):t('{label}: gebruik een getal tussen {min} en {max}.',{label,min:komma(min),max:komma(max)}),field);
 return number;
}
// In het Nederlands een komma als decimaalteken (0,1); in het Engels blijft de punt staan.
const komma=value=>taal()==='nl'?String(value).replace('.',','):String(value);
export function validateWorkoutSet(set){return {
 reps:numeric(set.reps,{field:'reps',label:t('Herhalingen'),min:1,max:1000,integer:true}),
 weight_kg:numeric(set.kg??set.weight_kg,{field:'kg',label:t('Gewicht'),min:0,max:1500}),
 rpe:numeric(set.rpe,{field:'rpe',label:'RPE',min:1,max:10,optional:true}),
};}
// Een cardio-set (lopen, fietsen, roeien ...): minuten zijn verplicht, kilometers mogen leeg blijven. De set
// krijgt duration_min en distance_km in plaats van reps en weight_kg; nul kilometer is geen afstand.
export function validateCardioSet(set){
 const km=numeric(set.km??set.distance_km,{field:'km',label:t('Kilometers'),min:0,max:1000,optional:true});
 return {
  duration_min:numeric(set.min??set.duration_min,{field:'min',label:t('Minuten'),min:0.1,max:1440}),
  distance_km:km||null,
  rpe:numeric(set.rpe,{field:'rpe',label:'RPE',min:1,max:10,optional:true}),
 };
}
export function prescriptionDetails(slot){
 const optional=(value,min,max,integer=false)=>{if(value===null||value===undefined||value==='')return null;const number=Number(value);return Number.isFinite(number)&&number>=min&&number<=max&&(!integer||Number.isInteger(number))?number:null;};
 return {notes:typeof slot.notes==='string'?slot.notes:'',restSeconds:optional(slot.rest_seconds,0,1800,true),rpeTarget:optional(slot.rpe_target,1,10)};
}
