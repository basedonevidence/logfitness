// Wat het beginscherm over vandaag zegt (13/11/2026, punt uit de analyse: het scherm haalde de stand van de dag
// wel op, maar toonde hem niet). Zuivere functies, zodat ze te testen zijn.
import {t,getal as getalInTaal} from '../../ui/taal.js';
import {somVanRijen,doelenVan} from '../../services/voeding-rekenen.js';
import {dagIngevuld} from '../../services/dagboek-kaart.js';

export const actiefProgramma=programs=>(programs||[]).find(p=>['actief','active'].includes(String(p?.data?.status).toLowerCase()))?.data||null;

// De volgende workout van een schema: die na de laatst gelogde workout van dat schema, in de volgorde van het
// schema; zonder log de eerste. `logs` komt met de recentste eerst. Vroeger koos het beginscherm een workout op het
// aantal dagen sinds de start van het schema, wat geen rekening hield met rustdagen of een overgeslagen training.
export function volgendeWorkout(programma,logs){
 const workouts=(programma?.workouts||[]).filter(w=>w?.workout_id);
 if(!workouts.length)return null;
 const laatste=(logs||[]).find(r=>r?.data?.program_id===programma.program_id&&workouts.some(w=>w.workout_id===r.data.workout_id));
 if(!laatste)return workouts[0];
 return workouts[(workouts.findIndex(w=>w.workout_id===laatste.data.workout_id)+1)%workouts.length];
}

// Wat er vandaag al gegeten is, in kcal, uit de voedingsregistraties van de dag.
export const kcalVan=rijen=>Math.round(somVanRijen(rijen).kcal);
// Het getal in de schrijfwijze van de gekozen taal (nl-BE: 1.850, en-GB: 1,850).
const getal=n=>getalInTaal(Math.round(n));

// De stand van de dag: wat er al gedaan is en waar de kaarten naartoe gaan. `open` is de training die op dit toestel
// begonnen is en nog niet bewaard (open-training-model.js), of null.
export function standVanDeDag(overzicht,vandaag,{open=null}={}){
 const o=overzicht||{},opDag=rijen=>(rijen||[]).filter(r=>r?.log_date===vandaag);
 const programma=actiefProgramma(o.programs),volgende=volgendeWorkout(programma,o.workouts);
 const voeding=opDag(o.nutrition),doel=doelenVan(o.targets?.data).kcal;
 const schema=programma?`/app/programma.html?id=${encodeURIComponent(programma.program_id)}`:'/app/programma.html';
 return {
  // Een dag met enkel cijfers van een toestel (stappen, slaap) is nog niet ingevuld: dezelfde regel als op het Dagboek.
  ingecheckt:opDag(o.daily).some(rij=>dagIngevuld(rij.data)),
  getraind:opDag(o.workouts).length>0,
  gegeten:voeding.length>0,kcal:kcalVan(voeding),doelKcal:doel,
  programma,volgende,schema,open,
  workout:volgende?`/app/workout.html?program=${encodeURIComponent(programma.program_id)}&workout=${encodeURIComponent(volgende.workout_id)}`:null,
 };
}

// Waar de tegel Training naartoe gaat: de lijst van de programma's (de tab Training).
export const PROGRAMMAS='/app/programma.html';

// De drie tegels die de stand tonen, met een onderregel in gewone letters (22/12/2026, nr. 4 van de werklijst).
// klaar = vandaag gedaan: dan staat er een vinkje in de hoek. De vaste teksten staan in de gekozen taal; de naam van een
// training is van de coach en blijft zoals hij geschreven is.
export function dagKaarten(stand){
 return {
  dagboek:{detail:stand.ingecheckt?t('Ingevuld'):t('Hoe voel je je vandaag?'),href:'/app/daglog.html',klaar:stand.ingecheckt},
  // Staat er een begonnen training op dit toestel, dan toont de tegel haar naam en hoe ver ze staat, en opent hij die
  // training. Anders gaat hij naar de programma's (vraag van Maxime, 19/11/2026: niet rechtstreeks naar een workout);
  // de onderregel zegt dan welke training de volgende is.
  workouts:stand.open
   ?{detail:stand.open.naam,bezig:t('Bezig, {n} van {totaal} sets',{n:stand.open.gedaan,totaal:stand.open.totaal}),href:stand.open.href,klaar:false}
   :{detail:stand.getraind?t('Vandaag getraind'):stand.volgende?.workout_name||t('Jouw programma’s'),href:PROGRAMMAS,klaar:stand.getraind},
  voeding:{detail:stand.gegeten?(stand.doelKcal?t('{kcal} van {doel} kcal',{kcal:getal(stand.kcal),doel:getal(stand.doelKcal)}):t('{kcal} kcal vandaag',{kcal:getal(stand.kcal)})):t('Wat heb je gegeten?'),href:'/app/voeding.html',klaar:false},
 };
}
