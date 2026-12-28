// Jouw MDK'tje: loggen en trainen via de chat (24/11/2026, wens van Maxime).
// Gedeeld door de serverroute, de chat in de app en de tests. Geen DOM en geen netwerk.
//
// De werkwijze blijft die van de voorstellen: het MDK'tje schrijft zelf niets in het logboek. Het zet iets klaar,
// de app toont het in het gesprek en de klant bevestigt:
//  - voeding: de klant zegt wat hij at; de app opent hetzelfde blad als "Voeding beschrijven" op de pagina Voeding,
//    met de producten en hun gram. De klant verschuift de porties en tikt op Toevoegen aan dag.
//  - training: de klant zegt dat hij gaat trainen; de app toont zijn workouts en loopt de oefeningen met hem door.
//    Bij het afronden gaat de training langs dezelfde weg als op de workoutpagina naar het logboek, en komt
//    hetzelfde blad met de lichaamsfiguur, de spieren en de records.
// De server geeft alleen door wat het model vraagt (een beschrijving, of de naam van een workout); de gegevens zelf
// leest de app met de sessie van de klant. Er gaat hiervoor dus niets extra naar de AI-dienst.
import {MEAL_TYPES} from './meal-review-model.js';
import {laatsteSchemas,norm} from './mdktje-voorstel.js';
import {volumeVan,workoutVolume} from './volume-model.js';
import {geldigeOvername,overnameRegel} from './mdktje-scherm.js';
import {trainingSleutel,leesTrainingStaat,EXTRA_MARKER,extraOefeningen,extraSleutel,voegExtraToe,verwijderExtra,extraNotitie,setIngevuld,ontbreekt} from './training-staat.js';

export const ACTIE_GRENZEN=Object.freeze({tekstTekens:600,naamTekens:120,aanroepen:1});

// De hulpmiddelen die het model krijgt (function calling).
export const ACTIE_HULPMIDDELEN=Object.freeze([
 {type:'function',function:{name:'log_voeding',
  description:'Zet klaar wat de klant gegeten of gedronken heeft, zodat hij het in zijn logboek kan zetten. Gebruik dit zodra de klant vertelt wat hij at of dronk en dat wil bijhouden. De app toont de producten met hun gram; de klant past de porties aan en voegt zelf toe.',
  parameters:{type:'object',properties:{
   beschrijving:{type:'string',description:'Wat de klant at of dronk, in zijn eigen woorden, met de hoeveelheden die hij noemde. Verzin er geen bij.'},
   maaltijd:{type:'string',enum:['ontbijt','lunch','diner','snack'],description:'Alleen als de klant zelf zegt bij welke maaltijd het hoort'}},required:['beschrijving']}}},
 {type:'function',function:{name:'start_training',
  description:'Start een training in de chat. Gebruik dit als de klant nu wil trainen of vraagt wat hij vandaag moet doen. De app toont zijn workouts en loopt de oefeningen één voor één met hem door.',
  parameters:{type:'object',properties:{
   workout:{type:'string',description:'Naam van de workout, alleen als de klant er zelf een noemt'}}}}},
]);

// De regel die het model erbij krijgt als de app deze hulpmiddelen meestuurt.
export const GRENZEN_ACTIES=`Loggen en trainen via de app:
- Je hebt twee hulpmiddelen waarmee de app iets klaarzet. log_voeding: gebruik het zodra de klant vertelt wat hij at of dronk en dat wil bijhouden ("ik at net ...", "log ..."). Geef zijn beschrijving door zoals hij ze gaf; verzin geen hoeveelheden. start_training: gebruik het als de klant nu wil trainen of vraagt wat hij vandaag moet doen.
- Stelt de klant alleen een vraag over voeding of training, zonder dat hij iets wil loggen of nu wil trainen, gebruik de hulpmiddelen dan niet en beantwoord de vraag.
- Zeg nooit dat iets gelogd of opgeslagen is. Dat is het pas als de app het meldt in een regel tussen vierkante haken. Schrijf bij een hulpmiddel hoogstens één korte zin.`;

