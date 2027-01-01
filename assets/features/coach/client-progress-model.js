import { uniqueRecords, validCalendarDate } from './adherence.js';
import { weeklyDate } from './roster-summary.js';
import { geschatte1RM } from '../../services/training-rekenen.js';

const bodySources = ['weekly','daily','metrics'];
const nutritionKeys = ['kcal','protein','carbs','fat'];
const round = value => Math.round(value * 100) / 100;
const order = (a,b) => a.date.localeCompare(b.date) || String(a.rowId ?? '').localeCompare(String(b.rowId ?? ''), undefined, {numeric:true});
const sourceLabels = {daily:'Daglog',weekly:'Weekreflectie',metrics:'Meting',nutrition:'Voedingslog',workouts:'Workout'};
const aliases = {
  weight:['weight','gewicht_kg','gewicht','weight_kg','tanitaGewicht'],
  fatPct:['fat_pct','fat_percentage','vet_pct','tanitaVet'],
  muscleKg:['muscle','muscle_kg','spiermassa_kg','tanitaSpier'],
  leanKg:['lean_mass_kg','lean_mass','fat_free_mass_kg','fat_free_mass','ffm','tanitaLean'],
  sleep:['slaap_uren','sleep_hours'], steps:['stappen','steps'], energy:['energie','energy'], mood:['stemming','mood'], stress:['stress'],
  kcal:['kcal','calories'], protein:['eiwit','protein','protein_g'], carbs:['kh','carbs','carbohydrates'], fat:['vet','fat','fat_g'],
};
export const CLIENT_PROGRESS_METRICS = [
  {key:'weight',label:'Gewicht',unit:'kg',group:'Lichaam'},
  {key:'fatPct',label:'Vetpercentage',unit:'%',group:'Lichaam'},
  {key:'muscleKg',label:'Spiermassa',unit:'kg',group:'Lichaam'},
  {key:'leanKg',label:'Vetvrije massa',unit:'kg',group:'Lichaam'},
  {key:'strength',label:'Top-set + geschatte 1RM',unit:'kg',group:'Kracht'},
  {key:'exerciseVolume',label:'Volume voor oefening',unit:'kg × reps',group:'Kracht'},
  {key:'sessionVolume',label:'Totaal volume per sessie',unit:'kg × reps',group:'Sessie'},
  {key:'sleep',label:'Slaap',unit:'u',group:'Welzijn'},
  {key:'steps',label:'Stappen',unit:'stappen',group:'Welzijn'},
  {key:'energy',label:'Energie',unit:'/10',group:'Welzijn'},
  {key:'mood',label:'Stemming',unit:'/10',group:'Welzijn'},
  {key:'stress',label:'Stress',unit:'/10',group:'Welzijn'},
  {key:'kcal',label:'Gelogde calorieën',unit:'kcal',group:'Voeding'},
  {key:'protein',label:'Gelogd eiwit',unit:'g',group:'Voeding'},
  {key:'carbs',label:'Gelogde koolhydraten',unit:'g',group:'Voeding'},
  {key:'fat',label:'Gelogd vet',unit:'g',group:'Voeding'},
];
const metricMetadata = key => CLIENT_PROGRESS_METRICS.find(metric => metric.key === key);
const dependencies = key => ['weight','fatPct','muscleKg','leanKg'].includes(key) ? bodySources : nutritionKeys.includes(key) ? ['nutrition','daily'] : ['strength','exerciseVolume','sessionVolume'].includes(key) ? ['workouts'] : ['daily'];

export function progressNumber(value, {min=0,max=Infinity,integer=false}={}) {
  if (!['number','string'].includes(typeof value) || String(value).trim() === '') return null;
  const number = Number(String(value).trim().replace(',','.'));
  return Number.isFinite(number) && number >= min && number <= max && (!integer || Number.isInteger(number)) ? number : null;
}
function numberFrom(data,keys,limits) {
  for (const key of keys) { const value = progressNumber(data?.[key],limits); if (value !== null) return value; }
  return null;
}
function dateRows(rows,source,today) {
  return uniqueRecords(Array.isArray(rows) ? [...rows].sort((a,b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))) : [])
    .map(row => ({...row,date:source==='weekly'?weeklyDate(row):row.log_date,source}))
    .filter(row => validCalendarDate(row.date) && row.date <= today)
    .sort((a,b) => a.date.localeCompare(b.date) || String(a.updated_at || '').localeCompare(String(b.updated_at || '')) || String(a.id ?? '').localeCompare(String(b.id ?? ''),undefined,{numeric:true}));
}
function point(row,value,extra={}) {
  return {date:row.date,value,source:row.source,rowId:row.id??null,partial:false,...extra};
}

