// De kalender van Progressie, uitgerekend (26/12/2026, schets van Max): wat er per dag gelogd is, de strook met dagen, een
// maand als rooster, het gemiddelde van een maand, en waarop de zoekbalk zoekt. Dezelfde regels als in de iPhone-app
// (ProgressieKalender.swift) en de Android-app (KalenderRekenen.kt): wie er een aanpast, past ze alle drie aan. Zuivere
// functies: geen databank, geen scherm, geen taal.
import {dagTerug,dagenTussen,maandagVan} from './progressie-model.js';
import {somVanRijen,afgerond,itemsVan} from '../../services/voeding-rekenen.js';
import {workoutVolume,oefenSleutel,getal} from '../../services/training-rekenen.js';
import {leesGeheel} from './dagboek-kaart-model.js';
import {dagIngevuld} from '../../services/dagboek-kaart.js';

const lijst=v=>Array.isArray(v)?v:[];
const rond1=v=>Math.round(v*10)/10;
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');
export const isDag=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d))&&!Number.isNaN(Date.parse(`${d}T12:00:00Z`))&&new Date(`${d}T12:00:00Z`).toISOString().slice(0,10)===d;
export const isMaand=m=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(String(m));

// ---- wat er per dag gelogd is ------------------------------------------------------------------------------------
const legeDag=()=>({trainingen:[],voeding:[],dagboek:null,kcal:null,stappen:null,ingevuld:false});
export function perDagVan({trainingen=[],voeding=[],dagboek=[]}={},vandaag=''){
 const dagen=new Map(),dag=rij=>{
  const datum=datumVan(rij);
  if(!isDag(datum)||vandaag&&datum>vandaag)return null;
  if(!dagen.has(datum))dagen.set(datum,legeDag());
  return dagen.get(datum);
 };
 for(const rij of lijst(trainingen))dag(rij)?.trainingen.push(rij);
 // Een maaltijd zonder iets erin is niet gelogd.
 for(const rij of lijst(voeding))if(itemsVan(rij).length)dag(rij)?.voeding.push(rij);
 for(const rij of lijst(dagboek)){const d=dag(rij);if(d)d.dagboek=rij.data??null;}
 for(const d of dagen.values()){
  if(d.voeding.length)d.kcal=afgerond(somVanRijen(d.voeding)).kcal;
  const stappen=leesGeheel(d.dagboek?.stappen);
  d.stappen=stappen>0?stappen:null;
  // Enkel cijfers van een toestel (stappen, slaap) maken nog geen ingevuld dagboek: dezelfde regel als op het Dagboek.
  d.ingevuld=dagIngevuld(d.dagboek);
 }
 return dagen;
}
export const dagUit=(dagen,datum)=>dagen?.get(datum)||legeDag();
// De drie bolletjes van een dag, van boven naar onder.
export const BOLLEN=Object.freeze(['training','voeding','beweging']);
export const gelogdOp=dag=>({training:dag.trainingen.length>0,voeding:dag.voeding.length>0,beweging:dag.stappen!==null});

