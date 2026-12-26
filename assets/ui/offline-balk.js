// De balk "Geen verbinding" in de klant-app (08/12/2026). Toont de datalaag een kopie van het toestel in plaats van
// het antwoord van de server (assets/services/kopie.js), dan zegt deze balk dat en van wanneer de kopie is. Komt de
// verbinding terug, dan wordt de balk een knop om te verversen: de pagina herlaadt nooit vanzelf, want de klant kan
// midden in een training zitten.
import {t,locale} from './taal.js';
export const wanneerTekst=(op,taalcode=locale())=>new Date(op).toLocaleString(taalcode,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'});
export const kopieTekst=op=>t('Geen verbinding. Je ziet de stand van {wanneer}.',{wanneer:wanneerTekst(op)});
const NAKOMER_MS=8000;
export function startOfflineBalk({venster=window,doc=document,nu=()=>Date.now()}={}){
 let balk=null,terugOp=-Infinity;
 const ververs=()=>{
  balk.textContent='';
  const knop=doc.createElement('button');knop.type='button';knop.className='offline-balk-knop';knop.textContent=t('Je hebt weer verbinding. Tik om te verversen.');
  knop.addEventListener('click',()=>venster.location.reload());
  balk.append(knop);
 };
 const toon=op=>{
  if(!Number.isFinite(op))return;
  if(!balk){
   balk=doc.createElement('div');balk.className='offline-balk';balk.setAttribute('role','status');
   const anker=doc.querySelector('.mdk-brandbar');
   if(anker)anker.after(balk);else doc.body.prepend(balk);
  }
  // Een aanvraag van vlak voor de verbinding terugkwam, kan nu pas op de kopie uitkomen: de knop blijft dan staan.
  if(nu()-terugOp<NAKOMER_MS)ververs();else balk.textContent=kopieTekst(op);
 };
 venster.addEventListener('mdk-kopie',gebeurtenis=>toon(gebeurtenis.detail?.op));
 venster.addEventListener('online',()=>{terugOp=nu();if(balk)ververs();});
 venster.addEventListener('offline',()=>{terugOp=-Infinity;});
 // Een pagina kan haar gegevens al gelezen hebben voor de schil klaar is.
 if(Number.isFinite(venster.__mdkKopieOp))toon(venster.__mdkKopieOp);
}