export function sleepHours(data={}) {
  const direct = numberFrom(data,aliases.sleep,{max:24});
  if (direct !== null) return direct;
  const plain = progressNumber(data.slaap,{max:24});
  if (plain !== null) return plain;
  if (typeof data.slaap !== 'string') return null;
  const text = data.slaap.trim().toLowerCase();
  // Parse an explicitly written duration, not clock times such as 23u–06u.
  const duration = text.match(/^(\d+(?:[.,]\d+)?)\s*(?:u(?:ur)?|h(?:ours?)?)(?:\s*(\d{1,2})(?:\s*(?:m|min(?:uten)?))?)?(?=$|\s|[,;])/);
  if (!duration || /^\s*[-–—]/.test(text.slice(duration[0].length))) return null;
  const hours = Number(duration[1].replace(',','.')), minutes = Number(duration[2] || 0);
  if (minutes >= 60 || hours + minutes/60 > 24) return null;
  return round(hours + minutes/60);
}

function bodyAndWellness(rows,series) {
  const maps = Object.fromEntries(['weight','fatPct','muscleKg','leanKg','sleep','steps','energy','mood','stress'].map(key => [key,new Map()]));
  for (const source of bodySources) for (const row of rows[source]) {
    const data = row.data || {};
    const weight = numberFrom(data,aliases.weight,{min:Number.MIN_VALUE});
    const fat = numberFrom(data,aliases.fatPct,{min:Number.MIN_VALUE,max:100});
    const values = {weight,fatPct:fat,muscleKg:numberFrom(data,aliases.muscleKg,{min:Number.MIN_VALUE})};
    for (const [key,value] of Object.entries(values)) if (value !== null) maps[key].set(row.date,point(row,value));
    const explicitLean = numberFrom(data,aliases.leanKg,{min:Number.MIN_VALUE});
    if (explicitLean !== null) maps.leanKg.set(row.date,point(row,explicitLean,{derived:false}));
    // Derive only from values belonging to the same recorded measurement.
    else if (weight !== null && fat !== null && fat < 100) maps.leanKg.set(row.date,point(row,round(weight*(1-fat/100)),{derived:true,formula:'gewicht × (1 − vetpercentage / 100)'}));
  }
  for (const row of rows.daily) {
    const data = row.data || {};
    const values = {sleep:sleepHours(data),steps:numberFrom(data,aliases.steps,{max:100000,integer:true}),...Object.fromEntries(['energy','mood','stress'].map(key=>[key,numberFrom(data,aliases[key],{min:1,max:10})]))};
    for (const [key,value] of Object.entries(values)) if (value !== null) maps[key].set(row.date,point(row,value));
  }
  for (const [key,map] of Object.entries(maps)) series[key] = [...map.values()].sort(order);
}

function nutritionSeries(rows,series) {
  const days = new Map();
  const ensure = date => { if (!days.has(date)) days.set(date,{date,totals:Object.fromEntries(nutritionKeys.map(key=>[key,0])),known:Object.fromEntries(nutritionKeys.map(key=>[key,0])),missing:Object.fromEntries(nutritionKeys.map(key=>[key,0])),rowIds:[],meals:0,typed:false});return days.get(date); };
  for (const row of rows.nutrition) {
    const day = ensure(row.date), data = row.data || {};
    day.rowIds.push(row.id??null);day.meals++;
    // Current rows contain items. Legacy rows may hold a single meal's macros
    // directly. Never add parent totals on top of the same individual items.
    const items = Array.isArray(data.items) && data.items.length ? data.items : [data];
    for (const item of items) for (const key of nutritionKeys) {
      const value = numberFrom(item,aliases[key]);
      if (value === null) day.missing[key]++;
      else { day.known[key]++;day.totals[key]+=value; }
    }
  }
  for (const row of rows.daily) if (['ontbijt','lunch','diner','tussendoor'].some(key=>typeof row.data?.[key]==='string'&&row.data[key].trim())) ensure(row.date).typed=true;
  for (const key of nutritionKeys) series[key] = [...days.values()].map(day=>({date:day.date,value:day.known[key]?round(day.totals[key]):null,source:'nutrition',rowId:day.rowIds[0]??null,rowIds:day.rowIds,partial:day.missing[key]>0||day.typed,knownItems:day.known[key],unknownItems:day.missing[key],meals:day.meals,typed:day.typed})).sort(order);
  return [...days.values()].map(day=>({date:day.date,meals:day.meals,typed:day.typed,partial:day.typed||nutritionKeys.some(key=>day.missing[key]>0)}));
}

