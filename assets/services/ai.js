import {supabase} from '../supabase.js';
import {aiVerzoek,metVertaling} from './taal-brug.js';
// Bij Engels gaat de taal mee met het verzoek en komt een foutmelding in het Engels terug (taal-brug.js).
export const askAi=metVertaling(async function askAi(action,payload){
 if(!['meal','program','kompas-program','kompas-advice','kompas-section'].includes(action))throw Error('Onbekende AI-actie.');
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;try{response=await fetch(`/api/v2/ai/${action}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify(aiVerzoek(action,payload)),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)});result=await response.json();}catch{throw Error('De AI-aanvraag is niet bevestigd. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true){const error=Error(result.error?.message||'De AI kon geen voorstel maken.');error.status=response.status;error.code=result.error?.code;throw error;}return result.data;
});