// De vaste zin bij een actie als het model zelf niets schrijft. De app herkent ze en vertaalt ze (vraag-taal.js).
export const ACTIE_ZIN=Object.freeze({
 voeding:'Ik zet het voor je klaar. Kijk de porties na en voeg het toe aan je dag.',
 voedingLeeg:'Beschrijf wat je at of dronk. Ik zet de porties voor je klaar.',
 voedingFoto:'Ik zet je foto klaar. Kijk de porties na en voeg het toe aan je dag.',
 training:'Kies je training. Ik loop de oefeningen met je door.',
 // Een schermafbeelding van een andere app (mdktje-scherm.js): de kaart toont wat erop staat.
 scherm:'Dit las ik op je schermafbeelding. Kijk het na en tik op Bewaren als het klopt.',
 schermDag:'Dit las ik op je schermafbeelding. Van welke dag is ze? Kies de dag en tik op Bewaren als het klopt.',
});

const tekst=(waarde,max)=>String(waarde??'').replace(/\s+/g,' ').trim().slice(0,max);

// De aanroepen van een actie in het antwoord van het model. Hoogstens één per antwoord.
export function leesActieAanroepen(bericht){
 const uit=[];
 for(const aanroep of Array.isArray(bericht?.tool_calls)?bericht.tool_calls:[]){
  if(uit.length>=ACTIE_GRENZEN.aanroepen)break;
  const naam=aanroep?.function?.name;if(!ACTIE_HULPMIDDELEN.some(h=>h.function.name===naam))continue;
  let args;try{args=typeof aanroep.function.arguments==='string'?JSON.parse(aanroep.function.arguments||'{}'):aanroep.function.arguments;}catch{args=null;}
  if(!args||typeof args!=='object'||Array.isArray(args))args={};
  if(naam==='log_voeding'){
   const beschrijving=tekst(args.beschrijving,ACTIE_GRENZEN.tekstTekens);
   uit.push({soort:'voeding',tekst:beschrijving,...(MEAL_TYPES.includes(args.maaltijd)?{maaltijd:args.maaltijd}:{}),stand:'open'});
  }else{
   const workout=tekst(args.workout,ACTIE_GRENZEN.naamTekens);
   uit.push({soort:'training',...(workout?{workout}:{}),stand:'kies'});
  }
 }
 return uit;
}

const VOEDING_STANDEN=['open','gelogd','gesloten'],TRAINING_STANDEN=['kies','bezig','klaar','gesloten'];
const eindig=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
// Een actie uit het antwoord van de server of uit de opslag: alleen aanvaarden als de vorm klopt.
export function geldigeActie(a){
 if(!a||typeof a!=='object'||Array.isArray(a))return false;
 if(a.soort==='overname')return geldigeOvername(a);
 if(a.soort==='voeding'){
  if(typeof a.tekst!=='string'||a.tekst.length>ACTIE_GRENZEN.tekstTekens||!VOEDING_STANDEN.includes(a.stand))return false;
  if(a.maaltijd!==undefined&&!MEAL_TYPES.includes(a.maaltijd))return false;
  // foto: de klant stuurde een foto van zijn eten; het blad van een maaltijdfoto doet dan het werk.
  if(a.foto!==undefined&&a.foto!==true)return false;
  if(a.stand==='gelogd'&&!(a.resultaat&&typeof a.resultaat.naam==='string'&&MEAL_TYPES.includes(a.resultaat.maaltijd)&&eindig(a.resultaat.kcal)&&eindig(a.resultaat.eiwit)))return false;
  return true;
 }
 if(a.soort==='training'){
  if(!TRAINING_STANDEN.includes(a.stand))return false;
  if(a.workout!==undefined&&(typeof a.workout!=='string'||a.workout.length>ACTIE_GRENZEN.naamTekens))return false;
  if(['bezig','klaar'].includes(a.stand)&&!(typeof a.programId==='string'&&typeof a.workoutId==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(String(a.datum||''))))return false;
  if(a.stand==='klaar'&&!(a.resultaat&&typeof a.resultaat.naam==='string'&&eindig(a.resultaat.sets)&&eindig(a.resultaat.volume)))return false;
  return true;
 }
 return false;
}