function completed(set) {
  if (!set || typeof set !== 'object') return false;
  for (const key of ['done','completed','is_completed','checked']) if (Object.hasOwn(set,key) && ![true,1,'true','1'].includes(set[key])) return false;
  if (typeof set.status==='string' && ['draft','planned','pending','skipped','incomplete','not_completed'].includes(set.status.toLowerCase())) return false;
  // Canonical workout_logs only persist checked sets, so an absent flag is
  // completed; explicit false flags in imports are never counted.
  return true;
}
function exercise(set) {
  const id = String(set.exercise_id ?? '').trim();
  const name = String(set.exercise_name ?? set.name ?? '').trim();
  return id || name ? {id:id||`name:${name.normalize('NFKC').toLowerCase()}`,name:name||id} : null;
}
// Epley: w × (1 + r/30), see Macarilla et al. (2022),
// https://doi.org/10.2478/hukin-2022-0046. Keep the estimate to 2–10 reps;
// one recorded repetition uses its actual weight. No RIR or bodyweight guess.
// De regel zelf staat sinds 11/12/2026 bij de andere rekenregels van training: één schatting voor de klant,
// de coach en de server. Alleen een getal of tekst telt als invoer, zoals overal in dit model.
export function estimateOneRepMax(weight,reps) {
  if (progressNumber(weight,{min:Number.MIN_VALUE,max:1500})===null || progressNumber(reps,{min:1,max:10,integer:true})===null) return null;
  return geschatte1RM(weight,reps);
}
function trainingSeries(rows,series) {
  const exercises = new Map(), strength = Object.create(null), sessions=[];
  for (const row of rows.workouts) {
    const data=row.data||{},sets=Array.isArray(data.sets)?data.sets:[],seen=new Set(),groups=new Map();
    let valid=0,missing=0,total=0,completedCount=0;
    for (const set of sets) {
      if (!completed(set)) continue;
      const identity=exercise(set);
      const setKey=set.id!=null?`id:${set.id}`:identity&&set.set_num!=null?`${identity.id}:${set.set_num}`:null;
      if (setKey&&seen.has(setKey)) continue;
      if (setKey)seen.add(setKey);
      completedCount++;
      const kg=numberFrom(set,['weight_kg','kg','weight'],{max:1500}),reps=numberFrom(set,['reps','reps_done'],{min:1,max:1000,integer:true});
      const amount=kg!==null&&reps!==null?kg*reps:null;
      if (amount===null) missing++; else {valid++;total+=amount;}
      if (!identity) continue;
      exercises.set(identity.id,identity);
      if (!groups.has(identity.id)) groups.set(identity.id,{sets:[],valid:0,missing:0,volume:0,herh:null});
      const group=groups.get(identity.id);
      if(amount===null)group.missing++;else{group.valid++;group.volume+=amount;}
      if(reps!==null&&(group.herh===null||reps>group.herh))group.herh=reps;
      if(kg!==null&&reps!==null)group.sets.push({kg,reps,setNum:set.set_num??null,e1rm:estimateOneRepMax(kg,reps)});
    }
    const sessionId=row.id??row.request_id??`${row.date}:${sessions.length}`,sessionName=data.workout_name||data.training||'Workout';
    const common={sessionId,sessionName,completedSets:completedCount,knownSets:valid,unknownSets:missing};
    const volumePoint=point(row,valid?round(total):null,{...common,partial:missing>0||!sets.length});
    series.sessionVolume.push(volumePoint);sessions.push({...volumePoint,name:sessionName});
    for (const [id,group] of groups) {
      if (!strength[id])strength[id]={topSet:[],e1rm:[],volume:[],herh:[]};
      const top=[...group.sets].sort((a,b)=>b.kg-a.kg||b.reps-a.reps)[0];
      const estimate=[...group.sets].filter(set=>set.e1rm!==null).sort((a,b)=>b.e1rm-a.e1rm)[0];
      const extra={sessionId,sessionName,partial:group.missing>0,exerciseId:id};
      if (top)strength[id].topSet.push(point(row,top.kg,{...extra,reps:top.reps,setNum:top.setNum}));
      if (estimate)strength[id].e1rm.push(point(row,estimate.e1rm,{...extra,reps:estimate.reps,weight:estimate.kg,setNum:estimate.setNum,estimated:true,formula:estimate.reps===1?'Gelogde enkele herhaling':'Epley: gewicht × (1 + reps / 30)'}));
      if (group.herh!==null)strength[id].herh.push(point(row,group.herh,extra));
      strength[id].volume.push(point(row,group.valid?round(group.volume):null,{...extra,knownSets:group.valid,unknownSets:group.missing}));
    }
  }
  series.sessionVolume.sort(order);
  for(const group of Object.values(strength))for(const points of Object.values(group))points.sort(order);
  return {exercises:[...exercises.values()].sort((a,b)=>a.name.localeCompare(b.name)),strength,sessions};
}

