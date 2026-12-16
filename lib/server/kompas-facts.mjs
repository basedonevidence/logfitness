// Facts for Kompas advice: the client's own recent records, read through the client's own session (RLS).
// Nothing is estimated here; missing values stay absent so the model cannot present them as facts.
const rows=result=>{if(result.error)throw Error('Database unavailable');return result.data||[];};
const num=value=>{if(value==null||value==='')return null;const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?n:null;};
const day=(today,ago)=>{const d=new Date(`${today}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-ago);return d.toISOString().slice(0,10);};
export async function kompasFacts(client,userId,today){
 const from14=day(today,13),from7=day(today,6);
 const [daily,nutrition,workouts,targets,programs]=await Promise.all([
  client.from('daily_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from14).lte('log_date',today).order('log_date',{ascending:false}).limit(14),
  client.from('nutrition_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from7).lte('log_date',today).order('log_date',{ascending:false}).limit(200),
  client.from('workout_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from14).lte('log_date',today).order('log_date',{ascending:false}).limit(30),
  client.from('targets').select('valid_from,data').eq('user_id',userId).lte('valid_from',today).order('valid_from',{ascending:false}).limit(1),
  client.from('programs').select('id,created_at,data').eq('user_id',userId).order('id',{ascending:false}).limit(40),
 ].map(async query=>rows(await query)));
 const checkins=daily.map(row=>({datum:row.log_date,gewicht_kg:num(row.data?.gewicht??row.data?.gewicht_kg),slaap:row.data?.slaap??null,stappen:num(row.data?.stappen),energie:num(row.data?.energie),stress:num(row.data?.stress),stemming:num(row.data?.stemming),spierherstel:num(row.data?.spierherstel),notities:typeof row.data?.notities==='string'?row.data.notities.slice(0,240):null})).map(item=>Object.fromEntries(Object.entries(item).filter(([,value])=>value!==null&&value!=='')));
 const perDay=new Map();
 for(const row of nutrition){const key=row.log_date;const totals=perDay.get(key)||{datum:key,kcal:0,eiwit:0,kh:0,vet:0,items:0};for(const item of Array.isArray(row.data?.items)?row.data.items:[]){for(const field of ['kcal','eiwit','kh','vet'])totals[field]+=num(item[field])||0;totals.items++;}perDay.set(key,totals);}
 const voeding=[...perDay.values()].map(t=>({datum:t.datum,kcal:Math.round(t.kcal),eiwit_g:Math.round(t.eiwit),kh_g:Math.round(t.kh),vet_g:Math.round(t.vet),items:t.items}));
 const trainingen=workouts.map(row=>({datum:row.log_date,workout:String(row.data?.workout_name||row.data?.workout_id||'Training').slice(0,80),sets:Array.isArray(row.data?.sets)?row.data.sets.length:0,oefeningen:[...new Set((Array.isArray(row.data?.sets)?row.data.sets:[]).map(set=>String(set.exercise_name||set.exercise_id||'')).filter(Boolean))].slice(0,12)}));
 const target=targets[0]?.data||null;
 const doelen=target?Object.fromEntries(Object.entries({kcal:target.target_kcal,eiwit_g:target.target_eiwit_g??target.target_eiwit,kh_g:target.target_kh_g??target.target_kh,vet_g:target.target_vet_g??target.target_vet}).filter(([,value])=>num(value)!==null).map(([key,value])=>[key,num(value)])):null;
 const seen=new Set(),schemas=[];
 for(const row of programs){const id=row.data?.program_id;if(!id||seen.has(id))continue;seen.add(id);if(['actief','pauze'].includes(String(row.data?.status||'')))schemas.push({naam:String(row.data?.program_name||'').slice(0,80),status:row.data.status,bron:row.data?.source==='kompas'?'eigen Kompas-schema':'coachprogramma',workouts:(row.data?.workouts||[]).map(w=>String(w.workout_name||'').slice(0,60)).slice(0,7)});}
 return {periode:{van:from14,tot:today},checkins,voeding_laatste_7_dagen:voeding,trainingen_laatste_14_dagen:trainingen,voedingsdoelen_van_coach:doelen,actieve_schemas:schemas};
}

// Section facts for the on-demand advice (dagboek, voeding, training). Same RLS session, same rule: nothing estimated here.
const text=(value,max)=>{if(value==null)return null;const s=String(value).trim();return s?s.slice(0,max):null;};
const clean=item=>Object.fromEntries(Object.entries(item).filter(([,value])=>value!==null&&value!==''));
export function nutritionPerDay(rowsList){
 const perDay=new Map();
 for(const row of rowsList){const key=row.log_date;const totals=perDay.get(key)||{datum:key,kcal:0,eiwit:0,kh:0,vet:0,vezels:0,items:0};for(const item of Array.isArray(row.data?.items)?row.data.items:[]){for(const field of ['kcal','eiwit','kh','vet','vezels'])totals[field]+=num(item[field])||0;totals.items++;}perDay.set(key,totals);}
 return [...perDay.values()].sort((a,b)=>b.datum.localeCompare(a.datum)).map(t=>({datum:t.datum,kcal:Math.round(t.kcal),eiwit_g:Math.round(t.eiwit),kh_g:Math.round(t.kh),vet_g:Math.round(t.vet),vezels_g:Math.round(t.vezels),items:t.items}));
}
function targetGoals(row){
 const target=row?.data||null;if(!target)return null;
 const doelen=Object.fromEntries(Object.entries({kcal:target.target_kcal,eiwit_g:target.target_eiwit_g??target.target_eiwit,kh_g:target.target_kh_g??target.target_kh,vet_g:target.target_vet_g??target.target_vet,vezels_g:target.target_vezels_g??target.target_vezels}).filter(([,value])=>num(value)!==null).map(([key,value])=>[key,num(value)]));
 if(!Object.keys(doelen).length)return null;
 return {...doelen,geldig_vanaf:row.valid_from||null,ingesteld_door:target.authored_by==='client'?'klant zelf via Kompas':'coach'};
}
function activeSchemas(programs){
 const seen=new Set(),schemas=[];
 for(const row of programs){const id=row.data?.program_id;if(!id||seen.has(id))continue;seen.add(id);if(['actief','pauze'].includes(String(row.data?.status||'')))schemas.push({naam:String(row.data?.program_name||'').slice(0,80),status:row.data.status,bron:row.data?.source==='kompas'?'eigen Kompas-schema':'coachprogramma',workouts:(row.data?.workouts||[]).map(w=>String(w.workout_name||'').slice(0,60)).slice(0,7)});}
 return schemas;
}
const isCardioSet=set=>(num(set?.duration_min)||0)>0;
const tenth=value=>Math.round(value*10)/10;
function session(row){
 const sets=Array.isArray(row.data?.sets)?row.data.sets:[];const byName=new Map();let volume=0;
 for(const set of sets){const naam=String(set.exercise_name||set.exercise_id||'Oefening').slice(0,80);if(!byName.has(naam))byName.set(naam,[]);byName.get(naam).push(set);volume+=(num(set.reps??set.reps_done)||0)*(num(set.weight_kg??set.kg)||0);}
 const oefeningen=[...byName.entries()].map(([naam,list])=>{
  // Cardio (minuten en kilometers in plaats van herhalingen en kilo's): de totale duur en afstand.
  if(list.every(isCardioSet))return clean({naam,sets:list.length,duur_min:tenth(list.reduce((sum,set)=>sum+num(set.duration_min),0)),afstand_km:tenth(list.reduce((sum,set)=>sum+(num(set.distance_km)||0),0))||null});
  let best=null;for(const set of list){const kg=num(set.weight_kg??set.kg)||0,reps=num(set.reps??set.reps_done)||0;if(!best||kg>best.kg||(kg===best.kg&&reps>best.reps))best={reps,kg,rpe:num(set.rpe),rir:num(set.rir)};}
  const exVolume=list.reduce((sum,set)=>sum+(num(set.reps??set.reps_done)||0)*(num(set.weight_kg??set.kg)||0),0);
  return clean({naam,sets:list.length,beste_set:best?clean(best):null,volume_kg:Math.round(exVolume)});
 }).slice(0,14);
 return {datum:row.log_date,workout:String(row.data?.workout_name||row.data?.workout_id||'Training').slice(0,80),volume_kg:Math.round(volume),oefeningen};
}
// One check-in day as the client logged it. Shared by the dagboek advice and the chat.
export const checkinDay=row=>clean({datum:row.log_date,gewicht_kg:num(row.data?.gewicht??row.data?.gewicht_kg),slaap:text(row.data?.slaap,40),slaapscore:num(row.data?.slaapScore),stappen:num(row.data?.stappen),energie:num(row.data?.energie),stemming:num(row.data?.stemming),stress:num(row.data?.stress),spierherstel:num(row.data?.spierherstel),water_l:num(row.data?.water),training:text(row.data?.training,60),notities:text(row.data?.notities,200)});
export async function kompasSectionFacts(client,userId,today,section){
 const from14=day(today,13),from7=day(today,6);
 if(section==='dagboek'){
  const daily=rows(await client.from('daily_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from14).lte('log_date',today).order('log_date',{ascending:false}).limit(14));
  const dagen=daily.map(checkinDay);
  return {onderdeel:'dagboek',periode:{van:from14,tot:today,dagen:14},dagen_gelogd:dagen.length,dagen};
 }
 if(section==='voeding'){
  const [nutrition,targets]=await Promise.all([
   client.from('nutrition_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from7).lte('log_date',today).order('log_date',{ascending:false}).limit(200),
   client.from('targets').select('valid_from,data').eq('user_id',userId).lte('valid_from',today).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(1),
  ].map(async query=>rows(await query)));
  const dagen=nutritionPerDay(nutrition),logged=new Set(dagen.map(d=>d.datum)),missing=[];
  for(let i=0;i<7;i++){const d=day(today,i);if(!logged.has(d))missing.push(d);}
  return {onderdeel:'voeding',periode:{van:from7,tot:today,dagen:7},doelen:targetGoals(targets[0]),dagen,dagen_zonder_registratie:missing};
 }
 const [workouts,programs]=await Promise.all([
  client.from('workout_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from14).lte('log_date',today).order('log_date',{ascending:false}).limit(30),
  client.from('programs').select('id,created_at,data').eq('user_id',userId).order('id',{ascending:false}).limit(40),
 ].map(async query=>rows(await query)));
 return {onderdeel:'training',periode:{van:from14,tot:today,dagen:14},aantal_sessies:workouts.length,sessies:workouts.slice(0,8).map(session),actieve_schemas:activeSchemas(programs)};
}

// Facts for the chat (Vraag je raak): the client's own records through the same RLS session, with enough detail
// to really look at a training: every logged set of the most recent sessions and the exercises of the active
// schemas. Windows: check-ins 14 days, nutrition 7 days, workouts 28 days. Nothing is estimated here either,
// and no name, e-mail or id is part of it.
export const CHAT_SESSIONS_DETAILED=10;
const exerciseName=item=>String(item?.exercise_name||item?.exercise_id||'').slice(0,80);
const workoutName=row=>String(row.data?.workout_name||row.data?.workout_id||'Training').slice(0,80);
// "80 kg x 8 (RPE 8)", or "12 reps" for a set without weight.
// A cardio set reads "25 min, 4.2 km".
export function setText(set){
 const kg=num(set?.weight_kg??set?.kg),reps=num(set?.reps??set?.reps_done),rpe=num(set?.rpe);
 if(isCardioSet(set)){const km=num(set.distance_km),cardio=`${num(set.duration_min)} min${km?`, ${km} km`:''}`;return rpe!==null?`${cardio} (RPE ${rpe})`:cardio;}
 if(kg===null&&reps===null)return null;
 const base=kg?`${kg} kg x ${reps??'?'}`:`${reps??'?'} reps`;
 return rpe!==null?`${base} (RPE ${rpe})`:base;
}
// A session with every set per exercise, in the order the client logged them.
export function sessionSets(row){
 const sets=Array.isArray(row.data?.sets)?row.data.sets:[];const byName=new Map();
 for(const set of sets){const naam=exerciseName(set)||'Oefening';if(!byName.has(naam))byName.set(naam,[]);byName.get(naam).push(set);}
 return {datum:row.log_date,workout:workoutName(row),oefeningen:[...byName.entries()].slice(0,16).map(([naam,list])=>({naam,sets:list.slice(0,10).map(setText).filter(Boolean).join(', ')}))};
}
// The same session without the sets: which workout, how many sets, which exercises.
export function sessionShort(row){
 const sets=Array.isArray(row.data?.sets)?row.data.sets:[];
 return {datum:row.log_date,workout:workoutName(row),sets:sets.length,oefeningen:[...new Set(sets.map(exerciseName).filter(Boolean))].slice(0,12)};
}
// "Squat 4 x 6-8 @ 80 kg (RPE 8)": one planned exercise of a schema.
function plannedExercise(item){
 const naam=exerciseName(item).slice(0,60);if(!naam)return null;
 const sets=num(item.sets),reps=text(item.reps_target,20),kg=num(item.weight_target_kg),rpe=num(item.rpe_target);
 return `${naam}${sets!==null||reps?` ${sets??'?'} x ${reps??'?'}`:''}${kg?` @ ${kg} kg`:''}${rpe?` (RPE ${rpe})`:''}`;
}
function schemasWithExercises(programs){
 const seen=new Set(),schemas=[];
 for(const row of programs){
  const id=row.data?.program_id;if(!id||seen.has(id))continue;seen.add(id);
  if(!['actief','pauze'].includes(String(row.data?.status||'')))continue;
  schemas.push({naam:String(row.data?.program_name||'').slice(0,80),status:row.data.status,bron:row.data?.source==='kompas'?'eigen Kompas-schema':'coachprogramma',workouts:(Array.isArray(row.data?.workouts)?row.data.workouts:[]).slice(0,7).map(w=>clean({naam:String(w?.workout_name||'').slice(0,60),focus:text(w?.workout_focus,60),oefeningen:(Array.isArray(w?.exercises)?w.exercises:[]).slice(0,14).map(plannedExercise).filter(Boolean)}))});
 }
 return schemas.slice(0,3);
}
export async function kompasChatFacts(client,userId,today){
 const from28=day(today,27),from14=day(today,13),from7=day(today,6);
 const [daily,nutrition,workouts,targets,programs]=await Promise.all([
  client.from('daily_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from14).lte('log_date',today).order('log_date',{ascending:false}).limit(14),
  client.from('nutrition_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from7).lte('log_date',today).order('log_date',{ascending:false}).limit(200),
  client.from('workout_logs').select('log_date,data').eq('user_id',userId).gte('log_date',from28).lte('log_date',today).order('log_date',{ascending:false}).limit(40),
  client.from('targets').select('valid_from,data').eq('user_id',userId).lte('valid_from',today).order('valid_from',{ascending:false}).order('id',{ascending:false}).limit(1),
  client.from('programs').select('id,created_at,data').eq('user_id',userId).order('id',{ascending:false}).limit(40),
 ].map(async query=>rows(await query)));
 const stappen=num(targets[0]?.data?.target_stappen),voeding=targetGoals(targets[0]);
 const doelen=voeding||stappen!==null?{...(voeding||{}),...(stappen!==null?{stappen_per_dag:stappen}:{})}:null;
 return {doelen,voeding_laatste_7_dagen:nutritionPerDay(nutrition),checkins_laatste_14_dagen:daily.map(checkinDay),trainingen_laatste_28_dagen:workouts.map((row,index)=>index<CHAT_SESSIONS_DETAILED?sessionSets(row):sessionShort(row)),actieve_schemas:schemasWithExercises(programs)};
}
