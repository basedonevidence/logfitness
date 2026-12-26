// Wat de grafieken van Progressie tonen, uitgerekend (23/12/2026): de ronde getallen naast een lijn, de lange lijnen van
// "Van begin tot nu", en de voeding per dag, per week of per maand. Dezelfde regels als in de iPhone-app
// (ProgressieRekenen.swift): wie er een aanpast, past beide aan. Zuivere functies: geen databank, geen scherm, geen taal.
import {dagTerug,dagenTussen,maandagVan} from './progressie-model.js';
import {MACROS,somVan,itemsVan} from '../../services/voeding-rekenen.js';
import {workoutVolume} from '../../services/training-rekenen.js';
const rond1=v=>Math.round(v*10)/10,rond2=v=>Math.round(v*100)/100;
const lijst=v=>Array.isArray(v)?v:[];
const isDag=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(`${d}T12:00:00Z`));
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');

// ---- de schaal naast een lijn ------------------------------------------------------------------------------------
// Een schaal met ronde getallen: de kleinste stap die hoogstens vijf vakken geeft. Begint ze niet bij nul (je gewicht), dan
// beslaat ze minstens 2 kg, met de lijn in het midden: een schommeling van een halve kilo vult niet de hele hoogte.
export function schaal(laag,hoog,{vanNul=false}={}){
 const midden=(laag+hoog)/2,onder=vanNul?0:Math.min(laag,midden-1),boven=vanNul?hoog:Math.max(hoog,midden+1),bereik=vanNul?Math.max(hoog,1):boven-onder;
 // Een halve als hulplijn (77,5) leest niet; 25 en 250 wel.
 for(let macht=10**Math.floor(Math.log10(bereik/5));;macht*=10)for(const deel of macht>=10?[1,2,2.5,5]:[1,2,5]){
  const stap=deel*macht,begin=Math.floor(onder/stap),einde=Math.max(begin+1,Math.ceil(boven/stap));
  if(einde-begin<=5)return Array.from({length:einde-begin+1},(_,i)=>rond2((begin+i)*stap));
 }
}

// ---- van begin tot nu --------------------------------------------------------------------------------------------
// De dagen waarop een lange lijn een punt krijgt: vandaag, en telkens een week terug tot aan de eerste dag die telt.
export function langeDagen(vanaf,vandaag){
 const weken=Math.trunc(dagenTussen(vanaf,vandaag)/7);
 return weken<0?[]:Array.from({length:weken+1},(_,i)=>dagTerug(vandaag,7*(weken-i)));
}
// Met minder dan drie punten is er nog geen lijn.
const genoeg=punten=>punten.filter(p=>p.waarde!==null).length>=3?punten:[];
// Je gewicht van begin tot nu: per week het gemiddelde van de wegingen van die week. `reeks` komt uit reeksVan('gewicht').
export function langGewicht(reeks,vandaag){
 const punten=lijst(reeks),eerste=punten[0]?.datum;
 if(!eerste)return [];
 return genoeg(langeDagen(eerste,vandaag).map(datum=>{
  const van=dagTerug(datum,6),week=punten.filter(p=>p.datum>=van&&p.datum<=datum);
  return {datum,waarde:week.length?rond2(week.reduce((som,p)=>som+p.waarde,0)/week.length):null};
 }));
}
// Je trainingen en je volume van begin tot nu: per punt het gemiddelde per week over de vier weken ervoor. Zo zie je de
// richting, en niet elke drukke of rustige week. Ben je nog geen vier weken bezig, dan telt wat er is.
export function langTraining(rijen,vandaag){
 const perDag=new Map(),volume=[],aantal=[];
 for(const rij of lijst(rijen)){
  const datum=datumVan(rij);
  if(!isDag(datum)||datum>vandaag)continue;
  const dag=perDag.get(datum)||{volume:0,aantal:0};
  dag.volume+=workoutVolume(rij);dag.aantal++;perDag.set(datum,dag);
 }
 if(!perDag.size)return {volume,aantal};
 const eerste=[...perDag.keys()].sort()[0];
 for(const datum of langeDagen(dagTerug(eerste,-13),vandaag)){
  const dagen=Math.min(28,dagenTussen(eerste,datum)+1),van=dagTerug(datum,dagen-1),weken=dagen/7,som={volume:0,aantal:0};
  for(const [dag,d] of perDag)if(dag>=van&&dag<=datum){som.volume+=d.volume;som.aantal+=d.aantal;}
  volume.push({datum,waarde:Math.round(som.volume/weken)});aantal.push({datum,waarde:rond1(som.aantal/weken)});
 }
 return {volume:volume.some(p=>p.waarde>0)?genoeg(volume):[],aantal:genoeg(aantal)};
}

