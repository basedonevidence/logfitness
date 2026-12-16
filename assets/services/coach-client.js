import {supabase} from '../supabase.js';
// Klant toevoegen vanuit het coachportaal. De server maakt het account aan met de
// servicesleutel en koppelt het aan de coach die deze aanvraag doet.
export async function addClient({email,voornaam,uitlegmail=true}){
 const {data,error}=await supabase.auth.getSession();
 if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch('/api/v2/coach/client',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({email,voornaam,uitlegmail}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000)});
  result=await response.json();
 }catch{throw Error('Het toevoegen is niet bevestigd. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true){const failure=Error(result.error?.message||'Het toevoegen is niet gelukt.');failure.status=response.status;failure.code=result.error?.code;throw failure;}
 return result.data;
}
// De uitlegmail opnieuw sturen naar een eigen klant (26/11/2026). Geeft het woord terug dat zegt wat er gebeurde.
export async function stuurUitlegmail(klantId){
 const {data,error}=await supabase.auth.getSession();
 if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch('/api/v2/coach/client',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({actie:'uitlegmail',klantId}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000)});
  result=await response.json();
 }catch{throw Error('Het versturen is niet bevestigd. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true){const failure=Error(result.error?.message||'Het versturen is niet gelukt.');failure.status=response.status;failure.code=result.error?.code;throw failure;}
 return result.data.mail;
}
// Wat de coach leest over de mail. Dezelfde woorden als lib/server/uitleg-mail.mjs (MAIL_MELDING).
export const MAIL_MELDING=Object.freeze({
 verstuurd:'De uitlegmail is verstuurd.',
 niet_ingesteld:'De mail is niet verstuurd: de mailinstellingen ontbreken nog.',
 onzeker:'Het is niet zeker of de mail vertrok. Kijk je verzonden items na voor je opnieuw stuurt.',
 mislukt:'De mail kon niet vertrekken. Probeer het later opnieuw.',
 uit:null,
});
