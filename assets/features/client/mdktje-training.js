// Jouw MDK’tje: een training volgen in de chat (24/11/2026, wens van Maxime: "ik ga nu trainen, wat moet ik doen
// -> oefening 1 etc en dan bij afsluit dezelfde workout pop up met hun lichaam, hun spieren en de records").
// De kaart staat in een antwoord van het MDK’tje. Eerst kiest de klant zijn training, daarna komt er één oefening per
// keer met de sets. Wat hij invult, staat in dezelfde opslag als de trainingspagina (training-staat.js): hij kan op elk
// moment naar die pagina en terug. Afronden gaat langs dezelfde weg naar het logboek en toont hetzelfde blad.
// Het rekenwerk staat in mdktje-actie.js en set-regels.js; hier staat alleen het scherm.
import {outbox,saveRecord,listPrograms,listAllRecords,listCustomExercises,today} from '../../services/index.js';
import {voegCatalogusSamen} from '../catalog-items.js';
import {previousPerformance,setsVingerafdruk,zelfdeVingerafdruk} from './training-helpers.js';
import {validateWorkoutSet,validateCardioSet} from './workout-validation.js';
import {spierenVanWorkout,klaarHtml,recordsVanWorkout,oefeningenVanWorkout} from './workout-klaar.js';
import {geldigeKaart} from './spieren-model.js';
import {lokaalLichaam,leesLichaam,bewaarLichaam} from './lichaam.js';
import {nl} from './records-model.js';
import {t,meervoud} from '../../ui/taal.js';
import {datumTekst} from '../../ui/datum.js';
import {beschikbareWorkouts,sorteerOpNaam,trainingSleutel,slotOefening,slotVoor,setIngevuld,setsVoor,isCardioOefening,oefeningenInTraining,trainingRij,volumeTotNu,volumeVan} from './mdktje-actie.js';
import {raakAan,ontbreekt,volgSchema,ONBEKEND} from './training-staat.js';
import {ruimTrainingenOp} from './training-opruimen.js';
import {volgTraining} from './training-volgen.js';
import {nietBewaard,neemVoorbereidingMee,trainingAdres} from './open-training-model.js';
import {volgDag} from './dagwissel.js';
import {maakOefenzoeker,laadOefeningExtra,vorigeVan,metBekendeIds} from './oefening-op-naam.js';
import {onvolledigeSets,zelfdeInvullen,voorbeeldVoor,doelZin,naarVak,uitVak,setInWoorden} from './set-regels.js';
import {vraagOntbrekend,kijkVraagNa} from './set-vraag.js';
import {bijTikNaast} from '../../ui/tik-naast.js';

const opslag=()=>{try{return window.localStorage;}catch{return null;}};
function el(tag,klasse,tekst){const n=document.createElement(tag);if(klasse)n.className=klasse;if(tekst!==undefined)n.textContent=tekst;return n;}
export const volumeTekst=kg=>`${nl(Math.round(kg))} kg`;
// Een knop in de kaart neemt de focus niet over van het invoerveld van de chat: met het toetsenbord open zou het
// scherm anders onder de vinger verspringen en gaat de tik verloren (zoals bij de knop Toepassen van een voorstel).
function knop(klasse,tekst){const b=el('button',klasse,tekst);b.type='button';b.onmousedown=event=>event.preventDefault();return b;}