// ---- voeding -----------------------------------------------------------------------------------------------------
// Waaruit de klant kiest; 0 is alles wat hij ooit logde.
export const VOEDING_PERIODES=Object.freeze([30,90,0]);
const niets=()=>Object.fromEntries(MACROS.map(m=>[m,0]));
const plus=(a,b)=>Object.fromEntries(MACROS.map(m=>[m,a[m]+b[m]]));
const gedeeld=(som,n)=>Object.fromEntries(MACROS.map(m=>[m,Math.round(som[m]/n)]));
// Wat er per dag gelogd is. Een dag zonder log staat er niet in: een lege dag is geen dag van nul kcal.
function etenVan(rijen,vandaag,dagen){
 const vanaf=dagTerug(vandaag,dagen-1),perDag=new Map();
 for(const rij of lijst(rijen)){
  const datum=datumVan(rij),items=itemsVan(rij);
  if(isDag(datum)&&datum>=vanaf&&datum<=vandaag&&items.length)perDag.set(datum,plus(perDag.get(datum)||niets(),somVan(items)));
 }
 return perDag;
}
// Het gemiddelde per dag waarop de klant iets logde. Vandaag telt niet mee, want die dag is nog niet om, tenzij het de
// enige is (zelfde regel als de server).
export function voedingGemiddeld(rijen,vandaag,dagen){
 const perDag=etenVan(rijen,vandaag,dagen);
 if(perDag.size>1)perDag.delete(vandaag);
 return {gelogd:perDag.size,gemiddeld:perDag.size?gedeeld([...perDag.values()].reduce(plus),perDag.size):null};
}
// Hoeveel dagen er tussen de eerste gelogde dag en vandaag zitten, beide mee: de periode van "All time".
export function voedingDagen(rijen,vandaag){
 const eerste=lijst(rijen).filter(rij=>itemsVan(rij).length).map(datumVan).filter(d=>isDag(d)&&d<=vandaag).sort()[0];
 return eerste?dagenTussen(eerste,vandaag)+1:0;
}
// Tot een maand een staaf per dag, tot een half jaar per week en daarboven per maand.
export const voedingStap=dagen=>dagen<=31?'dag':dagen<=183?'week':'maand';
// De staven, oudste eerst: {start, macros, gelogd, nu}. Per week of per maand is een staaf het gemiddelde per dag van de
// gelogde dagen; vandaag telt dan niet mee, tenzij het de enige dag is. Lege weken of maanden vooraan vallen weg. `nogNiet`:
// in deze week of maand is enkel vandaag gelogd. Die staaf blijft leeg, maar er is wel iets gelogd.
export function voedingStaven(rijen,vandaag,dagen){
 const perDag=etenVan(rijen,vandaag,dagen),alle=Array.from({length:dagen},(_,i)=>dagTerug(vandaag,dagen-1-i)),stap=voedingStap(dagen);
 if(stap==='dag')return alle.map(dag=>({start:dag,macros:gedeeld(perDag.get(dag)||niets(),1),gelogd:perDag.has(dag),nu:dag===vandaag}));
 const bakVan=dag=>stap==='week'?maandagVan(dag):`${dag.slice(0,7)}-01`,enkelVandaag=[...perDag.keys()].every(dag=>dag===vandaag),bakken=[];
 for(const dag of alle){
  const start=bakVan(dag),eten=perDag.get(dag);
  if(bakken.at(-1)?.start!==start)bakken.push({start,som:niets(),gelogd:0});
  if(eten&&(dag!==vandaag||enkelVandaag)){const bak=bakken.at(-1);bak.som=plus(bak.som,gedeeld(eten,1));bak.gelogd++;}
 }
 const eerste=bakken.findIndex(bak=>bak.gelogd),dezeBak=bakVan(vandaag);
 return eerste<0?[]:bakken.slice(eerste).map(bak=>({start:bak.start,macros:bak.gelogd?gedeeld(bak.som,bak.gelogd):niets(),gelogd:bak.gelogd>0,nu:bak.start===dezeBak,nogNiet:bak.start===dezeBak&&!bak.gelogd&&perDag.has(vandaag)}));
}
