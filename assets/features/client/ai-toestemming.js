// De keuze van de klant voor de AI-functies (de schakelaars op de pagina Meer), één keer per pagina gelezen.
// Zonder keuze staat alles uit (sinds 26/11/2026: uitdrukkelijke toestemming, zie consent-model.js). Lukt het lezen niet, dan beslist de server: die
// leest de keuze zelf en weigert als ze uit staat. `lees` is listAllRecords uit assets/services.
import {aiToestemmingUit} from './consent-model.js';
import {t} from '../../ui/taal.js';

// Niet te lezen: de app laat door en de server beslist (die leest de keuze zelf en weigert zonder toestemming).
const ONBEKEND=Object.freeze(Object.fromEntries(Object.keys(aiToestemmingUit([])).map(k=>[k,{aan:true,gekozen:false,onbekend:true,row:null}])));
export const MAALTIJD_AI_UIT='AI-herkenning van maaltijden staat uit. Zet ze aan op de pagina Meer.';
let gelezen=null;
export function leesAiToestemming(userId,lees){
 gelezen||=Promise.resolve().then(()=>lees('consents',{userId})).then(aiToestemmingUit).catch(()=>{gelezen=null;return ONBEKEND;});
 return gelezen;
}
// Voor de foto en de beschrijving: stopt voor er iets verstuurd of geüpload wordt.
export async function eisMaaltijdAi(userId,lees){
 if(!(await leesAiToestemming(userId,lees)).ai_maaltijd.aan)throw new Error(t(MAALTIJD_AI_UIT));/* de zin zelf blijft die van de server; het scherm krijgt haar in de gekozen taal */
}
export const vergeetAiToestemming=()=>{gelezen=null;};
