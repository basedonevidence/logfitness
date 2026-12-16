// De doelen van een klant en hun stand (11/12/2026, vraag van Maxime): een doelgewicht, een vetpercentage, een
// spiermassa, een gewicht op één oefening, een aantal workouts dit jaar en een aantal stappen per dag. De coach
// zet ze in de doelen van de klant; een Kompas-lid zet ze zelf. Ze staan als gewone velden in dezelfde doelenrij
// als de voedingsdoelen (tabel targets), zodat elke wijziging een nieuwe versie is.
//
// Eén bestand, zonder scherm, databank of taal: de web-app en de server (lib/server/log-handler.mjs, actie
// doelen) rekenen hiermee, zodat het beginscherm, Progressie en later de smartphone-app hetzelfde tonen.
// Niets wordt geschat: de stand is altijd een waarde die de klant zelf logde, met haar datum.
import {reeksVan} from '../features/client/progressie-model.js';
import {sessiesPerOefening,besteVan,getal} from './training-rekenen.js';

// Welke doelen er bestaan, in de volgorde waarin ze getoond worden. `sleutel` is het veld in de doelenrij.
// `omhoog`: meer is beter (een oefening, workouts, stappen). Bij gewicht, vet en spiermassa hangt de richting
// van de klant af; daar telt alleen hoe ver de stand nog van het doel ligt.
export const DOEL_SOORTEN=Object.freeze([
 Object.freeze({soort:'gewicht',sleutel:'doel_gewicht_kg',eenheid:'kg',min:20,max:400,stap:0.1,omhoog:false}),
 Object.freeze({soort:'vet',sleutel:'doel_vet_pct',eenheid:'%',min:1,max:70,stap:0.1,omhoog:false}),
 Object.freeze({soort:'spier',sleutel:'doel_spiermassa_kg',eenheid:'kg',min:5,max:200,stap:0.1,omhoog:false}),
 Object.freeze({soort:'oefening',sleutel:'doel_oefening_kg',eenheid:'kg',min:1,max:1500,stap:0.5,omhoog:true}),
 Object.freeze({soort:'workouts',sleutel:'doel_workouts_jaar',eenheid:'',min:1,max:1000,stap:1,omhoog:true}),
 Object.freeze({soort:'stappen',sleutel:'target_stappen',eenheid:'',min:1,max:100000,stap:1,omhoog:true}),
]);
// De oefening van het oefendoel: haar naam zoals de klant ze logt. Zonder naam is er geen oefendoel.
export const DOEL_OEFENING='doel_oefening',DOEL_OEFENING_MAX=80;
// De onderhoudscalorieën: geen doel, wel een lijn in de grafiek van de voeding.
export const ONDERHOUD_KCAL='onderhoud_kcal',ONDERHOUD_KCAL_MAX=15000;
// De velden die bij de doelen horen en die een Kompas-lid zelf mag zetten (naast de voedingsdoelen).
export const DOEL_GETALVELDEN=Object.freeze([...DOEL_SOORTEN.map(d=>d.sleutel),ONDERHOUD_KCAL]);

const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const rond1=v=>Math.round(v*10)/10;
const tekst=v=>typeof v==='string'?v.trim().slice(0,DOEL_OEFENING_MAX):'';
const naamSleutel=v=>tekst(v).normalize('NFKC').toLowerCase();
const geldig=(waarde,{min,max})=>{const n=getal(waarde);return n!==null&&n>=min&&n<=max?n:null;};

// De doelen die gezet zijn: per soort het getal, of null. Het oefendoel telt alleen met een naam erbij.
export function doelenVan(data){
 const uit={};
 for(const d of DOEL_SOORTEN)uit[d.soort]=geldig(data?.[d.sleutel],d);
 const oefening=tekst(data?.[DOEL_OEFENING]);
 if(!oefening)uit.oefening=null;
 const onderhoud=getal(data?.[ONDERHOUD_KCAL]);
 return {...uit,oefeningNaam:uit.oefening===null?'':oefening,onderhoudKcal:onderhoud!==null&&onderhoud>0&&onderhoud<=ONDERHOUD_KCAL_MAX?Math.round(onderhoud):null};
}

// Invoer van een formulier (tekst, met punt of komma) naar de velden van de doelenrij. Een leeg veld wist het
// doel. Geeft alleen de velden van de doelen terug; wie bewaart, legt ze over de vorige versie.
// Gooit een fout met `veld` als een waarde buiten de grenzen valt.
export class DoelFout extends Error{constructor(bericht,veld){super(bericht);this.veld=veld;}}
export function controleerDoelen(invoer={}){
 const uit={};
 for(const d of DOEL_SOORTEN){
  const ruw=String(invoer[d.sleutel]??'').trim().replace(',','.');
  if(ruw===''){uit[d.sleutel]=null;continue;}
  const n=Number(ruw);
  if(!Number.isFinite(n)||n<d.min||n>d.max||(d.stap===1&&!Number.isInteger(n)))throw new DoelFout(`Kies een getal tussen ${d.min} en ${d.max}${d.stap===1?' zonder decimalen':''}.`,d.sleutel);
  uit[d.sleutel]=d.stap===1?n:rond1(n);
 }
 const ruwOnderhoud=String(invoer[ONDERHOUD_KCAL]??'').trim().replace(',','.');
 if(ruwOnderhoud==='')uit[ONDERHOUD_KCAL]=null;
 else{
  const n=Number(ruwOnderhoud);
  if(!Number.isInteger(n)||n<0||n>ONDERHOUD_KCAL_MAX)throw new DoelFout(`Kies een getal tussen 0 en ${ONDERHOUD_KCAL_MAX} zonder decimalen.`,ONDERHOUD_KCAL);
  uit[ONDERHOUD_KCAL]=n;
 }
 const oefening=String(invoer[DOEL_OEFENING]??'').trim();
 if(oefening.length>DOEL_OEFENING_MAX)throw new DoelFout(`Geef de oefening een naam van hoogstens ${DOEL_OEFENING_MAX} tekens.`,DOEL_OEFENING);
 if(uit.doel_oefening_kg!==null&&!oefening)throw new DoelFout('Kies de oefening waarvoor dit doel geldt.',DOEL_OEFENING);
 uit[DOEL_OEFENING]=oefening&&uit.doel_oefening_kg!==null?oefening:null;
 if(uit[DOEL_OEFENING]===null)uit.doel_oefening_kg=null;
 return uit;
}

