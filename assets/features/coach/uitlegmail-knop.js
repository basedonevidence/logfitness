// Knop "Uitlegmail sturen" op de klantfiche (26/11/2026, bouwplan stap 4): stuurt de klant opnieuw de mail met hoe hij
// inlogt en de app op zijn beginscherm zet. De server stuurt alleen naar een klant die deze coach mag beheren.
import {stuurUitlegmail,MAIL_MELDING} from '../../services/coach-client.js';
import {toast} from '../../ui/shell.js';
const knop=document.getElementById('uitlegmail-knop');
const klantId=new URLSearchParams(location.search).get('id');
if(knop&&klantId){
 knop.hidden=false;
 knop.addEventListener('click',async()=>{
  if(knop.disabled)return;
  knop.disabled=true;
  try{const uitkomst=await stuurUitlegmail(klantId);toast(MAIL_MELDING[uitkomst]||'De mail is niet verstuurd.',uitkomst==='verstuurd'?{}:{error:true});}
  catch(error){toast(error.message,{error:true});}
  finally{knop.disabled=false;}
 });
}