function sourceError(errors,keys) {
  const failed=keys.filter(key=>errors[key]);
  return failed.length?`${failed.map(key=>sourceLabels[key]||key).join(', ')} niet beschikbaar. De getoonde gegevens kunnen onvolledig zijn.`:null;
}
function latestStat(meta,points,errors) {
  const latest=points.at(-1)||null, error=sourceError(errors,dependencies(meta.key));
  const partial=Boolean(error||latest?.partial);
  const nutrition=nutritionKeys.includes(meta.key);
  let detail=latest?sourceLabels[latest.source]||'Registratie':'Nog niet geregistreerd';
  if(nutrition)detail=latest?.value==null&&latest?'Geen berekenbare voedingswaarden':`Gelogde inname${latest?.meals?` · ${latest.meals} ${latest.meals===1?'registratie':'registraties'}`:''}; de volledige dag is niet bevestigd`;
  if(meta.key==='leanKg')detail=latest?.derived?'Berekend uit gewicht en vetpercentage van dezelfde meting':'Geregistreerde vetvrije massa';
  if(meta.key==='sessionVolume')detail=latest?`${latest.sessionName} · ${latest.knownSets} sets met kg en reps${latest.unknownSets?` · ${latest.unknownSets} sets onvolledig`:''}`:'Nog geen berekenbaar sessievolume';
  if(error)detail+=` · ${error}`;else if(partial)detail+=' · Onvolledig';
  return {key:meta.key,label:meta.label,value:latest?.value??null,unit:meta.unit,date:latest?.date??null,source:latest?.source??null,rowId:latest?.rowId??null,detail,partial,status:latest?.value==null?(partial?'unknown':'missing'):partial?'partial':'recorded',derived:Boolean(latest?.derived)};
}

export function buildClientProgress(sources={},errors={},today) {
  if(!validCalendarDate(today))throw new Error('Kies een geldige datum voor het klantoverzicht.');
  const keys=['daily','weekly','metrics','workouts','nutrition'];
  const rows=Object.fromEntries(keys.map(key=>[key,errors[key]?[]:dateRows(sources[key],key,today)]));
  rows.workouts=rows.workouts.filter(row=>completed(row.data||{}));
  const series=Object.fromEntries(CLIENT_PROGRESS_METRICS.filter(meta=>!['strength','exerciseVolume'].includes(meta.key)).map(meta=>[meta.key,[]]));
  bodyAndWellness(rows,series);
  const nutrition=nutritionSeries(rows,series);
  const training=trainingSeries(rows,series);
  const stats=CLIENT_PROGRESS_METRICS.filter(meta=>!['strength','exerciseVolume'].includes(meta.key)).map(meta=>latestStat(meta,series[meta.key],errors));
  // Keep unambiguous raw sleep text visible in the current overview even when
  // it cannot truthfully become a numeric point in the sleep-hours chart.
  const lastSleep=rows.daily.findLast(row=>sleepHours(row.data)!==null || typeof row.data?.slaap==='string'&&row.data.slaap.trim());
  if(lastSleep&&sleepHours(lastSleep.data)===null){const stat=stats.find(item=>item.key==='sleep');Object.assign(stat,{value:lastSleep.data.slaap.trim(),date:lastSleep.date,unit:'',source:'daily',rowId:lastSleep.id??null,detail:'Zo genoteerd in de daglog; niet omgezet naar slaapuren',partial:false,status:'recorded'});}
  const last = (list,partial) => {const row=list.at(-1);return row?{date:row.date,source:row.source,rowId:row.id??null,name:row.data?.workout_name||row.data?.name||sourceLabels[row.source],partial}:null;};
  const latest={checkin:last([...rows.daily,...rows.weekly].sort((a,b)=>a.date.localeCompare(b.date)),Boolean(errors.daily||errors.weekly)),workout:last(rows.workouts,Boolean(errors.workouts)),nutrition:last(rows.nutrition,Boolean(errors.nutrition))};
  for(const [key,title,event,errorKeys] of [['lastCheckin','Laatste check-in',latest.checkin,['daily','weekly']],['lastWorkout','Laatste workout',latest.workout,['workouts']],['lastNutrition','Laatste voedingslog',latest.nutrition,['nutrition']]]){
    const error=sourceError(errors,errorKeys);stats.push({key,label:title,value:event?.name??null,unit:'',date:event?.date??null,source:event?.source??null,rowId:event?.rowId??null,detail:error||'Meest recente registratie',partial:Boolean(error),status:error?'unknown':event?'recorded':'missing'});
  }
  const monday=new Date(`${today}T12:00:00Z`);monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));const weekFrom=monday.toISOString().slice(0,10);
  stats.push({key:'trainingThisWeek',label:'Gelogde workouts deze week',value:errors.workouts?null:rows.workouts.filter(row=>row.date>=weekFrom).length,unit:'sessies',date:today,from:weekFrom,to:today,detail:errors.workouts?'Workouts niet beschikbaar.':'Opgeslagen workouts vanaf maandag; zelf gemelde training in een daglog is geen extra workoutsessie.',partial:Boolean(errors.workouts),status:errors.workouts?'unknown':'recorded'});
  return {stats,series,...training,nutrition,latest,today,errors:{...errors}};
}