// Eén regel over een actie, voor het vervolg van het gesprek: zo weet het model wat de app toonde en of de klant
// het echt in zijn logboek zette. Altijd Nederlands: dit gaat naar het model, niet naar het scherm.
export function actieRegel(a){
 if(a?.soort==='overname')return overnameRegel(a);
 if(a?.soort==='voeding'){
  if(a.stand==='gelogd')return `[Voeding gelogd door de klant: ${a.resultaat.maaltijd}, ${a.resultaat.naam}, ${Math.round(a.resultaat.kcal)} kcal, ${Math.round(a.resultaat.eiwit)} g eiwit]`;
  return `[Voeding klaargezet in de app${a.foto?' (foto van de klant)':a.tekst?`: ${a.tekst}`:''}; ${a.stand==='gesloten'?'door de klant niet toegevoegd':'nog niet toegevoegd'}]`;
 }
 if(a?.soort==='training'){
  if(a.stand==='klaar')return `[Training gelogd door de klant: ${a.resultaat.naam}, ${a.resultaat.sets} sets, ${Math.round(a.resultaat.volume)} kg volume]`;
  if(a.stand==='bezig')return '[Training bezig in de app; nog niet afgerond]';
  return `[Training: de app toont de workouts van de klant; ${a.stand==='gesloten'?'niet gestart':'nog geen workout gekozen'}]`;
 }
 return '';
}

// Het volume van een training staat in volume-model.js.
export {volumeVan,workoutVolume};

// --- De training in de chat ----------------------------------------------------------------------------------------
// De workouts waaruit de klant kan kiezen: van zijn actieve schema's, de recentste versie per schema. Heeft hij geen
// actief schema, dan die van een schema op pauze.
export function beschikbareWorkouts(rijen){
 const laatste=laatsteSchemas(rijen),status=r=>String(r.data?.status||'').toLowerCase();
 const actief=laatste.filter(r=>status(r)==='actief'),bron=actief.length?actief:laatste.filter(r=>status(r)==='pauze');
 const uit=[];
 for(const rij of bron)for(const workout of Array.isArray(rij.data?.workouts)?rij.data.workouts:[]){
  if(!workout?.workout_id||!Array.isArray(workout.exercises)||!workout.exercises.length)continue;
  uit.push({programId:String(rij.data.program_id),schema:String(rij.data.program_name||''),workoutId:String(workout.workout_id),naam:String(workout.workout_name||workout.workout_id),oefeningen:workout.exercises.length,workout});
 }
 return uit;
}
// Noemde de klant een workout, dan staat die vooraan in de keuze.
export function sorteerOpNaam(workouts,naam){
 const doel=norm(naam);if(!doel)return workouts;
 const past=w=>{const n=norm(w.naam);return n===doel?2:n.includes(doel)||doel.includes(n)?1:0;};
 return [...workouts].sort((a,b)=>past(b)-past(a));
}

