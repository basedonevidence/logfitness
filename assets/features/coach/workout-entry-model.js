// Pure helpers for logging a workout on behalf of a client from the coach portal.
// The persisted shape is identical to what the client's own workout page writes
// (app/workout.html), so one session looks the same wherever it is read: the client
// app, the Kompas data panel and the coach record list.
import {validateWorkoutSet} from '../client/workout-validation.js';

// Every workout of every assigned programme, newest programme first, as picker options.
export function workoutOptions(programRows){
 const options=[];
 for(const row of Array.isArray(programRows)?programRows:[]){
  const program=row?.data||{};
  for(const workout of Array.isArray(program.workouts)?program.workouts:[]){
   const programName=String(program.program_name||'Programma'),workoutName=String(workout.workout_name||'Workout');
   options.push({
    programId:String(program.program_id||''),workoutId:String(workout.workout_id||''),
    programName,workoutName,label:`${programName} · ${workoutName}`,
    exercises:(Array.isArray(workout.exercises)?workout.exercises:[]).map(exercise=>({
     exercise_id:String(exercise.exercise_id||''),
     exercise_name:String(exercise.exercise_name||'Oefening'),
     sets:Number.isFinite(Number(exercise.sets))?Number(exercise.sets):null,
     reps_target:String(exercise.reps_target||''),
    })),
   });
  }
 }
 return options;
}

// A line the coach fills in: one exercise with the sets actually done.
// Een regel telt pas mee zodra er herhalingen, gewicht of RPE staan. Het aantal sets
// wordt voorgevuld uit het programma, dus dat alleen zegt niets over wat de klant deed:
// een voorgevulde workout waarvan maar de helft gedaan is, blijft zo gewoon bruikbaar.
const blank=value=>value===null||value===undefined||String(value).trim()==='';
export const setRowIsEmpty=row=>[row?.reps,row?.kg,row?.rpe].every(blank);
export function lineIsEmpty(line){
 if(line?.perSet)return !(line.setRows||[]).some(row=>!setRowIsEmpty(row));
 return [line?.reps,line?.kg,line?.rpe].every(blank);
}
// Een bruikbaar aantal sets is een geheel getal van 1 tot 20; al de rest is "nog niet ingevuld".
export function parsedSetCount(line){const raw=String(line?.sets??'').trim();if(!/^\d+$/.test(raw))return null;const count=Number(raw);return count>=1&&count<=20?count:null;}
const filledLength=rows=>(Array.isArray(rows)?rows:[]).reduce((last,row,index)=>setRowIsEmpty(row)?last:index+1,0);
export const setCount=line=>parsedSetCount(line)??Math.max(1,(Array.isArray(line?.setRows)?line.setRows.length:0)||1);
// Uitvouwen: elke set krijgt zijn eigen regel, voorgevuld met wat er al stond,
// zodat alleen de sets die afweken nog aangepast moeten worden. Zolang een oefening
// niet per set staat, gelden de snelle velden als vertrekpunt; oude setregels niet.
export function seedSetRows(line){
 const rows=line?.perSet&&Array.isArray(line.setRows)?line.setRows:[];
 return Array.from({length:setCount(line)},(_,index)=>rows[index]||{reps:line?.reps??'',kg:line?.kg??'',rpe:line?.rpe??''});
}
// Het aantal sets stuurt de regels, maar wist nooit een set waar al iets in staat:
// een leeggemaakt of onleesbaar veld laat de bestaande regels ongemoeid.
export function syncSetRows(line){
 const rows=Array.isArray(line?.setRows)?line.setRows:[];
 const count=parsedSetCount(line);
 if(count===null)return rows.length?rows:[{reps:'',kg:'',rpe:''}];
 const length=Math.max(count,filledLength(rows));
 return Array.from({length},(_,index)=>rows[index]||{reps:'',kg:'',rpe:''});
}
// Zo leest een ingevulde reeks samengevat: "8·8·7 × 60 kg", of per set als het gewicht verschilt.
export function summarizeSetRows(line){
 const rows=(line?.setRows||[]).filter(row=>!setRowIsEmpty(row));
 if(!rows.length)return '';
 const reps=rows.map(row=>String(row.reps).trim()||'?').join('·');
 const weights=[...new Set(rows.map(row=>String(row.kg).trim()).filter(Boolean))];
 if(!weights.length)return reps;                               // alleen herhalingen ingevuld
 if(weights.length===1&&rows.every(row=>String(row.kg).trim()))return `${reps} × ${weights[0]} kg`;
 return rows.map(row=>`${String(row.reps).trim()||'?'}×${String(row.kg).trim()||'?'}`).join(' · ');
}

