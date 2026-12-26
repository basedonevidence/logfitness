// Sam, een verzonnen klant met drie maanden logboek (22/12/2026, versie 1.1). De voorbeelden in docs/api-app11.md
// komen van deze klant, en de integratietest zet hem in de lokale databank. Alles hangt aan `vandaag`, zodat dezelfde
// klant op elke dag klopt. De cijfers liggen dicht bij de goedgekeurde schetsen: squat van 75 naar 87,5 kg, gewicht
// van 82,9 naar 81,3 kg met 78,2 als doel, drie trainingen per week, 140 g eiwit per dag met 165 als doel.
import {createHash} from 'node:crypto';
import {dagErbij} from '../../assets/services/dagboek-kaart.js';

export const vasteId=naam=>{const h=createHash('sha256').update(naam).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const rond1=n=>Math.round(n*10)/10;

// Per oefening: id, naam, startgewicht, stap en aantal stappen, en de herhalingen. De laatste verhoging valt in de
// laatste twee trainingen, dus een oefening met stappen gaat vandaag vooruit. Push-ups gaan er wat op achteruit.
const SCHEMA={
 A:[['back-squat','Back Squat (barbell)',75,2.5,5,7],['bench-press','Bench Press',60,0,0,8],['seated-row','Seated Row',50,2.5,2,10]],
 B:[['romanian-deadlift','Romanian Deadlift',80,2.5,3,8],['overhead-press','Overhead Press',35,0,0,8],['lat-pulldown','Lat Pulldown',55,2.5,2,10]],
 C:[['leg-press','Leg Press',140,5,4,10],['incline-press','Incline Dumbbell Press',24,0,0,9],['push-up','Push-up',0,0,0,12]],
};
const LETTERS={0:'A',2:'B',4:'C'};
const programma=()=>({program_id:'full-body',program_name:'Full Body',status:'actief',weeks_total:12,workouts_per_week:3,workouts:Object.entries(SCHEMA).map(([letter,oefeningen])=>({
 workout_id:`full-body-${letter.toLowerCase()}`,workout_name:`Full Body ${letter}`,
 exercises:oefeningen.map(([exercise_id,exercise_name,kg,,,reps])=>({exercise_id,exercise_name,sets:3,reps_target:String(reps),weight_target_kg:kg||null,rest_seconds:90,rpe_target:8}))}))});

// Een training: elke oefening drie sets. `nog` is hoeveel keer dit schema hierna nog gedaan is.
function training(letter,nog){
 const sets=[];
 for(const [id,naam,kg,stap,stappen,aantal] of SCHEMA[letter]){
  const gewicht=kg+stap*Math.max(0,stappen-Math.floor(nog/2)),reps=kg===0&&nog<2?aantal-2:aantal;
  for(let n=1;n<=3;n++)sets.push({exercise_id:id,exercise_name:naam,set_num:n,weight_kg:gewicht,reps:n===3?reps-1:reps,rpe:n===3?9:8});
 }
 return {program_id:'full-body',workout_id:`full-body-${letter.toLowerCase()}`,workout_name:`Full Body ${letter}`,sets};
}
const eten=(naam,grams,kcal,eiwit,kh,vet)=>({name:naam,grams,kcal,eiwit,kh,vet,vezels:3,source:'mdk',confidence:'high',edited:false,sourceId:null});

export function klantSam({vandaag,userId}){
 const min=dagen=>dagErbij(vandaag,-dagen),weekdag=datum=>(new Date(`${datum}T12:00:00Z`).getUTCDay()+6)%7;
 const daily_logs=[],body_metrics=[],workout_logs=[],nutrition_logs=[];
 // Gewicht: ongeveer twee keer per week, met schommelingen rond een lijn die traag daalt.
 const golf=[0.3,-0.2,0.1,-0.3,0.2,0,-0.1];
 for(let i=0;i<24;i++){const terug=88-Math.round(i*88/23);body_metrics.push({log_date:min(terug),data:{type:'tanita',weight:rond1(82.6-1.3*(88-terug)/88+golf[i%7])}});}
 // Trainingen: maandag A, woensdag B, vrijdag C. Vandaag nog niet.
 const dagen=Array.from({length:89},(_,i)=>min(89-i)).filter(datum=>LETTERS[weekdag(datum)]);
 for(const [i,datum] of dagen.entries()){
  const letter=LETTERS[weekdag(datum)],nog=dagen.slice(i+1).filter(d=>LETTERS[weekdag(d)]===letter).length;
  workout_logs.push({log_date:datum,data:{datum,...training(letter,nog)}});
 }
 // Check-ins: de laatste weken bijna elke dag, met water erbij. Vandaag leverde alleen de telefoon iets aan.
 for(let terug=60;terug>=1;terug--){
  if(terug%4===3)continue;
  daily_logs.push({log_date:min(terug),data:{type:'daglog',datum:min(terug),energie:String([8,6,7,8,4][terug%5]),slaap:`7u${10+terug%5*10}`,...(terug<20?{water:'2'}:{}),...(terug%7===0?{notities:'Benen nog moe van de training.'}:{})}});
 }
 daily_logs.push({log_date:vandaag,data:{type:'daglog',datum:vandaag,slaap:'7u10',stappen:'6850',_gezondheid:{bron:'apple-gezondheid',op:`${vandaag}T06:30:00.000Z`,velden:{slaap:'7u10',stappen:'6850'}}}});
 // Eten: elke dag vier keer iets, met lunches die terugkomen. Vandaag enkel ontbijt en lunch.
 const rij=(datum,maaltijd,items,extra={})=>nutrition_logs.push({log_date:datum,data:{datum,maaltijd,items,photoUrl:null,remember:false,...extra}});
 for(let terug=75;terug>=1;terug--){
  const datum=min(terug),wissel=(terug*7)%5;
  rij(datum,'ontbijt',[eten('Skyr natuur',200,120,20,8,0),eten('Havermout',60,222,8,35,4)]);
  if(terug%2)rij(datum,'lunch',[eten('Volkoren brood',80,196,8,34,2),eten('Kipfilet',150,172,36,0,3)],{name:'Volkoren brood, kipfilet'});
  else rij(datum,'lunch',[eten('Skyr natuur',200,120,20,8,0)]);
  if(terug%3===0)rij(datum,'lunch',[eten('Banaan',120,107,1,23,0)]);
  rij(datum,'diner',[eten('Zalm',150+wissel*5,312+wissel*10,32+wissel,0,20),eten('Aardappelen',250,193,5,40,0)]);
  rij(datum,'snack',[eten('Magere kwark',250,143,25,9,1),eten('Eiwitshake',25,95,16+wissel,2,1)]);
 }
 rij(vandaag,'ontbijt',[eten('Skyr natuur',200,120,20,8,0),eten('Havermout',60,222,8,35,4)]);
 rij(vandaag,'lunch',[eten('Volkoren brood',80,196,8,34,2),eten('Kipfilet',150,172,36,0,3),eten('Banaan',158,141,1,30,0)],{name:'Volkoren brood, kipfilet, banaan'});
 const eigen=(tabel,rijen,metAanvraag=false)=>rijen.map((r,i)=>({user_id:userId,...r,...(metAanvraag?{request_id:vasteId(`${userId}-${tabel}-${i}`)}:{})}));
 return {
  daily_logs:eigen('daily_logs',daily_logs),body_metrics:eigen('body_metrics',body_metrics),
  workout_logs:eigen('workout_logs',workout_logs,true),nutrition_logs:eigen('nutrition_logs',nutrition_logs,true),
  targets:[{user_id:userId,valid_from:min(100),data:{target_kcal:2300,target_eiwit_g:165,target_kh_g:230,target_vet_g:75,target_vezels_g:30,doel_gewicht_kg:78.2,adherence:{workouts_per_week:3},dagboek_vragen:['stress']}}],
  programs:[{user_id:userId,created_at:`${min(100)}T09:00:00Z`,data:programma()}],
  feedback:[{user_id:userId,log_date:min(2),status:'published',data:{text:'Sterke week, Sam. Je squat gaat mooi vooruit.\n\nHou je eiwit op peil in het weekend, daar zakt het nog weg. Leg op vrijdag al iets klaar voor zaterdag.',actions:''}}],
  klant_kenmerken:[{user_id:userId,geslacht:'man',geboortejaar:1988}],
 };
}
