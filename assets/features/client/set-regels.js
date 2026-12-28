// Regels voor de sets van een oefening (22/12/2026, nr. 1 en 9 van de werklijst). Zonder DOM, gedeeld door de
// trainingspagina en Jouw MDK'tje:
//  - een begonnen set waar iets ontbreekt, verdwijnt nooit stil: de app vraagt het;
//  - het doel uit het schema staat in één gewone zin;
//  - "Zelfde invullen" vult de lege vakken met de cijfers van de vorige keer.
import {t,meervoud,getal} from '../../ui/taal.js';
import {cardioDoel,cardioTekst,isCardioSet,doelMinuten} from './training-helpers.js';
import {ontbreekt,setBegonnen,setIngevuld} from './training-staat.js';
import {setTekst} from './records-model.js';
import {SPIEREN} from './spieren-model.js';
export {ontbreekt};

const leeg=waarde=>String(waarde??'').trim()==='';
const cijfer=waarde=>{if(leeg(waarde))return null;const n=Number(String(waarde).trim().replace(',','.'));return Number.isFinite(n)?n:null;};
const toon=waarde=>getal(waarde,{maximumFractionDigits:2});
// Zoals het in een zin staat; wat geen getal is, blijft staan zoals het getypt is.
const inZin=waarde=>{const n=cijfer(waarde);return n===null?String(waarde??'').trim():toon(n);};

// Voor op het scherm: breekt een zin af, dan blijft een getal bij zijn eenheid en bij het woord ervoor staan ("met 60 kg").
export const bijeen=zin=>String(zin??'').replace(/([\d.,]) (kg|km|min)\b/g,'$1\u00a0$2').replace(/(\S) (?=[\d.,]+\u00a0(?:kg|km|min)\b)/g,'$1\u00a0');

// Alle onvolledige sets van een training, in de volgorde van het scherm. `oefeningen` komt van oefeningenInTraining.
export function onvolledigeSets(oefeningen){
 const uit=[];
 for(const rij of oefeningen||[])(rij.sets||[]).forEach((set,i)=>{const veld=ontbreekt(set,rij.cardio);if(veld)uit.push({...rij,set,nummer:i+1,veld});});
 return uit;
}

// --- Hoe ver een training staat. `rij` is telkens een oefening uit oefeningenInTraining ---
// Hoeveel sets er in een oefening zitten: die van het schema, en wat de klant er zelf bijzette.
export const setsTotaal=rij=>Math.max(rij.extra?1:Number(rij.slot?.sets)||1,rij.sets.length);
export const setsGedaan=rij=>rij.sets.filter(set=>setIngevuld(set,rij.cardio)).length;
export const isBegonnen=rij=>rij.sets.some(setBegonnen);
export const isKlaar=rij=>setsGedaan(rij)>=setsTotaal(rij);
// Hoeveel sets er begonnen zijn: dat aantal gaat mee bij het afronden, want wat ontbreekt, vraagt de app eerst. De kilo's die na een
// wissel naar cardio nog in een set staan, of omgekeerd de minuten, gaan niet mee en tellen dus niet.
export const setsBegonnen=oefeningen=>(oefeningen||[]).reduce((n,rij)=>n+rij.sets.filter(set=>setIngevuld(set,rij.cardio)||ontbreekt(set,rij.cardio)).length,0);
// Waar de klant verdergaat: de oefening waar hij het laatst iets bij invulde, als die niet af is; anders de volgende die
// niet af is, en dan pas wat hij oversloeg. Alles af: null.
export function verderMet(oefeningen){
 const lijst=oefeningen||[],vanaf=Math.max(0,lijst.findLastIndex(isBegonnen));
 return [...lijst.slice(vanaf),...lijst.slice(0,vanaf)].find(rij=>!isKlaar(rij))||null;
}

// --- Wat er in een vak staat ---
// Op het toestel met een punt, op het scherm met het teken van de taal: "82.5" en "82,5".
export const naarVak=waarde=>String(waarde??'').replace('.',getal(1.5).charAt(1));
export const uitVak=tekst=>String(tekst??'').trim().replace(',','.').replace(/\.$/,'');

// Het eerste getal uit een doel, zoals het in een vak hoort: "8-10" wordt 8, "82,5" wordt 82.5, "AMRAP" blijft leeg.
export function eersteGetal(waarde){const m=/\d+(?:[.,]\d+)?/.exec(String(waarde??''));return m?m[0].replace(',','.'):'';}