// Wat de kaart nodig heeft, één keer per bezoek gelezen: de schema's, de eerdere trainingen (voor "vorige keer" en
// de records) en de oefenlijst. Lukt de lezing niet, dan probeert een volgende kaart het opnieuw.
const bronnen=new Map();
function laadBron(gebruiker){
 if(!bronnen.has(gebruiker))bronnen.set(gebruiker,(async()=>{
  const [programmas,historie,lijst,eigen,extra]=await Promise.all([
   listPrograms(gebruiker),
   listAllRecords('workout_logs',{userId:gebruiker,to:today()}).catch(()=>[]),
   fetch('/data/exercises.json').then(r=>r.ok?r.json():{exercises:[]}).catch(()=>({exercises:[]})),
   listCustomExercises().catch(()=>[]),
   laadOefeningExtra(),
  ]);
  // Laadde de vaste lijst niet, dan kent het blad na de training geen spieren en komt het niet: met enkel de eigen oefeningen zou de
  // helft ontbreken.
  const vast=lijst.exercises||[],zonderLijst=!vast.length,alle=voegCatalogusSamen(vast,eigen),zoeker=maakOefenzoeker(alle,extra,{zonderLijst});
  // Bewaarde trainingen van meer dan vier weken geleden gaan van het toestel, ook wat een coach voor zijn klant invulde.
  for(const wie of [gebruiker,`coach-${gebruiker}`])try{ruimTrainingenOp({opslag:opslag(),wachtrij:outbox,gebruiker:wie,historie,opzoek:(id,slot)=>zoeker.vind(slot)});}catch{/* een volgende keer */}
  return {programmas,historie,perId:new Map((zonderLijst?[]:alle).map(o=>[o.id,o])),zoeker};
 })().catch(error=>{bronnen.delete(gebruiker);throw error;}));
 return bronnen.get(gebruiker);
}
const kaarten=new Map();
function laadSpierkaart(model){
 if(!kaarten.has(model))kaarten.set(model,(async()=>{
  try{const r=await fetch(`/data/spierkaart/${model}.json`),kaart=r.ok?await r.json():null;if(geldigeKaart(kaart))return kaart;}catch{/* zonder figuur */}
  kaarten.delete(model);return null;
 })());
 return kaarten.get(model);
}

// Het blad na de training: hetzelfde als op de trainingspagina (klaarHtml), in een venster boven de chat.
let venster=null;
async function toonKlaar(rij,{historie,perId,zoeker,coach=null}){
 let lichaam=lokaalLichaam();
 // De coach logt voor een klant: zijn eigen profiel zegt niets over het lichaam van die klant en wordt niet gewijzigd.
 if(!coach)try{lichaam=await Promise.race([leesLichaam(),new Promise(klaar=>setTimeout(()=>klaar(lichaam),1200))]);}catch{/* dan wat dit toestel weet */}
 const kaart=await Promise.race([laadSpierkaart(lichaam),new Promise(klaar=>setTimeout(()=>klaar(null),2500))]);
 const stand=spierenVanWorkout(rij,[...perId.values()]);
 if(!kaart||!stand.getraind.length)return false;
 let records=[];try{records=recordsVanWorkout(metBekendeIds(historie,zoeker),rij);}catch{records=[];}
 venster??=(()=>{const d=document.createElement('dialog');d.id='mdktje-klaar';d.className='klaar-venster klaar-blad';d.setAttribute('aria-labelledby','klaar-titel');bijTikNaast(d,()=>d.close());document.body.append(d);return d;})();
 const teken=(figuur,stil=false)=>{venster.classList.toggle('klaar-venster--stil',stil);venster.innerHTML=klaarHtml({naam:coach?`${rij.data?.workout_name||'Training'} · ${coach.naam}`:rij.data?.workout_name,kaart:figuur,...stand,records,oefeningen:oefeningenVanWorkout(rij),lichaam,volume:volumeVan(rij.data?.sets)});};
 teken(kaart);
 venster.onclick=async event=>{
  if(event.target.closest('[data-sluit]')){venster.close();return;}
  const knop=event.target.closest('[data-lichaam]');if(!knop)return;
  const gekozen=knop.dataset.lichaam==='vrouw'?'vrouw':'man';if(gekozen===lichaam)return;
  const figuur=await laadSpierkaart(gekozen);if(!figuur)return;
  lichaam=gekozen;if(!coach)bewaarLichaam(gekozen);teken(figuur,true);
 };
 if(!venster.open)venster.showModal();
 return true;
}

// De kaart van een training die nog loopt, blijft dezelfde als het gesprek zich opnieuw tekent (28/12/2026): de klant typt er misschien
// in, of ze bewaart net en wacht op antwoord.
const lopend=new WeakMap();
export function kaartVan(actie,opties){
 if(!lopend.has(actie)||actie.stand==='klaar'||actie.stand==='gesloten')lopend.set(actie,trainingKaart(actie,opties));
 return lopend.get(actie);
}

