// De toestand van een training op dit toestel: dezelfde sleutel en dezelfde vorm voor de trainingspagina
// (app/workout.html) en voor Jouw MDK'tje. Wie in de chat begint en op de pagina verdergaat, of omgekeerd, ziet
// dezelfde sets, en het afronden levert op beide plaatsen dezelfde ene training op.
// Stond tot 22/12/2026 in mdktje-actie.js, dat ze blijft doorgeven. Een los bestand, zodat het beginscherm de open
// training kan lezen (open-training-model.js) zonder alles van de chat te laden. Geen DOM en geen netwerk.
//
// De vorm: sets (sleutel -> [{reps, kg, rpe}], cardio: {min, km, rpe}), swaps (plaats -> {exercise, original_id,
// original_name}), notes (zelfde sleutel -> tekst), extra ([{id, exercise}]), sessionId, completedId (de bewaarde
// training), gewijzigd (wanneer de klant laatst iets invulde) en afgerond (wanneer hij op afronden tikte terwijl er
// geen verbinding was: de training wacht dan in de wachtrij).
const VOORVOEGSEL='mdk2-wo-';
export const trainingSleutel=(gebruiker,programId,workoutId,datum)=>`${VOORVOEGSEL}${gebruiker}-${programId}-${workoutId}-${datum}`;
export function leesTrainingStaat(ruw){
 let s;try{s=JSON.parse(ruw||'{}');}catch{s={};}
 if(!s||typeof s!=='object'||Array.isArray(s))s={};
 for(const veld of ['sets','swaps','notes'])if(!s[veld]||typeof s[veld]!=='object'||Array.isArray(s[veld]))s[veld]={};
 s.extra=geldigeExtra(s.extra);
 return s;
}
// De klant vulde iets in of haalde iets weg: onthoud wanneer. Het beginscherm toont een training als "Bezig" zolang
// dat minder dan 24 uur geleden is.
export function raakAan(staat,nu=Date.now()){staat.gewijzigd=nu;return staat;}

// Alle trainingen van deze klant die op het toestel staan, als {plaats, datum, staat}. plaats is `<programma>-<training>`.
// Wat een coach voor een klant invult (sleutel coach-<klant>), hoort daar niet bij. `opslag` is localStorage.
export function conceptenVan(opslag,gebruiker){
 const begin=`${VOORVOEGSEL}${gebruiker}-`,uit=[];
 let sleutels;try{sleutels=Object.keys(opslag||{});}catch{return uit;}
 for(const sleutel of sleutels){
  if(!gebruiker||!sleutel.startsWith(begin))continue;
  const m=/^(.+)-(\d{4}-\d{2}-\d{2})$/.exec(sleutel.slice(begin.length));if(!m)continue;
  let ruw;try{ruw=opslag.getItem(sleutel);}catch{continue;}
  if(ruw)uit.push({plaats:m[1],datum:m[2],staat:leesTrainingStaat(ruw)});
 }
 return uit;
}

// Extra oefeningen (wens Max 2/12/2026): de klant voegt tijdens of op het einde van een training zelf een oefening uit
// de oefenlijst toe. Ze staan in de toestand als staat.extra = [{id, exercise}], na de oefeningen van het schema,
// met een eigen sleutel voor hun sets en notitie, zodat het weghalen van de ene de sets van een andere niet verschuift.
// Het schema van de coach blijft ongewijzigd; in het logboek draagt elke set van zo'n oefening EXTRA_MARKER in de notitie.
export const EXTRA_MARKER='[Extra oefening]';
const geldigeExtra=lijst=>(Array.isArray(lijst)?lijst:[]).filter(x=>x&&typeof x.id==='string'&&x.id&&x.exercise&&typeof x.exercise==='object'&&String(x.exercise.id||'')!=='');
export const extraOefeningen=staat=>geldigeExtra(staat?.extra);
export const extraSleutel=extra=>`x-${extra.id}_${extra.exercise.id}`;
export function voegExtraToe(staat,oefening,id){
 if(!oefening||String(oefening.id||'')==='')throw new Error('Geen oefening gekozen.');
 const extra={id:String(id),exercise:oefening};
 staat.extra=[...extraOefeningen(staat),extra];
 staat.sets[extraSleutel(extra)]=[{reps:'',kg:'',rpe:'',done:false}];
 return extra;
}
export function verwijderExtra(staat,id){
 const extra=extraOefeningen(staat).find(x=>x.id===id);if(!extra)return false;
 staat.extra=extraOefeningen(staat).filter(x=>x.id!==id);
 delete staat.sets[extraSleutel(extra)];delete staat.notes?.[extraSleutel(extra)];
 return true;
}
export const extraNotitie=eigen=>{eigen=String(eigen||'').trim();return eigen?`${EXTRA_MARKER} ${eigen}`:EXTRA_MARKER;};

const leeg=waarde=>String(waarde??'').trim()==='';
// Een set telt mee zodra herhalingen en kilo's er allebei staan; bij cardio zodra de minuten er staan.
export const setIngevuld=(set,cardio=false)=>Boolean(set)&&(cardio?!leeg(set.min):!leeg(set.reps)&&!leeg(set.kg));
// Welk vak ontbreekt er: 'kg', 'reps' of 'min', of null als de set volledig is of als er niets staat (dan is ze gewoon
// niet gedaan). "Hoe zwaar" en kilometers zijn nooit verplicht. Cardio kent geen kilo's.
export function ontbreekt(set,cardio=false){
 if(!set)return null;
 if(cardio)return leeg(set.min)&&!leeg(set.km)?'min':null;
 if(leeg(set.reps)===leeg(set.kg))return null;
 return leeg(set.kg)?'kg':'reps';
}
// Eén ingevuld vak is genoeg om begonnen te zijn. "Hoe zwaar" alleen zegt niets over wat er gedaan is.
export const setBegonnen=set=>Boolean(set)&&['reps','kg','min','km'].some(veld=>!leeg(set[veld]));