const veldWaarde=waarde=>{const n=cijfer(waarde);return n===null?'':String(n);};
// De cijfers van een gelogde set, in de vorm van de vakken.
export const vakkenVan=(vorig,cardio=false)=>cardio?{min:veldWaarde(vorig?.duration_min),km:cijfer(vorig?.distance_km)?veldWaarde(vorig.distance_km):''}:{reps:veldWaarde(vorig?.reps),kg:veldWaarde(vorig?.weight_kg)};
// "Zelfde invullen": enkel wat nog leeg is, set per set uit de vorige keer. Waren het toen minder sets, dan herhaalt de
// laatste zich. "Hoe zwaar" blijft leeg: dat zegt iets over vandaag. Geeft terug hoeveel vakken er ingevuld zijn.
export function zelfdeInvullen(sets,vorige,cardio=false){
 if(!Array.isArray(vorige)||!vorige.length)return 0;
 let gevuld=0;
 (sets||[]).forEach((set,i)=>{
  for(const [veld,waarde] of Object.entries(vakkenVan(vorige[i]??vorige.at(-1),cardio)))if(waarde!==''&&leeg(set[veld])){set[veld]=waarde;gevuld++;}
 });
 return gevuld;
}

// Het voorbeeld in een leeg vak, per set: de set van vorige keer (de laatste, als het er toen minder waren), anders het
// doel uit het schema. Een doel van 0 kg is geen voorbeeld. Niets bekend: een lege tekst.
export function voorbeeldVoor(i,{slot=null,vorige=null,cardio=false}={}){
 const toen=vorige?.length?vakkenVan(vorige[i]??vorige.at(-1),cardio):null,kg=cijfer(slot?.weight_target_kg);
 if(cardio)return {min:toen?.min||String(doelMinuten(slot?.reps_target)??''),km:toen?.km||''};
 return {reps:toen?.reps||eersteGetal(slot?.reps_target),kg:toen&&toen.kg!==''?toen.kg:kg>0?String(kg):''};
}

// Een gelogde set in woorden: "87,5 kg × 7", "15 herhalingen" of "25 min · 4,2 km".
export const setInWoorden=set=>isCardioSet(set)?cardioTekst(set):setTekst({kg:cijfer(set?.weight_kg)??0,reps:cijfer(set?.reps)??0});
// De sets van één keer in één regel. Waren ze allemaal gelijk, dan staat het er één keer ("87,5 kg × 7"); bleef het
// gewicht gelijk, dan komen de herhalingen na elkaar ("87,5 kg × 7, 7, 6 / 85 kg × 6").
export function setsInRegel(sets){
 const lijst=Array.isArray(sets)?sets:[],teksten=lijst.map(setInWoorden);
 if(new Set(teksten).size===1)return teksten[0];
 const uit=[];let vorig=null;
 lijst.forEach((set,i)=>{
  const kg=isCardioSet(set)?null:cijfer(set?.weight_kg);
  if(kg>0&&kg===vorig)uit[uit.length-1]+=`, ${toon(cijfer(set.reps)??0)}`;else uit.push(teksten[i]);
  vorig=kg;
 });
 return uit.join(' / ');
}
// "Hoe zwaar: 8" of "Hoe zwaar: 8, 8, 9", als de klant dat toen invulde; anders een lege tekst.
export function zwaarteInRegel(sets){
 const cijfers=(sets||[]).map(set=>cijfer(set?.rpe)).filter(n=>n!==null).map(toon);
 return cijfers.length?t('Hoe zwaar: {n}',{n:new Set(cijfers).size===1?cijfers[0]:cijfers.join(', ')}):'';
}

