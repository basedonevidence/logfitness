// Wat er in de doelenkaart op het beginscherm staat (16/12/2026, ontwerp van Maxime): één hoofddoel groot, en
// daaronder hoogstens drie kleine doelen van de dag of de week. De coach kiest ze per klant in het dashboard.
//
// De keuze staat in de doelenrij (tabel targets), onder `beginscherm`: {hoofddoel, klein}. Alleen de coach kan
// ze wijzigen: de databank laat een Kompas-lid enkel zijn eigen doelgetallen aanpassen. Zonder keuze toont de
// kaart het eerste doel dat gezet is, met stappen, voeding en workouts eronder.
//
// Eén bestand zonder scherm, databank of taal, zoals doelen-rekenen.js. Niets wordt geschat: wat niet gelogd is,
// is null.
import {reeksVan,maandagVan} from '../features/client/progressie-model.js';
import {DOEL_OEFENING,DOEL_SOORTEN,DoelFout,controleerDoelen,doelenStand,doelenVan} from './doelen-rekenen.js';
import {doelenVan as voedingDoelenVan,getal,somVanRijen} from './voeding-rekenen.js';

export const HOOFDDOELEN=Object.freeze(['gewicht','vet','spier','oefening']);
export const KLEINE_DOELEN=Object.freeze(['stappen','voeding','workouts','checkin']);
export const KLEIN_STANDAARD=Object.freeze(['stappen','voeding','workouts']);
export const KLEIN_MAX=3;

// De keuze zoals ze geldt. Een onbekende of dubbele waarde telt niet mee; een lege lijst is een keuze (geen
// kleine doelen). `gekozen`: heeft de coach iets ingesteld.
export function keuzeVan(data){
 const ruw=data?.beginscherm&&typeof data.beginscherm==='object'?data.beginscherm:null,gezet=doelenVan(data);
 const eerste=HOOFDDOELEN.find(soort=>gezet[soort]!==null)??null;
 // Een gekozen hoofddoel waarvan het getal intussen gewist is, kan niets tonen: dan het eerste dat wel gezet is.
 const hoofddoel=HOOFDDOELEN.includes(ruw?.hoofddoel)&&gezet[ruw.hoofddoel]!==null?ruw.hoofddoel:eerste;
 const klein=Array.isArray(ruw?.klein)?KLEINE_DOELEN.filter(soort=>ruw.klein.includes(soort)).slice(0,KLEIN_MAX):[...KLEIN_STANDAARD];
 return {gekozen:Boolean(ruw),hoofddoel,klein};
}

// Invoer van het blok in het coachdashboard naar de nieuwe doelenrij: de keuze, en de streefwaarde van het
// gekozen hoofddoel. Al de rest van de vorige versie blijft staan.
export function bewaarKeuze(vorige,{hoofddoel,klein=[],streefwaarde='',oefening=''}={}){
 if(!HOOFDDOELEN.includes(hoofddoel))throw new DoelFout('Kies één hoofddoel.','hoofddoel');
 const gekozen=KLEINE_DOELEN.filter(soort=>klein.includes(soort));
 if(gekozen.length>KLEIN_MAX)throw new DoelFout(`Kies hoogstens ${KLEIN_MAX} kleine doelen.`,'klein');
 if(String(streefwaarde).trim()==='')throw new DoelFout('Vul een streefwaarde in voor het hoofddoel.','streefwaarde');
 const {sleutel}=DOEL_SOORTEN.find(d=>d.soort===hoofddoel);
 const nieuw=controleerDoelen({[sleutel]:streefwaarde,...(hoofddoel==='oefening'?{[DOEL_OEFENING]:oefening}:{})});
 const uit={...(vorige||{}),[sleutel]:nieuw[sleutel],...(hoofddoel==='oefening'?{[DOEL_OEFENING]:nieuw[DOEL_OEFENING]}:{}),beginscherm:{hoofddoel,klein:gekozen}};
 // Deze versie is van de coach, ook als de vorige van een Kompas-lid was.
 delete uit.authored_by;
 return uit;
}

const rond1=v=>Math.round(v*10)/10;
const aandeel=(waarde,doel)=>waarde===null||!(doel>0)?null:Math.max(0,Math.min(1,Math.round(100*waarde/doel)/100));
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');

