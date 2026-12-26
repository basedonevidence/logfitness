import {zoekOefeningen} from '../oefening-zoek.js';
const uuid = () => crypto.randomUUID();
export const programStatuses = [['concept','Concept'],['actief','Actief'],['afgerond','Afgerond'],['vorig','Vorig'],['pauze','Gepauzeerd']];
export function newWorkout(id = uuid) { return {workout_id:id(),workout_name:'Nieuwe training',workout_focus:'',duration_min:null,rpe_range:'',exercises:[]}; }
export function newProgram(today,id=uuid) {return {program_id:id(),program_name:'',description:'',status:'concept',workouts:[newWorkout(id)]};}
// De klant leest de naam van een kopie: "Full Body A (kopie)", zonder gedachtestreepje, en nooit langer dan 120 tekens.
const kopieNaam=naam=>`${String(naam).slice(0,112)} (kopie)`;
export function duplicateWorkout(workout,id=uuid) {return {...structuredClone(workout),workout_id:id(),workout_name:kopieNaam(workout.workout_name||'Training')};}
export function duplicateProgram(program,id=uuid) {const copy=structuredClone(program);copy.program_id=id();copy.program_name=kopieNaam(program.program_name||'Programma');copy.status='concept';copy.workouts=(program.workouts||[]).map(workout=>({...structuredClone(workout),workout_id:id()}));return copy;}
export function customExercise({name,notes='',spiergroep='',equipment=''},id=uuid){
 const label=String(name||'').trim();if(!label||label.length>120)throw new Error('Geef de eigen oefening een naam van maximaal 120 tekens.');
 if(String(notes).length>2000)throw new Error('Gebruik maximaal 2000 tekens voor de instructie.');
 return {id:`custom:${id()}`,name_nl:label,custom:true,spiergroep:String(spiergroep).trim(),equipment:String(equipment).trim(),notes:String(notes).trim()};
}
// Een nieuwe oefening begint met 3 × 8–12; een cardio-oefening (cardio: true in de oefenlijst) met 1 × 20 min.
export function prescribeExercise(item,previous={}) {return {...previous,exercise_id:item.id,exercise_name:item.name_nl||item.exercise_name,spiergroep:item.spiergroep||'',equipment:item.equipment||'',sets:previous.sets??(item.cardio?1:3),reps_target:previous.reps_target??(item.cardio?'20 min':'8–12'),weight_target_kg:previous.weight_target_kg??null,notes:previous.notes||item.notes||'',rest_seconds:previous.rest_seconds??null,rpe_target:previous.rpe_target??null};}
export function collectCustomExercises(rows){const unique=new Map();for(const row of rows)for(const workout of row.data?.workouts||[])for(const exercise of workout.exercises||[]){if(String(exercise.exercise_id).startsWith('custom:')&&!unique.has(exercise.exercise_id))unique.set(exercise.exercise_id,{id:exercise.exercise_id,name_nl:exercise.exercise_name||'Eigen oefening',custom:true,spiergroep:exercise.spiergroep||'',equipment:exercise.equipment||'',notes:exercise.notes||''});}return [...unique.values()];}
// Zoeken gaat via zoekOefeningen (oefening-zoek.js): elk woord moet passen, de beste treffer staat bovenaan.
export function filterExercises(catalog,{query='',muscle='',equipment='',customOnly=false,vertaal=null}={}) {return zoekOefeningen(catalog.filter(item=>(!customOnly||item.custom)&&(!muscle||item.spiergroep===muscle)&&(!equipment||item.equipment===equipment)),query,{vertaal});}
export function moveItem(items,from,to){if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=items.length||to>=items.length)return items;const copy=[...items];const [item]=copy.splice(from,1);copy.splice(to,0,item);return copy;}
export function programHistory(rows,programId){return rows.filter(row=>row.data?.program_id===programId);}
// "22 december", met het jaar erbij als dat niet het jaar van vandaag is. Enkel voor de coach (Nederlands).
const DATUM=new Intl.DateTimeFormat('nl-BE',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Brussels'});
export function datumVoluit(moment,vandaag=''){
 const datum=new Date(moment??NaN);if(Number.isNaN(datum.getTime()))return '';
 const heel=DATUM.format(datum),jaar=` ${String(vandaag).slice(0,4)}`;
 return jaar.length===5&&heel.endsWith(jaar)?heel.slice(0,-5):heel;
}
const realDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(`${value}T12:00:00Z`))&&new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
function text(value,label,max,required=false){const result=String(value??'').trim();if((required&&!result)||result.length>max)throw new Error(`${label}: ${required?'vul dit veld in, ':''}maximaal ${max} tekens.`);return result;}
function number(value,label,{min=0,max=1500,integer=false,required=false}={}){if(value===''||value==null){if(required)throw new Error(`${label}: vul een getal in.`);return null;}const n=Number(value);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw new Error(`${label}: gebruik ${integer?'een geheel getal':'een getal'} tussen ${min} en ${max}.`);return n;}
export function validateProgramDraft(raw){
 const program=structuredClone(raw);program.program_id=text(program.program_id,'Programma-ID',128,true);program.program_name=text(program.program_name,'Programmanaam',120,true);program.description=text(program.description,'Beschrijving',4000);
 if(!programStatuses.some(([key])=>key===program.status))throw new Error('Kies een ondersteunde programmastatus voordat je opslaat.');
 if(program.start_date&&!realDate(program.start_date))throw new Error('Kies een geldige startdatum.');
 if(program.end_date&&(!realDate(program.end_date)||(program.start_date&&program.end_date<program.start_date)))throw new Error('De einddatum moet op of na de startdatum liggen.');
 program.end_date=program.end_date||'';program.weeks_total=number(program.weeks_total,'Aantal weken',{min:1,max:104,integer:true});program.workouts_per_week=number(program.workouts_per_week,'Trainingen per week',{min:1,max:14,integer:true});
 if(!Array.isArray(program.workouts)||program.workouts.length<1||program.workouts.length>30)throw new Error('Een programma heeft 1 tot 30 trainingen.');
 const ids=new Set();for(const [wi,workout]of program.workouts.entries()){
  if(!workout.workout_id||ids.has(workout.workout_id))throw new Error('Elke training moet een unieke, stabiele ID hebben.');ids.add(workout.workout_id);
  workout.workout_name=text(workout.workout_name,`Training ${wi+1}: naam`,120,true);workout.workout_focus=text(workout.workout_focus,'Focus van de training',1000);workout.duration_min=number(workout.duration_min,'Duur in minuten',{min:1,max:600,integer:true});workout.rpe_range=text(workout.rpe_range,'Hoe zwaar',20);
  if(workout.rpe_range){const match=workout.rpe_range.match(/^(\d+(?:[.,]\d+)?)\s*(?:[-–]\s*(\d+(?:[.,]\d+)?))?$/);if(!match)throw new Error('Typ bij hoe zwaar een cijfer van 1 tot 10, bijvoorbeeld 8, of 7–9.');const first=Number(match[1].replace(',','.')),last=Number((match[2]||match[1]).replace(',','.'));if(first<1||last>10||first>last)throw new Error('Hoe zwaar loopt van 1 tot 10, van laag naar hoog.');}
  if(!Array.isArray(workout.exercises)||workout.exercises.length<1||workout.exercises.length>50)throw new Error(`${workout.workout_name}: kies 1 tot 50 oefeningen.`);
  for(const exercise of workout.exercises){exercise.exercise_id=text(exercise.exercise_id,'Oefening-ID',160,true);exercise.exercise_name=text(exercise.exercise_name,'Naam oefening',120,true);exercise.sets=number(exercise.sets,'Sets',{min:1,max:30,integer:true,required:true});exercise.reps_target=text(exercise.reps_target,'Herhalingen',40,true);exercise.weight_target_kg=number(exercise.weight_target_kg,'Gewicht',{max:1500});exercise.notes=text(exercise.notes,'Notitie',2000);exercise.rest_seconds=number(exercise.rest_seconds,'Rust in seconden',{max:1800,integer:true});exercise.rpe_target=number(exercise.rpe_target,'Hoe zwaar',{min:1,max:10});}
 }
 return program;
}
