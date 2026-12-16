import {supabase} from '../supabase.js';
// Beheer van zaken en coaches (lib/server/beheer-handler.mjs). Voor een platformbeheerder of zaakbeheerder die met de
// code uit zijn app aanmeldde; de server controleert dat zelf.
async function vraag(actie,body={}){
 const {data,error}=await supabase.auth.getSession();
 if(error||!data.session?.access_token)throw Error('Log opnieuw in.');
 let response,result;
 try{
  response=await fetch(`/api/v2/beheer/${actie}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000)});
  result=await response.json();
 }catch{throw Error('Geen antwoord van de server. Controleer je verbinding en probeer opnieuw.');}
 if(!response.ok||result.ok!==true){const fout=Error(result.error?.message||'Dit lukte niet.');fout.status=response.status;fout.code=result.error?.code;throw fout;}
 return result.data;
}
export const laadOverzicht=()=>vraag('overzicht');
export const nieuweZaak=({naam,slug})=>vraag('zaak-nieuw',{naam,slug});
export const nieuweCoach=gegevens=>vraag('coach-nieuw',gegevens);
export const wijzigCoach=gegevens=>vraag('coach-wijzig',gegevens);
export const wisCode=userId=>vraag('code-wissen',{userId});
export const laadKlanten=()=>vraag('klanten');
// Een selectie klanten een zaak, een eigen coach en extra coaches geven (zie beheer-handler.mjs, klanten-toewijzen).
export const wijsKlantenToe=gegevens=>vraag('klanten-toewijzen',gegevens);
// Een korte link uit een naam: kleine letters, cijfers en streepjes ("Fitters Gym" wordt "fitters-gym").
export const korteLink=naam=>String(naam||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40).replace(/-+$/,'');
