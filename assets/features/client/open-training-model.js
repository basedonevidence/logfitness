// De begonnen training op dit toestel (22/12/2026, nr. 4 van de werklijst). Het beginscherm toont er de naam van met
// "Bezig, 1 van 18 sets" en opent ze; is er geen, dan gaat de tegel Training naar de programma's.
//
// Open = minstens één ingevuld vak, laatst gewijzigd minder dan 24 uur geleden en nog niet bewaard. Een training die
// zonder verbinding afgerond is, staat in de wachtrij en is dus niet meer bezig, tenzij de klant er daarna nog iets
// aan wijzigde. Zonder DOM en zonder netwerk.
//
//   openTraining({concepten:conceptenVan(localStorage,gebruikerId),programmas,nu:new Date()})
//   → {naam:'Full Body A',gedaan:1,totaal:18,href:'/app/workout.html?program=…&workout=…'} of null
//
// `programmas` zijn de rijen van listPrograms (of de schema's zelf), `nu` is een datum of een tijdstip in ms.
import {today} from '../../services/core.js';
import {conceptenVan,extraOefeningen,extraSleutel,leesTrainingStaat,setBegonnen,setIngevuld,volgSchema,ONBEKEND} from './training-staat.js';
export {conceptenVan};

export const OPEN_UREN=24;
// Het programma waarvan de klant net de pagina zag ({id,naam}, of null als hij er maar één heeft): de knop terug van een
// training noemt het. Staat in sessionStorage.
export const PROGRAMMA_SLEUTEL='mdk-programma';
const DAG=OPEN_UREN*3600000;
const setsVan=(staat,sleutel)=>Array.isArray(staat.sets?.[sleutel])?staat.sets[sleutel]:null;
// Is deze set gedaan? Koos de klant de oefening zelf (een wissel of een extra oefening), dan staat erbij of het cardio is. Een oefening
// van het schema herkennen we zonder de oefenlijst: een set cardio draagt minuten in plaats van herhalingen en kilo's.
const klaar=gekozen=>set=>gekozen?setIngevuld(set,Boolean(gekozen.cardio)):setIngevuld(set)||setIngevuld(set,true);