// De kaart. `actie` is het stukje van het bericht dat bewaard wordt (stand, gekozen training, plaats, resultaat);
// `bewaar` schrijft het gesprek weg, `gebaar` laat het botje in de kop iets doen.
// `coach` ({naam}) zet de kaart in de stand van het coachdashboard: `gebruiker` is dan de klant, de teksten spreken
// over de klant, en afronden bewaart de training in zijn logboek met de vermelding dat de coach ze invoerde.
export function trainingKaart(actie,{gebruiker,bewaar=()=>{},gebaar=()=>{},coach=null}){
 const opties={gebruiker,bewaar,gebaar,coach};
 const kaart=el('section','vraag-actie vraag-training');kaart.dataset.soort='training';
 const zet=()=>{kaart.dataset.stand=actie.stand;};zet();
 const fout=tekst=>{const p=el('p','vraag-actie-fout',tekst);p.setAttribute('role','alert');return p;};
 const kop=tekst=>el('p','vraag-actie-kop',tekst);

 if(actie.stand==='klaar'){
  kaart.append(kop(coach?`Training gelogd voor ${coach.naam}`:t('Training gelogd')),el('p','vraag-actie-regel',`${actie.resultaat.naam} · ${meervoud(actie.resultaat.sets,'{n} set','{n} sets')} · ${t('{volume} volume',{volume:volumeTekst(actie.resultaat.volume)})}`));
  return kaart;
 }
 if(actie.stand==='gesloten'){kaart.append(kop(t('Training')),el('p','vraag-actie-regel',t('Niet gestart.')));return kaart;}

 laad();
 function laad(){
  const dag=today();
  // Een training van een vorige dag gaat in een oud gesprek niet verder, ook niet als de klant het laden opnieuw probeert.
  if(actie.stand==='bezig'&&actie.datum!==dag){kaart.replaceChildren(kop(t('Training')),el('p','vraag-actie-regel',t('Deze training is in dit gesprek niet afgerond.')));return;}
  kaart.replaceChildren(el('p','vraag-actie-regel',t('Laden…')));
  laadBron(gebruiker).then(gegevens=>{
   if(actie.stand==='bezig')tekenOefening(gegevens);else tekenKeuze(gegevens);
   volgDag(dag,nu=>nieuweDag(gegevens,nu));
  }).catch(()=>{
   const opnieuw=knop('vraag-actie-nee',t('Opnieuw proberen'));opnieuw.onclick=laad;
   kaart.replaceChildren(fout(coach?`De schema’s van ${coach.naam} laden niet. Controleer je verbinding.`:t('Je schema’s laden niet. Controleer je verbinding.')),opnieuw);
  });
 }

 // Stap 1: welke training?
 function tekenKeuze(gegevens){
  const workouts=sorteerOpNaam(beschikbareWorkouts(gegevens.programmas),actie.workout);
  if(!workouts.length&&coach){
   const sluit=knop('vraag-actie-nee','Sluiten');sluit.onclick=()=>{actie.stand='gesloten';bewaar();};
   kaart.replaceChildren(kop('Training'),el('p','vraag-actie-regel',`${coach.naam} heeft nog geen actief schema. Zet er eerst een klaar bij Programma’s.`),sluit);return;
  }
  if(!workouts.length){
   const link=el('a','vraag-actie-link',t('Naar Training'));link.href='/app/programma.html';
   kaart.replaceChildren(kop(t('Training')),el('p','vraag-actie-regel',t('Je hebt nog geen actief schema. Je coach zet er een voor je klaar.')),link);return;
  }
  const meerDanEen=new Set(workouts.map(w=>w.programId)).size>1;
  const lijst=el('div','vraag-actie-keuzes');
  for(const w of workouts){
   const keuze=knop('vraag-actie-keuze');keuze.dataset.workout=w.workoutId;
   keuze.append(el('strong','',w.naam),el('small','',`${meerDanEen&&w.schema?`${w.schema} · `:''}${meervoud(w.oefeningen,'{n} oefening','{n} oefeningen')}`));
   keuze.onclick=()=>{Object.assign(actie,{stand:'bezig',programId:w.programId,workoutId:w.workoutId,datum:today(),idx:0});zet();bewaar();tekenOefening(gegevens);};
   lijst.append(keuze);
  }
  const nee=knop('vraag-actie-nee',t('Niet nu'));nee.onclick=()=>{actie.stand='gesloten';bewaar();kaart.replaceWith(trainingKaart(actie,opties));};
  kaart.replaceChildren(kop(coach?`Welke training doet ${coach.naam}?`:t('Welke training doe je?')),lijst,nee);
 }

 // Stap 2: één oefening per keer. De kaart houdt één stand van de training bij, bij welke oefening de klant ook is. Vult hij
 // dezelfde training intussen op de trainingspagina of op een andere kaart in, dan neemt ze dat over (training-volgen.js).
 let toestel=null,staat,workout,bezig=false,toonBezig,allesMee;
 // De coach houdt zijn invoer apart van wat de klant zelf op dit toestel zou invullen.
 const sleutelVan=dag=>trainingSleutel(coach?`coach-${gebruiker}`:gebruiker,actie.programId,actie.workoutId,dag);
 // De app bleef openstaan en het werd een andere dag. Zoals op de trainingspagina: staan er sets die nog niet bewaard zijn, of bewaart de
 // kaart net, dan blijft dit de training van haar eigen dag. Anders is het vanaf nu die van vandaag, met wat de klant al klaarzette.
 function nieuweDag(gegevens,nu){
  if(!kaart.isConnected||actie.stand!=='bezig'||actie.datum===nu)return;
  toestel?.kijk();
  if(!bezig&&!nietBewaard(staat)&&!(staat?.completedId&&!allesMee())){
   try{neemVoorbereidingMee(opslag(),sleutelVan(actie.datum),sleutelVan(nu));}catch{/* geen opslag of vol: dan begint ze leeg */}
   Object.assign(actie,{datum:nu,idx:0});toestel=null;bewaar();
  }
  tekenOefening(gegevens);
 }
 function tekenOefening(gegevens){
  const gekozen=beschikbareWorkouts(gegevens.programmas).find(w=>w.programId===actie.programId&&w.workoutId===actie.workoutId);
  if(!gekozen){kaart.replaceChildren(kop(t('Training')),el('p','vraag-actie-regel',coach?`Deze training staat niet meer in het schema van ${coach.naam}.`:t('Deze training staat niet meer in je schema.')));return;}
  const {datum}=actie,lees=()=>{staat=toestel.lees();staat.sessionId||=crypto.randomUUID();};
  if(!toestel){toestel=volgTraining(sleutelVan(datum),()=>{lees();tekenOefening(gegevens);kijkVraagNa();},{leeft:()=>kaart.isConnected&&actie.stand==='bezig'&&actie.datum===datum});lees();}
  const schrijf=()=>toestel.schrijf(staat);
  const zoeker=gegevens.zoeker,opzoek=(id,slot)=>zoeker.vind(slot);
  workout=volgSchema(gekozen.workout,staat,opzoek);
  const pagina=trainingAdres(actie.programId,actie.workoutId,datum===today()?null:datum);
  const logRij=(enkelAf=false)=>trainingRij({gebruiker,datum:actie.datum,programId:actie.programId,workout,staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet,enkelAf});
  // De bewaarde training, als deze kaart ze kent uit het logboek.
  const inLogboek=()=>gegevens.historie.find(r=>String(r.id)===String(staat.completedId));
  // Al afgerond, met alles erin: dan is er hier niets meer te doen. Staat er op het toestel nog iets dat niet in die training zit,
  // zoals een set die de klant invulde terwijl deze kaart of de trainingspagina bewaarde, dan blijft de kaart staan en gaat het bij
  // het afronden mee, zoals op de trainingspagina (heeftWijzigingen). Weet het toestel niet wat er bewaard is, dan zegt het logboek
  // het; kent de kaart ze ook daar niet, dan zegt ze nooit dat alles erin zit.
  allesMee=()=>{
   const bewaard=typeof staat.opgeslagen==='string'?staat.opgeslagen:inLogboek()&&setsVingerafdruk(inLogboek().data?.sets);
   try{return Boolean(bewaard)&&zelfdeVingerafdruk(setsVingerafdruk(logRij().data.sets),bewaard);}catch{return false;}   // een set die niet af is of niet klopt
  };
  if(staat.completedId&&allesMee()){
   const vandaag=datum===today();
   if(coach){const sluit=knop('vraag-actie-nee','Sluiten');sluit.onclick=()=>{actie.stand='gesloten';bewaar();};kaart.replaceChildren(kop(gekozen.naam),el('p','vraag-actie-regel',vandaag?`Je rondde deze training vandaag al af voor ${coach.naam}.`:`Training gelogd voor ${coach.naam}`),sluit);return;}
   const link=el('a','vraag-actie-link',t('Open de training'));link.href=pagina;
   kaart.replaceChildren(kop(gekozen.naam),el('p','vraag-actie-regel',vandaag?t('Deze training is vandaag al afgerond.'):t('Training gelogd')),link);return;
  }
  const aantal=workout.exercises.length,idx=Math.min(Math.max(0,Number(actie.idx)||0),aantal-1);actie.idx=idx;
  const slot=slotVoor(workout,staat,idx),oefening=slotOefening(workout,staat,idx,opzoek),sets=setsVoor(workout,staat,idx,oefening),cardio=isCardioOefening(oefening,sets,slot.reps_target);
  const vorige=previousPerformance(gegevens.historie,vorigeVan(oefening),{excludeId:staat.completedId}),laatste=idx===aantal-1;
  const doel=doelZin(slot,{cardio});
  const volume=el('p','vraag-actie-volume');volume.setAttribute('role','status');
  // Wat er na elke wijziging mee verandert: het volume, en "Zelfde als vorige keer", dat uit staat als er niets over te nemen valt.
  let neem=null;
  const tekenStand=()=>{
   const v=volumeTotNu(workout,staat,opzoek);volume.textContent=v>0?t('Volume tot nu: {volume}',{volume:volumeTekst(v)}):'';
   if(neem)neem.disabled=!zelfdeInvullen(sets.map(set=>({...set})),vorige.sets);
  };
  const rijen=el('div','vraag-sets');
  const veld=(set,naam,label,decimaal=true)=>{
   const vak=el('input','vraag-set-veld');vak.type='text';vak.inputMode=decimaal?'decimal':'numeric';vak.autocomplete='off';vak.value=naarVak(set[naam]);vak.setAttribute('aria-label',label);vak.dataset.veld=naam;
   return vak;
  };
  // Een leeg vak toont in het grijs het cijfer van vorige keer, anders dat van het schema (Max, 23/12/2026: zonder "bv."
  // ervoor). Staat het ene getal er en het andere niet, dan krijgt dat vak een gele rand zodra de klant uit die set is, zoals
  // op de trainingspagina, met "vul in" als er geen cijfer is. De app vult zelf nooit iets in.
  const tekenRij=(set,i)=>{
   const rij=el('div','vraag-set'),voorbeeld=voorbeeldVoor(i,{slot,vorige:vorige?.sets,cardio});
   rij.append(el('span','vraag-set-nr',cardio?t('Reeks {n}',{n:i+1}):t('Set {n}',{n:i+1})));
   if(cardio)rij.append(veld(set,'min',t('Minuten')),el('span','vraag-set-eenheid','min'),veld(set,'km',t('Kilometers')),el('span','vraag-set-eenheid','km'));
   else rij.append(veld(set,'kg',t('Gewicht')),el('span','vraag-set-eenheid','kg'),el('span','vraag-set-maal','×'),veld(set,'reps',t('Herhalingen'),false));
   const vakken=[...rij.querySelectorAll('input')];
   const toon=()=>{const mist=ontbreekt(set,cardio);for(const vak of vakken){const naam=vak.dataset.veld;vak.classList.toggle('ontbreekt',naam===mist);vak.classList.toggle('vul-in',naam===mist&&!voorbeeld[naam]);vak.placeholder=naarVak(voorbeeld[naam])||(naam===mist?t('vul in'):'');}};
   for(const vak of vakken)vak.oninput=()=>{set[vak.dataset.veld]=uitVak(vak.value);set.done=setIngevuld(set,cardio);raakAan(staat);schrijf();toon();tekenStand();};
   toon();
   return rij;
  };
  const tekenRijen=()=>{rijen.replaceChildren(...sets.map(tekenRij));tekenStand();};
  const hulp=el('div','vraag-actie-hulp');
  if(vorige&&!cardio){
   neem=knop('vraag-actie-stil',t('Zelfde als vorige keer'));
   neem.onclick=()=>{if(!zelfdeInvullen(sets,vorige.sets))return;for(const set of sets)set.done=setIngevuld(set);raakAan(staat);schrijf();tekenRijen();};
   hulp.append(neem);
  }
  tekenRijen();
  const extra=knop('vraag-actie-stil',cardio?t('Reeks erbij'):t('Set erbij'));
  extra.onclick=()=>{if(sets.length>=12)return;sets.push({reps:'',kg:'',rpe:'',done:false});schrijf();tekenRijen();};
  hulp.append(extra);
  const melding=el('p','vraag-actie-fout');melding.setAttribute('role','alert');
  const knoppen=el('div','vraag-voorstel-knoppen');
  const naar=nieuw=>{actie.idx=nieuw;bewaar();tekenOefening(gegevens);};
  if(idx>0){const terug=knop('vraag-voorstel-nee',t('Vorige'));terug.onclick=()=>naar(idx-1);knoppen.append(terug);}
  const verder=knop('vraag-voorstel-ja',laatste?t('Training afronden'):t('Volgende oefening'));verder.dataset.verder=laatste?'afronden':'volgende';
  verder.onclick=laatste?()=>rondAf():()=>naar(idx+1);
  knoppen.append(verder);
  const onder=el('div','vraag-actie-onder');
  let afronden=verder;
  if(!laatste){afronden=knop('vraag-actie-stil',t('Nu al afronden'));afronden.dataset.verder='afronden';afronden.onclick=()=>rondAf();onder.append(afronden);}
  // Tijdens het bewaren staat de knop om af te ronden stil. Begint of mislukt het, dan wijzigt enkel de knop: de kaart opnieuw tekenen
  // zou het vak wegnemen waarin de klant intussen typt.
  const opKnop=afronden.textContent;
  toonBezig=()=>{afronden.disabled=bezig;afronden.textContent=bezig?t('Bezig…'):opKnop;};toonBezig();
  if(coach){const stopCoach=knop('vraag-actie-stil','Training sluiten');stopCoach.dataset.sluit='training';stopCoach.onclick=()=>{actie.stand='gesloten';bewaar();};onder.append(stopCoach);}
  else{const link=el('a','vraag-actie-link',t('Wisselen of de uitvoering bekijken'));link.href=pagina;onder.append(link);}
  kaart.replaceChildren(
   kop(t('{workout} · oefening {n} van {totaal}',{workout:gekozen.naam,n:idx+1,totaal:aantal})),
   ...(datum===today()?[]:[el('p','vraag-actie-regel',t('Begonnen op {dag}',{dag:datumTekst(datum,today())}))]),
   el('strong','vraag-oefening-naam',oefening.name_nl||slot.exercise_name||''),
   ...(doel?[el('p','vraag-actie-regel',t('Doel: {doel}',{doel}))]:[]),
   ...(slot.notes?[el('p','vraag-actie-notitie',String(slot.notes))]:[]),
   el('p','vraag-actie-regel vraag-actie-vorige',vorige?t('Vorige keer: {sets}',{sets:vorige.sets.map(setInWoorden).join(' / ')}):t('Nog geen registratie')),
   rijen,hulp,volume,melding,knoppen,onder);

  // De volgende kaart in dit bezoek kent deze training als "vorige keer". Geeft terug wat er zonder haar gelogd is.
  const onthoud=bewaard=>{const eerder=gegevens.historie.filter(r=>String(r.id)!==String(bewaard.id));gegevens.historie=[...eerder,bewaard];return eerder;};
  // De training zit volledig in het logboek.
  async function toonGelogd(bewaard){
   const eerder=onthoud(bewaard);
   Object.assign(actie,{stand:'klaar',resultaat:{naam:String(bewaard.data.workout_name||gekozen.naam),sets:bewaard.data.sets.length,volume:volumeVan(bewaard.data.sets)}});
   bewaar();gebaar('toegepast');
   kaart.replaceWith(trainingKaart(actie,opties));
   await toonKlaar(bewaard,{historie:eerder,perId:gegevens.perId,zoeker,coach}).catch(()=>false);
  }
  // Ze is nog niet klaar. De kaart blijft zoals ze is, met het vak waarin de klant typt. Enkel als ze intussen zei dat de training al
  // afgerond is, staan er geen sets en geen knop meer: dan komen die terug.
  const nogNietKlaar=()=>{bezig=false;if(kaart.querySelector('.vraag-set'))toonBezig();else tekenOefening(gegevens);};

  // Afronden kan even duren, en intussen kan deze kaart zichzelf opnieuw tekenen: haar knoppen en haar melding zijn dan nieuw.
  async function rondAf(){
   if(bezig)return;
   toestel.kijk();
   if(staat.completedId&&allesMee()){await toonGelogd({...inLogboek(),...logRij(),id:staat.completedId});return;}   // alles is al bewaard
   const meld=tekst=>{const vak=kaart.querySelector('.vraag-actie-fout');if(vak)vak.textContent=tekst;};
   meld('');
   // Een begonnen set waar het gewicht of de herhalingen nog ontbreken, gaat pas mee als de klant ze invult of weglaat.
   const oefeningen=()=>oefeningenInTraining(workout,staat,opzoek);
   if(onvolledigeSets(oefeningen()).length){
    const volledig=await vraagOntbrekend({oefeningen,sessie:()=>staat.sessionId,bewaar:()=>{raakAan(staat);schrijf();},isLichaamsgewicht:id=>zoeker.isLichaamsgewicht(id),bewaard:()=>Boolean(staat.completedId)});
    tekenOefening(gegevens);
    // De knop waarop de klant tikte, is opnieuw getekend. Wie met het toetsenbord werkt, staat er zo weer op, behalve als de kaart
    // intussen zegt dat de training al afgerond is.
    if(!volledig){kaart.querySelector('[data-verder="afronden"]')?.focus({preventScroll:true});return;}
   }
   let rij;
   try{rij=logRij();if(coach)rij.data.logged_by='coach';}
   catch(error){meld(error.message);return;}
   if(!rij.data.sets.length){meld(t('Vul eerst minstens één set in.'));return;}
   const {sessionId}=staat;
   // Een bijwerking van training `id`. Tot het antwoord er is, weet het toestel niet of ze aankwam.
   const werkBij=id=>{Object.assign(staat,{completedId:id,opgeslagen:ONBEKEND});schrijf();return saveRecord('workout_logs',{...rij,id});};
   bezig=true;toonBezig();
   try{
    const code=`workout-${actie.datum}-${actie.programId}-${actie.workoutId}-${staat.sessionId}`;
    let bewaard;
    if(staat.completedId)bewaard=await werkBij(staat.completedId);
    // De coach bewaart rechtstreeks, zoals zijn eigen invulformulier: dezelfde aanvraagcode bij een herhaalde
    // poging geeft geen tweede training.
    else if(coach)bewaard=await saveRecord('workout_logs',{...rij,request_id:staat.sessionId});
    else try{bewaard=await outbox.submit('workout_logs',rij,code);}
    catch(error){
     if(error?.code!=='PENDING_WRITE')throw error;
     // Een eerdere poging van deze training wacht nog: eerst die afleveren, dan bijwerken (zoals de trainingspagina). Wat die poging
     // was, zegt de wachtrij: kwam ze al eens aan, dan geeft de server terug wat er intussen van gemaakt is.
     const plek=outbox.key(gebruiker,code),poging=outbox.pending(gebruiker).find(({key})=>key===plek),eerste=await outbox.retry(gebruiker,plek);
     // Dat kan even duren. Bijwerken gebeurt met de sets die nu op het toestel staan en af zijn. Zijn er geen, dan met wat er daarnet
     // stond, behalve als de klant intussen op een ander scherm iets anders bewaarde dan die eerste poging: dat is nieuwer, en dan
     // gaat er niets. Ook na het begin van een nieuwe sessie gaat er niets.
     toestel.kijk();
     const nieuwer=staat.opgeslagen&&!zelfdeVingerafdruk(staat.opgeslagen,setsVingerafdruk(poging?.row.data.sets));
     const nu=staat.sessionId===sessionId?logRij(true):null;
     if(nu?.data.sets.length)rij=nu;
     else if(staat.sessionId!==sessionId||nieuwer){nogNietKlaar();return;}
     bewaard=await werkBij(eerste.id);
    }
    // Kwam er intussen een set bij, hier of elders, dan blijft die staan als nog niet bewaard, zoals op de trainingspagina.
    toestel.kijk();
    const dezelfde=staat.sessionId===sessionId;
    if(dezelfde){Object.assign(staat,{completedId:bewaard.id,opgeslagen:setsVingerafdruk(bewaard.data.sets)});schrijf();}
    // Dan is de training nog niet klaar, en nog eens afronden neemt de rest mee.
    if(dezelfde&&!allesMee()){onthoud(bewaard);nogNietKlaar();return;}
    await toonGelogd(bewaard);
   }catch(error){
    bezig=false;toonBezig();meld(t('Opslaan mislukt: {fout}',{fout:error.message}));
   }
  }
 }
 return kaart;
}
