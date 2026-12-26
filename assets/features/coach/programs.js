import {askAi} from '../../services/ai.js';
import { requireSession, listClients, listPrograms, listAllRecords, saveProgram, listCustomExercises, today } from '../../services/index.js';
import { voegCatalogusSamen } from '../catalog-items.js';
import { teKiezen, laadIndex } from '../oefening-met-video.js';
import { mountShell, escapeHtml as e, renderError, toast } from '../../ui/shell.js';
import { programStatuses, newProgram, newWorkout, duplicateProgram, duplicateWorkout, customExercise, prescribeExercise, collectCustomExercises, filterExercises, moveItem, programHistory, datumVoluit, validateProgramDraft } from './program-domain.js';
import { openSchema, openTraining, verwissel, schemaKlaar, voorschrift, toonVak, leesVak } from './schema-model.js';
import { GSM, schemaGsm, oefeningBeeld } from './schema-gsm.js';
await mountShell({role:'coach',active:'programmas'});
const root=document.getElementById('program-content'), selector=document.getElementById('client-select'), dialog=document.getElementById('exercise-library');
let aiPromptText='',aiRequest=null;
let clients=[],catalog=[],videos=null,latest=[],historyRows=null,selectedRow=null,draft=null,dirty=false,busy=false,loadVersion=0,selectedClient='',libraryTarget=null,libraryLimit=40,customs=[];
const statuses=new Map(programStatuses);
const statusNaam=status=>statuses.get(status)||status||'Onbekend';
const clientName=()=>{const client=clients.find(item=>item.id===selectedClient);return client?.voornaam||client?.email||'deze klant';};
const dag=row=>datumVoluit(row.created_at,today());
const versionLabel=row=>row.created_at?`${dag(row)} om ${new Date(row.created_at).toLocaleTimeString('nl-BE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'})}`:'Zonder datum';
const oudeVersie=()=>Boolean(selectedRow)&&latest.some(row=>row.data.program_id===selectedRow.data.program_id&&String(row.id)!==String(selectedRow.id));
function discard(){return !dirty||confirm('Je wijzigingen zijn nog niet bewaard. Toch weggaan?');}
function changed(){dirty=true;const state=document.getElementById('draft-state');if(state){state.textContent='Nog niet bewaard';state.dataset.vuil='';}}
function chooseRow(row){selectedRow=row;draft=null;dirty=false;render();}

