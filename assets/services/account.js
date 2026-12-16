import {supabase} from '../supabase.js';
import {metVertalingAlle} from './taal-brug.js';
// Gegevens downloaden en account verwijderen, via de eigen serverroute (lib/server/account-handler.mjs).
async function roep(actie,body={},wachttijd=30000){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch(`/api/v2/account/${actie}`,{method:'POST',headers:{Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(wachttijd)});
  result=await response.json();
 }catch{throw Error('Dit lukte nu niet. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true)throw Error(result.error?.message||'Dit lukte nu niet. Probeer later opnieuw.');
 return result.data;
}
export const {exportMijnGegevens,verwijderMijnAccount}=metVertalingAlle({exportMijnGegevens:()=>roep('export'),verwijderMijnAccount:bevestig=>roep('verwijder',{bevestig})});