export function selectClientSeries(model,{metric='weight',range='30',exerciseId,today=model.today}={}) {
  if(!validCalendarDate(today))throw new Error('Kies een geldige einddatum.');
  const meta=metricMetadata(metric);
  if(!meta)throw new Error('Kies een bekende grafiek.');
  if(!['14','30','90','365','all'].includes(String(range)))throw new Error('Kies een geldige periode.');
  const end=new Date(`${today}T12:00:00Z`);if(range!=='all')end.setUTCDate(end.getUTCDate()-(Number(range)-1));
  let from=range==='all'?null:end.toISOString().slice(0,10);
  const inRange=point=>point.date<=today&&(!from||point.date>=from);
  let selected;
  if(metric==='strength'||metric==='exerciseVolume'){
    const exercise=model.exercises.find(item=>item.id===exerciseId)||(!exerciseId?model.exercises[0]:null),group=exercise?model.strength[exercise.id]:null;
    selected=metric==='strength'?[{key:'topSet',label:'Top-set (gelogd gewicht)',unit:'kg',points:group?.topSet||[]},{key:'e1rm',label:'Geschatte 1RM (Epley)',unit:'kg',points:group?.e1rm||[]}]:[{key:'exerciseVolume',label:'Volume voor oefening',unit:'kg × reps',points:group?.volume||[]}];
  }else selected=[{key:metric,label:meta.label,unit:meta.unit,points:model.series[metric]||[]}];
  const filtered=selected.map(item=>({...item,points:item.points.filter(inRange).map(point=>({...point}))}));
  if(from===null)from=filtered.flatMap(item=>item.points.map(point=>point.date)).sort()[0]||today;
  const error=sourceError(model.errors,dependencies(metric));
  let note='Alleen geregistreerde waarden. Dagen zonder meetwaarde blijven leeg.';
  if(nutritionKeys.includes(metric))note='Som van de gelogde voeding per dag; dit bevestigt niet dat de hele dag is gelogd. Onbekende waarden worden niet als nul geteld. Getypte maaltijden zijn niet automatisch berekend.';
  if(metric==='leanKg')note='Vetvrije massa is iets anders dan spiermassa. Waar berekend: gewicht × (1 − vetpercentage / 100), uit dezelfde meting.';
  if(metric==='strength')note='Top-set: hoogste gelogde gewicht per sessie. Geschatte 1RM: Epley bij 2–10 herhalingen; één herhaling gebruikt het gelogde gewicht. Zonder RIR-correctie of geschat lichaamsgewicht; geen gemeten maximum.';
  if(metric==='exerciseVolume'||metric==='sessionVolume')note='Som van gelogde kg × uitgevoerde herhalingen, per sessie. Alleen voltooide sets; lichaamsgewicht wordt niet geschat. Een onvolledig volume telt alleen sets met bekende kg én reps.';
  if(metric==='sleep')note='Alleen expliciete slaapduur in uren. Losse bed- en opstaantijden of andere tekst worden niet als slaapduur geraden.';
  return {series:filtered,from,to:today,error,note,metric,label:meta.label,unit:meta.unit};
}
