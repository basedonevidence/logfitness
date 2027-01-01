import {askAi} from '../../services/ai.js';
import {mealTotals} from '../../services/meal-model.js';
import {outbox,listAllRecords,today} from '../../services/index.js';
import {uploadMealPhoto,previewMealPhoto,deleteMealPhoto,attachMealPhoto} from '../../services/media.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {validateMealPhoto,mealPhotoPayload,readPhotoPreview,photoTriggerState} from './photo-model.js';
import {werkIngredientBij,kanIngredientErbij,voegIngredientToe,fotoItems} from './meal-review-model.js';
import {eisMaaltijdAi} from './ai-toestemming.js';
import {ingredientCards,mealChooser,macroRegel,ingredientKnop,kiesNaastBlad,toonLijstTerug} from './meal-review.js';
import {kcalTekst} from './macro-tekst.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {terugKnop,openBlad,sluitBlad,focusInBlad} from './blad-stap.js';
import {bijTikNaast} from '../../ui/tik-naast.js';
// Taalkeuze (fase 2): alle tekst van dit blad gaat door t(); in het Nederlands geeft die exact dezelfde tekst terug.
// De stap (`stage`) houdt de tekst in de gekozen taal bij en wordt ook zo vergeleken: de taal ligt vast per pagina.
import {t,meervoud} from '../../ui/taal.js';
const trashIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',retakeIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h3l2-3h6l2 3h3v14H4z"/><circle cx="12" cy="13" r="4"/></svg>';
// Waar de knop "Ingrediënt toevoegen" heen gaat op een pagina zonder eigen zoekvenster.
export const INGREDIENT_ADRES='/app/voeding.html?foto=ingredient';
export function createPhotoFlow({session,trigger,datum=null,maaltijd=null,onSaved,onFout=()=>{},onDeleted=()=>{},onPaused=()=>{},kiesIngredient=null,ingredientNaam,vorig=null}) {
 // datum: optionele functie/string — de pagina kan een gekozen dag meegeven (dag-wissel).
 const kiesDatum=()=>(typeof datum==='function'?datum():datum)||today();
 // maaltijd: optionele functie/string — de plus van een maaltijd geeft de keuze door;
 // zonder keuze geldt het uur van de dag. Een hervat concept houdt zijn eigen maaltijd.
 // kiesIngredient: optionele functie van de pagina — opent haar zoekvenster en geeft het gekozen ingrediënt (of null).
 // Zonder gaat de knop onder de lijst met dezelfde foto naar de voedingspagina (INGREDIENT_ADRES). ingredientNaam: hoe de naam van zo'n
 // ingrediënt op de kaart komt (in het Engels de Engelse naam uit de voedingslijst).
 // vorig: het blad van de pagina waar dit als stap op ligt (de plus van een maaltijd): naam() is wat er op de knop terug
 // staat, id de laag die eronder ligt, sluit() sluit ze mee als de klant op het kruisje tikt. Zonder staat er alleen een kruisje.
 // onFout: bewaren lukte niet en de klant sloot het blad al; de pagina zegt het dan.
 const kiesMaaltijd=()=>(typeof maaltijd==='function'?maaltijd():maaltijd)||defaultMeal();
 const storageKey=`mdk2-photo-${session.user.id}-draft`;
 const fresh=()=>({version:1,userId:session.user.id,requestId:crypto.randomUUID(),asset:null,mealId:null,attached:false,payload:null,remember:true,form:{datum:kiesDatum(),maaltijd:kiesMaaltijd(),name:'',grams:'',kcal:'',eiwit:'',vet:'',kh:'',vezels:''}});
 function defaultMeal(){const hour=Number(new Intl.DateTimeFormat('en-GB',{hour:'numeric',hourCycle:'h23',timeZone:'Europe/Brussels'}).format(new Date()));return hour<11?'ontbijt':hour<16?'lunch':hour<21?'diner':'snack';}
 let state=fresh(),file=null,busy=false,stage='',error='',previewUrl='',previewTimer,previousOverflow='',vergrendeld=false,confirmingDelete=false,kiezend=false,plaats=false;
 // Geen capture-attribuut: dat dwingt op iOS de camera af. Zonder krijgt de klant de keuze
 // tussen zijn bibliotheek, de camera en een bestand, en kan hij dus ook een schermafbeelding
 // van een etiket of een menukaart meesturen.
 const input=document.createElement('input');input.id='photo-file';input.type='file';input.accept='image/*';input.hidden=true;
 const dialog=document.createElement('dialog');dialog.id='photo-dialog';dialog.className='photo-sheet';dialog.setAttribute('aria-labelledby','photo-title');volgToetsenbord(dialog);
 // The camera button itself carries an unfinished photo as 'Foto (1)'. This element only surfaces an unreadable draft.
 const recovery=document.createElement('button');recovery.type='button';recovery.className='photo-recovery action-link';recovery.hidden=true;const omhulsel=trigger.closest('.acties');if(omhulsel)omhulsel.before(recovery);else trigger.parentElement?.prepend(recovery);
 const hint=document.createElement('p');hint.className='photo-pending-hint';hint.setAttribute('role','status');hint.hidden=true;(trigger.closest('.acties')||trigger.parentElement)?.prepend(hint);
 const idleLabel=trigger.innerHTML,triggerIcon=trigger.querySelector('svg')?.outerHTML||'';
 let broken=false,pausedNotified=false;
 document.body.append(input,dialog);
 const $=id=>dialog.querySelector(`#${id}`);
 function persist(){localStorage.setItem(storageKey,JSON.stringify(state));}
 function syncTrigger(){
  const view=photoTriggerState(state,busy);
  trigger.classList.toggle('has-pending-photo',view.pending);
  if(view.pending){trigger.innerHTML=`${triggerIcon} ${view.label} <span class="photo-badge" aria-hidden="true">${view.badge}</span>`;trigger.setAttribute('aria-label',view.name);}
  else{trigger.innerHTML=idleLabel;trigger.removeAttribute('aria-label');}
  // Busy never disables the button: a tap while processing reopens the sheet, and focus can return here.
  trigger.disabled=broken;trigger.setAttribute('aria-busy',String(busy));
  if(!view.pending)pausedNotified=false;
  hint.textContent=view.description;hint.hidden=broken||!(view.pending&&!dialog.open&&!busy);
 }
 function notifyPaused(){
  if(dialog.open||busy||broken||pausedNotified||!photoTriggerState(state).pending)return;
  pausedNotified=true;onPaused();
 }
 function clearPreview(){clearTimeout(previewTimer);if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl='';}
 const naamVanVorig=()=>vorig?.naam()||'';
 function open({meteen=false}={}){if(!dialog.open){previousOverflow=document.body.style.overflow;vergrendeld=true;openBlad(dialog,{stap:Boolean(naamVanVorig()),meteen});document.body.style.overflow='hidden';}hint.hidden=true;focusInBlad(dialog.querySelector('[data-close]'));}
 // De pagina krijgt haar scrollstand meteen terug, niet pas bij de sluitgebeurtenis: ze sluit daarna misschien zelf nog een blad.
 function geefVrij(){if(!vergrendeld)return;vergrendeld=false;document.body.style.overflow=previousOverflow;}
 function close({terug=false}={}){geefVrij();sluitBlad(dialog,{terug});}
 // Eén stap terug: naar het blad waar de klant vandaan komt. Een foto die nog niet bewaard is, blijft daar klaarstaan.
 // Terwijl de maaltijd bewaard wordt, kan dat even niet. Het kruisje werkt altijd en sluit ook wat eronder ligt.
 const bewaart=()=>busy&&stage===t('Opslaan…');
 const stapTerug=()=>{if(!bewaart())close({terug:true});};
 const kruis=()=>{close();vorig?.sluit();};
 dialog.addEventListener('close',()=>{/* Maakte het blad alleen plaats voor het zoekvenster (ingredientErbij), dan is het niet echt gesloten. */if(plaats){plaats=false;return;}geefVrij();confirmingDelete=false;syncTrigger();notifyPaused();if(!trigger.closest('.modal-achter:not(.actief)'))trigger.focus({preventScroll:true});});
 dialog.addEventListener('cancel',event=>{if(event.target===dialog){event.preventDefault();stapTerug();}});
 bijTikNaast(dialog,stapTerug);
 dialog.addEventListener('click',event=>{if(event.target.closest('.blad-terug'))stapTerug();});
 function sums(){const totalen=mealTotals(state.ai);Object.assign(state.form,totalen);return totalen;}
 function updateItem(index,key,value){
  // Dezelfde herberekening als de tekstinvoer; in plaats van vervangen werken we het
  // bestaande object bij, zodat verwijzingen elders blijven kloppen.
  const item=werkIngredientBij(state.ai.items[index],key,value);
  if(item.toegevoegd)item.edited=true;
  sums();persist();
  // Update amounts in place so dragging and typing never lose focus.
  const card=dialog.querySelector(`[data-ingredient="${index}"]`);
  card.querySelector('[data-kcal]').textContent=kcalTekst(item.kcal);
  card.querySelector('[data-macros]').textContent=macroRegel(item);
  card.querySelectorAll('[data-field]').forEach(el=>{if(el!==document.activeElement)el.value=item[el.dataset.field];});
  $('photo-total').textContent=kcalTekst(state.form.kcal);
 }
 const ingredients=()=>ingredientCards(state.ai.items,ingredientNaam);
 function photoActions(){
  if(busy||state.payload||state.mealId)return '';
  if(confirmingDelete)return `<div class="photo-delete-confirm" role="group" aria-labelledby="photo-delete-title"><p id="photo-delete-title">${state.ai?t('<strong>Foto verwijderen?</strong> Alleen deze foto en de herkende porties gaan weg. Er is nog geen maaltijd opgeslagen.'):t('<strong>Foto verwijderen?</strong> Alleen deze foto gaat weg. Er is nog geen maaltijd opgeslagen.')}</p><div class="photo-actions"><button class="knop" type="button" id="photo-delete-confirm">${t('Ja, foto verwijderen')}</button><button class="knop knop--stil" type="button" id="photo-delete-cancel">${t('Behouden')}</button></div></div>`;
  const hasPhoto=!!state.asset||!!previewUrl;
  return `<div class="photo-photo-actions"><button type="button" class="photo-action" id="photo-discard">${retakeIcon} ${hasPhoto?t('Andere foto kiezen'):t('Foto kiezen')}</button>${hasPhoto?`<button type="button" class="photo-action photo-action--delete" id="photo-delete">${trashIcon} ${t('Foto verwijderen')}</button>`:''}</div>`;
 }
 function render(){
  const reviewing=!!state.ai&&!busy&&!state.payload&&!state.mealId;
  const title=busy?stage:state.mealId?t('Foto koppelen'):state.payload?t('Opslag bevestigen'):state.ai?t('Bevestig porties'):error?t('Foto verwerken'):t('Even geduld');
  const bezigTekst=stage===t('Uploaden…')?t('Je foto wordt geüpload…'):stage===t('Herkennen…')?t('Je foto wordt herkend…'):stage===t('Verwijderen…')?t('Je foto wordt verwijderd…'):t('Je foto wordt opgeslagen…');
  dialog.innerHTML=`<div class="photo-handle" aria-hidden="true"></div>${terugKnop(naamVanVorig(),{onder:vorig?.id,uit:bewaart()})}<button type="button" class="photo-close" data-close data-sluit aria-label="${t('Sluiten')}">×</button><p class="eyebrow">${reviewing?meervoud(state.ai.items.length,'Stap 3 / 3 · {n} item gevonden','Stap 3 / 3 · {n} items gevonden'):busy&&stage===t('Uploaden…')?t('Stap 1 / 3'):busy&&stage===t('Herkennen…')?t('Stap 2 / 3'):t('Je maaltijd')}</p><h2 id="photo-title" tabindex="-1">${e(title)}</h2>${previewUrl?`<img class="photo-preview" src="${e(previewUrl)}" alt="${t('Je maaltijdfoto')}">`:''}${photoActions()}<p id="photo-message" role="${error?'alert':'status'}" ${error?'class="error-state"':''}>${e(error||(busy?bezigTekst:''))}</p>${reviewing?`<form id="photo-form">${ingredients()}${kanIngredientErbij(state.ai.items)?ingredientKnop():''}<p class="photo-estimate">${t('Geschatte waarden. Controleer de porties.')}</p>${mealChooser(state.form.maaltijd)}<label class="remember-meal"><input id="photo-remember" type="checkbox" ${state.remember!==false?'checked':''}> ${t('Bewaar in Mijn maaltijden')}</label><div class="photo-save-bar"><button class="knop" id="photo-save" type="submit">${t('Toevoegen aan dag')} <span id="photo-total">${kcalTekst(sums().kcal)}</span></button></div></form>`:''}${!busy&&!reviewing?'<button class="knop" type="button" id="photo-retry">'+t('Opnieuw proberen')+'</button>':''}`;
  dialog.setAttribute('aria-busy',String(busy));
  dialog.querySelector('[data-close]').onclick=kruis;
  $('photo-retry')?.addEventListener('click',()=>state.payload||state.mealId?save():processPhoto());
  $('photo-discard')?.addEventListener('click',retake);
  $('photo-delete')?.addEventListener('click',()=>{confirmingDelete=true;error='';render();$('photo-delete-cancel')?.focus({preventScroll:true});});
  $('photo-delete-cancel')?.addEventListener('click',()=>{confirmingDelete=false;render();$('photo-delete')?.focus({preventScroll:true});});
  $('photo-delete-confirm')?.addEventListener('click',discardPhoto);
  $('photo-form')?.addEventListener('submit',event=>{event.preventDefault();save();});
  $('photo-remember')?.addEventListener('change',event=>{state.remember=event.target.checked;persist();});
  dialog.querySelectorAll('[name=meal]').forEach(radio=>radio.onchange=()=>{state.form.maaltijd=radio.value;persist();dialog.querySelectorAll('.photo-meal').forEach(el=>el.classList.toggle('selected',el.contains(radio)));});
  dialog.querySelectorAll('[data-item]').forEach(el=>el.oninput=()=>{const key=el.dataset.field;if(key!=='name'&&(!el.value||!el.validity.valid))return;updateItem(Number(el.dataset.item),key,key==='name'?el.value:Number(el.value));});
  dialog.querySelector('[data-ingredient-erbij]')?.addEventListener('click',ingredientErbij);
  dialog.querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>{if(state.ai.items.length===1){error=t('Houd minstens één ingrediënt over of neem de foto opnieuw.');render();return;}state.ai.items.splice(Number(el.dataset.remove),1);sums();persist();render();});
  syncTrigger();
 }
 // Een ingrediënt erbij (meal-review-model.js). Het blad maakt plaats voor het zoekvenster van de pagina en komt
 // terug zodra de klant gekozen heeft of het zoeken sluit: dezelfde lijst, met het nieuwe ingrediënt erbij.
 // Op een pagina zonder zoekvenster (het MDK’tje, de check-in, de fotopagina; 4/12/2026, wens van Maxime) gaat de klant
 // met dezelfde foto naar de voedingspagina: de lijst staat in het concept, en daar opent ze met het zoekvenster erbij.
 async function ingredientErbij(){
  if(kiezend||busy||!state.ai||state.payload||state.mealId||!kanIngredientErbij(state.ai.items))return;
  if(!kiesIngredient){persist();location.assign(INGREDIENT_ADRES);return;}
  kiezend=true;error='';const plek=dialog.scrollTop;
  // De pagina krijgt haar eigen scrollstand terug voor haar zoekvenster die overneemt; de sluitgebeurtenis doet dat nu niet.
  // Het zoekvenster toont waar de klant vandaan komt: "‹ Bevestig porties".
  if(dialog.open){plaats=true;geefVrij();}
  const gekozen=await kiesNaastBlad(dialog,()=>kiesIngredient(t('Bevestig porties')));
  kiezend=false;
  let nieuw=-1;
  if(gekozen&&state.ai&&!state.payload&&!state.mealId){
   try{state.ai.items=voegIngredientToe(state.ai.items,gekozen);nieuw=state.ai.items.length-1;error='';sums();persist();}
   catch(err){error=err.message;}
  }
  render();open({meteen:true});toonLijstTerug(dialog,plek,nieuw);
 }
 async function loadPreview(){
  if(previewUrl||!state.asset)return;
  try{const preview=await previewMealPhoto(state.asset.id),response=await fetch(preview.url,{cache:'no-store',credentials:'omit'});if(!response.ok)return;const blob=await readPhotoPreview(response);clearPreview();previewUrl=URL.createObjectURL(blob);render();previewTimer=setTimeout(()=>{clearPreview();dialog.querySelector('.photo-preview')?.remove();},60000);}catch{/* A missing preview never prevents recovery of a saved upload. */}
 }
 async function processPhoto(){
  if(busy)return;busy=true;error='';
  try{
   // Heeft de klant de AI-herkenning uitgezet (pagina Meer), dan wordt de foto niet geüpload en niet verstuurd.
   if(!state.ai)await eisMaaltijdAi(session.user.id,listAllRecords);
   if(!state.asset){stage=t('Uploaden…');render();validateMealPhoto(file);const asset=await uploadMealPhoto(file,{requestId:state.requestId});if(!asset?.id||!asset.path||!['ready','attached'].includes(asset.state))throw Error(t('De upload is nog niet bevestigd.'));state.asset={id:asset.id,path:asset.path,state:asset.state};persist();}
   if(!state.ai){stage=t('Herkennen…');render();state.aiRequestId||=crypto.randomUUID();persist();const ai=await askAi('meal',{request_id:state.aiRequestId,asset_id:state.asset.id,consent:true});state.ai=ai;Object.assign(state.form,{name:ai.name,...mealTotals(ai)});persist();}
  }catch(err){if(err.code==='AI_RESTART'||(err.status&&err.status!==409))state.aiRequestId=null;persist();error=err.message;}
  finally{busy=false;render();notifyPaused();}
 }
 async function save(){
  if(busy||state.attached)return;busy=true;stage=t('Opslaan…');error='';
  try{
   // Eerst helemaal opbouwen, dan pas vastleggen: klopt een ingrediënt niet, dan blijft de lijst open om het te verbeteren.
   if(!state.payload){const payload=mealPhotoPayload(state.form,state.asset,{zonderGewicht:state.ai.items.some(item=>item.grams==null)});payload.name=state.form.name;payload.remember=state.remember!==false;payload.items=fotoItems(state.ai.items,state.ai.confidence);state.payload=payload;persist();}
   render();
   if(!state.mealId){const rows=await listAllRecords('nutrition_logs',{userId:session.user.id,from:state.payload.datum,to:state.payload.datum});const existing=rows.find(row=>row.data?.asset_id===state.asset.id);const saved=existing||await outbox.submit('nutrition_logs',{user_id:session.user.id,log_date:state.payload.datum,data:state.payload},`photo-meal-${state.requestId}`);state.mealId=saved.id;state.payload=saved.data;persist();}
   await attachMealPhoto(state.asset.id,state.mealId);state.attached=true;
   try{persist();outbox.acknowledge(session.user.id,outbox.key(session.user.id,`photo-meal-${state.requestId}`));}catch{/* The server receipt remains authoritative if browser storage fills up. */}
   // Sloot de klant het blad al, dan raakt dit niet wat hij intussen opende.
   const keek=dialog.open;close();if(keek)vorig?.sluit();clearPreview();
  }catch(err){error=t('Opslaan nog niet volledig bevestigd: {fout}. Probeer opnieuw; je maaltijd wordt niet dubbel toegevoegd.',{fout:err.message});if(!dialog.open)onFout(error);}
  finally{busy=false;render();notifyPaused();}
  if(state.attached)await onSaved(state.payload);
 }
 async function discardPhoto(){
  // Only an unsaved photo can be discarded here. A saved meal keeps its own explicit deletion flow.
  if(busy||state.payload||state.mealId)return;busy=true;stage=t('Verwijderen…');error='';render();
  try{if(state.asset)await deleteMealPhoto(state.asset.id);}
  catch(err){busy=false;confirmingDelete=false;error=t('Foto verwijderen mislukt: {fout}. Je foto is nog niet weg; probeer opnieuw.',{fout:err.message});render();return;}
  state=fresh();file=null;confirmingDelete=false;busy=false;pausedNotified=false;clearPreview();
  try{localStorage.removeItem(storageKey);}catch{/* A fresh state without asset never re-enters recovery. */}
  close({terug:true});render();await onDeleted();
 }
 async function retake(){
  // Keep camera launch within this tap. Delete the old unconfirmed asset only
  // after a new capture succeeds; cancelling the camera retains the draft.
  input.value='';input.click();
 }
 input.onchange=()=>kies(input.files[0]);
 // Dezelfde weg voor een foto uit de kiezer en voor een foto die een andere plek aanlevert (de chat met het MDK’tje).
 async function kies(next){
  if(!next||busy)return;
  try{validateMealPhoto(next);}catch(err){error=err.message;render();open();return;}
  if(state.payload&&!state.attached){error=t('Bevestig eerst de opslag van je vorige maaltijd.');render();open();return;}
  busy=true;
  try{if(state.asset&&!state.attached)await deleteMealPhoto(state.asset.id);state=fresh();pausedNotified=false;file=next;state.fileMeta=validateMealPhoto(file);persist();clearPreview();previewUrl=URL.createObjectURL(file);error='';busy=false;stage=t('Uploaden…');render();open();await processPhoto();}
  catch(err){busy=false;error=err.message;render();open();}
 }
 async function resume(){error='';render();open();await loadPreview();if(!state.ai&&!state.payload&&!state.mealId)await processPhoto();}
 trigger.addEventListener('click',()=>{if(broken)return;if(busy){open();return;}if(photoTriggerState(state).pending){resume();return;}input.value='';input.click();});
 try{const raw=localStorage.getItem(storageKey);if(raw){const saved=JSON.parse(raw);if(saved.version!==1||saved.userId!==session.user.id||!saved.form)throw Error(t('Je fotoconcept kan niet worden hersteld. Bekijk je wachtende registraties via Meer.'));state=saved;}syncTrigger();}
 catch(err){broken=true;recovery.hidden=false;recovery.textContent=err.message;recovery.onclick=()=>location.assign('/app/meer.html');syncTrigger();}
 window.addEventListener('pagehide',clearPreview);
 // verwerkBestand: start met een foto die al gekozen is. hervat: opent een foto die nog klaarstaat (true), of zegt
 // dat er geen is (false).
 // hervatIngredient: opent de lijst die nog klaarstaat en meteen het zoekvenster erbij (true), of zegt dat er geen
 // lijst is om aan te vullen (false).
 function hervatIngredient(){
  if(broken||busy||!kiesIngredient||!state.ai||state.payload||state.mealId||!kanIngredientErbij(state.ai.items))return false;
  error='';render();open();loadPreview();ingredientErbij();return true;
 }
 // bezig: er loopt nog iets met de vorige foto (uploaden, herkennen of bewaren); een nieuwe foto kan er dan niet bij.
 return {openCamera:()=>trigger.click(),verwerkBestand:kies,bezig:()=>busy,hervat:()=>{if(broken||!(busy||photoTriggerState(state).pending))return false;if(busy)open();else resume();return true;},hervatIngredient};
}
