// Het dagboek en de weekreflectie van een klant in gewone woorden, voor de coach (22/12/2026). Geen DOM.
// De namen zijn die van de kaart bij de klant, zodat jullie het over hetzelfde hebben.
import {sleepHours} from './client-progress-model.js';
import {HIDDEN_KEYS} from './hidden-keys.js';
import {getal} from '../../services/voeding-rekenen.js';

export const getalTekst=(waarde,decimalen=1)=>Number(waarde).toLocaleString('nl-BE',{maximumFractionDigits:decimalen});
const gevuld=waarde=>waarde!==undefined&&waarde!==null&&String(waarde).trim()!=='';

// "Hoe voel je je?" kent vijf standen: 2, 4, 6, 8 en 10. Een oud cijfer ertussen gaat naar boven: een 7 is Goed.
const GEVOEL=['Uitgeput','Moe','Gaat wel','Goed','Topfit'];
export function gevoelWoord(waarde){
 const cijfer=getal(waarde);
 return cijfer!==null&&cijfer>=1&&cijfer<=10?GEVOEL[Math.ceil(cijfer/2)-1]:null;
}
// "7 u 30". Wat geen duur is, blijft staan zoals de klant het schreef.
export function slaapTekst(data={}){
 const uren=sleepHours(data);
 if(uren===null)return gevuld(data.slaap)?String(data.slaap).trim():null;
 const minuten=Math.round(uren*60);
 return `${Math.floor(minuten/60)} u${minuten%60?` ${String(minuten%60).padStart(2,'0')}`:''}`;
}

const opTien=waarde=>getal(waarde)===null?String(waarde):`${getalTekst(getal(waarde))} op 10`;
const met=(eenheid,decimalen)=>waarde=>getal(waarde)===null?String(waarde):`${getalTekst(getal(waarde),decimalen)} ${eenheid}`;
// Schreef de klant ook wanneer hij ging slapen ("7u, 23u-06u"), dan staat dat er voluit.
const slaap=(waarde,data)=>/^\s*\d+([.,]\d+)?\s*(u(ur)?|h)?\s*\d{0,2}\s*(m(in)?)?\s*$/i.test(String(waarde))?slaapTekst(data):String(waarde).trim();
const DAGBOEK=[
 ['energie','Gevoel',waarde=>gevoelWoord(waarde)||String(waarde)],['slaap','Slaap',slaap],['stappen','Stappen',met('',0)],['gewicht','Gewicht',met('kg',2)],
 ['stemming','Stemming',opTien],['stress','Stress',opTien],['helderheid','Mentale helderheid',opTien],
 ['inslapen','Inslapen'],['doorslapen','Doorslapen'],['wakker','Wakker worden'],['slaapScore','Slaapscore',met('',0)],
 ['water','Water',met('liter',2)],['honger','Honger'],['spierherstel','Spierherstel',opTien],['toiletFreq','Stoelgang, hoe vaak',waarde=>getal(waarde)===null?String(waarde):`${getalTekst(getal(waarde),0)} keer`],['bristol','Stoelgang, vorm'],['morningWood','Ochtenderectie'],['cyclus','Cyclus'],
 ['rhr','Hartslag in rust',met('slagen per minuut',0)],['hrv','Variatie van de hartslag (HRV)',met('ms',0)],
 ['training','Training'],['trainingDetails','Wat voor training'],
 ['ontbijt','Ontbijt'],['lunch','Lunch'],['diner','Diner'],['tussendoor','Tussendoor'],
 ['notities','Iets voor je coach'],
];
const WEEK=[
 ['goed','Wat ging goed'],['moeilijk','Wat was moeilijk'],['vraag','Vraag voor de coach'],
 ['tanitaGewicht','Gewicht',met('kg',2)],['tanitaVet','Vetpercentage',met('%',1)],['tanitaSpier','Spiermassa',met('kg',1)],['tanitaWater','Lichaamswater',met('%',1)],['tanitaVisceraal','Visceraal vet',met('',1)],
 ['skinRug','Huidplooi rug',met('mm',1)],['skinBuik','Huidplooi buik',met('mm',1)],['skinBiceps','Huidplooi biceps',met('mm',1)],['skinTriceps','Huidplooi triceps',met('mm',1)],
 ['libido','Libido',opTien],['huidkwaliteit','Huidkwaliteit',opTien],['sociaal','Sociaal contact'],['mondzorg','Mondzorg'],['sauna','Sauna',waarde=>getal(waarde)===null?String(waarde):`${getalTekst(getal(waarde),0)} keer`],['foto','Foto genomen'],['cyclus','Cyclus'],['notities','Extra notities'],
];
// Een oud of onbekend veld verdwijnt niet: het staat achteraan, met zijn eigen naam.
export function overigeVelden(data={},bekend=new Set()){
 return Object.entries(data).filter(([veld,waarde])=>!bekend.has(veld)&&!HIDDEN_KEYS.has(veld)&&!veld.startsWith('_')&&gevuld(waarde)&&typeof waarde!=='object').map(([veld,waarde])=>{
  const naam=veld.replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ').toLowerCase();
  return {veld,naam:naam.charAt(0).toUpperCase()+naam.slice(1),waarde:typeof waarde==='boolean'?(waarde?'Ja':'Nee'):typeof waarde==='number'?getalTekst(waarde,2):String(waarde).trim()};
 });
}
const LANG=60;
function velden(lijst,data={},weg=[]){
 const bekend=new Set([...lijst.map(([veld])=>veld),...weg]);
 const uit=lijst.filter(([veld])=>gevuld(data[veld])).map(([veld,naam,toon])=>({veld,naam,waarde:String(toon?toon(data[veld],data):data[veld]).trim()}));
 uit.push(...overigeVelden(data,bekend));
 // Een lang antwoord krijgt een eigen regel onder zijn naam.
 return uit.map(rij=>({...rij,lang:rij.waarde.length>LANG||rij.waarde.includes('\n')||rij.veld==='notities'}));
}
export const dagboekVelden=data=>velden(DAGBOEK,data,['datum']);
export const weekVelden=data=>velden(WEEK,data,['weekVan','weekTot']);