// Op een telefoon staat er één ding per scherm (schema-gsm.js); op een computer blijft alles naast elkaar staan.
const smal=matchMedia(GSM);
const statusKeuzes=huidig=>[...(statuses.has(huidig)?[]:[[huidig??'',statusNaam(huidig)]]),...programStatuses];
const gsm=schemaGsm({
 root,klad:()=>draft,index:()=>videos,
 staat:()=>{const oud=!dirty&&oudeVersie();return {vuil:dirty,nieuw:!selectedRow,oud:oud?`Versie van ${dag(selectedRow)}`:'',knop:oud?'Terugzetten':''};},
 gewijzigd:()=>{dirty=true;},
 bewaar:async()=>{await bewaarSchema();draft=openSchema(selectedRow.data);gsm.opnieuw();},
 terug:()=>{if(!discard())return;const id=draft.program_id;draft=null;selectedRow=null;dirty=false;render();scrollTo(0,0);root.querySelector(`[data-program="${latest.findIndex(row=>row.data.program_id===id)}"]`)?.focus({preventScroll:true});},
 terugNaam:()=>'Programma’s',
 laatLos:()=>{dirty=false;},
 naamloos:()=>'Nieuw programma',
 onder:()=>[clientName(),statusNaam(draft.status).toLowerCase(),selectedRow?dag(selectedRow):''].filter(Boolean).join(', '),
 bibliotheek:(wi,xi)=>openLibrary(wi,xi),
 schemaBlad:{naam:'Naam, status en beschrijving',velden:[{veld:'program_name',label:'Naam'},{veld:'status',label:'Status',soort:'keuze',keuzes:statusKeuzes},{veld:'description',label:'Beschrijving voor je klant',soort:'lang',max:4000}]},
 trainingBlad:{naam:'Naam, focus en duur',meteen:true,velden:[{veld:'workout_name',label:'Naam'},{veld:'workout_focus',label:'Focus',max:1000},{veld:'duration_min',label:'Minuten',soort:'heel'},{veld:'rpe_range',label:'Hoe zwaar',soort:'reeks',voorbeeld:'1 tot 10'}]},
 nieuweTraining:()=>newWorkout(),
 rijen:()=>selectedRow?[{naam:'Oudere versies',doe:()=>gsm.kies({titel:'Oudere versies',rijen:laadVersies().then(rows=>rows.map((row,index)=>({naam:versionLabel(row),regel:index===0?`Nieuwste, ${statusNaam(row.data.status).toLowerCase()}`:statusNaam(row.data.status),nu:String(row.id)===String(selectedRow?.id),doe:()=>{if(discard())open(row);}})))})},{naam:'Kopie maken',doe:()=>{if(!discard())return;draft=openSchema(duplicateProgram(selectedRow.data));selectedRow=null;dirty=true;gsm.toon({veld:'program_name'});}}]:[],
 trainingRijen:wi=>[{naam:'Kopie maken',doe:()=>{draft.workouts.splice(wi+1,0,openTraining(duplicateWorkout(draft.workouts[wi])));gsm.gewijzigd();gsm.naarTraining(wi+1,{veld:'workout_name'});}}],
});
// Op gsm ga je meteen in het programma zelf; er verandert niets voor je bewaart.
function open(row){selectedRow=row;draft=openSchema(row.data);dirty=false;gsm.toon();}
smal.addEventListener('change',()=>{
 if(dialog.open)dialog.close();
 if(smal.matches){collect();if(!draft&&selectedRow)draft=openSchema(selectedRow.data);}
 else{gsm.sluit();if(selectedRow&&!dirty)draft=null;}
 if(!busy)render();
});

