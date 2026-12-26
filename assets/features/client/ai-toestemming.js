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
export const vergeetAiToestemming=()=>{gelezen=null;};
// Het venster met de volledige uitleg (assets/ui/ai-keuze-eens.js), alleen in een browser. Lukt het laden niet, dan is
// er geen keuze en gaat er niets door.
const vraagInVenster=async()=>{
 if(typeof document==='undefined')return;
 try{await (await import('../../ui/ai-keuze-eens.js')).vraagAiKeuze();}catch{/* geen keuze */}
};
// Voor de foto en de beschrijving: stopt voor er iets verstuurd of geüpload wordt. Wie nog nooit koos, krijgt hier het
// venster, bij zijn eerste foto (22/12/2026; tot dan kwam het bij het openen van de app). Zonder ja gaat er niets door.
async function eisFotoToestemming(userId,lees,melding,vraag){
 if((await leesAiToestemming(userId,lees)).ai_maaltijd.aan)return;
 // Opnieuw lezen: misschien zette de klant het intussen aan op Meer of op een ander toestel.
 vergeetAiToestemming();await vraag();
 if(!(await leesAiToestemming(userId,lees)).ai_maaltijd.aan)throw new Error(t(melding));/* de zin zelf blijft die van de server; het scherm krijgt haar in de gekozen taal */
}
export const eisMaaltijdAi=(userId,lees,vraag=vraagInVenster)=>eisFotoToestemming(userId,lees,MAALTIJD_AI_UIT,vraag);
// Voor een foto die de klant naar het MDK’tje stuurt: dezelfde schakelaar, met de zin van de chatroute.
export const FOTO_AI_UIT='AI-herkenning van foto’s staat uit. Zet ze aan op de pagina Meer.';
export const eisFotoAi=(userId,lees,vraag=vraagInVenster)=>eisFotoToestemming(userId,lees,FOTO_AI_UIT,vraag);
