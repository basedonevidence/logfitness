// Het schema in de bouwer, zonder scherm (nr. 33, 22/12/2026). Gedeeld door de schemabouwer van de coach (programs.js)
// en die van Kompas (../client/kompas.js), op de computer en op gsm:
//  1. behoud: wat je niet wijzigt, gaat letterlijk mee zoals het geladen is, ook wat nergens in beeld staat (rusttijd);
//  2. de zin onder een oefening: "3 sets van 6 tot 8, 85 kg";
//  3. wat je in een vakje typt, en wat er nog ontbreekt voor je kan bewaren.
// Geen DOM en geen taal.js: de coachkant is Nederlands. Kompas geeft zijn eigen t, meervoud en komma mee.
import {validateProgramDraft} from './program-domain.js';

const vulIn=(tekst,waarden)=>waarden?String(tekst).replace(/\{([A-Za-z0-9_]+)\}/g,(heel,naam)=>Object.hasOwn(waarden,naam)?String(waarden[naam]):heel):tekst;
export const NEDERLANDS=Object.freeze({t:vulIn,meervoud:(n,een,meer,waarden)=>vulIn(n===1?een:meer,{n,...waarden}),komma:','});

const leeg=waarde=>waarde===undefined||waarde===null||waarde==='';

// --- 1. Behoud -----------------------------------------------------------------------------------------------------
// Van elk stuk van het schema in bewerking (schema, training, oefening) onthouden we waar het vandaan komt. Een
// verplaatste oefening blijft hetzelfde stuk; een verwisselde oefening neemt haar oorsprong mee (zie verwissel).
const oorsprong=new WeakMap();
function onthoudOefening(oefening,geladen){if(oefening&&geladen)oorsprong.set(oefening,geladen);}
function onthoudTraining(training,geladen){
 if(!training||!geladen)return;
 oorsprong.set(training,geladen);
 (training.exercises||[]).forEach((oefening,i)=>onthoudOefening(oefening,geladen.exercises[i]));
}
// Een geladen schema openen om het te wijzigen: een kopie, die nog weet wat er geladen werd.
export function openSchema(geladen){
 const klad=structuredClone(geladen);
 oorsprong.set(klad,geladen);
 (klad.workouts||[]).forEach((training,i)=>onthoudTraining(training,geladen.workouts[i]));
 return klad;
}
// Een gekopieerde training: ook daarvan blijft alles staan zoals het in de kopie zit.
export function openTraining(training){onthoudTraining(training,structuredClone(training));return training;}
// De nieuwe oefening op de plaats van een andere: alleen wat bij de oefening zelf hoort, verandert.
export function verwissel(nieuw,vorige){if(oorsprong.has(vorige))oorsprong.set(nieuw,oorsprong.get(vorige));return nieuw;}

// Staat er nog hetzelfde? Een vakje geeft altijd tekst terug: "85" en 85 zijn dan hetzelfde, leeg en null ook.
function gelijk(nu,toen){
 if(leeg(nu)||leeg(toen))return leeg(nu)&&leeg(toen);
 if(typeof nu==='object'||typeof toen==='object')return JSON.stringify(nu)===JSON.stringify(toen);
 const a=String(nu).trim(),b=String(toen).trim();
 if(a===b)return true;
 const na=Number(a.replace(',','.')),nb=Number(b.replace(',','.'));
 return (typeof nu==='number'||typeof toen==='number')&&Number.isFinite(na)&&na===nb;
}
// Hier neemt de datalaag alleen een getal of niets aan (validateProgramShape in services/core.js): stond er vroeger
// tekst, dan gaat het getal mee dat de controle ervan maakte.
const ALLEEN_GETAL=new Set(['sets','rest_seconds','rpe_target','duration_min','weeks_total','workouts_per_week']);
function zoalsGeladen(gecontroleerd,klad){
 const geladen=oorsprong.get(klad);
 if(!geladen)return gecontroleerd;
 const uit={};
 for(const sleutel of Object.keys(geladen)){
  if(!(sleutel in klad))continue;
  const toen=geladen[sleutel],mag=!(ALLEEN_GETAL.has(sleutel)&&typeof toen==='string'&&toen!=='');
  uit[sleutel]=mag&&gelijk(klad[sleutel],toen)?structuredClone(toen):gecontroleerd[sleutel];
 }
 // Een veld dat er niet stond en leeg is, komt er ook niet bij.
 for(const sleutel of Object.keys(gecontroleerd))if(!(sleutel in geladen)&&!leeg(gecontroleerd[sleutel]))uit[sleutel]=gecontroleerd[sleutel];
 return uit;
}
// Het schema om te bewaren: gecontroleerd zoals altijd, en al wat je niet wijzigde letterlijk zoals het geladen was.
export function schemaKlaar(klad){
 const gecontroleerd=validateProgramDraft(klad);
 const uit=zoalsGeladen(gecontroleerd,klad);
 uit.workouts=gecontroleerd.workouts.map((training,wi)=>{
  const deel=zoalsGeladen(training,klad.workouts[wi]);
  deel.exercises=training.exercises.map((oefening,xi)=>zoalsGeladen(oefening,klad.workouts[wi].exercises[xi]));
  return deel;
 });
 return uit;
}

