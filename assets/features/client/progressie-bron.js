// Waar de schermen van Progressie hun gegevens halen (22/12/2026, werklijst nr. 16). Elke bron wordt één keer per
// bezoek opgehaald en daarna onthouden, zodat een tik op een kaart meteen opent. Lukt een lezing niet, dan wordt ze
// vergeten: "Opnieuw proberen" vraagt ze dan echt opnieuw.
//
// Het hoofdscherm heeft enkel het antwoord van de server nodig. Zodra dat er staat, haalt `warmOp` de rest rustig op
// de achtergrond. Zo blijven ook de kopieën op het toestel vers en werken de detailpagina's zonder verbinding.
import {listAllRecords,listCustomExercises,listPrograms,today,getTargets,getKompasAccess,leesStand,metKopie,getProgressie,getProgressieGewicht,getProgressieKracht} from '../../services/index.js';
import {lijstBinnenGrenzen} from '../../services/kopie.js';
import {doelenStand} from '../../services/doelen-rekenen.js';
import {voegCatalogusSamen} from '../catalog-items.js';
import {dagTerug} from './progressie-model.js';
import {geldigeKaart} from './spieren-model.js';
import {leesLichaam} from './lichaam.js';
import {t} from '../../ui/taal.js';

// Gewicht, vetpercentage en spiermassa komen uit de metingen (allemaal: het zijn er zelden meer dan een paar per
// maand) en, voor wie ze daar schreef, uit het dagboek: 90 dagen, en pas verder als de klant verder terug kijkt. De
// voeding wordt 90 dagen ver gelezen, zoals op de kaart.
const DAGBOEK_DAGEN=90,VOEDING_DAGEN=90;
// De voeding heeft geen vaste kopie in de datalaag (services/kopie.js); deze lijst krijgt er een eigen.
const leesVoeding=metKopie(userId=>listAllRecords('nutrition_logs',{userId,from:dagTerug(today(),VOEDING_DAGEN-1),to:today()}),()=>`voeding|${VOEDING_DAGEN}d`,rijen=>lijstBinnenGrenzen(rijen,{from:dagTerug(today(),VOEDING_DAGEN-1),to:today()}));

// Een bestand van de app zelf (de oefenlijst, de tekening van de spieren). Lukt dat niet, dan zegt de melding wat de klant
// kan doen; de fout van de browser zelf ("Load failed") zegt hem niets.
async function haalData(pad){
 try{const antwoord=await fetch(pad);if(antwoord.ok)return await antwoord.json();}catch{/* geen verbinding */}
 throw new Error(t('De spieren laden lukt even niet. Controleer je verbinding en probeer opnieuw.'));
}

export function maakBron(userId){
 const geheugen=new Map();
 const eens=(naam,haal)=>{
  if(!geheugen.has(naam)){
   const belofte=Promise.resolve().then(haal);
   geheugen.set(naam,belofte);
   belofte.catch(()=>{if(geheugen.get(naam)===belofte)geheugen.delete(naam);});
  }
  return geheugen.get(naam);
 };
 const alles=tabel=>listAllRecords(tabel,{userId,to:today()});
 const bron={
  userId,
  overzicht:()=>eens('overzicht',()=>getProgressie()),
  gewicht:()=>eens('gewicht',()=>getProgressieGewicht()),
  kracht:()=>eens('kracht',()=>getProgressieKracht()),
  trainingen:()=>eens('trainingen',()=>alles('workout_logs')),
  // Enkel voor de naam van het programma bij een training.
  programmas:()=>eens('programmas',()=>listPrograms(userId)),
  metingen:()=>eens('metingen',()=>alles('body_metrics')),
  dagboek:()=>eens('dagboek',()=>listAllRecords('daily_logs',{userId,from:dagTerug(today(),DAGBOEK_DAGEN-1),to:today()})),
  heelDagboek:()=>eens('heelDagboek',()=>alles('daily_logs')),
  voeding:()=>eens('voeding',()=>leesVoeding(userId)),
  // Alles wat de klant ooit logde. Dat kan veel zijn: enkel als hij erom vraagt ("All time").
  heleVoeding:()=>eens('heleVoeding',()=>alles('nutrition_logs')),
  // De doelenrij (ook de voedingsdoelen en de afspraak over trainingen per week).
  doelRij:()=>eens('doelRij',()=>getTargets(userId)),
  kompas:()=>eens('kompas',async()=>(await getKompasAccess(userId))?.enabled===true),
  // De stand van de doelen rekent de server uit; zonder verbinding rekent de pagina zelf met dezelfde regels.
  doelen:()=>eens('doelen',async()=>{
   const server=await leesStand('doelen',{vandaag:today()}).catch(()=>null);
   if(Array.isArray(server?.doelen))return server.doelen;
   const [rij,metingen,dagboek,trainingen]=await Promise.all([bron.doelRij(),bron.metingen(),bron.dagboek(),bron.trainingen()]);
   return doelenStand(rij?.data,{metingen,dagboek,trainingen},today());
  }),
  // De oefenlijst, voor de spieren per oefening. Zonder lijst blijft de spierkaart weg.
  catalogus:()=>eens('catalogus',async()=>{
   const [vast,eigen]=await Promise.all([haalData('/data/exercises.json'),listCustomExercises().catch(()=>[])]);
   return voegCatalogusSamen(vast.exercises,eigen);
  }),
  lichaam:()=>eens('lichaam',leesLichaam),
  spierkaart:model=>eens(`spierkaart|${model}`,async()=>{
   const kaart=await haalData(`/data/spierkaart/${model}.json`);
   if(!geldigeKaart(kaart))throw new Error(t('De spieren laden lukt even niet. Controleer je verbinding en probeer opnieuw.'));
   return kaart;
  }),
  // Wat een scherm zelf maakte en niet elke keer opnieuw wil maken (de kleine deelkaarten).
  onthoud:eens,
  zet:(naam,waarde)=>{geheugen.set(naam,Promise.resolve(waarde));},
  vergeet:(...namen)=>{if(!namen.length)geheugen.clear();for(const naam of namen)geheugen.delete(naam);},
 };
 // Eén voor één, zodat het beeld van de klant voorgaat. Wat niet lukt, probeert het scherm zelf opnieuw. Komt er iets uit
 // de kopie van het toestel, dan is er geen verbinding en stopt het: elke volgende aanvraag zou stranden, en haar melding
 // zou de balk "Geen verbinding" terugzetten op het moment dat daar net de knop om te verversen staat.
 bron.warmOp=async()=>{
  for(const haal of [bron.kracht,bron.gewicht,bron.trainingen,bron.metingen,bron.dagboek,bron.heelDagboek,bron.programmas,bron.doelRij,bron.catalogus,()=>bron.lichaam().then(bron.spierkaart),bron.voeding]){
   if(Number.isFinite(globalThis.__mdkKopieOp))return;
   await Promise.resolve().then(()=>haal()).catch(()=>{});
  }
 };
 return bron;
}
