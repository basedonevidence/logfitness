// Pure helpers for the client data panels (voeding, training, dagboek): no DOM, no network.
// Ported from Loggen 1 (assets/data-panel.js) onto the Loggen 2 row shape
// { id, user_id, log_date, data, request_id }, so the rendering stays identical
// while the data comes from the client's own RLS session instead of Apps Script.
import {getal} from '../../ui/taal.js';
import {somVanRijen,afgerond} from '../../services/voeding-rekenen.js';
import {setVolume,volumeVan} from '../../services/training-rekenen.js';
export function ddmm(iso){const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}`:String(iso||'');}
export function toNumber(value){if(value===null||value===undefined||value==='')return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;}
const round=n=>Math.round(n*10)/10;

// Day picker: the days the client actually logged, newest first, capped like v1.
export function dayOptions(rows,{limit=30}={}){
 const seen=[];
 for(const row of Array.isArray(rows)?rows:[]){const date=row?.log_date;if(typeof date==='string'&&date&&!seen.includes(date))seen.push(date);}
 return seen.sort((a,b)=>b.localeCompare(a)).slice(0,limit).map(date=>({value:date,label:ddmm(date)}));
}

// ---- voeding ---------------------------------------------------------------
export const MEAL_ORDER=['ontbijt','lunch','diner','snack'];
export const MEAL_LABELS={ontbijt:'Ontbijt',lunch:'Lunch',diner:'Diner',snack:'Snack'};
const mealItems=row=>Array.isArray(row?.data?.items)?row.data.items:[];
export const nutritionTotals=rows=>afgerond(somVanRijen(rows));
export function mealGroups(rows){
 const groups=new Map(MEAL_ORDER.map(meal=>[meal,[]]));
 for(const row of Array.isArray(rows)?rows:[]){
  const meal=MEAL_ORDER.includes(row?.data?.maaltijd)?row.data.maaltijd:'snack';
  for(const item of mealItems(row))groups.get(meal).push({name:String(item?.name||'item'),grams:toNumber(item?.grams),kcal:Math.round(toNumber(item?.kcal)||0)});
 }
 return MEAL_ORDER.filter(meal=>groups.get(meal).length).map(meal=>({meal,label:MEAL_LABELS[meal],items:groups.get(meal)}));
}
// Same thresholds as Loggen 1: within 10% of the target is green, within 25% orange, beyond that red.
export function macroBadge(actual,target){
 const value=toNumber(actual),goal=toNumber(target);
 if(value===null||goal===null||goal===0)return null;
 const pct=Math.abs(value-goal)/Math.abs(goal),delta=Math.round(value-goal);
 return {tone:pct<=0.10?'ok':pct<=0.25?'warn':'bad',text:`${delta>=0?'+':''}${delta}`,delta};
}

// ---- training --------------------------------------------------------------
const setsOf=row=>Array.isArray(row?.data?.sets)?row.data.sets:[];
const setWeight=set=>toNumber(set?.weight_kg??set?.kg)||0;
const setReps=set=>toNumber(set?.reps??set?.reps_done)||0;
// Cardio: een set met minuten (en soms kilometers) in plaats van herhalingen en kilo's.
const setMinutes=set=>toNumber(set?.duration_min)||0;
// Het getal in de schrijfwijze van de gekozen taal (taalkeuze fase 3): 6,5 in het Nederlands, 6.5 in het Engels.
const komma=n=>getal(n,{maximumFractionDigits:2});
// Het volume van een set of van een reeks sets: de regel staat bij de andere rekenregels van training.
export {setVolume};
// Top set = heaviest; on equal weight the one with the most reps (rule confirmed with Maxime).
export function topSet(sets){
 let best=null;
 for(const set of Array.isArray(sets)?sets:[]){
  if(!best||setWeight(set)>setWeight(best)||(setWeight(set)===setWeight(best)&&setReps(set)>setReps(best)))best=set;
 }
 if(!best)return null;
 // Cardio: de langste set, met haar afstand.
 if(!setReps(best)&&sets.some(set=>setMinutes(set)>0)){
  const langste=sets.reduce((a,b)=>setMinutes(b)>setMinutes(a)?b:a);
  return {reps:0,weight:0,rpe:toNumber(langste?.rpe),minutes:setMinutes(langste),km:toNumber(langste?.distance_km)||null};
 }
 return {reps:setReps(best),weight:setWeight(best),rpe:toNumber(best?.rpe)};
}
export function sessionShape(row){
 const sets=setsOf(row),byExercise=new Map();
 for(const set of sets){
  const name=String(set?.exercise_name||set?.exercise_id||'Oefening');
  if(!byExercise.has(name))byExercise.set(name,[]);
  byExercise.get(name).push(set);
 }
 return {
  id:row?.id,date:row?.log_date||row?.data?.datum||'',
  workoutId:String(row?.data?.workout_id||row?.data?.workout_name||'sessie'),
  label:String(row?.data?.workout_name||row?.data?.workout_id||'sessie'),
  volume:volumeVan(sets),
  exercises:[...byExercise].map(([name,exerciseSets])=>({name,best:topSet(exerciseSets),volume:volumeVan(exerciseSets)})),
  raw:row?.data??null,
 };
}
export function topSetText(exercise){
 if(!exercise?.best)return '-';
 const {reps,weight,rpe,minutes,km}=exercise.best;
 if(minutes)return `${komma(minutes)} min${km?` · ${komma(km)} km`:''}${rpe===null||rpe===undefined?'':` @${rpe}`}`;
 return `${reps}×${weight}kg${rpe===null||rpe===undefined?'':` @${rpe}`}`;
}
export function volumeDelta(previous,latest){
 if(!previous||!latest)return {direction:'none',value:0,text:'·'};
 const delta=(latest.volume||0)-(previous.volume||0);
 if(delta>0)return {direction:'up',value:delta,text:`▲ +${delta}`};
 if(delta<0)return {direction:'down',value:delta,text:`▼ ${delta}`};
 return {direction:'eq',value:0,text:'='};
}
// Only workouts with two sessions can be compared; rows arrive newest first.
// Grouped on workout_id (stable when a workout is renamed), labelled with the name the client reads:
// in Loggen 2 a workout_id is a UUID, so the id itself is never shown.
export function groupSessionsByWorkout(sessions){
 const groups=new Map();
 for(const session of Array.isArray(sessions)?sessions:[]){
  if(!groups.has(session.workoutId))groups.set(session.workoutId,[]);
  groups.get(session.workoutId).push(session);
 }
 return [...groups].filter(([,list])=>list.length>=2).map(([key,list])=>({key,name:list[0].label,label:`${list[0].label} (${list.length})`,count:list.length,sessions:list}));
}
// Whiteboard 31/10 (2e ronde): het balkje boven de volumegrafiek. Eén knop per
// workout, laatst getraind eerst (sessies komen nieuwste eerst binnen).
export function workoutOptions(sessions){
 const seen=new Map();
 for(const session of Array.isArray(sessions)?sessions:[]){
  if(!session?.workoutId)continue;
  if(!seen.has(session.workoutId))seen.set(session.workoutId,{key:session.workoutId,label:session.label,count:0});
  seen.get(session.workoutId).count++;
 }
 return [...seen.values()];
}
// Whiteboard 30/10, punt 4: volume per sessie als grafiek, oudste links zodat de
// opbouw leest als een trend. Sessies zonder datum tellen niet mee.
export function volumeTrend(sessions,{limit=12}={}){
 return [...(Array.isArray(sessions)?sessions:[])]
  .filter(session=>session?.date)
  .sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.id??'').localeCompare(String(b.id??'')))
  .slice(-limit)
  .map(session=>({date:session.date,label:session.label,volume:session.volume||0}));
}
// Punt 5: één oefening over sessies heen. De kiezer toont de laatst getrainde
// oefening eerst (sessies komen nieuwste eerst binnen).
export function exerciseOptions(sessions){
 const seen=[];
 for(const session of Array.isArray(sessions)?sessions:[])
  for(const exercise of session?.exercises||[])
   if(!seen.includes(exercise.name))seen.push(exercise.name);
 return seen;
}
export function exerciseTrend(sessions,name){
 const list=[];
 for(const session of Array.isArray(sessions)?sessions:[]){
  const exercise=(session?.exercises||[]).find(entry=>entry.name===name);
  if(exercise&&session.date)list.push({date:session.date,workout:session.label,best:exercise.best,volume:exercise.volume||0});
 }
 return list.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
}
// Het verschil tussen twee metriekwaarden, in de toon van volumeDelta.
export function metricDelta(previous,current){
 if(previous===null||previous===undefined||current===null||current===undefined)return {direction:'none',value:0,text:'·'};
 const delta=Math.round((current-previous)*10)/10;
 if(delta>0)return {direction:'up',value:delta,text:`▲ +${delta}`};
 if(delta<0)return {direction:'down',value:delta,text:`▼ ${delta}`};
 return {direction:'eq',value:0,text:'='};
}
export function compareSessions(previous,latest){
 const names=[];
 for(const exercise of [...(previous?.exercises||[]),...(latest?.exercises||[])])if(!names.includes(exercise.name))names.push(exercise.name);
 return names.map(name=>{
  const prev=(previous?.exercises||[]).find(exercise=>exercise.name===name)||null;
  const last=(latest?.exercises||[]).find(exercise=>exercise.name===name)||null;
  return {name,previous:prev,latest:last,delta:volumeDelta(prev,last)};
 });
}

// ---- dagboek ---------------------------------------------------------------
// Labels and order as in Loggen 1; the keys are what app/daglog.html writes.
export const JOURNAL_FIELDS=[
 ['gewicht','Gewicht',' kg'],['slaap','Slaap',''],['slaapScore','Slaapscore',''],['stappen','Stappen',''],
 ['energie','Energie',''],['stemming','Stemming',''],['stress','Stress',''],['training','Training',''],
];
export function journalRows(data){
 const rows=[];
 for(const [key,label,suffix] of JOURNAL_FIELDS){
  const value=data?.[key];
  if(value!==null&&value!==undefined&&String(value).trim()!=='')rows.push({label,value:`${value}${suffix}`});
 }
 const notes=data?.notities??data?.notes;
 if(notes!==null&&notes!==undefined&&String(notes).trim()!=='')rows.push({label:'Notities',value:String(notes)});
 return rows;
}
