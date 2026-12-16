// Brug van de app naar het kookboek. Vraagt de server om een eenmalige inlogtoken en stuurt de
// klant door; mislukt dat, dan blijft de gewone weg open: het inlogscherm van het kookboek.
import {requireSession} from '../../services/index.js';
import {supabase} from '../../supabase.js';
import {mountShell,escapeHtml as e} from '../../ui/shell.js';
import {KOOKBOEK_URL,handoffAdresGeldig,handoffMelding} from './kookboek-model.js';
// Taalkeuze (fase 3, 19/11/2026): de teksten van de brug volgen de taal van de klant. De meldingen staan in het
// Nederlands in kookboek-model.js en worden hier bij het tonen vertaald. Het kookboek zelf is een andere app.
import {t,vertaalPagina} from '../../ui/taal.js';
await mountShell({role:'client',active:'vandaag'});
vertaalPagina(document);
const kop=document.querySelector('.kookboek-brug h1'),stand=document.getElementById('kookboek-stand'),root=document.getElementById('content');
// Als beginscherm-app (PWA) opent iOS een ander domein in een aparte weergave met een Klaar-knop
// en blijft deze pagina staan. Dan moet ze na Klaar iets zinnigs tonen, geen dode zin.
const alsApp=()=>navigator.standalone===true||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches);
const knoppen=(eerste)=>`<div class="kookboek-acties">${eerste}<a class="knop knop--stil" href="/app/">${t('Terug naar vandaag')}</a></div>`;
function terugval(code){
 const m=handoffMelding(code);
 if(kop)kop.textContent=t(m.titel);
 stand.textContent='';
 root.innerHTML=`<p class="stil kookboek-uitleg">${e(t(m.uitleg))}</p>${knoppen(`<a class="knop" id="kookboek-open" href="${KOOKBOEK_URL}/login.html" rel="noopener">${t('Open het kookboek')}</a>`)}`;
}
function terugkeer(){
 if(kop)kop.textContent=alsApp()?t('Het kookboek staat open.'):t('Je bent ingelogd.');
 stand.textContent=alsApp()?t('Het kookboek opende in een apart venster. Sluit je dat met Klaar, dan kom je hier terug.'):t('Het kookboek opent nu.');
 root.innerHTML=knoppen(`<a class="knop" id="kookboek-opnieuw" href="/app/kookboek.html">${t('Kookboek opnieuw openen')}</a>`);
}
async function start(){
 try{
  const s=await requireSession();if(!s)return;
  const {data}=await supabase.auth.getSession();
  const token=data?.session?.access_token;
  if(!token){terugval('AUTH_REQUIRED');return;}
  const antwoord=await fetch('/api/v2/kookboek/handoff',{method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
  const inhoud=await antwoord.json().catch(()=>({}));
  if(!antwoord.ok||!inhoud?.ok||!handoffAdresGeldig(inhoud.data?.url)){terugval(inhoud?.error?.code||'MISLUKT');return;}
  // De knoppen staan er vóór de navigatie: in Safari is de pagina zo weg, in de PWA ziet de klant
  // ze zodra hij met Klaar terugkomt. replace: "terug" in Safari komt op Vandaag, niet op deze brug.
  terugkeer();
  location.replace(inhoud.data.url);
 }catch{terugval(navigator.onLine===false?'OFFLINE':'MISLUKT');}
}
await start();