// Whiteboard 30/10, punten 20-21: de vorige prestatie van de klant per invulregel.
// Regels uit een gekozen workout matchen op exercise_id; vrij getypte regels op naam,
// zodat ook een losse training een "vorige keer" en voorbeeldwaarden krijgt.
const naam=value=>String(value||'').trim().toLocaleLowerCase('nl-BE');
export function previousForLine(rows,line){
 const id=String(line?.exercise_id||''),name=naam(line?.exercise_name);
 if(!id&&!name)return null;
 const ordered=[...(Array.isArray(rows)?rows:[])].sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const match=test=>{for(const row of ordered){const sets=(Array.isArray(row.data?.sets)?row.data.sets:[]).filter(test);if(sets.length)return {date:String(row.log_date||''),sets};}return null;};
 return (id?match(set=>String(set.exercise_id||'')===id):null)||(name?match(set=>naam(set.exercise_name)===name):null);
}
// Alle sessies waarin de klant de oefening van deze regel deed, nieuwste eerst: voedt het historiekvenster achter
// het agenda-icoon in het logpaneel (18/11/2026). Zelfde volgorde en zelfde herkenning als previousForLine (eerst
// op id, anders op naam), zodat "Vorige keer" altijd de eerste regel van deze lijst is.
export function historyForLine(rows,line,{limit=20}={}){
 const id=String(line?.exercise_id||''),name=naam(line?.exercise_name);
 if(!id&&!name)return [];
 const ordered=[...(Array.isArray(rows)?rows:[])].sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const collect=test=>{const sessies=[];for(const row of ordered){const sets=(Array.isArray(row.data?.sets)?row.data.sets:[]).filter(test);if(sets.length)sessies.push({date:String(row.log_date||''),sets});if(sessies.length>=limit)break;}return sessies;};
 const opId=id?collect(set=>String(set.exercise_id||'')===id):[];
 return opId.length?opId:(name?collect(set=>naam(set.exercise_name)===name):[]);
}
// Voorbeeldwaarde voor set `position`: dezelfde set van de vorige sessie, anders
// de laatste set daarvan — zoals de grijze placeholders in de klant-app.
export function previousSetHint(previous,position=0){
 const sets=previous?.sets||[];if(!sets.length)return null;
 const set=sets[Math.min(position,sets.length-1)];
 const text=value=>value===null||value===undefined?'':String(value);
 return {reps:text(set.reps),kg:text(set.weight_kg),rpe:text(set.rpe)};
}

export function validateWorkoutEntry({date,lines,today}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))throw Error('Kies een geldige datum.');
 if(today&&String(date)>String(today))throw Error('Een training in de toekomst loggen kan niet.');
 const used=(Array.isArray(lines)?lines:[]).filter(line=>!lineIsEmpty(line));
 if(!used.length)throw Error('Vul minstens één oefening in met sets, herhalingen en gewicht.');
 const sets=[];
 for(const line of used){
  const name=String(line.exercise_name||'').trim();
  if(!name)throw Error('Elke ingevulde regel heeft een oefening nodig.');
  // Gewisselde oefening (punt 22): dezelfde velden en dezelfde notitiemarkering als de
  // klant-app schrijft, zodat het logboek overal toont wat het origineel was.
  const originalName=String(line.original_exercise_name||'').trim(),originalId=String(line.original_exercise_id||'').trim();
  const swapped=Boolean(originalId||originalName);
  const own=String(line.notes||'').trim(),marker=swapped?`[Gewisseld van: ${originalName||'onbekend'}]`:'';
  const base={exercise_id:String(line.exercise_id||''),exercise_name:name,notes:marker&&own?`${marker} ${own}`:(marker||own),original_exercise_id:swapped?originalId:'',original_exercise_name:swapped?originalName:''};
  if(line.perSet){
   // Per set ingevuld: lege setregels tellen niet mee en de nummering blijft aaneensluitend.
   const rows=(line.setRows||[]).map((row,position)=>({row,position})).filter(item=>!setRowIsEmpty(item.row));
   rows.forEach((item,index)=>{
    let checked;
    // De melding noemt het setnummer zoals het in het formulier staat, niet de plaats na het filteren.
    try{checked=validateWorkoutSet({reps:item.row.reps,kg:item.row.kg,rpe:blank(item.row.rpe)?null:item.row.rpe});}
    catch(error){throw Error(`${name}, set ${item.position+1}: ${error.message}`);}
    sets.push({...base,set_num:index+1,reps:checked.reps,weight_kg:checked.weight_kg,rpe:checked.rpe});
   });
   continue;
  }
  const count=Number(String(line.sets??'').replace(',','.'));
  if(!Number.isInteger(count)||count<1||count>20)throw Error(`${name}: vul het aantal sets in, een geheel getal tussen 1 en 20.`);
  let checked;
  try{checked=validateWorkoutSet({reps:line.reps,kg:line.kg,rpe:blank(line.rpe)?null:line.rpe});}
  catch(error){throw Error(`${name}: ${error.message}`);}
  for(let index=0;index<count;index+=1)sets.push({...base,set_num:index+1,reps:checked.reps,weight_kg:checked.weight_kg,rpe:checked.rpe});
 }
 return sets;
}

// The row as saveRecord('workout_logs', row) expects it.
export function buildWorkoutRow({userId,date,workout,lines,requestId,today}){
 const sets=validateWorkoutEntry({date,lines,today});
 return {
  user_id:userId,log_date:date,request_id:requestId,
  data:{
   datum:date,
   program_id:String(workout?.programId||''),
   workout_id:String(workout?.workoutId||''),
   workout_name:String(workout?.workoutName||'Losse training'),
   sets,
   logged_by:'coach',
  },
 };
}
