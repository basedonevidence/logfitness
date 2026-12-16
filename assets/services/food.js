import {supabase} from '../supabase.js';
import {metVertaling} from './taal-brug.js';
// Merkproducten via de eigen serverroute; de browser spreekt Open Food Facts nooit rechtstreeks aan.
async function vraag(pad){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{response=await fetch(pad,{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});result=await response.json();}
 catch{throw Error('Merkproducten zoeken lukt nu niet. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true)throw Error(result.error?.message||'Merkproducten zoeken lukt nu niet. Probeer het zo opnieuw.');
 return result.data;
}
export const searchBrandFoods=metVertaling(q=>vraag(`/api/v2/food/search?q=${encodeURIComponent(q)}`));
export const lookupBarcode=metVertaling(code=>vraag(`/api/v2/food/product?code=${encodeURIComponent(code)}`));