// De laatste gelogde stappen: het dagboek, de recentste dag met een geldig aantal.
function laatsteStappen(dagboek,vandaag){
 let beste=null;
 for(const rij of Array.isArray(dagboek)?dagboek:[]){
  const datum=String(rij?.log_date??'');
  if(!DATUM.test(datum)||datum>vandaag)continue;
  const n=getal(rij?.data?.stappen??rij?.data?.steps);
  if(n===null||n<0||n>100000||!Number.isInteger(n))continue;
  if(!beste||datum>beste.datum)beste={waarde:n,datum};
 }
 return beste;
}
// De zwaarste set ooit op de oefening van het doel. De oefening wordt herkend op haar naam, los van hoofdletters;
// staat ze onder meer dan één id in de logs, dan telt de beste van allemaal.
function besteOpOefening(trainingen,naam,vandaag){
 const zoek=naamSleutel(naam);
 if(!zoek)return null;
 let beste=null;
 for(const oefening of sessiesPerOefening((Array.isArray(trainingen)?trainingen:[]).filter(rij=>String(rij?.log_date??rij?.data?.datum??'')<=vandaag))){
  if(naamSleutel(oefening.naam)!==zoek&&oefening.sleutel!==zoek)continue;
  const top=besteVan(oefening).gewicht;
  if(top&&(!beste||top.waarde>beste.waarde||(top.waarde===beste.waarde&&top.reps>beste.reps)))beste={waarde:top.waarde,reps:top.reps,datum:top.datum};
 }
 return beste;
}
// De workouts van dit kalenderjaar, tot en met vandaag. Eén gelogde workout is één training, zoals op Progressie.
function workoutsDitJaar(trainingen,vandaag){
 const jaar=vandaag.slice(0,4);let aantal=0,laatste=null;
 for(const rij of Array.isArray(trainingen)?trainingen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum)||datum>vandaag||datum.slice(0,4)!==jaar)continue;
  aantal++;if(!laatste||datum>laatste)laatste=datum;
 }
 return {waarde:aantal,datum:laatste};
}

// De stand van elk gezet doel: wat er laatst gelogd is (met de datum), het doel, en hoe ver het nog is.
// `bronnen`: {metingen, dagboek, trainingen}, de rijen zoals ze in de databank staan.
//   huidig: de laatste gelogde waarde, of null als er nog niets gelogd is;
//   rest: hoeveel er nog te gaan is (altijd 0 of meer); bij gewicht, vet en spiermassa het verschil met het doel;
//   richting: 'omlaag' of 'omhoog' (waar de stand nog heen moet), of 'gehaald';
//   deel: 0 tot 1 voor een doel waar meer beter is (oefening, workouts, stappen), anders null.
export function doelenStand(doelData,bronnen={},vandaag){
 const doelen=doelenVan(doelData),lichaam={metingen:bronnen.metingen,dagboek:bronnen.dagboek},uit=[];
 const voeg=(d,doel,huidig,extra={})=>{
  const waarde=huidig?.waarde??null;
  let rest=null,richting=null,deel=null;
  if(waarde!==null){
   const verschil=rond1(doel-waarde);
   if(d.omhoog){rest=Math.max(0,verschil);richting=verschil>0?'omhoog':'gehaald';deel=doel>0?Math.min(1,Math.round(100*waarde/doel)/100):null;}
   else{rest=Math.abs(verschil);richting=verschil===0?'gehaald':verschil>0?'omhoog':'omlaag';}
  }
  uit.push({soort:d.soort,eenheid:d.eenheid,doel,huidig:waarde,datum:huidig?.datum??null,rest,richting,deel,...extra});
 };
 for(const d of DOEL_SOORTEN){
  const doel=doelen[d.soort];
  if(doel===null)continue;
  if(['gewicht','vet','spier'].includes(d.soort)){const laatste=reeksVan(d.soort,lichaam,vandaag).at(-1);voeg(d,doel,laatste?{waarde:laatste.waarde,datum:laatste.datum}:null);}
  else if(d.soort==='oefening'){const beste=besteOpOefening(bronnen.trainingen,doelen.oefeningNaam,vandaag);voeg(d,doel,beste,{naam:doelen.oefeningNaam,reps:beste?.reps??null});}
  else if(d.soort==='workouts')voeg(d,doel,workoutsDitJaar(bronnen.trainingen,vandaag),{jaar:Number(vandaag.slice(0,4))});
  else voeg(d,doel,laatsteStappen(bronnen.dagboek,vandaag));
 }
 return uit;
}