// ---- week, maand, jaar -------------------------------------------------------------------------------------------
// De strook loopt door tot vandaag en begint op de eerste van de maand, twee maanden terug. Ze gaat nooit verder terug dan de
// 90 dagen die Progressie van je voeding leest.
export function strookDagen(vandaag){
 const begin=`${maandErbij(vandaag.slice(0,7),-2)}-01`,grens=dagTerug(vandaag,89),van=begin<grens?grens:begin,aantal=dagenTussen(van,vandaag);
 return Array.from({length:aantal+1},(_,i)=>dagTerug(vandaag,aantal-i));
}
// Waar de strook ligt als je de dagen voorbijveegt: welke dag in het midden staat, en of ze daar ligt (geland) of nog onderweg
// is. `schuif` is hoever ze opgeschoven is en `breed` de breedte van een dag; een schermpixel afronding telt niet.
const GELAND=.04;
export function strookPlek(schuif,breed,aantal){
 const plaats=breed>0?schuif/breed:0,nr=Math.max(0,Math.min(aantal-1,Math.round(plaats)));
 return {nr,plaats,geland:breed>0&&Math.abs(plaats-nr)<GELAND};
}
// De dagen liggen als balletjes op een wiel dat je met je vinger draait. Voor een dag die `ver` dagen van het midden ligt: hoeveel
// dagen hij naar het midden toe schuift, hoe diep hij wegdraait (1 is vooraan), hoe groot zijn bolletje is, hoeveel het cijfer
// daarin minder verkleint, en hoe goed je hem nog ziet. Wie door het midden komt, groeit; verder dan een kwart toer is hij weg.
const HOEK=17*Math.PI/180,STRAAL=3.4;// tussen twee dagen, en van het wiel in dagen
export function opWiel(ver){
 const hoek=Math.max(-Math.PI/2,Math.min(Math.PI/2,ver*HOEK)),diep=Math.cos(hoek),midden=Math.abs(ver)<1?(1+Math.cos(Math.PI*ver))/2:0,bol=.64+.36*midden;
 return {schuif:STRAAL*Math.sin(hoek)-ver,diep,bol,cijfer:(.7+.3*midden)/bol,zicht:diep*(.86+.14*midden)};
}
export function maandErbij(maand,n){
 const nr=Number(maand.slice(0,4))*12+Number(maand.slice(5,7))-1+n;
 return `${String(Math.floor(nr/12)).padStart(4,'0')}-${String(nr%12+1).padStart(2,'0')}`;
}
export const aantalDagen=maand=>new Date(Date.UTC(Number(maand.slice(0,4)),Number(maand.slice(5,7)),0)).getUTCDate();
// Een maand als rooster dat op maandag begint: null voor de lege vakken vooraan.
export function maandRooster(maand){
 const eerste=`${maand}-01`,leeg=dagenTussen(maandagVan(eerste),eerste);
 return [...Array(leeg).fill(null),...Array.from({length:aantalDagen(maand)},(_,i)=>`${maand}-${String(i+1).padStart(2,'0')}`)];
}
export const maandenVan=jaar=>Array.from({length:12},(_,i)=>`${jaar}-${String(i+1).padStart(2,'0')}`);
// Het eerste jaar waarin de klant iets logde; daarvoor valt er niets te bladeren.
export function eersteJaar(dagen,vandaag){
 let eerste=vandaag;
 for(const datum of dagen.keys())if(datum<eerste)eerste=datum;
 return Number(eerste.slice(0,4));
}
// Het gemiddelde van een maand: stappen per dag en kcal per dag tellen enkel de dagen waarop ze gelogd zijn, trainingen zijn per
// week. Vandaag telt bij de voeding niet mee zolang er een andere dag is: die dag is nog niet om (zelfde regel als op de kaart).
export function maandGemiddelde(dagen,maand,vandaag){
 const inMaand=[...dagen].filter(([datum])=>datum.slice(0,7)===maand&&datum<=vandaag),gemiddeld=waarden=>waarden.length?Math.round(waarden.reduce((som,w)=>som+w,0)/waarden.length):null;
 const voeding=inMaand.filter(([,dag])=>dag.kcal!==null),om=voeding.filter(([datum])=>datum!==vandaag),trainingen=inMaand.reduce((som,[,dag])=>som+dag.trainingen.length,0);
 const lengte=maand===vandaag.slice(0,7)?Number(vandaag.slice(8)):aantalDagen(maand);
 return {
  stappen:gemiddeld(inMaand.flatMap(([,dag])=>dag.stappen===null?[]:[dag.stappen])),
  // De eerste dagen van een maand zijn nog geen week: dan telt wat er is.
  trainingen:trainingen?rond1(trainingen/Math.max(1,lengte/7)):null,
  kcal:gemiddeld((om.length?om:voeding).map(([,dag])=>dag.kcal)),
 };
}
// De dag die openstaat als je een maand opent: vandaag in deze maand, anders de laatste dag waarop er iets gelogd is.
export function dagInMaand(dagen,maand,vandaag){
 if(maand===vandaag.slice(0,7))return vandaag;
 return [...dagen.keys()].filter(datum=>datum.slice(0,7)===maand&&datum<=vandaag).sort().at(-1)||`${maand}-01`;
}

