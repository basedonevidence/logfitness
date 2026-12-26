// De pagina Training (22/12/2026, nr. 18 van de werklijst): welke training aan de beurt is, wanneer je de andere het
// laatst deed, en hoe een dag in een zin staat. Zonder DOM en zonder netwerk.
import {volgendeWorkout} from './today-model.js';
import {t,meervoud,datum as datumInTaal} from '../../ui/taal.js';

const geldig=dag=>/^\d{4}-\d{2}-\d{2}$/.test(String(dag??''));
const dagErvoor=dag=>{const d=new Date(`${dag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);};
// "vandaag", "gisteren", "17 december", of met het jaar erbij als het een ander jaar was.
export function dagTekst(dag,vandaag){
 if(!geldig(dag))return String(dag??'');
 if(dag===vandaag)return t('vandaag');
 if(geldig(vandaag)&&dag===dagErvoor(vandaag))return t('gisteren');
 return datumInTaal(`${dag}T12:00:00`,{day:'numeric',month:'long',...(String(vandaag??dag).slice(0,4)===dag.slice(0,4)?{}:{year:'numeric'})});
}

// De volgende training van een schema (dezelfde regel als het beginscherm: die na de laatst gelogde) en de andere, in
// de volgorde van het schema, elk met de dag waarop de klant ze het laatst deed. `logs` staan met de recentste eerst.
export function trainingKeuze(programma,logs){
 const workouts=(programma?.workouts||[]).filter(w=>w?.workout_id),volgende=volgendeWorkout(programma,logs);
 const laatst=workout=>(logs||[]).find(r=>r?.data?.program_id===programma.program_id&&r.data.workout_id===workout.workout_id)?.log_date||null;
 return {volgende,laatst:volgende?laatst(volgende):null,andere:workouts.filter(w=>w!==volgende).map(workout=>({workout,laatst:laatst(workout)}))};
}

// "Heup en trekken, laatst op 19 december": de regel onder een training. Nog nooit gedaan: enkel waar ze over gaat.
export function laatstZin(workout,laatst,vandaag){
 const focus=String(workout?.workout_focus||'').trim();
 const wanneer=!laatst?'':laatst===vandaag?t('laatst vandaag'):geldig(vandaag)&&laatst===dagErvoor(vandaag)?t('laatst gisteren'):t('laatst op {dag}',{dag:dagTekst(laatst,vandaag)});
 const regel=[focus,wanneer].filter(Boolean).join(', ');
 return regel.charAt(0).toUpperCase()+regel.slice(1);
}
const minutenVan=workout=>Math.max(0,Math.round(Number(workout?.duration_min)||0));
// "Squat en drukken, ongeveer 60 minuten", onder de naam van de training.
export function trainingZin(workout){
 const focus=String(workout?.workout_focus||'').trim(),n=minutenVan(workout);
 return !n?focus:focus?t('{focus}, ongeveer {n} minuten',{focus,n}):t('Ongeveer {n} minuten',{n});
}
// "6 oefeningen, ongeveer 60 minuten", op de kaart van de volgende training.
export function trainingOmvang(workout){
 const n=workout?.exercises?.length||0,minuten=minutenVan(workout),oefeningen=meervoud(n,'1 oefening','{n} oefeningen');
 return minuten?t('{oefeningen}, ongeveer {n} minuten',{oefeningen,n:minuten}):oefeningen;
}
