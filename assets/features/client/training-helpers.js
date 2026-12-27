// Shared pure helpers: unknown targets stay unknown; prior sets are never substituted.
// Taalkeuze (fase 2, 18/11/2026): de getallen van een cardio-set volgen de taal (4,2 km in het Nederlands, 4.2 km
// in het Engels). De eenheden min en km zijn in beide talen dezelfde.
import {getal} from '../../ui/taal.js';
// De doelen uit een doelenrij. De regel zelf staat bij de andere rekenregels van voeding.
export {doelenVan as nutritionTargets} from '../../services/voeding-rekenen.js';
// Namen van oefeningen vergelijken: kleine letters, spaties aan de randen weg, dubbele spaties één. Dezelfde regel
// als in data/oefening-extra.json.
export const normaalNaam=naam=>String(naam??'').trim().replace(/\s+/g,' ').toLowerCase();
// Hoort een gelogde set bij deze oefening? `wie` is een id, of {id,naam}: sets met dat id, en sets die nog onder de
// getypte naam uit het schema gelogd zijn (22/12/2026, nr. 36). Een leeg id past nooit: een set zonder id kan van om het
// even welke oefening zijn die iemand intypte. Vroeger werden twee lege ids gelijk gesteld, en toonde "Vorige keer" de
// kilo's van een andere oefening.
function hoortBij(wie){
  const bron=wie!==null&&typeof wie==='object'?wie:{id:wie};
  const id=String(bron.id??'').trim(),naam=normaalNaam(bron.naam);
  return set=>Boolean(set)&&((id!==''&&String(set.exercise_id??'').trim()===id)||(naam!==''&&normaalNaam(set.exercise_name)===naam));
}
export function previousPerformance(rows,wie,{excludeId}={}) {
  const past=hoortBij(wie);
  const ordered=[...rows].filter(row=>String(row.id)!==String(excludeId)).sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
  for(const row of ordered){const sets=(Array.isArray(row.data?.sets)?row.data.sets:[]).filter(past);if(sets.length)return {date:row.log_date,sets};}
  return null;
}
// Alle sessies waarin deze oefening voorkomt, nieuwste eerst. Voedt het historiekvenster.
// Dezelfde volgorde en dezelfde filtering als previousPerformance, zodat "vorige keer" altijd
// de eerste regel van deze lijst is.
export function exerciseHistory(rows,wie,{excludeId,limit=20}={}) {
  const past=hoortBij(wie);
  const ordered=[...rows].filter(row=>String(row.id)!==String(excludeId)).sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
  const sessies=[];
  for(const row of ordered){
    const sets=(Array.isArray(row.data?.sets)?row.data.sets:[]).filter(past);
    if(sets.length)sessies.push({date:row.log_date,sets});
    if(sessies.length>=limit)break;
  }
  return sessies;
}
// De zwaarste set uit die sessies. Bij gelijk gewicht wint het hoogste aantal herhalingen; blijft
// dat gelijk, dan de oudste datum, want dat is wanneer het record voor het eerst gehaald werd.
// Sets zonder bruikbaar gewicht tellen niet mee: een leeg veld is geen record.
export function heaviestSet(sessies) {
  const getal = value => { if(value==null||value==='')return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null; };
  let beste=null;
  for(const sessie of sessies||[]){
    for(const set of sessie.sets||[]){
      const kg=getal(set.weight_kg),reps=getal(set.reps)??0;
      if(kg===null)continue;
      const kandidaat={date:sessie.date,kg,reps,rpe:set.rpe??null};
      if(!beste||kg>beste.kg||(kg===beste.kg&&reps>beste.reps)||(kg===beste.kg&&reps===beste.reps&&String(sessie.date)<String(beste.date)))beste=kandidaat;
    }
  }
  return beste;
}

// ---- cardio ---------------------------------------------------------------
// Een cardio-oefening (cardio: true in de oefenlijst) wordt gelogd met minuten en kilometers. Zo'n set draagt
// duration_min en, als de klant een afstand invulde, distance_km; herhalingen en kilo's heeft ze niet.
const cijfer=value=>{if(value==null||value==='')return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;};
const leesbaar=n=>getal(n,{maximumFractionDigits:2});
export function isCardioSet(set){const minuten=cijfer(set?.duration_min);return minuten!==null&&minuten>0;}
// "25 min · 4,2 km", of "25 min" zonder afstand.
export function cardioTekst(set){
 const km=cijfer(set?.distance_km);
 return `${leesbaar(cijfer(set?.duration_min)??0)} min${km?` · ${leesbaar(km)} km`:''}`;
}
// Het doel van een cardio-oefening zoals de coach het schreef. Een kaal getal zijn minuten: "20" wordt "20 min";
// "20 min" of "5 km" blijft wat het is. Bij meer dan één reeks komt het aantal ervoor: "4 × 5 min".
export function cardioDoel(sets,doel){
 const tekst=String(doel??'').trim(),lees=/^\d+(?:[.,]\d+)?$/.test(tekst)?`${tekst} min`:(tekst||'?');
 return Number(sets)>1?`${sets} × ${lees}`:lees;
}
// De minuten uit dat doel, als voorbeeldwaarde in het invulvak: "20", "20 min" of "20 minuten". Anders null.
export function doelMinuten(doel){
 const m=/^\s*(\d+(?:[.,]\d+)?)\s*(?:min(?:uten|uut)?\.?|')?\s*$/i.exec(String(doel??''));
 return m?Number(m[1].replace(',','.')):null;
}
// Vingerafdruk van de sets van een training, om te zien of een afgeronde training op het toestel nog gewijzigd
// is (12/12/2026). Vaste volgorde van de velden: de databank (jsonb) bewaart de sleutels in een andere volgorde
// dan de pagina ze opbouwt, dus JSON van de rij zelf vergelijken zou altijd "gewijzigd" geven.
export function setsVingerafdruk(sets){
  const waarde=w=>w===undefined||w===''?null:w;
  return JSON.stringify((Array.isArray(sets)?sets:[]).map(s=>[String(s?.exercise_id??''),Number(s?.set_num)||0,waarde(s?.reps),waarde(s?.weight_kg),waarde(s?.duration_min),waarde(s?.distance_km),waarde(s?.rpe),String(s?.notes??''),String(s?.original_exercise_id??'')]));
}
// Dezelfde sets, in om het even welke volgorde: zet de coach de oefeningen anders, dan staan ze in een andere volgorde en is
// er toch niets gewijzigd (27/12/2026).
const opVolgorde=afdruk=>JSON.stringify(JSON.parse(afdruk).map(set=>JSON.stringify(set)).sort());
export const zelfdeVingerafdruk=(a,b)=>opVolgorde(a)===opVolgorde(b);
