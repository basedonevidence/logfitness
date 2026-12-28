// De toestand van een training op dit toestel: dezelfde sleutel en dezelfde vorm voor de trainingspagina
// (app/workout.html) en voor Jouw MDK'tje. Wie in de chat begint en op de pagina verdergaat, of omgekeerd, ziet
// dezelfde sets, en het afronden levert op beide plaatsen dezelfde ene training op.
// Stond tot 22/12/2026 in mdktje-actie.js, dat ze blijft doorgeven. Een los bestand, zodat het beginscherm de open
// training kan lezen (open-training-model.js) zonder alles van de chat te laden. Geen DOM en geen netwerk.
//
// De vorm: sets (sleutel -> [{reps, kg, rpe}], cardio: {min, km, rpe}), swaps (plaats -> {exercise, original_id,
// original_name}), notes (zelfde sleutel -> tekst), extra ([{id, exercise}]), sessionId, completedId (de bewaarde
// training), gewijzigd (wanneer de klant laatst iets invulde), afgerond (wanneer hij op afronden tikte terwijl er geen
// verbinding was: de training wacht dan in de wachtrij), opgeslagen (de vingerafdruk van wat er van die training in het logboek
// staat, setsVingerafdruk in training-helpers.js) en plaatsen (welke oefening van het schema op welke plaats staat).
const VOORVOEGSEL='mdk2-wo-';
export const trainingSleutel=(gebruiker,programId,workoutId,datum)=>`${VOORVOEGSEL}${gebruiker}-${programId}-${workoutId}-${datum}`;
export function leesTrainingStaat(ruw){
 let s;try{s=JSON.parse(ruw||'{}');}catch{s={};}
 if(!s||typeof s!=='object'||Array.isArray(s))s={};
 for(const veld of ['sets','swaps','notes'])if(!s[veld]||typeof s[veld]!=='object'||Array.isArray(s[veld]))s[veld]={};
 s.extra=geldigeExtra(s.extra);
 if(!Array.isArray(s.plaatsen)||!s.plaatsen.every(plek=>plek&&typeof plek==='object'))delete s.plaatsen;
 return s;
}
// Zolang een bijwerking onderweg is, en ook als haar antwoord wegvalt, weet het toestel niet wat er op de server staat. Dan staat dit
// in `opgeslagen`: geen enkele training is eraan gelijk, dus er is altijd nog iets te bewaren (28/12/2026).
export const ONBEKEND=JSON.stringify(['onbekend']);
// De klant vulde iets in of haalde iets weg: onthoud wanneer. Het beginscherm toont een training als "Bezig" zolang
// dat minder dan 24 uur geleden is.
export function raakAan(staat,nu=Date.now()){staat.gewijzigd=nu;return staat;}

