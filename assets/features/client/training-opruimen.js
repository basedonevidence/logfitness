// Trainingen van meer dan vier weken geleden die op de server staan, gaan van het toestel (27/12/2026). Van elke training
// bleef de invoer staan (mdk2-wo-) en, in de wachtrij, het bewijs dat ze bewaard is (mdk2-pending-) met de hele rij er twee
// keer in. Na enkele honderden trainingen was de opslag van de browser vol, en dan kan de klant niets meer bewaren.
//
// Enkel wat de server zelf teruggeeft (`historie`), en niets van de laatste vier weken: de trainingspagina leest uit die twee
// dat een training al bewaard is. De invoer gaat pas weg als ze precies gelijk is aan de bewaarde training. Wat nog wacht op
// verbinding, wat nooit afgerond is en wat na het bewaren nog wijzigde, blijft dus staan. Geen DOM en geen netwerk.
import {today} from '../../services/core.js';
import {dagTerug} from '../../services/training-rekenen.js';
import {conceptenVan,setBegonnen,volgSchema} from './training-staat.js';
import {trainingRij} from './mdktje-actie.js';
import {validateWorkoutSet,validateCardioSet} from './workout-validation.js';
import {setsVingerafdruk,zelfdeVingerafdruk} from './training-helpers.js';

const DAGEN=28;
export function ruimTrainingenOp({opslag,wachtrij,gebruiker,historie,opzoek,vandaag=today()}){
 const grens=dagTerug(vandaag,DAGEN),opServer=new Map(historie.map(rij=>[String(rij.id),rij]));
 const bewijzen=wachtrij.pending(gebruiker).filter(e=>!e.invalid&&e.table==='workout_logs'&&e.row.log_date<grens&&opServer.has(String(e.saved?.id)));
 const nodig=new Set();
 for(const {sleutel,plaats,datum,staat} of conceptenVan(opslag,gebruiker)){
  if(datum>=grens)continue;
  // Zonder verbinding afgerond en later vertrokken: dan weet enkel het bewijs onder welk nummer ze bewaard is.
  const bewijs=wachtrij.key(gebruiker,`workout-${datum}-${plaats}-${staat.sessionId}`);
  const rij=opServer.get(String(staat.completedId??bewijzen.find(e=>e.key===bewijs)?.saved.id));
  if(rij&&zelfdeTraining(staat,rij,opzoek))opslag.removeItem(sleutel);
  else if(!staat.completedId)nodig.add(bewijs); // anders maakt de trainingspagina er bij heropenen een tweede training van
 }
 for(const {key} of bewijzen)if(!nodig.has(key))wachtrij.acknowledge(gebruiker,key);
}
// Staat alles wat de klant invulde ook zo in de bewaarde training? Het schema van toen kan intussen anders zijn, dus tellen
// de oefeningen waar sets van staan. In een training van voor de app de plaatsen bijhield, zijn sets van een getypte of een
// vervangen oefening niet altijd terug te plaatsen: daarom moet ook het aantal kloppen. Een notitie bij een oefening die niet
// gedaan is, gaat niet mee naar de server. Bij de andere zit de notitie in elke set.
function zelfdeTraining(staat,rij,opzoek){
 const bewaard=Array.isArray(rij.data?.sets)?rij.data.sets:[],gedaan=sets=>Array.isArray(sets)?sets.filter(setBegonnen):[];
 if(Object.values(staat.sets).flatMap(gedaan).length!==bewaard.length)return false;
 if(Object.entries(staat.notes).some(([sleutel,tekst])=>String(tekst??'').trim()&&!gedaan(staat.sets[sleutel]).length))return false;
 try{
  const hier=trainingRij({workout:volgSchema({},staat,opzoek),staat,opzoek,valideer:validateWorkoutSet,valideerCardio:validateCardioSet}).data.sets;
  return zelfdeVingerafdruk(setsVingerafdruk(hier),setsVingerafdruk(bewaard));
 }catch{return false;} // een set waar nog iets ontbreekt
}
