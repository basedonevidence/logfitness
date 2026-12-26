// Wat er op een deelkaart staat: cijfers uit de eigen workoutlogs van de klant, klaar om te tekenen.
// Zuivere functies; het tekenen zelf staat in deelkaart.js.
import {sessiesPerOefening,nieuweRecords,recordTekst,SOORT_LABEL} from './records-model.js';
import {spierSets,niveau,dagTerug} from './spieren-model.js';
import {setVolume} from '../../services/training-rekenen.js';
// Taalkeuze (fase 2, 18/11/2026): KAARTEN blijft Nederlands (ook de bestandsnaam van een kaart); de tekst die op de
// kaart komt, volgt de taal van de klant.
import {t,getal as inTaal,datum as inDatum} from '../../ui/taal.js';

export const KAARTEN=Object.freeze({maand:'Mijn maand',records:'Records',spieren:'Spieren'});
export const PERIODE_DAGEN=30;
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const getal=v=>{if(v==null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
const dagTekst=iso=>inDatum(new Date(`${iso}T12:00:00Z`),{day:'numeric',month:'long',timeZone:'Europe/Brussels'});
// "13 oktober tot 11 november 2026": de periode zoals ze op de kaart staat.
export const periodeTekst=(van,tot)=>t('{van} tot {tot} {jaar}',{van:dagTekst(van),tot:dagTekst(tot),jaar:tot.slice(0,4)});

// De maand in cijfers: trainingen, sets, getild gewicht en de drie meest getrainde oefeningen.
export function maandCijfers(rijen,vandaag,{dagen=PERIODE_DAGEN}={}){
 const van=dagTerug(vandaag,dagen-1),perOefening=new Map();
 let trainingen=0,sets=0,volume=0;
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum)||datum<van||datum>vandaag)continue;
  let geteld=0,getild=0;
  for(const set of Array.isArray(rij?.data?.sets)?rij.data.sets:[]){
   const reps=getal(set?.reps??set?.reps_done),kg=getal(set?.weight_kg??set?.kg)??0;
   // Een cardio-set (minuten in plaats van herhalingen) telt als set, zonder getild gewicht.
   const cardio=(getal(set?.duration_min)??0)>0;
   if(!cardio&&(reps===null||reps<=0||kg<0))continue;
   geteld++;if(!cardio)getild+=setVolume(set);
   const naam=String(set?.exercise_name||set?.exercise_id||'').trim();
   if(naam)perOefening.set(naam,(perOefening.get(naam)||0)+1);
  }
  // Per training afgerond, zoals op de pagina Training: anders staat er op de kaart net een ander getal.
  if(geteld){trainingen++;sets+=geteld;volume+=Math.round(getild);}
 }
 const top=[...perOefening].map(([naam,aantal])=>({naam,sets:aantal})).sort((a,b)=>b.sets-a.sets||a.naam.localeCompare(b.naam)).slice(0,3);
 return {van,tot:vandaag,trainingen,sets,volume,top};
}

// Alles wat één kaart nodig heeft. Geeft null als er voor die kaart niets te tonen is.
export function kaartGegevens(soort,{rijen,catalogus=null,vandaag}){
 const maand=maandCijfers(rijen,vandaag);
 if(!maand.trainingen)return null;
 const records=nieuweRecords(sessiesPerOefening(rijen),vandaag,{dagen:PERIODE_DAGEN});
 const basis={soort,titel:KAARTEN[soort],periode:periodeTekst(maand.van,maand.tot)};
 if(soort==='maand')return {...basis,titel:t('Mijn maand'),cijfers:[[String(maand.trainingen),maand.trainingen===1?t('training'):t('trainingen')],[String(maand.sets),maand.sets===1?'set':'sets'],[inTaal(maand.volume),t('kg getild')]],top:maand.top,records:records.length};
 if(soort==='records'){
  if(!records.length)return null;
  return {...basis,titel:t('Nieuwe records'),records:records.slice(0,4).map(r=>({naam:r.naam,waarde:recordTekst(r.soort,r),label:t(SOORT_LABEL[r.soort]),datum:dagTekst(r.datum)}))};
 }
 if(soort==='spieren'){
  if(!catalogus)return null;
  const stand=spierSets(rijen,catalogus,{vanaf:maand.van,tot:vandaag}),getraind=stand.spieren.filter(s=>s.sets>0);
  if(!getraind.length)return null;
  return {...basis,titel:t('Mijn spieren'),niveaus:Object.fromEntries(stand.spieren.map(s=>[s.spier,niveau(s.sets,PERIODE_DAGEN)])),top:getraind.slice(0,4).map(s=>({naam:t(s.label),sets:s.sets}))};
 }
 return null;
}

// De bestandsnaam van een kaart: "mdk-mijn-maand-2026-11-11.png".
export const bestandsnaam=(soort,vandaag)=>`mdk-${String(KAARTEN[soort]||soort).toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${vandaag}.png`;
