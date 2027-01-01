import {requireSession,listAllRecords,saveRecord,getKompasAccess,saveKompasProgram} from '../../services/index.js';
import {teKiezen,laadIndex} from '../oefening-met-video.js';
import {askAi} from '../../services/ai.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {bijTikNaast} from '../../ui/tik-naast.js';
import {KOMPAS_AI_UIT,toonKompasAiAan} from './kompas-ai-aan.js';
import {vraagStoppen} from './stop-vraag.js';
import {newWorkout,prescribeExercise,filterExercises,moveItem,validateProgramDraft} from '../coach/program-domain.js';
import {openSchema,schemaKlaar,verwissel,toonVak,leesVak} from '../coach/schema-model.js';
import {GSM,schemaGsm,oefeningBeeld} from '../coach/schema-gsm.js';
import {EXPERIENCE,EQUIPMENT,validateIntake,latestKompasPrograms,versionCount,executable,bewaarPoging} from './kompas-model.js';
import {t,taal,meervoud,vertaalPagina} from '../../ui/taal.js';
import {schemaSamenvatting,intakeTekst,doelTekst,statusTekst,schemaFout} from './kompas-tekst.js';
await mountShell({active:'training'});
// Taalkeuze (fase 3, 19/11/2026): koos de klant Engels, dan krijgt de vaste tekst van de pagina (data-t in
// kompas.html) hier haar vertaling, en gaat al wat hieronder getekend wordt door t(). In het Nederlands geeft t()
// exact de tekst terug. De naam van een schema, een training en een oefening, wat de klant typte en wat de AI
// voorstelde blijven zoals ze zijn. De lijsten en meldingen van de modellen vertaalt kompas-tekst.js.
const engels=taal()!=='nl';
vertaalPagina(document);
const root=document.getElementById('kompas'),dialog=document.getElementById('exercise-library');
let session,access,catalog=[],videos=null,rows=[],programs=[],view='list',draft=null,selectedRow=null,dirty=false,busy=false,intake=null,aiRequest=null,adviceRequest=null,advice=null,poging=null,libraryTarget=null;
const adviceKey=()=>`mdk2-kompas-advice-${session.user.id}`;
function status(id,message,error=false){const el=document.getElementById(id);if(!el)return;el.textContent=message;if(error)el.dataset.error='true';else delete el.dataset.error;}
function setBusy(value){busy=value;root.querySelectorAll('button,input,select,textarea').forEach(input=>{if(value){input.dataset.wasDisabled=String(input.disabled);input.disabled=true;}else if(input.dataset.wasDisabled!==undefined){input.disabled=input.dataset.wasDisabled==='true';delete input.dataset.wasDisabled;}});}
// Op een telefoon staat er één ding per scherm (../coach/schema-gsm.js); op een computer blijft alles onder elkaar staan.
const smal=matchMedia(GSM),dagNaam=n=>t('Dag {n}',{n}),nieuweDag=n=>({...newWorkout(),workout_name:dagNaam(n)});
const taalkeuze={t,meervoud,komma:engels?'.':','};
// "‹ Mijn schema’s" uit de bouwer: is er iets gewijzigd wat niet bewaard is, dan vraagt de app het eerst.
async function terugNaarLijst(){if(!dirty||await vraagStoppen('schema'))naarLijst();}
// Zolang die vraag zou komen, staat data-vraagt op main: een veeg naar rechts duwt het scherm dan niet weg. Op gsm ligt een
// training een stap dieper dan het schema, en van daar terug valt er niets te vragen.
const main=document.querySelector('main');
function toonVraagt(){main.toggleAttribute('data-vraagt',view==='edit'&&dirty&&(!gsm.isOpen()||gsm.plaats()===null));}
function naarLijst(){const id=draft?.program_id;draft=null;selectedRow=null;dirty=false;view='list';gsm.sluit();render();scrollTo(0,0);[...root.querySelectorAll('[data-edit]')].find(button=>button.dataset.edit===id)?.focus({preventScroll:true});}
const gsm=schemaGsm({
 root,taal:taalkeuze,klad:()=>draft,index:()=>videos,
 staat:()=>({vuil:dirty,nieuw:!selectedRow}),
 gewijzigd:()=>{dirty=true;toonVraagt();},
 bewaar:bewaarSchema,
 terug:terugNaarLijst,
 terugNaam:()=>t('Mijn schema’s'),
 laatLos:()=>{dirty=false;toonVraagt();},
 vraagStoppen:()=>vraagStoppen('schema'),
 sluitNaam:t('Sluiten'),
 tikNaast:bijTikNaast,
 naamloos:()=>t('Nieuw schema'),
 onder:()=>draft.proposal==='ai'?t('Voorstel van Kompas'):'',
 bibliotheek:(wi,xi)=>openLibrary(wi,xi),
 schemaBlad:{naam:t('Naam wijzigen'),velden:[{veld:'program_name',label:t('Naam')}]},
 trainingBlad:{naam:t('Naam en focus'),velden:[{veld:'workout_name',label:t('Naam')},{veld:'workout_focus',label:t('Focus (optioneel)'),max:1000}]},
 nieuweTraining:nieuweDag,
 meld:schemaFout,
 wisselNaam:t('Wissel oefening'),
 wissel:richting=>{vloeiWissel(root,richting);toonVraagt();},
});
smal.addEventListener('change',()=>{if(dialog.open)dialog.close();if(view!=='edit'||!draft||busy)return;if(smal.matches)collect();else gsm.sluit();render();});
async function reload(){rows=await listAllRecords('programs',{userId:session.user.id});programs=latestKompasPrograms(rows);}
function gate(){
 root.innerHTML=`<section class="kompas-gate"><p><strong>${t('Kompas is nog niet actief voor jouw account.')}</strong></p><p>${t('Je coach kan het voor je aanzetten.')}</p><p><a class="knop" href="/app/programma.html">${t('Naar je trainingen')}</a></p></section>`;
}
function listView(){
 const cards=programs.map(row=>{const p=row.data;return `<article class="kompas-card" data-program="${e(p.program_id)}"><div class="kompas-card-head"><div><strong>${e(p.program_name||t('Naamloos schema'))}</strong><small style="display:block">${e(schemaSamenvatting(p))}${doelTekst(p)?` · ${e(doelTekst(p))}`:''}</small></div>${p.status!=='actief'?`<span class="status-pill" data-status="${e(p.status)}">${e(statusTekst(p.status))}</span>`:''}</div><div class="kompas-actions">${executable(p.status)?`<a class="knop knop--stil" href="/app/programma.html?id=${encodeURIComponent(p.program_id)}">${t('Uitvoeren')}</a>`:''}<button type="button" class="knop knop--stil" data-edit="${e(p.program_id)}">${t('Bewerken')}</button><button type="button" class="knop knop--stil" data-toggle-status="${e(p.program_id)}">${p.status==='pauze'?t('Activeren'):t('Offline halen')}</button></div></article>`;}).join('');
 root.innerHTML=`<section class="kompas-section"><div class="section-heading"><h2>${t('Mijn schema’s')}</h2><span class="stil">${meervoud(programs.length,'{n} schema','{n} schema’s')}</span></div>${cards||`<p class="stil">${t('Nog geen eigen schema.')}</p>`}<div class="kompas-new"><button type="button" class="knop" id="new-program">Nieuw schema maken</button><a class="knop knop--stil" href="/app/vraag.html">Jouw MDK’tje</a></div></section>`;
 // De twee knoppen onderaan staan letterlijk in de opmaak (een test leest ze zo); bij Engels krijgen ze hier hun vertaling.
 if(engels){document.getElementById('new-program').textContent=t('Nieuw schema maken');root.querySelector('.kompas-new a').textContent=t('Jouw MDK’tje');}
 document.getElementById('new-program').onclick=()=>{view='intake';render();};
 root.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>{const row=programs.find(r=>r.data.program_id===button.dataset.edit);if(!row)return;selectedRow=row;draft=openSchema(row.data);dirty=false;intake=draft.intake||null;view='edit';render();});
 root.querySelectorAll('[data-toggle-status]').forEach(button=>button.onclick=async()=>{
  if(busy)return;
  const row=programs.find(r=>r.data.program_id===button.dataset.toggleStatus);if(!row)return;
  // Direct-actief-wereld: offline halen of weer activeren = nieuwe versie met
  // gewisselde status, via hetzelfde opslagpad als de bouwer.
  const payload={...structuredClone(row.data),status:row.data.status==='pauze'?'actief':'pauze',request_id:crypto.randomUUID()};
  delete payload.proposal;
  setBusy(true);button.disabled=true;
  try{await saveKompasProgram(payload);await reload();setBusy(false);render();toast(payload.status==='pauze'?t('Schema offline gehaald. Activeren kan altijd weer.'):t('Schema is weer actief.'));}
  catch(error){setBusy(false);button.disabled=false;toast(schemaFout(error.message),{error:true});}
 });
}
function intakeView(){
 const current=intake||{goal:'',experience:'',days_per_week:3,equipment:[],limitations:'',notes:''};
 root.innerHTML=`<section class="kompas-section"><button type="button" class="bouw-terug" id="back-list" data-veeg><span aria-hidden="true">‹</span><span>${t('Mijn schema’s')}</span></button><h1 class="bouw-titel">${t('Nieuw schema')}</h1><form class="kompas-form" id="intake-form"><div class="kompas-two"><label>${t('Trainingsdagen per week')}<select name="days_per_week">${[1,2,3,4,5,6,7].map(n=>`<option value="${n}" ${Number(current.days_per_week)===n?'selected':''}>${n}</option>`).join('')}</select></label><label>${t('Ervaring')}<select name="experience" required><option value="">${t('Kies je ervaring')}</option>${EXPERIENCE.map(([key,label])=>`<option value="${key}" ${current.experience===key?'selected':''}>${t(label)}</option>`).join('')}</select></label></div><fieldset style="border:0;padding:0;margin:0;min-width:0"><legend>${t('Materiaal')}</legend><div class="kompas-equipment">${EQUIPMENT.map(([key,label])=>`<label><input type="checkbox" name="equipment" value="${key}" ${current.equipment.includes(key)?'checked':''}>${t(label)}</label>`).join('')}</div></fieldset><details class="kompas-beperkingen" ${current.limitations?'open':''}><summary>${t('Beperkingen of klachten (optioneel)')}</summary><label><textarea name="limitations" maxlength="600" placeholder="${t('Bijvoorbeeld: gevoelige onderrug, geen sprongen')}">${e(current.limitations||'')}</textarea></label></details><div class="kompas-form-actions"><button type="submit" class="knop" id="intake-ai" value="ai">${t('Laat Kompas een voorstel maken')}</button><button type="submit" class="knop knop--stil" id="intake-manual" value="manual">${t('Zelf bouwen')}</button></div><p class="kompas-status" id="intake-status" role="status"></p><div id="intake-ai-aan"></div></form></section>`;
 document.getElementById('back-list').onclick=()=>{view='list';render();};
 const form=document.getElementById('intake-form');
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const data=new FormData(form);let parsed;
  try{parsed=validateIntake({goal:current?.goal||'',experience:data.get('experience'),days_per_week:Number(data.get('days_per_week')),equipment:data.getAll('equipment'),limitations:data.get('limitations'),notes:current?.notes||''});}catch(error){status('intake-status',schemaFout(error.message),true);return;}
  document.getElementById('intake-ai-aan').replaceChildren();
  intake=parsed;const mode=event.submitter?.value||'ai';
  if(mode==='manual'){startManualDraft();return;}
  if(!aiRequest||JSON.stringify(aiRequest.intake)!==JSON.stringify(intake))aiRequest={request_id:crypto.randomUUID(),intake};
  setBusy(true);status('intake-status',t('Kompas stelt een schema voor… dit duurt tot een minuut.'));
  try{const result=await askAi('kompas-program',aiRequest);draft=validateProgramDraft({...result,status:'actief'});draft.source='kompas';draft.intake=intake;draft.proposal='ai';aiRequest=null;selectedRow=null;dirty=true;setBusy(false);view='edit';render();toast(t('Je voorstel is klaar. Kijk het na en bewaar het.'));}
  catch(error){if(error.code==='AI_RESTART'||(error.status&&error.status!==409))aiRequest=null;setBusy(false);if(error.code===KOMPAS_AI_UIT){status('intake-status','');toonKompasAiAan(document.getElementById('intake-ai-aan'),{userId:session.user.id,bewaar:saveRecord,verder:()=>form.requestSubmit(document.getElementById('intake-ai'))});return;}status('intake-status',schemaFout(error.message),true);}
 };
}
function startManualDraft(){
 draft={program_id:crypto.randomUUID(),program_name:'',description:'',status:'actief',source:'kompas',intake,workouts:Array.from({length:intake.days_per_week},(_,i)=>nieuweDag(i+1))};
 // Een leeg schema waar nog niets aan gewijzigd is, mag zonder vraag weer weg.
 selectedRow=null;dirty=false;view='edit';render();
}
const field=(name,label,value,{type='text',min,max,step,required=false,maxlength=120,voorbeeld=''}={})=>`<label>${label}<input data-field="${name}" type="${type}" value="${e(value??'')}" ${required?'required':''} ${type==='text'?`maxlength="${maxlength}"`:''} ${min!==undefined?`min="${min}"`:''} ${max!==undefined?`max="${max}"`:''} ${step?`step="${step}"`:''} ${type==='number'?'inputmode="decimal"':''} ${voorbeeld?`placeholder="${voorbeeld}"`:''}></label>`;
function editorView(){
 root.innerHTML=`<section class="kompas-section kompas-editor"><button type="button" class="bouw-terug" id="back-list" data-veeg><span aria-hidden="true">‹</span><span>${t('Mijn schema’s')}</span></button><h1 class="bouw-titel">${e(draft.program_name||t('Nieuw schema'))}</h1>${draft.proposal==='ai'?`<p class="bouw-onder">${t('Voorstel van Kompas')}</p>`:''}${intake?`<p class="stil">${e(intakeTekst(intake))}</p>`:''}<form id="program-form"><div class="program-meta"><label>${t('Naam')}<input name="program_name" required maxlength="120" value="${e(draft.program_name||'')}"></label></div>${draft.workouts.map((w,wi)=>`<section class="program-workout" data-workout="${wi}"><div class="section-heading"><h3>${t('Training {n}',{n:wi+1})}</h3><div class="builder-inline-actions"><button type="button" data-remove-workout="${wi}" ${draft.workouts.length===1?'disabled':''} aria-label="${t('Training {n} verwijderen',{n:wi+1})}">${t('Verwijderen')}</button></div></div><div class="program-meta"><label>${t('Naam')}<input data-field="workout_name" required maxlength="120" value="${e(w.workout_name||'')}"></label><label>${t('Focus (optioneel)')}<input data-field="workout_focus" maxlength="1000" value="${e(w.workout_focus||'')}"></label></div>${w.exercises.map((x,xi)=>`<article class="exercise-editor" data-exercise="${xi}"><div class="builder-exercise-top"><div>${oefeningBeeld(videos,x.exercise_id)}<span class="builder-exercise-number">${xi+1}</span><strong>${e(x.exercise_name||x.exercise_id)}</strong></div><div class="builder-inline-actions"><button type="button" data-move-exercise="${wi}:${xi}:-1" ${xi===0?'disabled':''} aria-label="${t('Oefening {n} omhoog',{n:xi+1})}">↑</button><button type="button" data-move-exercise="${wi}:${xi}:1" ${xi===w.exercises.length-1?'disabled':''} aria-label="${t('Oefening {n} omlaag',{n:xi+1})}">↓</button><button type="button" data-replace-exercise="${wi}:${xi}">${t('Wissel oefening')}</button><button type="button" data-remove-exercise="${wi}:${xi}" aria-label="${e(t('Oefening {naam} verwijderen',{naam:x.exercise_name||''}))}">${t('Verwijderen')}</button></div></div><div class="builder-prescription">${field('sets',t('Sets'),x.sets,{type:'number',min:1,max:30,step:1,required:true})}${field('reps_target',t('Herhalingen'),toonVak('reps_target',x.reps_target,taalkeuze),{maxlength:40,required:true})}${field('weight_target_kg',t('Kg'),x.weight_target_kg,{type:'number',min:0,max:1500,step:'any'})}${field('rpe_target',t('Hoe zwaar'),x.rpe_target,{type:'number',min:1,max:10,step:'any',voorbeeld:t('1 tot 10')})}</div><label>${t('Notitie')}<textarea data-field="notes" maxlength="2000">${e(x.notes||'')}</textarea></label></article>`).join('')||`<p class="stil">${t('Nog geen oefeningen in deze training.')}</p>`}<div class="kompas-actions" style="margin-top:12px"><button type="button" class="knop knop--stil" data-add-exercise="${wi}">${t('Oefening toevoegen')}</button></div></section>`).join('')}<div class="kompas-actions"><button type="button" class="knop knop--stil" id="add-workout">${t('Training toevoegen')}</button></div><div class="builder-save-bar"><button type="submit" class="knop" id="save-program">${t('Bewaren')}</button><p class="kompas-status" id="save-status" role="status"></p></div></form></section>`;
 wireEditor();
}
// Alleen een vakje dat je aanraakte, gaat naar het schema. Zo blijft al de rest letterlijk zoals het geladen is.
function collect(){
 const form=document.getElementById('program-form');if(!form||!draft)return;
 for(const input of form.querySelectorAll('[name],[data-field]')){
  if(input.value===input.dataset.begin)continue;
  input.dataset.begin=input.value;dirty=true;
  const veld=input.dataset.field||input.name,workout=draft.workouts[Number(input.closest('[data-workout]')?.dataset.workout)],row=input.closest('[data-exercise]');
  (row?workout.exercises[Number(row.dataset.exercise)]:workout||draft)[veld]=veld==='reps_target'?leesVak(veld,input.value):input.value;
 }
 toonVraagt();
}
function mutate(action){collect();action();dirty=true;render();}
function wireEditor(){
 const form=document.getElementById('program-form');
 form.querySelectorAll('[name],[data-field]').forEach(input=>{input.dataset.begin=input.value;});
 form.oninput=collect;
 document.getElementById('back-list').onclick=()=>{collect();terugNaarLijst();};
 document.getElementById('add-workout').onclick=()=>mutate(()=>draft.workouts.push(nieuweDag(draft.workouts.length+1)));
 root.querySelectorAll('[data-remove-workout]').forEach(button=>button.onclick=()=>{const wi=Number(button.dataset.removeWorkout);if(confirm(t('Training “{naam}” verwijderen?',{naam:draft.workouts[wi].workout_name})))mutate(()=>draft.workouts.splice(wi,1));});
 root.querySelectorAll('[data-add-exercise]').forEach(button=>button.onclick=()=>{collect();openLibrary(Number(button.dataset.addExercise));});
 root.querySelectorAll('[data-replace-exercise]').forEach(button=>button.onclick=()=>{collect();openLibrary(...button.dataset.replaceExercise.split(':').map(Number));});
 root.querySelectorAll('[data-remove-exercise]').forEach(button=>button.onclick=()=>mutate(()=>{const [wi,xi]=button.dataset.removeExercise.split(':').map(Number);draft.workouts[wi].exercises.splice(xi,1);}));
 root.querySelectorAll('[data-move-exercise]').forEach(button=>button.onclick=()=>mutate(()=>{const [wi,xi,delta]=button.dataset.moveExercise.split(':').map(Number);draft.workouts[wi].exercises=moveItem(draft.workouts[wi].exercises,xi,xi+delta);}));
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;collect();
  try{schemaKlaar(draft);setBusy(true);status('save-status',t('Bewaren…'));await bewaarSchema();}
  catch(error){status('save-status',schemaFout(error.message),true);}
  finally{if(busy)setBusy(false);}
 };
}
// Bewaart het schema en gaat terug naar de lijst. Wat de klant niet wijzigde, gaat letterlijk mee (schemaKlaar).
async function bewaarSchema(){
 const payload={...schemaKlaar(draft),source:'kompas'};delete payload.proposal;
 poging=bewaarPoging(poging,payload);
 await saveKompasProgram({...payload,request_id:poging.nummer});await reload();
 poging=null;busy=false;naarLijst();toast(t('Je schema is bewaard.'));
}
function openLibrary(wi,xi=null){
 libraryTarget={wi,xi};const muscles=[...new Set(catalog.map(item=>item.spiergroep).filter(Boolean))].sort(),equipment=[...new Set(catalog.map(item=>item.equipment).filter(Boolean))].sort();
 dialog.innerHTML=`<div class="builder-dialog-head"><h2 tabindex="-1">${xi===null?t('Oefening toevoegen'):t('Wissel oefening')}</h2><button id="close-library" type="button" data-sluit aria-label="${t('Bibliotheek sluiten')}">✕</button></div><div class="builder-library-filters"><label>${t('Zoek')}<input id="library-search" type="search" placeholder="${t('Naam, spier of materiaal')}"></label><label>${t('Spiergroep')}<select id="library-muscle"><option value="">${t('Alle')}</option>${engels?[...muscles].sort((a,b)=>t(a).localeCompare(t(b))).map(value=>`<option value="${e(value)}">${e(t(value))}</option>`).join(''):muscles.map(value=>`<option>${e(value)}</option>`).join('')}</select></label><label>${t('Materiaal')}<select id="library-equipment"><option value="">${t('Alle')}</option>${equipment.map(value=>`<option>${e(value)}</option>`).join('')}</select></label></div><div id="library-results"></div>`;
 dialog.querySelector('#close-library').onclick=()=>dialog.close();
 for(const id of ['library-search','library-muscle','library-equipment'])dialog.querySelector(`#${id}`).addEventListener('input',renderLibrary);
 // De titel krijgt de focus: zo springt op een telefoon het toetsenbord niet meteen over de lijst.
 renderLibrary();dialog.showModal();dialog.scrollTop=0;dialog.querySelector('h2').focus();
}
function renderLibrary(){
 const query=dialog.querySelector('#library-search').value,muscle=dialog.querySelector('#library-muscle').value,equipment=dialog.querySelector('#library-equipment').value;
 // In het Engels vindt de klant een oefening ook op de Engelse naam van een spiergroep ("chest").
 const items=filterExercises(catalog,{query,muscle,equipment,vertaal:engels?t:null});
 dialog.querySelector('#library-results').innerHTML=`<p class="builder-help">${meervoud(items.length,'{n} oefening','{n} oefeningen')}</p><div class="builder-library-list">${items.slice(0,40).map(item=>`<button type="button" class="builder-library-item" data-library-id="${e(item.id)}">${oefeningBeeld(videos,item.id)}<span><strong>${e(item.name_nl)}</strong><small>${[t(item.spiergroep),item.equipment].filter(Boolean).map(e).join(', ')}</small></span><span aria-hidden="true">+</span></button>`).join('')||`<p class="empty-state">${t('Geen passende oefeningen.')}</p>`}</div>`;
 dialog.querySelectorAll('[data-library-id]').forEach(button=>button.onclick=()=>{const item=catalog.find(x=>x.id===button.dataset.libraryId);if(item)useExercise(item);});
}
function useExercise(item){
 const {wi,xi}=libraryTarget,lijst=draft.workouts[wi].exercises;
 if(xi===null)lijst.push(prescribeExercise(item));else lijst[xi]=verwissel(prescribeExercise(item,lijst[xi]),lijst[xi]);
 dialog.close();dirty=true;
 if(smal.matches){gsm.gekozen(wi,xi??lijst.length-1);return;}
 render();document.querySelector(`[data-workout="${wi}"] [data-exercise="${xi??lijst.length-1}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
// Een ander scherm (lijst, vragen, schema) schuift in beeld: verder van rechts, terug van links. Wie in hetzelfde
// scherm iets wijzigt, ziet het gewoon staan.
const SCHERMEN=['list','intake','edit'];let getekend=null;
function render(){
 const scherm=view==='intake'?'intake':view==='edit'&&draft?'edit':'list';
 if(scherm==='intake')intakeView();else if(scherm==='edit'){if(smal.matches)gsm.isOpen()?gsm.opnieuw():gsm.toon();else editorView();}else listView();
 if(getekend&&getekend!==scherm)vloeiWissel(root,SCHERMEN.indexOf(scherm)>SCHERMEN.indexOf(getekend)?1:-1);
 getekend=scherm;toonVraagt();
}
window.addEventListener('beforeunload',event=>{if(view==='edit'&&dirty){event.preventDefault();event.returnValue='';}});
try{
 session=await requireSession();
 if(session){
  if(session.role!=='client'){root.innerHTML=renderError(t('Kompas is de omgeving van de klant. Als coach bekijk je een klant via het klantoverzicht.'));}
  else{
   access=await getKompasAccess(session.user.id);
   if(!access.enabled)gate();
   else{
    const [response,index]=await Promise.all([fetch('/data/exercises.json'),laadIndex()]);if(!response.ok||!index)throw Error(t('De oefenbibliotheek kon niet geladen worden. Herlaad de pagina.'));
    // De publieke lijst met video (oefening-met-video.js); een eigen oefening van de coach hoort daar niet bij.
    videos=index;catalog=teKiezen((await response.json()).exercises,index).sort((a,b)=>a.name_nl.localeCompare(b.name_nl));
    try{const saved=JSON.parse(localStorage.getItem(adviceKey())||'null');if(saved?.result?.answer&&saved.question&&saved.at)advice=saved;}catch{}
    await reload();render();
   }
  }
 }
}catch(error){root.innerHTML=renderError(schemaFout(error.message));}
