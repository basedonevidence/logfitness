import {supabase} from '../supabase.js';
import {taal} from '../ui/taal.js';
// Vraag je raak via de eigen serverroute; de browser spreekt de AI-dienst nooit rechtstreeks aan
// en kent de sleutel niet. Naar de server gaat alleen de tekst van het gesprek.
async function roep(pad,{body,wachttijd=15000}={}){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch(pad,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${data.session.access_token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(wachttijd)});
  result=await response.json();
 }catch{throw Error('Je vraag is niet verstuurd. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true)throw Error(result.error?.message||'Je vraag is niet beantwoord. Probeer het zo opnieuw.');
 return result.data;
}
export const questionStatus=()=>roep('/api/v2/vraag/status');
// De taal van de app gaat alleen bij Engels mee: de server legt het model dan Engels op als de taal van de vraag
// zelf niet duidelijk is (lib/server/vraag-taal.mjs). Bij Nederlands is het verzoek byte voor byte wat het was.
// Met een foto erbij (mdktje-foto.js) duurt het langer: de foto wordt eerst bekeken.
// `opening` is de zin waarmee het MDK’tje vandaag begon (getOpeningen in index.js), bij de eerste vraag van een gesprek:
// zo begrijpt het een antwoord als "ja". Mag het logboek niet mee, dan laat de server ze weg.
export const askQuestion=(messages,{foto=null,opening=null}={})=>roep('/api/v2/vraag/chat',{body:{messages,...(taal()==='en'?{taal:'en'}:{}),...(foto?{foto}:{}),...(opening?{opening}:{})},wachttijd:foto?55000:35000});

// De bewaarde gesprekken met het MDK’tje (tabel mdktje_gesprekken, sinds 17/11/2026). Alleen de klant zelf leest en
// schrijft ze; de coach ziet ze niet. De databank houdt per klant de 50 recentste van de voorbije 90 dagen.
const gelezen=r=>{if(r.error)throw Error('Je gesprekken laden niet. Probeer het zo opnieuw.');return r.data;};
export const listChats=async()=>gelezen(await supabase.from('mdktje_gesprekken').select('id,titel,updated_at').order('updated_at',{ascending:false}).limit(50))||[];
export const getChat=async id=>gelezen(await supabase.from('mdktje_gesprekken').select('id,titel,berichten,updated_at').eq('id',id).maybeSingle());
// Bewaart een gesprek en geeft zijn id terug. Bestaat het gesprek niet meer (op een ander toestel verwijderd), dan
// komt het er als nieuw gesprek bij.
export async function saveChat({id=null,titel,berichten}){
 if(id){const rij=gelezen(await supabase.from('mdktje_gesprekken').update({titel,berichten}).eq('id',id).select('id').maybeSingle());if(rij?.id)return rij.id;}
 return gelezen(await supabase.from('mdktje_gesprekken').insert({titel,berichten}).select('id').single()).id;
}
export const deleteChat=async id=>{gelezen(await supabase.from('mdktje_gesprekken').delete().eq('id',id));};