// --- Het doel in één zin -------------------------------------------------------------------------------------------
const BEREIK=/^(\d+(?:[.,]\d+)?)\s*(?:-|\u2010|\u2011|\u2012|\u2013|\u2014|tot|à|a|t\/m|to)\s*(\d+(?:[.,]\d+)?)$/i;
const SECONDEN=/^(.*\d)\s*(?:s|sec\.?|secs|seconden|seconde|seconds?|["\u2033])$/i;
const inTaal=getalTekst=>toon(Number(getalTekst.replace(',','.')));
// "6 tot 8", "10" of "30 seconden"; null als het geen gewoon getal is ("AMRAP", "10 per kant").
function doelAantal(doel){
 const seconden=SECONDEN.exec(doel),kern=(seconden?seconden[1]:doel).trim(),bereik=BEREIK.exec(kern);
 const aantal=bereik?t('{van} tot {tot}',{van:inTaal(bereik[1]),tot:inTaal(bereik[2])}):/^\d+(?:[.,]\d+)?$/.test(kern)?inTaal(kern):null;
 if(aantal===null)return null;
 return seconden?t('{aantal} seconden',{aantal}):aantal;
}
// "3 sets van 6 tot 8, met 85 kg", "3 sets van 10", "3 sets van 30 seconden", "1 set van 10". Andere tekst staat letterlijk
// na "3 sets,". Zonder kilo's valt "met" weg. Cardio houdt zijn eigen vorm ("20 min", "4 × 5 min").
export function doelZin(slot,{cardio=false}={}){
 const sets=Math.max(1,Math.round(Number(slot?.sets)||1)),doel=String(slot?.reps_target??'').trim(),kg=cijfer(slot?.weight_target_kg);
 if(cardio)return doel?cardioDoel(sets,doel):'';
 const aantal=doel?doelAantal(doel):null;
 const zin=!doel?meervoud(sets,'1 set','{n} sets'):aantal!==null?meervoud(sets,'1 set van {doel}','{n} sets van {doel}',{doel:aantal}):meervoud(sets,'1 set, {doel}','{n} sets, {doel}',{doel});
 return kg>0?t('{zin}, met {kg} kg',{zin,kg:toon(kg)}):zin;
}
// De spieren van een oefening, de belangrijkste eerst: "Quadriceps, billen, buik" (dezelfde regel als de iPhone-app). Kent
// de lijst haar spieren niet, dan haar groep; een oefening van buiten de lijst heeft er geen.
export function spierenZin(oefening){
 const namen=[...(oefening?.spieren||[]),...(oefening?.hulpspieren||[])].filter(spier=>spier in SPIEREN).map(spier=>t(SPIEREN[spier]));
 if(!namen.length&&oefening?.spiergroep&&oefening.spiergroep!=='overig')namen.push(t(oefening.spiergroep));
 const zin=namen.join(', ').toLowerCase();
 return zin.charAt(0).toUpperCase()+zin.slice(1);
}

// Een lange tip van de coach in het kort: de eerste twee zinnen (23/12/2026, dezelfde regel als de iPhone-app). Null als
// er niets te verbergen valt. Een zin eindigt op een nieuwe regel, of op een punt met daarna een hoofdletter ("12,5 kg"
// en "bv. 10" dus niet).
export const TIP_LANG=80;
export function kortTip(tip){
 const tekst=String(tip??'').replace(/\r\n?/g,'\n').trim();
 if([...tekst].length<=TIP_LANG)return null;
 let zinnen=0;
 for(const einde of tekst.matchAll(/[.!?]\s+(?=\p{Lu})|\n+/gu)){
  if(++zinnen<2)continue;
  return tekst.slice(0,einde.index+(einde[0].startsWith('\n')?0:1));
 }
 return null;
}

// --- De vraag bij het afronden -------------------------------------------------------------------------------------
// Eén set per keer. `lichaamsgewicht`: dan staat erbij dat 0 invullen mag.
export function vraagTekst({set,nummer,veld,naam,lichaamsgewicht=false}){
 const reps=cijfer(set.reps);
 if(veld==='kg')return {
  titel:t('Set {n} heeft nog geen gewicht',{n:nummer}),
  regel:meervoud(reps,'{naam}, {aantal} herhaling.','{naam}, {aantal} herhalingen.',{naam,aantal:inZin(set.reps)}),
  hulp:lichaamsgewicht?t('Enkel je eigen gewicht? Vul 0 in.'):'',
 };
 if(veld==='reps')return {titel:t('Set {n} heeft nog geen herhalingen',{n:nummer}),regel:t('{naam}, {kg} kg.',{naam,kg:inZin(set.kg)}),hulp:''};
 return {titel:t('Set {n} heeft nog geen minuten',{n:nummer}),regel:t('{naam}, {km} km.',{naam,km:inZin(set.km)}),hulp:''};
}
