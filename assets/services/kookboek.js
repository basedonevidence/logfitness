import {supabase} from '../supabase.js';
import {metVertaling} from './taal-brug.js';
// De receptenlijst van het MDK-kookboek, via de eigen serverroute en alleen voor wie aangemeld is.
// De lijst blijft een dag in deze browser staan: het venster opent dan meteen en werkt ook zonder verbinding.
// De sleutel begint met mdk2-, dus uitloggen wist hem mee.
const SLEUTEL='mdk2-kookboek-recepten',GELDIG_MS=24*60*60*1000;

function bewaard(){
 try{const b=JSON.parse(localStorage.getItem(SLEUTEL)||'null');return b&&typeof b.op==='number'&&Array.isArray(b.data?.recepten)?b:null;}
 catch{return null;}
}
async function haalOp(){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{response=await fetch('/api/v2/kookboek/recepten',{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});result=await response.json();}
 catch{throw Error('Het kookboek kon niet geladen worden. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true||!Array.isArray(result.data?.recepten))throw Error(result.error?.message||'Het kookboek kon niet geladen worden. Probeer het zo opnieuw.');
 try{localStorage.setItem(SLEUTEL,JSON.stringify({op:Date.now(),data:result.data}));}catch{/* opslag vol of geblokkeerd */}
 return result.data;
}
// Geeft {versie, recepten}. Een verse kopie uit deze browser gaat voor; lukt ophalen niet, dan de oude kopie.
export const loadCookbookRecipes=metVertaling(async function loadCookbookRecipes(){
 const kopie=bewaard();
 if(kopie&&Date.now()-kopie.op<GELDIG_MS)return kopie.data;
 try{return await haalOp();}
 catch(fout){if(kopie)return kopie.data;throw fout;}
});