const aiForm=label=>`<form id="ai-program-form" class="ai-program-form"><label for="ai-program-prompt">${label}</label><textarea id="ai-program-prompt" minlength="10" maxlength="4000" required placeholder="3 trainingen voor het hele lichaam, beginner, 45 minuten, dumbbells en kabels.">${e(aiPromptText)}</textarea><p class="builder-help">Zet er geen naam of medische gegevens in.</p><button class="knop" type="submit">Maak een voorstel</button><p id="ai-program-status" role="status"></p></form>`;
function startNew(){if(!discard())return;selectedRow=null;draft=newProgram(today());dirty=false;if(smal.matches){gsm.toon({veld:'program_name'});return;}render();document.querySelector('[name="program_name"]')?.focus();}
function render(){if(smal.matches)renderGsm();else renderBreed();}
function renderGsm(){
 if(draft){gsm.isOpen()?gsm.opnieuw():gsm.toon();return;}
 gsm.sluit();
 if(!selectedClient){root.innerHTML='<p class="bouw-leeg">Kies een klant.</p>';return;}
 root.innerHTML=`<section class="bouw" data-scherm="lijst">${latest.length?`<ul class="bouw-lijst">${latest.map((row,index)=>`<li class="bouw-rij"><button type="button" class="bouw-rijknop" data-program="${index}"><span class="bouw-tekst"><strong>${e(row.data.program_name||'Zonder naam')}</strong><small>${e([statusNaam(row.data.status),dag(row)].filter(Boolean).join(', '))}</small></span><span class="bouw-pijl" aria-hidden="true">›</span></button></li>`).join('')}</ul>`:`<p class="bouw-leeg">${e(clientName())} heeft nog geen programma.</p>`}<button type="button" class="knop bouw-hoofd" id="new-program">Nieuw programma</button><ul class="bouw-lijst bouw-meer"><li class="bouw-rij"><details class="bouw-ai"><summary class="bouw-rijknop"><span class="bouw-tekst"><strong>Laat AI een programma voorbereiden</strong></span><span class="bouw-pijl" aria-hidden="true">›</span></summary>${aiForm('Beschrijf het programma')}</details></li><li class="bouw-rij"><a class="bouw-rijknop" href="/coach/klant.html?id=${encodeURIComponent(selectedClient)}"><span class="bouw-tekst"><strong>Naar ${e(clientName())}</strong></span><span class="bouw-pijl" aria-hidden="true">›</span></a></li></ul></section>`;
 root.querySelectorAll('[data-program]').forEach(button=>button.onclick=()=>open(latest[Number(button.dataset.program)]));
 document.getElementById('new-program').onclick=startNew;
 document.getElementById('ai-program-form').onsubmit=generateProgram;
}
function renderBreed(){
 if(!selectedClient){root.innerHTML='<p class="empty-state">Kies een klant.</p>';return;}
 const selectedId=draft?.program_id||selectedRow?.data?.program_id;
 root.innerHTML=`<div class="builder-context"><a class="action-link" href="/coach/klant.html?id=${encodeURIComponent(selectedClient)}">Naar ${e(clientName())}</a></div><div class="program-layout"><aside class="builder-sidebar"><div class="program-list">${latest.map((row,index)=>`<button type="button" data-program="${index}" ${row.data.program_id===selectedId?'aria-current="true"':''}><strong>${e(row.data.program_name||'Zonder naam')}</strong><small>${e([statusNaam(row.data.status),dag(row)].filter(Boolean).join(', '))}</small></button>`).join('')||'<p class="stil">Nog geen programma.</p>'}</div><button type="button" class="knop knop--stil" id="new-program">Nieuw programma</button>${aiForm('Laat AI een programma voorbereiden')}</aside><section class="builder-main">${draft?editor():selectedRow?preview():'<p class="empty-state">Kies een programma, of maak een nieuw.</p>'}</section></div>`;
 root.querySelectorAll('[data-program]').forEach(button=>button.onclick=()=>{if(discard())chooseRow(latest[Number(button.dataset.program)]);});
 document.getElementById('new-program').onclick=startNew;
 document.getElementById('ai-program-form').onsubmit=generateProgram;
 if(!draft){wirePreview();return;}
 wireEditor();
}
async function laadVersies(){
 if(!historyRows){const version=loadVersion,rows=await listAllRecords('programs',{userId:selectedClient});if(version!==loadVersion)return [];historyRows=rows;customs=collectCustomExercises(rows);}
 return programHistory(historyRows,(selectedRow?.data||draft).program_id);
}
const zwaarte=(waarde,voor='')=>waarde===null||waarde===undefined||waarde===''?'':`${voor}hoe zwaar: ${toonVak('rpe_range',waarde)}`;
function preview(){
 const p=selectedRow.data,histories=historyRows?programHistory(historyRows,p.program_id):null;
 return `<section class="builder-version"><h2>${e(p.program_name||'Zonder naam')}</h2><p class="stil">${e([statusNaam(p.status),versionLabel(selectedRow)].join(', '))}</p><div class="program-actions"><button type="button" class="knop" id="edit-version">Bewerken</button><button type="button" class="knop knop--stil" id="duplicate-program">Kopie maken</button>${histories?'':'<button type="button" class="knop knop--stil" id="load-history">Oudere versies</button>'}</div>${histories?`<label class="builder-version-picker">Versie<select id="history-select">${histories.map((row,index)=>`<option value="${index}" ${String(row.id)===String(selectedRow.id)?'selected':''}>${index===0?'Nieuwste, ':''}${e(versionLabel(row))}</option>`).join('')}</select></label>`:''}<p id="history-status" role="status" class="builder-help"></p>${p.description?`<p class="builder-description">${e(p.description)}</p>`:''}${(p.workouts||[]).map((w,wi)=>`<article class="builder-read-workout"><div class="section-heading"><h3>${wi+1}. ${e(w.workout_name||'Training')}</h3><span class="stil">${(w.exercises||[]).length===1?'1 oefening':`${(w.exercises||[]).length} oefeningen`}</span></div><p class="builder-help">${e([w.workout_focus,w.duration_min?`ongeveer ${w.duration_min} minuten`:'',zwaarte(w.rpe_range)].filter(Boolean).join(', '))}</p>${(w.exercises||[]).map(x=>`<div class="builder-read-exercise">${oefeningBeeld(videos,x.exercise_id)}<div><strong>${e(x.exercise_name||x.exercise_id)}</strong><span>${e(voorschrift(x)||[x.sets,x.reps_target].filter(Boolean).join(' × '))}${e(zwaarte(x.rpe_target,', '))}</span>${x.notes?`<p>${e(x.notes)}</p>`:''}</div></div>`).join('')}</article>`).join('')}</section>`;
}
function wirePreview(){
 if(!selectedRow)return;
 document.getElementById('edit-version').onclick=()=>{draft=openSchema(selectedRow.data);dirty=false;render();};
 document.getElementById('duplicate-program').onclick=()=>{draft=openSchema(duplicateProgram(selectedRow.data));selectedRow=null;dirty=true;render();};
 document.getElementById('load-history')?.addEventListener('click',async event=>{const button=event.currentTarget,row=selectedRow,status=document.getElementById('history-status');button.disabled=true;status.textContent='Laden…';try{await laadVersies();if(!draft&&selectedRow===row)render();}catch(error){status.textContent=error.message;button.disabled=false;}});
 document.getElementById('history-select')?.addEventListener('change',event=>chooseRow(programHistory(historyRows,selectedRow.data.program_id)[Number(event.target.value)]));
}
const textInput=(name,label,value,{max=120,required=false,type='text',min,step,voorbeeld=''}={})=>`<label>${label}<input ${name.startsWith('workout:')||name.startsWith('exercise:')?`data-field="${name.split(':')[1]}"`:`name="${name}"`} type="${type}" value="${e(value??'')}" ${required?'required':''} ${type==='text'?`maxlength="${max}"`:''} ${min!==undefined?`min="${min}"`:''} ${type==='number'?`max="${max}"`:''} ${step?`step="${step}"`:''} ${voorbeeld?`placeholder="${voorbeeld}"`:''}></label>`;
function editor(){return `<form id="program-form"><div class="section-heading"><h2>${e(draft.program_name||'Nieuw programma')}</h2><span id="draft-state" class="builder-state" role="status" ${dirty||!selectedRow?'data-vuil':''}>${dirty||!selectedRow?'Nog niet bewaard':'Alles is bewaard'}</span></div><div class="program-meta">${textInput('program_name','Naam',draft.program_name,{required:true})}<label>Status<select name="status">${statusKeuzes(draft.status).map(([value,label])=>`<option value="${e(value)}" ${draft.status===value?'selected':''}>${e(label)}</option>`).join('')}</select></label></div><label class="builder-description-field">Beschrijving voor je klant<textarea name="description" maxlength="4000">${e(draft.description||'')}</textarea></label>${(draft.workouts||[]).map((w,wi)=>workoutEditor(w,wi)).join('')}<div class="program-actions"><button type="button" class="knop knop--stil" id="add-workout">Training toevoegen</button>${(draft.workouts||[]).length>1?`<label class="builder-copy-label">Training kopiëren<select id="copy-workout-select"><option value="">Kies een training</option>${draft.workouts.map((w,index)=>`<option value="${index}">${e(w.workout_name||`Training ${index+1}`)}</option>`).join('')}</select></label>`:''}</div><div class="builder-save-bar"><button type="submit" class="knop">Bewaren</button><button type="button" class="knop knop--stil" id="cancel-edit">Annuleren</button></div><p id="save-status" class="builder-save-status" role="status"></p></form>`;}
function workoutEditor(w,wi){return `<section class="program-workout" data-workout="${wi}"><div class="section-heading"><h3>Training ${wi+1}</h3><div class="builder-inline-actions"><button type="button" data-move-workout="${wi}:-1" ${wi===0?'disabled':''} aria-label="Training ${wi+1} omhoog">↑</button><button type="button" data-move-workout="${wi}:1" ${wi===draft.workouts.length-1?'disabled':''} aria-label="Training ${wi+1} omlaag">↓</button><button type="button" data-duplicate-workout="${wi}">Kopiëren</button></div></div><div class="program-meta">${textInput('workout:workout_name','Naam',w.workout_name,{required:true})}${textInput('workout:workout_focus','Focus',w.workout_focus,{max:1000})}${textInput('workout:duration_min','Duur in minuten',w.duration_min,{type:'number',min:1,max:600,step:1})}${textInput('workout:rpe_range','Hoe zwaar',toonVak('rpe_range',w.rpe_range),{max:20,voorbeeld:'1 tot 10'})}</div><div class="builder-exercises">${(w.exercises||[]).map((x,xi)=>exerciseEditor(x,wi,xi)).join('')||'<p class="builder-help">Nog geen oefeningen in deze training.</p>'}</div><div class="program-actions"><button type="button" class="knop knop--stil" data-add-exercise="${wi}">+ Oefening toevoegen</button><button type="button" class="builder-danger" data-remove-workout="${wi}">Training verwijderen</button></div></section>`;}
function exerciseEditor(x,wi,xi){const custom=String(x.exercise_id).startsWith('custom:');return `<article class="exercise-editor" data-exercise="${xi}"><div class="builder-exercise-top"><div>${oefeningBeeld(videos,x.exercise_id)}<span class="builder-exercise-number">${xi+1}</span><strong>${e(x.exercise_name||x.exercise_id||'Zonder naam')}</strong>${custom?'<small class="status-pill">Eigen oefening</small>':''}</div><div class="builder-inline-actions"><button type="button" data-move-exercise="${wi}:${xi}:-1" ${xi===0?'disabled':''} aria-label="Oefening ${xi+1} omhoog">↑</button><button type="button" data-move-exercise="${wi}:${xi}:1" ${xi===draft.workouts[wi].exercises.length-1?'disabled':''} aria-label="Oefening ${xi+1} omlaag">↓</button><button type="button" data-replace-exercise="${wi}:${xi}">Andere oefening</button></div></div>${custom?textInput('exercise:exercise_name','Naam eigen oefening',x.exercise_name,{required:true}):''}<div class="builder-prescription">${textInput('exercise:sets','Sets',x.sets,{required:true,type:'number',min:1,max:30,step:1})}${textInput('exercise:reps_target','Herhalingen',toonVak('reps_target',x.reps_target),{required:true,max:40})}${textInput('exercise:weight_target_kg','Kg',x.weight_target_kg,{type:'number',min:0,max:1500,step:0.25})}${textInput('exercise:rpe_target','Hoe zwaar',x.rpe_target,{type:'number',min:1,max:10,step:0.5,voorbeeld:'1 tot 10'})}</div><label>Notitie<textarea data-field="notes" maxlength="2000">${e(x.notes||'')}</textarea></label><button type="button" class="builder-danger" data-remove-exercise="${wi}:${xi}">Oefening verwijderen</button></article>`;}
// Alleen een vakje dat je aanraakte, gaat naar het schema. Zo blijft al de rest letterlijk zoals het geladen is.
function collect(){
 const form=document.getElementById('program-form');if(!form||!draft)return;
 for(const input of form.querySelectorAll('[name],[data-field]')){
  if(input.value===input.dataset.begin)continue;
  input.dataset.begin=input.value;
  const field=input.dataset.field||input.name,workout=draft.workouts[Number(input.closest('[data-workout]')?.dataset.workout)],row=input.closest('[data-exercise]');
  (row?workout.exercises[Number(row.dataset.exercise)]:workout||draft)[field]=field==='reps_target'||field==='rpe_range'?leesVak(field,input.value):input.value;
 }
}
function mutate(action,focus){collect();action();changed();render();if(focus)document.querySelector(focus)?.scrollIntoView({behavior:'smooth',block:'center'});}
function wireEditor(){
 const form=document.getElementById('program-form');
 form.querySelectorAll('[name],[data-field]').forEach(input=>{input.dataset.begin=input.value;});
 form.oninput=()=>{collect();changed();};form.onchange=()=>{collect();changed();};document.getElementById('add-workout').onclick=()=>mutate(()=>draft.workouts.push(newWorkout()));document.getElementById('copy-workout-select')?.addEventListener('change',event=>{if(event.target.value!=='')mutate(()=>draft.workouts.push(openTraining(duplicateWorkout(draft.workouts[Number(event.target.value)]))));});
 root.querySelectorAll('[data-add-exercise]').forEach(button=>button.onclick=()=>{collect();openLibrary(Number(button.dataset.addExercise));});root.querySelectorAll('[data-replace-exercise]').forEach(button=>button.onclick=()=>{collect();const [wi,xi]=button.dataset.replaceExercise.split(':').map(Number);openLibrary(wi,xi);});
 root.querySelectorAll('[data-remove-workout]').forEach(button=>button.onclick=()=>{const wi=Number(button.dataset.removeWorkout);if(confirm(`Training “${draft.workouts[wi].workout_name}” verwijderen?`))mutate(()=>draft.workouts.splice(wi,1));});
 root.querySelectorAll('[data-duplicate-workout]').forEach(button=>button.onclick=()=>mutate(()=>{const wi=Number(button.dataset.duplicateWorkout);draft.workouts.splice(wi+1,0,openTraining(duplicateWorkout(draft.workouts[wi])));}));
 root.querySelectorAll('[data-move-workout]').forEach(button=>button.onclick=()=>mutate(()=>{const [wi,delta]=button.dataset.moveWorkout.split(':').map(Number);draft.workouts=moveItem(draft.workouts,wi,wi+delta);}));
 root.querySelectorAll('[data-remove-exercise]').forEach(button=>button.onclick=()=>mutate(()=>{const [wi,xi]=button.dataset.removeExercise.split(':').map(Number);draft.workouts[wi].exercises.splice(xi,1);}));
 root.querySelectorAll('[data-move-exercise]').forEach(button=>button.onclick=()=>mutate(()=>{const [wi,xi,delta]=button.dataset.moveExercise.split(':').map(Number);draft.workouts[wi].exercises=moveItem(draft.workouts[wi].exercises,xi,xi+delta);}));
 document.getElementById('cancel-edit').onclick=()=>{if(discard()){draft=null;dirty=false;render();}};
 form.onsubmit=async event=>{event.preventDefault();if(busy)return;collect();const status=document.getElementById('save-status');status.removeAttribute('data-error');try{schemaKlaar(draft);setBusy(true);status.textContent='Bewaren…';await bewaarSchema();draft=null;busy=false;render();toast('Bewaard.');}catch(error){status.textContent=error.message;status.dataset.error='true';}finally{if(busy)setBusy(false);}};
}
// Elke keer bewaren is een nieuwe versie; de vorige blijft staan. Wat niemand wijzigde, gaat letterlijk mee (schemaKlaar).
async function bewaarSchema(){
 const row=await saveProgram(selectedClient,schemaKlaar(draft));
 latest=[row,...latest.filter(old=>old.data.program_id!==row.data.program_id)];if(historyRows)historyRows=[row,...historyRows];customs=collectCustomExercises(historyRows||latest);selectedRow=row;dirty=false;
}
function setBusy(value){busy=value;selector.disabled=value;root.querySelectorAll('button,input,select,textarea').forEach(input=>{if(value){input.dataset.wasDisabled=String(input.disabled);input.disabled=true;}else if(input.dataset.wasDisabled!==undefined){input.disabled=input.dataset.wasDisabled==='true';delete input.dataset.wasDisabled;}});}
function libraryCatalog(){const draftCustom=collectCustomExercises(draft?[{data:draft}]:[]);const entries=new Map();for(const item of [...draftCustom,...customs,...catalog])if(!entries.has(item.id))entries.set(item.id,item);return [...entries.values()];}
function openLibrary(wi,xi=null){libraryTarget={wi,xi};libraryLimit=40;const items=libraryCatalog();const muscles=[...new Set(items.map(item=>item.spiergroep).filter(Boolean))].sort(),equipment=[...new Set(items.map(item=>item.equipment).filter(Boolean))].sort();dialog.innerHTML=`<div class="builder-dialog-head"><h2 tabindex="-1">${xi===null?'Oefening toevoegen':'Andere oefening'}</h2><button id="close-library" type="button" aria-label="Bibliotheek sluiten">✕</button></div><div class="builder-library-filters"><label>Zoek<input id="library-search" type="search" placeholder="Naam, spier of materiaal"></label><label>Spiergroep<select id="library-muscle"><option value="">Alle</option>${muscles.map(value=>`<option>${e(value)}</option>`).join('')}</select></label><label>Materiaal<select id="library-equipment"><option value="">Alle</option>${equipment.map(value=>`<option>${e(value)}</option>`).join('')}</select></label></div><label class="builder-custom-filter"><input id="library-custom-only" type="checkbox"> Alleen eigen oefeningen</label><div id="library-results"></div><details class="builder-custom-create"><summary>Een eigen oefening maken</summary><form id="custom-exercise-form"><label>Naam eigen oefening<input name="name" required maxlength="120"></label><div class="program-meta"><label>Spiergroep<input name="spiergroep" maxlength="80"></label><label>Materiaal<input name="equipment" maxlength="120"></label></div><label>Notitie<textarea name="notes" maxlength="2000"></textarea></label><button class="knop" type="submit">Eigen oefening toevoegen</button><p id="custom-status" role="status"></p></form></details>`;document.getElementById('close-library').onclick=()=>dialog.close();for(const name of ['search','muscle','equipment','custom-only'])document.getElementById(`library-${name}`).addEventListener(name==='search'?'input':'change',()=>{libraryLimit=40;renderLibraryResults();});document.getElementById('custom-exercise-form').onsubmit=event=>{event.preventDefault();try{const item=customExercise(Object.fromEntries(new FormData(event.currentTarget)));customs.unshift(item);useExercise(item);}catch(error){document.getElementById('custom-status').textContent=error.message;}};renderLibraryResults();dialog.showModal();dialog.scrollTop=0;dialog.querySelector(smal.matches?'h2':'#library-search').focus();}
function renderLibraryResults(){const items=filterExercises(libraryCatalog(),{query:document.getElementById('library-search').value,muscle:document.getElementById('library-muscle').value,equipment:document.getElementById('library-equipment').value,customOnly:document.getElementById('library-custom-only').checked});document.getElementById('library-results').innerHTML=`<p class="builder-help">${items.length.toLocaleString('nl-BE')} ${items.length===1?'oefening':'oefeningen'}</p><div class="builder-library-list">${items.slice(0,libraryLimit).map(item=>`<button type="button" class="builder-library-item" data-library-id="${e(item.id)}">${oefeningBeeld(videos,item.id)}<span><strong>${e(item.name_nl)}</strong><small>${e([item.spiergroep,item.equipment,item.custom?'eigen oefening':''].filter(Boolean).join(', '))}</small></span><span aria-hidden="true">+</span></button>`).join('')||'<p class="empty-state">Geen oefening gevonden. Zoek op een ander woord, of maak een eigen oefening.</p>'}</div>${items.length>libraryLimit?'<button type="button" class="knop knop--stil" id="more-exercises">Meer oefeningen</button>':''}`;dialog.querySelectorAll('[data-library-id]').forEach(button=>button.onclick=()=>useExercise(items.find(item=>item.id===button.dataset.libraryId)));document.getElementById('more-exercises')?.addEventListener('click',()=>{libraryLimit+=40;renderLibraryResults();});}
function useExercise(item){
 const {wi,xi}=libraryTarget,list=draft.workouts[wi].exercises;
 if(xi===null)list.push(prescribeExercise(item));else list[xi]=verwissel(prescribeExercise(item,list[xi]),list[xi]);
 dialog.close();
 if(smal.matches){gsm.gekozen(wi,xi??list.length-1);return;}
 dirty=true;render();document.querySelector(`[data-workout="${wi}"] [data-exercise="${xi??list.length-1}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
selector.onchange=async()=>{if(busy||!discard()){selector.value=selectedClient;return;}selectedClient=selector.value;dirty=false;draft=null;selectedRow=null;latest=[];historyRows=null;customs=[];const version=++loadVersion;root.innerHTML='<p class="stil">Programma’s laden…</p>';try{const rows=selectedClient?await listPrograms(selectedClient):[];if(version!==loadVersion)return;latest=rows;customs=collectCustomExercises(rows);render();}catch(error){if(version===loadVersion)root.innerHTML=renderError(error.message);}};
window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
try{const session=await requireSession({coach:true});if(session){const [response,visibleClients,eigenOefeningen,index]=await Promise.all([fetch('/data/exercises.json'),listClients(),listCustomExercises().catch(()=>[]),laadIndex()]);if(!response.ok||!index)throw new Error('De oefenbibliotheek kon niet geladen worden. Herlaad de pagina.');const data=await response.json();videos=index;catalog=voegCatalogusSamen(teKiezen(data.exercises,index),eigenOefeningen).sort((a,b)=>a.name_nl.localeCompare(b.name_nl));clients=visibleClients;selector.innerHTML='<option value="">Kies een klant</option>'+clients.map(client=>`<option value="${e(client.id)}">${e(client.voornaam||client.email)}</option>`).join('');const initial=new URLSearchParams(location.search).get('id');if(clients.some(client=>client.id===initial)){selector.value=initial;await selector.onchange();}else render();}}catch(error){root.innerHTML=renderError(error.message);}

async function generateProgram(event){
 event.preventDefault();if(busy||!discard())return;
 const prompt=document.getElementById('ai-program-prompt').value.trim(),clientId=selectedClient;aiPromptText=prompt;
 if(!aiRequest||aiRequest.prompt!==prompt||aiRequest.client_id!==clientId)aiRequest={request_id:crypto.randomUUID(),client_id:clientId,prompt};
 const status=document.getElementById('ai-program-status');setBusy(true);status.textContent='Het voorstel wordt gemaakt…';
 try{const result=await askAi('program',aiRequest);if(selectedClient!==clientId)return;draft=validateProgramDraft(result);aiRequest=null;draft.status='concept';selectedRow=null;dirty=true;busy=false;render();toast('Het voorstel is klaar. Kijk alles na en bewaar het.');if(!smal.matches)document.querySelector('.builder-main')?.scrollIntoView({behavior:'smooth',block:'start'});}
 catch(error){if(error.code==='AI_RESTART'||(error.status&&error.status!==409))aiRequest=null;status.textContent=error.message;setBusy(false);}
 finally{busy=false;selector.disabled=false;}
}
