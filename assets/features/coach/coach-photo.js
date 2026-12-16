import {requireSession,listClients,listAllRecords} from '../../services/index.js';
import {previewMealPhoto} from '../../services/media.js';
import {mountShell,escapeHtml as e,formatDate,renderError} from '../../ui/shell.js';
import {readPhotoPreview} from '../client/photo-model.js';
import {parseCoachPhotoQuery,resolveCoachPhoto,previewDeadline} from './coach-photo-model.js';
await mountShell({role:'coach',active:'klanten'});
const root=document.getElementById('coach-photo');
let objectUrl=null,timer=null,controller=null,generation=0,hidden=false;
function clearPreview(){clearTimeout(timer);timer=null;controller?.abort();controller=null;const image=document.getElementById('coach-photo-image');if(image){image.removeAttribute('src');image.hidden=true;}if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}}
window.addEventListener('pagehide',()=>{hidden=true;generation++;clearPreview();});
window.addEventListener('pageshow',event=>{hidden=false;if(event.persisted){const button=document.getElementById('coach-photo-refresh');if(button)button.disabled=false;const message=document.getElementById('coach-photo-message');if(message)message.textContent='Vraag opnieuw een tijdelijk privévoorbeeld aan.';}});
try{
 const session=await requireSession({coach:true});
 if(session){
  if(!['coach','admin'].includes(session.role))throw Error('Log in met je coachaccount.');
  const query=parseCoachPhotoQuery(new URLSearchParams(location.search));
  const clients=await listClients(),client=clients.find(client=>client.id===query.userId);
  if(!client)throw Error('Deze klant bestaat niet of je hebt geen toegang.');
  document.getElementById('photo-client').textContent=client.voornaam||client.email;
  const back=document.getElementById('photo-back');back.href=`/coach/klant.html?id=${encodeURIComponent(query.userId)}#nutrition`;back.textContent='← Voeding van deze klant';
  const rows=await listAllRecords('nutrition_logs',{userId:query.userId,from:query.date,to:query.date});
  const {row,item,assetId}=resolveCoachPhoto(rows,query,clients,session);
  const meals={ontbijt:'Ontbijt',lunch:'Lunch',diner:'Diner',snack:'Snack'};
  const value=key=>item[key]===null||item[key]===undefined||String(item[key]).trim()===''?'Niet geregistreerd':String(item[key]);
  root.innerHTML=`<div class="coach-photo-layout"><figure class="coach-photo-frame"><img id="coach-photo-image" alt="Privéfoto van ${e(item.name||'de maaltijd')}" hidden><figcaption>Privévoorbeeld voor bevoegde coaches. Het voorbeeld verdwijnt uiterlijk na 60 seconden.</figcaption><p id="coach-photo-message" class="coach-photo-message" role="status"></p><div class="coach-photo-actions"><button class="knop knop--stil" id="coach-photo-refresh" type="button">Privévoorbeeld opnieuw bekijken</button></div></figure><section class="coach-photo-details"><p class="eyebrow">Opgeslagen maaltijdgegevens</p><h2>${e(item.name||'Maaltijd')}</h2><p class="stil">${e(formatDate(row.log_date))} · ${e(meals[row.data.maaltijd]||'Maaltijd')}</p><dl class="coach-values">${Object.entries({grams:'Gewicht (g)',kcal:'Calorieën (kcal)',eiwit:'Eiwit (g)',vet:'Vet (g)',kh:'Koolhydraten (g)',vezels:'Vezels (g)'}).map(([key,label])=>`<div><dt>${label}</dt><dd>${e(value(key))}</dd></div>`).join('')}</dl></section></div>`;
  const button=document.getElementById('coach-photo-refresh'),message=document.getElementById('coach-photo-message');
  async function preview(){
   const request=++generation;clearPreview();button.disabled=true;message.textContent='Privévoorbeeld laden…';
   try{
    // Asset identity comes only from the authorized persisted meal, never query or photoPath.
    const signed=await previewMealPhoto(assetId);if(request!==generation||hidden)return;
    const deadline=previewDeadline(signed.expires_at);
    controller=new AbortController();timer=setTimeout(()=>{if(request!==generation)return;generation++;clearPreview();button.disabled=false;message.textContent='Het privévoorbeeld is verlopen. Je kunt het opnieuw bekijken.';},deadline-Date.now());
    const response=await fetch(signed.url,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
    const blob=await readPhotoPreview(response);if(request!==generation||hidden)return;
    if(Date.now()>=deadline)throw Error('Het privévoorbeeld is verlopen. Vraag opnieuw een voorbeeld aan.');
    objectUrl=URL.createObjectURL(blob);const image=document.getElementById('coach-photo-image');image.onerror=()=>{if(request!==generation)return;clearPreview();message.innerHTML=renderError('De afbeelding kon niet worden getoond. Vraag een nieuw privévoorbeeld aan.');};image.src=objectUrl;image.hidden=false;message.textContent='Tijdelijk privévoorbeeld. Alleen bekijken.';
   }catch(error){if(request===generation&&!hidden){clearPreview();message.innerHTML=renderError(`Foto bekijken mislukt: ${error.message}`);}}
   finally{if(request===generation&&!hidden)button.disabled=false;}
  }
  button.onclick=preview;if(!hidden)await preview();
 }
}catch(error){root.innerHTML=renderError(error.message);document.getElementById('photo-client').textContent='';}