// --- 2. De zin onder een oefening ------------------------------------------------------------------------------------
const REEKS=/^(\d+)\s*(?:[-–—]|tot|à|to)\s*(\d+)$/i;
const TIJD=/^(\d+)(?:\s*(?:[-–—]|tot|à|to)\s*(\d+))?\s*(?:s|sec|sec\.|seconden|seconds|")$/i;
const tot=(van,tem,t)=>tem===undefined?van:t('{van} tot {tot}',{van,tot:tem});
export const toonGetal=(waarde,komma=',')=>leeg(waarde)?'':String(waarde).replace(/[.,]/,komma);
// "8–12" wordt "8 tot 12"; al de rest blijft zoals het er staat.
export function toonHerhalingen(waarde,{t}=NEDERLANDS){
 const tekst=String(waarde??'').trim(),m=tekst.match(REEKS);
 return m?tot(m[1],m[2],t):tekst;
}
// "3 sets van 6 tot 8, 85 kg", "3 sets van 30 seconden", "1 set, 20 min". Leeg zolang sets of herhalingen ontbreken.
export function voorschrift(oefening,{t,meervoud,komma}=NEDERLANDS){
 const sets=Number(oefening?.sets),tekst=String(oefening?.reps_target??'').trim();
 if(leeg(oefening?.sets)||!Number.isInteger(sets)||sets<1||!tekst)return '';
 const aantal=meervoud(sets,'{n} set','{n} sets'),reeks=tekst.match(REEKS),tijd=tekst.match(TIJD);
 const doel=/^\d+$/.test(tekst)?tekst:reeks?tot(reeks[1],reeks[2],t):tijd?t('{n} seconden',{n:tot(tijd[1],tijd[2],t)}):'';
 const zin=doel?t('{sets} van {herhalingen}',{sets:aantal,herhalingen:doel}):`${aantal}, ${tekst}`;
 return leeg(oefening.weight_target_kg)?zin:`${zin}, ${toonGetal(oefening.weight_target_kg,komma)} kg`;
}

// --- 3. Wat je typt, en wat er ontbreekt -----------------------------------------------------------------------------
// Een komma of een punt, "85 kg" mag ook. Leeg wordt null; wat geen getal is, blijft staan zoals je het typte.
export function leesGetal(waarde){
 const tekst=String(waarde??'').trim(),m=tekst.match(/^(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i);
 return tekst?m?Number(m[1].replace(',','.')):tekst:null;
}
// "8 tot 12" en "8-12" worden bewaard zoals de rest van de app een reeks schrijft.
export function leesHerhalingen(waarde){
 const tekst=String(waarde??'').trim(),m=tekst.match(REEKS);
 return m?`${m[1]}–${m[2]}`:tekst;
}
// "7 tot 9" wordt "7–9", zoals het bereik van een training bewaard wordt (validateProgramDraft).
const BEREIK=/^(\d+(?:[.,]\d+)?)\s*(?:[-–—]|tot|à|to)\s*(\d+(?:[.,]\d+)?)$/i;
const leesBereik=waarde=>{const tekst=String(waarde??'').trim(),m=tekst.match(BEREIK);return m?`${m[1]}–${m[2]}`:tekst;};
const toonBereik=(waarde,taal)=>{const tekst=String(waarde??'').trim(),m=tekst.match(BEREIK);return m?tot(toonGetal(m[1],taal.komma),toonGetal(m[2],taal.komma),taal.t):toonGetal(tekst,taal.komma);};
// Wat er in een vakje staat, en wat een getypt vakje in het schema wordt.
const GETALVAK=new Set(['sets','weight_target_kg','rpe_target','duration_min']);
export function toonVak(veld,waarde,taal=NEDERLANDS){
 return veld==='reps_target'?toonHerhalingen(waarde,taal):veld==='rpe_range'?toonBereik(waarde,taal):GETALVAK.has(veld)?toonGetal(waarde,taal.komma):String(waarde??'');
}
export function leesVak(veld,tekst){
 return veld==='reps_target'?leesHerhalingen(tekst):veld==='rpe_range'?leesBereik(tekst):GETALVAK.has(veld)?leesGetal(tekst):tekst;
}
const getalTussen=(waarde,min,max,heel=false)=>{const n=typeof waarde==='number'?waarde:Number(String(waarde).trim().replace(',','.'));return Number.isFinite(n)&&n>=min&&n<=max&&(!heel||Number.isInteger(n));};
const bereikGoed=waarde=>{const m=String(waarde).trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?$/);if(!m)return false;const [een,twee]=[m[1],m[2]??m[1]].map(deel=>Number(deel.replace(',','.')));return een>=1&&twee<=10&&een<=twee;};
// Per vakje wat er moet staan. Geeft de melding, of '' als het goed is.
export function vakFout(veld,waarde,{t}=NEDERLANDS){
 if(veld==='sets')return !leeg(waarde)&&getalTussen(waarde,1,30,true)?'':t('Typ het aantal sets, bijvoorbeeld 3.');
 if(veld==='reps_target'){const tekst=String(waarde??'').trim();return tekst&&tekst.length<=40?'':t('Typ de herhalingen, bijvoorbeeld 8 tot 12.');}
 if(veld==='weight_target_kg')return leeg(waarde)||getalTussen(waarde,0,1500)?'':t('Typ het gewicht in kg, bijvoorbeeld 62,5.');
 if(veld==='rpe_target')return leeg(waarde)||getalTussen(waarde,1,10)?'':t('Typ een cijfer van 1 tot 10, bijvoorbeeld 8.');
 if(veld==='exercise_name'){const tekst=String(waarde??'').trim();return tekst&&tekst.length<=120?'':t('Typ een naam voor deze oefening.');}
 if(veld==='workout_name'){const tekst=String(waarde??'').trim();return tekst&&tekst.length<=120?'':t('Typ een naam voor deze training.');}
 if(veld==='program_name'){const tekst=String(waarde??'').trim();return tekst&&tekst.length<=120?'':t('Typ een naam voor dit schema.');}
 // Deze twee staan enkel bij de coach.
 if(veld==='duration_min')return leeg(waarde)||getalTussen(waarde,1,600,true)?'':t('Typ het aantal minuten, bijvoorbeeld 45.');
 if(veld==='rpe_range')return leeg(waarde)||bereikGoed(waarde)?'':t('Typ een cijfer van 1 tot 10, bijvoorbeeld 8, of 7 tot 9.');
 return '';
}
export const OEFENING_VAKKEN=Object.freeze(['exercise_name','sets','reps_target','weight_target_kg','rpe_target']);
// Het eerste vakje van een oefening dat nog niet klopt: {veld, melding}, of null.
export function oefeningFout(oefening,taal=NEDERLANDS){
 for(const veld of OEFENING_VAKKEN){const melding=vakFout(veld,oefening?.[veld],taal);if(melding)return {veld,melding};}
 return null;
}
// Wat er ontbreekt aan een training: haar naam (of duur en bereik), een oefening, of iets in een oefening ({veld, melding, xi}).
export function trainingFout(training,taal=NEDERLANDS){
 for(const veld of ['workout_name','duration_min','rpe_range']){const melding=vakFout(veld,training?.[veld],taal);if(melding)return {veld,melding};}
 const lijst=training?.exercises||[];
 if(!lijst.length)return {veld:'exercises',melding:taal.t('Voeg een oefening toe aan “{naam}”.',{naam:training.workout_name})};
 for(const [xi,oefening] of lijst.entries()){const fout=oefeningFout(oefening,taal);if(fout)return {...fout,xi};}
 return null;
}
// Het eerste wat je moet aanvullen voor je kan bewaren ({veld, melding, wi, xi}), of null.
export function schemaFoutPlaats(klad,taal=NEDERLANDS){
 const naam=vakFout('program_name',klad?.program_name,taal);if(naam)return {veld:'program_name',melding:naam};
 const lijst=klad?.workouts||[];
 if(!lijst.length)return {veld:'workouts',melding:taal.t('Voeg een training toe.')};
 for(const [wi,training] of lijst.entries()){const fout=trainingFout(training,taal);if(fout)return {...fout,wi};}
 return null;
}