// Het adres van een training. Een training van gisteravond die na middernacht verdergaat, houdt haar eigen datum.
export function trainingAdres(programId,workoutId,datum=null){
 return `/app/workout.html?program=${encodeURIComponent(programId)}&workout=${encodeURIComponent(workoutId)}${datum?`&datum=${encodeURIComponent(datum)}`:''}`;
}
const metSets=staat=>Object.values(staat?.sets||{}).some(sets=>Array.isArray(sets)&&sets.some(setBegonnen));
// Staan er sets op het toestel die nog nergens bewaard zijn? Een training die zonder verbinding afgerond is, wacht in de
// wachtrij en telt dus niet mee, tenzij de klant er daarna nog iets aan wijzigde. Een bewaarde training telt weer mee zolang niet
// zeker is dat haar laatste bijwerking aankwam.
export function nietBewaard(staat){
 const gewijzigd=Number(staat?.gewijzigd)||0,afgerond=Number(staat?.afgerond)||0;
 return metSets(staat)&&(staat.completedId?staat.opgeslagen===ONBEKEND:!(afgerond&&gewijzigd<=afgerond));
}
// Mag een training verdergaan? `vandaag` is de kalenderdag van `nu`. Een concept van voor versie 1.1 heeft geen
// tijdstip: dan telt alleen dat van vandaag, want ouder dan een dag kan dat niet zijn.
export function isOpen({datum,staat},nu=Date.now()){
 const moment=Number(nu),gewijzigd=Number(staat?.gewijzigd)||null;
 return nietBewaard(staat)&&(gewijzigd?moment-gewijzigd<DAG:datum===today(new Date(moment)));
}
// De dag waar de trainingspagina mee werkt: vandaag, of de dag uit het adres (?datum=) als er op dit toestel van die dag
// een training staat waar minder dan 24 uur geleden nog iets aan gebeurde. `lees(dag)` geeft de toestand van die dag.
export function dagVoorTraining(gevraagd,{lees,nu=Date.now()}={}){
 const vandaag=today(new Date(Number(nu)));
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(gevraagd||''))||gevraagd>=vandaag)return vandaag;
 const staat=lees(gevraagd);
 return staat&&Number(nu)-(Number(staat.gewijzigd)||0)<DAG&&metSets(staat)?gevraagd:vandaag;
}
// De app bleef openstaan en het werd een andere dag: wat de klant klaarzette zonder een set te doen (een wissel, een notitie,
// een extra oefening), verhuist mee. Een training die bewaard is of in de wachtrij staat, hoort bij haar eigen dag. Staat er
// vandaag al iets, dan blijft alles zoals het is. `van` en `naar` zijn sleutels op het toestel, `opslag` is localStorage. Wat
// daar nu staat, telt, en niet wat de pagina zich herinnert: de klant kan intussen verder gegaan zijn in de chat of in een
// ander venster.
export function neemVoorbereidingMee(opslag,van,naar){
 const ruw=opslag.getItem(van),staat=leesTrainingStaat(ruw);
 if(!ruw||metSets(staat)||staat.completedId||staat.afgerond||opslag.getItem(naar)!==null)return;
 opslag.setItem(naar,ruw);opslag.removeItem(van);
}
// Hoeveel sets er staan en hoeveel er in de training zitten: die van het schema, wat de klant er zelf bijzette en zijn
// extra oefeningen.
export function telSets(workout,staat){
 let gedaan=0,totaal=0;
 (Array.isArray(workout?.exercises)?workout.exercises:[]).forEach((slot,idx)=>{
  const wissel=staat.swaps?.[idx]?.exercise,sets=setsVan(staat,`${idx}_${wissel?.id??slot?.exercise_id}`)||[];
  gedaan+=sets.filter(klaar(wissel)).length;totaal+=Math.max(Number(slot?.sets)||1,sets.length);
 });
 for(const extra of extraOefeningen(staat)){const sets=setsVan(staat,extraSleutel(extra))||[];gedaan+=sets.filter(klaar(extra.exercise)).length;totaal+=Math.max(1,sets.length);}
 return {gedaan,totaal};
}

export function openTraining({concepten,programmas,nu=Date.now()}={}){
 const moment=Number(nu),vandaag=today(new Date(moment)),perPlaats=new Map();
 for(const rij of Array.isArray(programmas)?programmas:[]){
  const programma=rij?.data??rij;
  for(const workout of Array.isArray(programma?.workouts)?programma.workouts:[]){
   if(!workout?.workout_id||!programma.program_id)continue;
   const plaats=`${programma.program_id}-${workout.workout_id}`;
   if(!perPlaats.has(plaats))perPlaats.set(plaats,{programId:programma.program_id,workout});
  }
 }
 const open=(Array.isArray(concepten)?concepten:[]).filter(c=>perPlaats.has(c?.plaats)&&isOpen(c,moment))
  // Staan er meer open, dan die waar de klant het laatst mee bezig was.
  .sort((a,b)=>(Number(b.staat.gewijzigd)||0)-(Number(a.staat.gewijzigd)||0)||String(b.datum).localeCompare(String(a.datum)))[0];
 if(!open)return null;
 // Wijzigde de coach het schema intussen, dan tellen de sets bij hun oefening, zoals op de trainingspagina zelf (volgSchema).
 // Op een kopie: het beginscherm leest enkel.
 const {programId,workout}=perPlaats.get(open.plaats),staat=structuredClone(open.staat);
 return {naam:String(workout.workout_name||workout.workout_id),...telSets(volgSchema(workout,staat),staat),href:trainingAdres(programId,workout.workout_id,open.datum===vandaag?null:open.datum)};
}
