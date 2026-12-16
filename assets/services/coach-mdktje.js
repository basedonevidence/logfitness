import {supabase} from '../supabase.js';
// Het MDK’tje van de coach (25/11/2026): vragen over één klant via de eigen serverroute, en de bewaarde gesprekken
// per klant. De browser spreekt de AI-dienst nooit rechtstreeks aan en kent de sleutel niet.
async function roep(pad,{body,wachttijd=15000}={}){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch(pad,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${data.session.access_token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(wachttijd)});
  result=await response.json();
 }catch{throw Error('Je vraag is niet verstuurd. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true){const fout=Error(result.error?.message||'Je vraag is niet beantwoord. Probeer het zo opnieuw.');fout.code=result.error?.code;fout.status=response.status;throw fout;}
 return result.data;
}
// Wat de klant de voorbije dagen logde, zonder de AI-dienst: {regels,beschikbaar,toestemming,melding?}.
export const getCoachOverzicht=klantId=>roep(`/api/v2/vraag/coach-overzicht?klant=${encodeURIComponent(klantId)}`);
// Een vraag over één klant: {antwoord,afgekapt}.
export const askCoachQuestion=(klantId,messages)=>roep('/api/v2/vraag/coach',{body:{klant:klantId,messages},wachttijd:60000});

// De bewaarde gesprekken (tabel coach_mdktje_gesprekken): alleen de coach zelf, per klant de 30 recentste.
const gelezen=r=>{if(r.error)throw Error('De gesprekken laden niet. Probeer het zo opnieuw.');return r.data;};
export const listCoachChats=async klantId=>gelezen(await supabase.from('coach_mdktje_gesprekken').select('id,titel,updated_at').eq('klant_id',klantId).order('updated_at',{ascending:false}).limit(30))||[];
export const getCoachChat=async id=>gelezen(await supabase.from('coach_mdktje_gesprekken').select('id,klant_id,titel,berichten,updated_at').eq('id',id).maybeSingle());
// Bewaart een gesprek en geeft zijn id terug. Bestaat het niet meer, dan komt het er als nieuw gesprek bij.
export async function saveCoachChat({id=null,klantId,titel,berichten}){
 if(id){const rij=gelezen(await supabase.from('coach_mdktje_gesprekken').update({titel,berichten}).eq('id',id).select('id').maybeSingle());if(rij?.id)return rij.id;}
 return gelezen(await supabase.from('coach_mdktje_gesprekken').insert({klant_id:klantId,titel,berichten}).select('id').single()).id;
}
export const deleteCoachChat=async id=>{gelezen(await supabase.from('coach_mdktje_gesprekken').delete().eq('id',id));};