// Alle trainingen van deze klant die op het toestel staan, als {sleutel, plaats, datum, staat}. plaats is `<programma>-<training>`.
// Wat een coach voor een klant invult (sleutel coach-<klant>), hoort daar niet bij. `opslag` is localStorage.
export function conceptenVan(opslag,gebruiker){
 const begin=`${VOORVOEGSEL}${gebruiker}-`,uit=[];
 let sleutels;try{sleutels=Object.keys(opslag||{});}catch{return uit;}
 for(const sleutel of sleutels){
  if(!gebruiker||!sleutel.startsWith(begin))continue;
  const m=/^(.+)-(\d{4}-\d{2}-\d{2})$/.exec(sleutel.slice(begin.length));if(!m)continue;
  let ruw;try{ruw=opslag.getItem(sleutel);}catch{continue;}
  if(ruw)uit.push({sleutel,plaats:m[1],datum:m[2],staat:leesTrainingStaat(ruw)});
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

// --- Het schema wijzigt terwijl een training loopt (27/12/2026) -----------------------------------------------------
// De sets hangen aan hun plaats in de training. Zette de coach er een oefening voor, wisselde hij er twee van plaats of
// haalde hij er een weg, dan vond het scherm ze niet terug en bewaarde het de training zonder die sets. De toestand
// onthoudt daarom welke oefening waar staat (plaatsen, geschreven zoals in het schema). Bij het openen verhuist alles wat
// bij een oefening hoort met haar mee: de sets, de notitie en de wissel. Haalde de coach een oefening weg waar de klant
// al sets van deed, dan blijft ze onderaan staan met die sets: wat gedaan is, verdwijnt nooit.
//
// Geeft de training terug zoals de klant ze ziet: die van het schema, met zulke oefeningen erbij. `opzoek(id,slot)` zoekt
// in de oefenlijst, zoals bij slotOefening (mdktje-actie.js).
export function volgSchema(workout,staat,opzoek=()=>null){
 const vast=Array.isArray(workout?.exercises)?workout.exercises:[],nu=vast.map(plaatsVan),toen=staat.plaatsen||plaatsenUitSleutels(staat,nu);
 // Wat niet meer in het schema zit, draagt het aantal sets dat gedaan is; de rest is het schema van de vorige keer.
 staat.plaatsen=JSON.stringify(toen.filter(plek=>!plek.sets))===JSON.stringify(nu)?toen:verhuis(staat,toen,nu,opzoek);
 const weg=staat.plaatsen.slice(nu.length);
 return weg.length?{...workout,exercises:[...vast,...weg]}:workout;
}
const plaatsVan=slot=>({exercise_id:slot?.exercise_id,exercise_name:slot?.exercise_name});
const begonnen=sets=>Array.isArray(sets)&&sets.some(setBegonnen);
function verhuis(staat,toen,nu,opzoek){
 const stukken=toen.map((plek,i)=>{
  const wissel=staat.swaps[i],sleutel=`${i}_${wissel?.exercise?.id??plek.exercise_id}`,stuk={plek,wissel,sets:staat.sets[sleutel],notitie:staat.notes[sleutel]};
  delete staat.sets[sleutel];delete staat.notes[sleutel];
  return stuk;
 });
 // Waar staat elke oefening nu? Staat dezelfde er twee keer in, dan in dezelfde volgorde.
 const vrij=new Set(nu.keys()),tekst=waarde=>String(waarde??'').trim();
 const koppel=(van,naar)=>{for(const stuk of stukken){
  if(stuk.plaats!==undefined)continue;
  const wie=van(stuk),plaats=[...vrij].find(j=>wie&&naar(nu[j])===wie);
  if(plaats!==undefined){stuk.plaats=plaats;vrij.delete(plaats);}
 }};
 // Eerst op haar id, dan op de oefening die de lijst erbij kent (vroeger getypt, nu uit de lijst gekozen), dan op haar naam.
 const opId=plek=>tekst(plek.exercise_id),opLijst=plek=>tekst(opzoek(plek.exercise_id,plek)?.id),opNaam=plek=>tekst(plek.exercise_name);
 for(const kenmerk of [opId,opLijst,opNaam])koppel(({plek})=>kenmerk(plek),kenmerk);
 // En dan op de wissel: de coach zette in het schema waar de klant zelf al naar wisselde.
 koppel(({wissel})=>tekst(wissel?.exercise?.id),opId);
 const plaatsen=[...nu];staat.swaps={};
 for(const {plek,wissel,sets,notitie,plaats} of stukken){
  const blijft=plaats!==undefined;
  if(!blijft&&!begonnen(sets))continue;
  const eigen=blijft?sets:sets.slice(0,sets.findLastIndex(setBegonnen)+1);
  const j=blijft?plaats:plaatsen.push({...plaatsVan(plek),sets:eigen.length})-1,sleutel=`${j}_${wissel?.exercise?.id??plaatsen[j].exercise_id}`;
  if(wissel)staat.swaps[j]=wissel;
  if(eigen)staat.sets[sleutel]=eigen;
  if(notitie)staat.notes[sleutel]=notitie;
 }
 return plaatsen;
}
// Een training die al bezig was voor de app de plaatsen bijhield: de wissel en de sleutel van de sets zeggen wat er stond.
// Staan de sets van een oefening al op haar plaats van nu, dan is ze niet verschoven. Een gewisselde plaats telt niet: die
// sets horen bij de wissel.
function plaatsenUitSleutels(staat,nu){
 const uit=[...nu];
 for(const [sleutel,sets] of Object.entries(staat.sets)){
  const [,i,id]=/^(\d+)_(?!undefined$|null$)(.+)$/.exec(sleutel)||[];
  if(id&&begonnen(sets)&&!nu.some((plek,j)=>String(plek.exercise_id)===id&&!staat.swaps[j]&&begonnen(staat.sets[`${j}_${id}`])))uit[i]={exercise_id:id};
 }
 for(const [i,wissel] of Object.entries(staat.swaps))uit[i]={exercise_id:wissel?.original_id,exercise_name:wissel?.original_name};
 return Array.from(uit,plek=>plek||{});
}