// Vanwaar de klant vertrok: de stand op de dag dat dit doel (met dit getal) gezet werd, of de eerste erna.
// `versies`: de doelenrijen, nieuwste eerst.
function vertrekpunt(soort,doel,versies,reeks){
 let sinds=null;
 for(const rij of versies){if(doelenVan(rij?.data)[soort]!==doel)break;sinds=String(rij?.valid_from??'')||sinds;}
 if(!sinds||!reeks.length)return null;
 return reeks.filter(p=>p.datum<=sinds).at(-1)??reeks[0];
}

// Het hoofddoel: de gewone stand, met `start` en een `deel` (0 tot 1) voor de balk. Bij gewicht, vet en
// spiermassa is dat de afgelegde weg tussen het vertrekpunt en het doel. Wie er voorbij is, heeft het gehaald.
function hoofddoelVan(soort,versies,bronnen,vandaag){
 const stand=soort&&doelenStand(versies[0]?.data,bronnen,vandaag).find(d=>d.soort===soort);
 if(!stand)return null;
 if(soort==='oefening'||stand.huidig===null)return {...stand,start:null};
 const start=vertrekpunt(soort,stand.doel,versies,reeksVan(soort,{metingen:bronnen.metingen,dagboek:bronnen.dagboek},vandaag));
 if(!start)return {...stand,start:null};
 const weg=stand.doel-start.waarde,gedaan=stand.huidig-start.waarde;
 const gehaald=stand.richting==='gehaald'||(weg!==0&&gedaan/weg>=1);
 return {...stand,...(gehaald?{rest:0,richting:'gehaald'}:{}),start:rond1(start.waarde),deel:gehaald?1:weg===0?0:Math.max(0,Math.min(1,Math.round(100*gedaan/weg)/100))};
}

// De workouts per week: de afspraak met de coach (0 = niet verwacht), anders het actieve programma.
// `programmas`: de versies van de programma's, nieuwste eerst; per programma telt alleen de nieuwste.
export function workoutsPerWeek(data,programmas){
 const afspraak=data?.adherence?.workouts_per_week;
 if(Number.isInteger(afspraak)&&afspraak>=0)return afspraak||null;
 const gezien=new Set();
 for(const p of Array.isArray(programmas)?programmas:[]){
  if(gezien.has(p?.program_id))continue;
  gezien.add(p?.program_id);
  if(p?.status!=='actief')continue;
  const n=getal(p.workouts_per_week);
  return n>0&&n<=21?Math.round(n):null;
 }
 return null;
}

// De hele kaart. `versies`: de doelenrijen tot en met vandaag, nieuwste eerst.
// `bronnen`: {metingen, dagboek, trainingen, voeding (de rijen van vandaag), programmas}.
export function beginschermStand(versies,bronnen={},vandaag){
 const lijst=Array.isArray(versies)?versies:[],data=lijst[0]?.data||null,keuze=keuzeVan(data),maandag=maandagVan(vandaag);
 const dezeWeek=rijen=>(Array.isArray(rijen)?rijen:[]).filter(rij=>datumVan(rij)>=maandag&&datumVan(rij)<=vandaag);
 const maak={
  stappen:()=>{
   const rij=(bronnen.dagboek||[]).find(r=>datumVan(r)===vandaag),n=getal(rij?.data?.stappen??rij?.data?.steps);
   return {huidig:n!==null&&n>=0&&n<=100000?Math.round(n):null,doel:doelenVan(data).stappen};
  },
  voeding:()=>({huidig:(bronnen.voeding||[]).length?Math.round(somVanRijen(bronnen.voeding).kcal):null,doel:voedingDoelenVan(data).kcal||null}),
  workouts:()=>({huidig:dezeWeek(bronnen.trainingen).length,doel:workoutsPerWeek(data,bronnen.programmas)}),
  checkin:()=>{
   const afspraak=data?.adherence?.checkins_per_week;
   return {huidig:new Set(dezeWeek(bronnen.dagboek).map(datumVan)).size,doel:Number.isInteger(afspraak)&&afspraak>0?afspraak:null};
  },
 };
 return {gekozen:keuze.gekozen,hoofddoel:hoofddoelVan(keuze.hoofddoel,lijst,bronnen,vandaag),
  klein:keuze.klein.map(soort=>{const {huidig,doel}=maak[soort]();return {soort,huidig,doel,deel:aandeel(huidig,doel),periode:['stappen','voeding'].includes(soort)?'dag':'week'};})};
}
