import {requireSession,signOut} from '../../services/index.js';
import {supabase} from '../../supabase.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
await mountShell({role:'coach',active:'beheer'});
const root=document.getElementById('account');
// Beheert deze coach het platform of zijn zaak (26/11/2026)? Los gevraagd, zodat de pagina gewoon werkt als die
// kolommen (nog) niet bestaan: dan alleen de rol admin.
async function beheerRol(s){
 if(s.role==='admin')return 'Beheerder';
 try{const {data,error}=await supabase.from('profiles').select('platformbeheerder,zaakbeheerder').eq('id',s.user.id).single();
  if(error||!data)return null;
  return data.platformbeheerder?'Platformbeheerder':data.zaakbeheerder?'Zaakbeheerder':null;}catch{return null;}
}
try{const s=await requireSession({coach:true});if(s){const rol=await beheerRol(s);
 root.innerHTML=`<div class="kaart"><p>${e(s.email)}</p><p class="stil">${e(rol?(s.role==='coach'?`Coach · ${rol}`:rol):'Coach')}</p><p><a href="/coach/login.html?wachtwoord=kiezen">Wachtwoord wijzigen</a></p>${rol?'<p><a href="/beheer/">Naar het beheer</a></p>':''}<button class="knop knop--stil" id="signout">Uitloggen</button></div>`;
 document.getElementById('signout').onclick=async function(){this.disabled=true;try{await signOut();}catch(error){toast(error.message,{error:true});this.disabled=false;}};}}catch(error){root.innerHTML=renderError(error.message);}
