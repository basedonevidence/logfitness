import {supabase} from '../supabase.js';
import {geldigeVoorkeur,voorkeurenUit} from '../features/client/voorkeuren-model.js';
import {metVertaling} from './taal-brug.js';
// De taal, het lichaam van de spierfiguur en de eigen keuzes voor het Dagboek, Progressie en Voeding, bewaard bij het
// account van de klant zelf (zie voorkeuren-model.js).
// Lezen komt uit de sessie die de browser al heeft: geen extra verzoek. Wat op een ander toestel gewijzigd is,
// komt mee zodra de sessie zich vernieuwt (binnen het uur) of bij opnieuw aanmelden.
export async function leesVoorkeuren(){
 const {data,error}=await supabase.auth.getSession();
 return voorkeurenUit(error?null:data?.session?.user?.user_metadata);
}
export const bewaarVoorkeur=metVertaling(async function bewaarVoorkeur(naam,waarde){
 if(!geldigeVoorkeur(naam,waarde))throw Error('Onbekende voorkeur.');
 const {error}=await supabase.auth.updateUser({data:{[naam]:waarde}});
 if(error)throw Error('Je keuze is niet bewaard. Probeer het zo opnieuw.');
 return true;
});
