// Dezelfde training kan op meer plaatsen openstaan: in twee vensters, in de chat en op de trainingspagina, of op een pagina die
// de browser in zijn geheugen hield en die met Terug weer verschijnt. Elke plaats las ze bij het openen (de kaart in de chat bij
// elke oefening) en schreef daarna bij elke tik haar hele kopie terug. Een oud scherm wiste zo de sets die intussen elders
// ingevuld waren (27/12/2026).
//
//   const toestel=volgTraining(sleutel,()=>{staat=toestel.lees();teken();});
//   let staat=toestel.lees();
//   toestel.schrijf(staat);
//
// Een plaats schrijft nu enkel verder op wat ze zelf het laatst van het toestel las of erop zette. Staat er iets anders, dan is
// dat van later: de functie wordt opgeroepen om het over te nemen, en er wordt niets overschreven. Meestal is dat al gebeurd
// voor de klant iets doet: zodra hij terugkeert naar het scherm, of meteen als beide plaatsen in beeld staan.
import {leesTrainingStaat} from './training-staat.js';

// 'storage' komt enkel bij de andere vensters aan. Voor twee kaarten in hetzelfde gesprek is er een eigen teken.
const HIER='mdk-training';

// `leeft`: staat deze plaats nog op de pagina? Zo niet, dan stopt het volgen vanzelf.
export function volgTraining(sleutel,bijNieuwer,{opslag=()=>window.localStorage,doc=document,venster=window,leeft=()=>true}={}){
 let gezien=null;
 const ruw=()=>{try{return opslag().getItem(sleutel);}catch{return null;}};
 // Is de training van het toestel gewist, of is er geen opslag, dan blijft staan wat er in beeld staat.
 const kijk=()=>{
  const nu=ruw();
  if(nu===null||nu===gezien)return false;
  bijNieuwer();return true;
 };
 const tekens=[[doc,'visibilitychange'],[venster,'pageshow'],[venster,'storage'],[venster,HIER]];
 const bijTeken=()=>{
  if(!leeft())for(const [wie,wat] of tekens)wie.removeEventListener(wat,bijTeken);
  else if(doc.visibilityState!=='hidden')kijk();
 };
 for(const [wie,wat] of tekens)wie.addEventListener(wat,bijTeken);
 return {
  lees(){gezien=ruw();return leesTrainingStaat(gezien);},
  // Geeft true als er iets nieuwers stond.
  kijk,
  // Geeft false als er niets geschreven is: er stond iets nieuwers, of het past niet meer op het toestel.
  schrijf(staat){
   if(kijk())return false;
   const tekst=JSON.stringify(staat);
   try{opslag().setItem(sleutel,tekst);}catch{return false;}
   gezien=tekst;venster.dispatchEvent(new Event(HIER));
   return true;
  },
 };
}