// ---- zoeken ------------------------------------------------------------------------------------------------------
const plat=tekst=>String(tekst??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
// Elk woord moet erin staan. Wat met de zoektekst begint, komt eerst; daarna blijft de volgorde van de lijst.
export function zoekIn(namen,tekst){
 const zoek=plat(tekst),woorden=zoek.split(/\s+/).filter(Boolean);
 if(!woorden.length)return [...namen];
 const treffers=namen.filter(item=>{const naam=plat(item.naam);return woorden.every(woord=>naam.includes(woord));});
 return [...treffers.filter(item=>plat(item.naam).startsWith(zoek)),...treffers.filter(item=>!plat(item.naam).startsWith(zoek))];
}
// De programma's waarmee de klant trainde, het laatst gebruikte eerst. `programmas` zijn de rijen van zijn programma's. Een
// programma dat niet meer bestaat, heeft geen naam meer en valt weg.
export function programmaLijst(trainingen,programmas,vandaag){
 const namen=new Map(lijst(programmas).map(rij=>[String(rij?.data?.program_id??''),String(rij?.data?.program_name??'').trim()])),uit=new Map();
 for(const rij of lijst(trainingen)){
  const id=String(rij?.data?.program_id??''),datum=datumVan(rij),naam=namen.get(id);
  if(!id||!naam||!isDag(datum)||datum>vandaag)continue;
  const oud=uit.get(id);
  uit.set(id,{id,naam,aantal:(oud?.aantal||0)+1,laatste:oud&&oud.laatste>datum?oud.laatste:datum});
 }
 return [...uit.values()].sort((a,b)=>b.laatste.localeCompare(a.laatste)||a.naam.localeCompare(b.naam));
}
// De lijn van een programma: per week waarin je ermee trainde het totale volume. Zonder kilo's (lichaamsgewicht) zijn het sets.
export function programmaLijn(trainingen,id,vandaag){
 const weken=new Map();
 for(const rij of lijst(trainingen)){
  const datum=datumVan(rij);
  if(String(rij?.data?.program_id??'')!==id||!isDag(datum)||datum>vandaag)continue;
  const start=maandagVan(datum),week=weken.get(start)||{volume:0,sets:0};
  week.volume+=workoutVolume(rij);week.sets+=lijst(rij?.data?.sets).length;weken.set(start,week);
 }
 const soort=[...weken.values()].some(week=>week.volume>0)?'volume':'sets';
 return {soort,punten:[...weken].sort(([a],[b])=>a.localeCompare(b)).map(([datum,week])=>({datum,waarde:Math.round(week[soort])}))};
}

// ---- de volledige historiek van een oefening ---------------------------------------------------------------------
// Elke dag waarop je ze deed, nieuwste eerst, met elke set. Dezelfde sets als in sessiesPerOefening (training-rekenen.js).
export function oefenHistoriek(trainingen,sleutel){
 const dagen=new Map();
 for(const rij of lijst(trainingen)){
  const datum=datumVan(rij);
  if(!isDag(datum))continue;
  for(const set of lijst(rij?.data?.sets)){
   const reps=getal(set?.reps??set?.reps_done),kg=getal(set?.weight_kg??set?.kg)??0;
   if(oefenSleutel(set)!==sleutel||reps===null||reps<=0||!Number.isInteger(reps)||reps>1000||kg<0||kg>1500)continue;
   if(!dagen.has(datum))dagen.set(datum,[]);
   dagen.get(datum).push({kg,reps});
  }
 }
 return [...dagen].sort(([a],[b])=>b.localeCompare(a)).map(([datum,sets])=>({datum,sets,volume:Math.round(sets.reduce((som,s)=>som+s.kg*s.reps,0)*100)/100}));
}