// De toestand op het toestel staat in training-staat.js; wie hier importeerde, vindt alles nog altijd hier.
export {trainingSleutel,leesTrainingStaat,EXTRA_MARKER,extraOefeningen,extraSleutel,voegExtraToe,verwijderExtra,extraNotitie,setIngevuld};
// De oefening op een plaats in de workout: de gewisselde als de klant op de workoutpagina wisselde. `opzoek(id,slot)`
// zoekt ze in de oefenlijst, op id en anders op naam (oefening-op-naam.js). Kent niemand ze, dan draagt ze `onbekend`
// en de naam uit het schema.
export function slotOefening(workout,staat,idx,opzoek=()=>null){
 const wissel=staat?.swaps?.[idx];if(wissel?.exercise?.id)return wissel.exercise;
 const slot=workout.exercises[idx],uit=opzoek(slot.exercise_id,slot);
 return uit||{id:slot.exercise_id,name_nl:slot.exercise_name||slot.exercise_id,spiergroep:slot.spiergroep||'overig',cardio:false,onbekend:true};
}
// Wat het schema vraagt op een plaats in de workout. Wisselde de klant van oefening, dan valt het gewicht weg: dat hoort bij
// de oefening van het schema, niet bij wat hij in de plaats doet. De sets en de herhalingen blijven gelden.
export function slotVoor(workout,staat,idx){
 const slot=workout.exercises[idx];
 return staat?.swaps?.[idx]?.exercise?.id?{...slot,weight_target_kg:null}:slot;
}
// De sets op het toestel staan onder het id zoals het in het schema staat, ook als de oefening op naam gevonden is: wat
// al ingevuld was, blijft staan, en het beginscherm telt dezelfde sets (telSets in open-training-model.js).
export const setSleutel=(idx,oefening)=>`${idx}_${'sleutelId' in oefening?oefening.sleutelId:oefening.id}`;
const legeSet=()=>({reps:'',kg:'',rpe:'',done:false});
// De sets van een oefening in de toestand; bestaan ze nog niet, dan zoveel lege als het schema vraagt.
export function setsVoor(workout,staat,idx,oefening){
 const sleutel=setSleutel(idx,oefening);
 if(!Array.isArray(staat.sets[sleutel]))staat.sets[sleutel]=Array.from({length:Math.max(1,Number(workout.exercises[idx].sets)||1)},legeSet);
 return staat.sets[sleutel];
}
const setsBij=(staat,sleutel)=>Array.isArray(staat?.sets?.[sleutel])?staat.sets[sleutel]:[];
// Gaat een oefening van het schema in minuten en kilometers? Dat zegt de oefenlijst, en dan tellen de sets niet mee: bij een wissel
// verhuizen ze mee naar de andere oefening, dus in een krachtoefening kunnen nog minuten staan en in cardio nog herhalingen.
// Laadde de lijst niet, dan zeggen de sets het: enkel minuten of kilometers is cardio, enkel herhalingen of kilo's niet. Zonder dit viel
// zo'n set bij het afronden stil weg, ook uit een training die al bewaard was (27/12/2026). Staat er nog niets, of na een wissel van
// alles, dan zegt het doel van de coach het ("20 min", "5 km"). Zegt dat niets, dan tellen de minuten enkel in de groep cardio, en ook
// daar niet bij een bereik als "8–12". In de vaste lijst (ex_...) staat cardio enkel onder de groep cardio: zegt het schema
// een andere, dan is ze het niet.
const IN_TIJD=/^\s*(?:\d+\s*[x×]\s*)?\d+(?:[.,:]\d+)?(?:\s*(?:-|–|à|tot|to)\s*\d+(?:[.,]\d+)?)?\s*(?:min(?:s|uten|uut|utes?)?\b|(?:uur|hours?)\b|[uh](?=$|[\s,]|\d(?!h))|km\b|kilometers?\b|['’](?!['’]))/i,BEREIK=/^\s*\d+\s*(?:-|–|à|tot|to)\s*\d+\s*$/i;
export function isCardioOefening(oefening,sets,doel=''){
 if(!oefening.zonderLijst)return Boolean(oefening.cardio);
 if(String(oefening.id).startsWith('ex_')&&!['cardio','overig'].includes(oefening.spiergroep))return false;
 const staat=velden=>sets.some(set=>velden.some(veld=>String(set?.[veld]??'').trim())),tijd=staat(['min','km']);
 if(tijd!==staat(['reps','kg']))return tijd;
 return IN_TIJD.test(doel)||tijd&&oefening.spiergroep==='cardio'&&!BEREIK.test(doel);
}
// Alle oefeningen van een training zoals de klant ze ziet: die van het schema, en daarna wat hij er zelf bijzette. De
// trainingspagina, de chat en de rij voor het logboek lezen deze ene lijst.
export function oefeningenInTraining(workout,staat,opzoek){
 const vast=Array.isArray(workout?.exercises)?workout.exercises:[];
 return [
  ...vast.map((_,idx)=>{
   const oefening=slotOefening(workout,staat,idx,opzoek),sleutel=setSleutel(idx,oefening),sets=setsBij(staat,sleutel),slot=slotVoor(workout,staat,idx);
   return {idx,slot,oefening,cardio:isCardioOefening(oefening,sets,slot.reps_target),sleutel,wissel:staat?.swaps?.[idx]||null,extra:null,sets};
  }),
  ...extraOefeningen(staat).map((extra,i)=>{
   const sleutel=extraSleutel(extra);
   return {idx:vast.length+i,slot:null,oefening:extra.exercise,cardio:Boolean(extra.exercise.cardio),sleutel,wissel:null,extra,sets:setsBij(staat,sleutel)};
  }),
 ];
}
// De rij voor het logboek, in exact de vorm van de workoutpagina. `valideer` en `valideerCardio` zijn de controles
// van de workoutpagina (workout-validation.js); een fout noemt de oefening en de set. Een set waar niets in staat, is
// niet gedaan en telt niet. Een set die begonnen is maar waar iets ontbreekt, geeft een fout: ze mag nooit stil
// verdwijnen. De schermen vragen eerst wat er ontbreekt (set-vraag.js); dit is het vangnet. Met `enkelAf` blijft een set die niet
// af is of niet klopt gewoon achter: ze staat nog op het toestel, en de training is daar nog niet klaar.
export function trainingRij({gebruiker,datum,programId,workout,staat,opzoek,valideer,valideerCardio,enkelAf=false}){
 const sets=[];
 for(const {oefening,cardio,sleutel,wissel,extra,sets:rijen} of oefeningenInTraining(workout,staat,opzoek)){
  const eigen=String(staat.notes?.[sleutel]||'').trim(),gewisseld=wissel?`[Gewisseld van: ${wissel.original_name}]`:'';
  const notes=extra?extraNotitie(eigen):gewisseld&&eigen?`${gewisseld} ${eigen}`:(gewisseld||eigen);
  rijen.forEach((set,i)=>{
   if(!setIngevuld(set,cardio)&&!ontbreekt(set,cardio))return;
   let ok;try{ok=cardio?valideerCardio(set):valideer(set);}catch(error){if(enkelAf)return;throw new Error(`${oefening.name_nl}, set ${i+1}: ${error.message}`);}
   sets.push({exercise_id:String(oefening.id||''),exercise_name:String(oefening.name_nl||''),set_num:i+1,
    ...(cardio?{duration_min:ok.duration_min,distance_km:ok.distance_km}:{reps:ok.reps,weight_kg:ok.weight_kg}),
    rpe:ok.rpe,notes,original_exercise_id:wissel?String(wissel.original_id||''):'',original_exercise_name:wissel?String(wissel.original_name||''):''});
  });
 }
 return {user_id:gebruiker,log_date:datum,data:{datum,program_id:programId,workout_id:String(workout.workout_id),workout_name:workout.workout_name||String(workout.workout_id),sets}};
}
// Het volume van wat er tot nu ingevuld is, voor de regel onder de oefening.
export function volumeTotNu(workout,staat,opzoek){
 return volumeVan(oefeningenInTraining(workout,staat,opzoek).filter(rij=>!rij.cardio).flatMap(rij=>rij.sets.filter(set=>setIngevuld(set))));
}
