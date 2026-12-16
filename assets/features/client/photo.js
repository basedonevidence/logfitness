import {requireSession} from '../../services/index.js';
import {mountShell,renderError} from '../../ui/shell.js';
import {createPhotoFlow} from './photo-flow.js';
import {t,vertaalPagina} from '../../ui/taal.js';
await mountShell({active:'voeding'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, kop) hier haar vertaling. In het Nederlands
// gebeurt er niets en geeft t() exact de Nederlandse tekst terug.
vertaalPagina(document);
const root=document.getElementById('photo-content');
try{
 const session=await requireSession();
 if(session){
  const params=new URLSearchParams(location.search);
  if(params.has('log')){const {mountSavedMealPhoto}=await import('./saved-photo.js');await mountSavedMealPhoto({root,session,params});}
  else {root.innerHTML=`<div class="acties"><button id="take-photo" class="knop" type="button">${t('Foto toevoegen')}</button></div><p class="photo-estimate">${t('Een verse foto of een schermafbeelding uit je bibliotheek. De app herkent hem; jij bevestigt de porties.')}</p><a class="photo-footer" href="/app/voeding.html">${t('← Naar je voeding')}</a>`;createPhotoFlow({session,trigger:document.getElementById('take-photo'),onSaved:()=>location.replace('/app/voeding.html?foto=opgeslagen')});}
 }
}catch(error){root.innerHTML=renderError(error.message);}
