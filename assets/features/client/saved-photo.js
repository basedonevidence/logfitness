import {listAllRecords} from '../../services/index.js';
import {previewMealPhoto,deleteMealWithPhoto} from '../../services/media.js';
import {createPhotoDeleteConfirmation} from './photo-delete-confirmation.js';
import {escapeHtml as e,formatDate,renderError} from '../../ui/shell.js';
import {parseSavedPhotoQuery,resolveSavedMealPhoto,readPhotoPreview,describeMeal} from './photo-model.js';
// Taalkeuze (fase 2): de tekst van deze pagina gaat door t(). De naam van de maaltijd is van de klant (of van de
// AI) en blijft wat ze is; de datum komt in de gekozen taal uit formatDate van de schil.
import {t} from '../../ui/taal.js';

function wireMealDeletion({root,row,assetId,stop}){
 const open=root.querySelector('#saved-meal-delete'),box=root.querySelector('#saved-meal-delete-confirm'),yes=root.querySelector('#saved-meal-delete-yes'),no=root.querySelector('#saved-meal-delete-no'),status=root.querySelector('#saved-meal-delete-status');
 const intent={assetId,logId:row.id};
 const confirmation=createPhotoDeleteConfirmation(({assetId,logId})=>deleteMealWithPhoto(assetId,logId));
 open.onclick=()=>{if(!confirmation.request(intent))return;box.hidden=false;open.hidden=true;status.textContent='';yes.focus({preventScroll:true});};
 no.onclick=()=>{confirmation.cancel();box.hidden=true;open.hidden=false;open.focus({preventScroll:true});};
 yes.onclick=async()=>{
  yes.disabled=true;no.disabled=true;status.textContent=t('Maaltijd en foto verwijderen…');
  try{
   if(!await confirmation.confirm())throw Error(t('Bevestig de verwijdering opnieuw.'));
   stop();location.replace('/app/voeding.html?maaltijd=verwijderd');
  }catch(error){
   confirmation.request(intent);
   status.innerHTML=renderError(t('Verwijderen niet bevestigd: {fout} Probeer dezelfde verwijdering opnieuw.',{fout:error.message}));
   yes.disabled=false;no.disabled=false;
  }
 };
}
export async function mountSavedMealPhoto({root,session,params}){
 let imageUrl=null,timer=null,generation=0;
 function clear(){clearTimeout(timer);timer=null;if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl=null;}const image=root.querySelector('#saved-photo-preview');if(image){image.removeAttribute('src');image.hidden=true;}}
 window.addEventListener('pagehide',()=>{generation++;clear();});
 window.addEventListener('pageshow',event=>{if(event.persisted){const button=root.querySelector('#saved-photo-refresh');if(button)button.disabled=false;const message=root.querySelector('#saved-photo-message');if(message)message.textContent=t('Vraag opnieuw een tijdelijk privévoorbeeld aan.');}});
 root.setAttribute('aria-busy','true');
 document.querySelector('main h1').textContent=t('Je opgeslagen maaltijdfoto.');
 document.querySelector('main header .stil').textContent=t('Bekijk de foto en de gegevens van deze maaltijd.');
 root.innerHTML=`<p class="stil">${t('Je maaltijdfoto laden…')}</p>`;
 try{
  const query=parseSavedPhotoQuery(params);
  const rows=await listAllRecords('nutrition_logs',{userId:session.user.id,from:query.date,to:query.date});
  const {row,item,assetId}=resolveSavedMealPhoto(rows,query,session.user.id);
  const meals={ontbijt:t('Ontbijt'),lunch:t('Lunch'),diner:t('Diner'),snack:t('Snack')};
  const value=key=>item[key]===null||item[key]===undefined||String(item[key]).trim()===''?t('Niet geregistreerd'):String(item[key]);
  root.innerHTML=`<section class="photo-section"><h2>${e(item.name||t('Maaltijd'))}</h2><p>${formatDate(row.log_date)} · ${e(meals[row.data.maaltijd]||t('Maaltijd'))}</p><dl class="saved-photo-fields">${Object.entries({grams:t('Gewicht (g)'),kcal:t('Calorieën (kcal)'),eiwit:t('Eiwit (g)'),vet:t('Vet (g)'),kh:t('Koolhydraten (g)'),vezels:t('Vezels (g)')}).map(([key,label])=>`<div><dt>${label}</dt><dd>${e(value(key))}</dd></div>`).join('')}</dl><p>${t('Dit zijn je opgeslagen maaltijdgegevens. Het privévoorbeeld verloopt binnen 60 seconden.')}</p><img class="photo-preview" id="saved-photo-preview" alt="${item.name?t('Privéfoto bij {naam}',{naam:e(item.name)}):t('Privéfoto bij je opgeslagen maaltijd')}" hidden><div class="photo-message" id="saved-photo-message" role="status"></div><button class="knop knop--stil" type="button" id="saved-photo-refresh">${t('Privévoorbeeld opnieuw bekijken')}</button><div class="photo-delete-zone"><button class="knop knop--stil" type="button" id="saved-meal-delete">${t('Maaltijd en foto verwijderen')}</button><div id="saved-meal-delete-confirm" class="photo-delete-confirm" role="group" aria-labelledby="saved-meal-delete-title" hidden><p id="saved-meal-delete-title"><strong>${t('Hele maaltijd verwijderen?')}</strong> ${e(describeMeal(row,formatDate))} ${t('De foto gaat mee weg en je dagtotalen worden bijgewerkt.')}</p><p class="photo-warning">${t('Alleen de foto verwijderen en de voedingswaarden behouden kan niet. Een eventuele kopie in Mijn maaltijden blijft bewaard.')}</p><div class="photo-actions"><button class="knop" type="button" id="saved-meal-delete-yes">${t('Ja, maaltijd en foto verwijderen')}</button><button class="knop knop--stil" type="button" id="saved-meal-delete-no">${t('Annuleren')}</button></div></div><p id="saved-meal-delete-status" role="status"></p></div></section><a class="photo-footer" href="/app/voeding.html">${t('Terug naar voeding')}</a>`;
  const button=root.querySelector('#saved-photo-refresh'),message=root.querySelector('#saved-photo-message');
  async function preview(){
   const request=++generation;button.disabled=true;message.textContent=t('Privévoorbeeld laden…');
   try{
    clear();const signed=await previewMealPhoto(assetId);
    const response=await fetch(signed.url,{cache:'no-store',credentials:'omit'});const blob=await readPhotoPreview(response);
    if(request!==generation)return;
    const expiresAt=Date.parse(signed.expires_at);if(!Number.isFinite(expiresAt)||expiresAt<=Date.now())throw Error(t('Het privévoorbeeld is verlopen. Vraag opnieuw een voorbeeld aan.'));
    imageUrl=URL.createObjectURL(blob);const image=root.querySelector('#saved-photo-preview');image.src=imageUrl;image.hidden=false;
    image.onerror=()=>{clear();message.innerHTML=renderError(t('Het privévoorbeeld kon niet worden getoond. Vraag een nieuw voorbeeld aan.'));};
    message.textContent=t('Tijdelijk privévoorbeeld. De afbeelding is niet opgeslagen in je browserconcept.');
    timer=setTimeout(()=>{clear();message.textContent=t('Het privévoorbeeld is verlopen. Je kunt het opnieuw bekijken.');},Math.min(60000,expiresAt-Date.now()));
   }catch(error){if(request===generation)message.innerHTML=renderError(t('Foto bekijken mislukt: {fout}',{fout:error.message}));}
   finally{if(request===generation)button.disabled=false;}
  }
  button.onclick=preview;
  wireMealDeletion({root,row,assetId,stop:()=>{generation++;clear();}});
  root.setAttribute('aria-busy','false');await preview();
 }catch(error){root.setAttribute('aria-busy','false');root.innerHTML=renderError(error.message)+`<a class="photo-footer" href="/app/voeding.html">${t('Terug naar voeding')}</a>`;}
}
