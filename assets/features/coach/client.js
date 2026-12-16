import { requireSession, listClients, listAllRecords, getTargets, listPrograms, saveFeedback, saveRecord, getKompasAccess, setKompasMode, today } from '../../services/index.js';
import { mountShell, escapeHtml as e, formatDate, renderError, toast } from '../../ui/shell.js';
import { createTargetEditor } from './targets.js';
import { createBeginschermBlok } from './beginscherm.js';
import { coachPhotoLink } from './coach-photo-model.js';
import {getBackup,renderBackup} from './backup.js';
import { createClientProgress } from './client-progress.js';
import { weeklyDate } from './roster-summary.js';
import { HIDDEN_KEYS } from './hidden-keys.js';
import { workoutOptions, buildWorkoutRow, lineIsEmpty, seedSetRows, syncSetRows, summarizeSetRows, previousForLine, previousSetHint, historyForLine } from './workout-entry-model.js';
import { heaviestSet } from '../client/training-helpers.js';
import { spierenVanWorkout, recordsVanWorkout, oefeningenVanWorkout, klaarHtml } from '../client/workout-klaar.js';
import { workoutVolume } from '../client/volume-model.js';
import { geldigeKaart } from '../client/spieren-model.js';
import { filterExercises } from './program-domain.js';

await mountShell({ role: 'coach', active: 'klanten' });
const container = document.getElementById('client-content');
const userId = new URLSearchParams(location.search).get('id');
const tabs = [['overview','Overzicht'],['checkins','Check-ins'],['training','Training'],['nutrition','Voeding'],['progress','Progressie'],['feedback','Feedback']];
const state = { tab: tabs.some(([id])=>id===location.hash.slice(1)) ? location.hash.slice(1) : 'overview', range: '30', data: {}, errors: {}, feedbackDraft: { id: null, text:'', actions:'', log_date:today() }, note:'', dirty:false };
let loadVersion = 0;
let targetsDirty = false, beginschermDirty = false;
let clientName = 'deze klant';
let kompasPending = null, kompasBusy = false;
// Workout loggen namens de klant: de coach vult in wat de klant deed tijdens de sessie.
const emptyLine = () => ({exercise_id:'',exercise_name:'',sets:'',reps:'',kg:'',rpe:'',notes:'',perSet:false,expanded:false,setRows:[],original_exercise_id:'',original_exercise_name:''});
// "Vorige keer gedaan" naast elke oefening, zoals in de klant-app (whiteboard punt 20).
// Een cardio-set draagt duration_min en distance_km in plaats van reps en weight_kg.
const isCardioSet = s => Number(s?.duration_min) > 0;
const previousText = previous => previous ? `Vorige keer ${formatDate(previous.date)} · ${previous.sets.map(s=>`${isCardioSet(s)?`${n(s.duration_min)} min${Number(s.distance_km)>0?` · ${n(s.distance_km)} km`:''}`:`${s.reps??'?'} × ${s.weight_kg??'?'} kg`}${s.rpe==null||s.rpe===''?'':` · RPE ${s.rpe}`}`).join(' / ')}` : '';
// Hetzelfde agenda-icoon als in de klant-app: de historiek van één oefening.
const kalender = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg>';
const newWorkoutDraft = () => ({ date: today(), option: '', lines: [emptyLine()], busy: false, error: '', requestId: crypto.randomUUID() });
let workoutDraft = newWorkoutDraft();
// Een lege keuze is geen index: Number('') is 0 en zou een losse training onder het
// eerste programma van de klant schuiven.
const pickedWorkout = (options, value = workoutDraft.option) => value === '' ? null : (options[Number(value)] || null);
// Eén vlag voor drie concepten; elk concept dat nog tekst bevat houdt de waarschuwing aan.
const anyDirty = () => Boolean(state.feedbackDraft.text || state.feedbackDraft.actions || state.note.trim() || workoutDraft.lines.some(line => !lineIsEmpty(line)));
const progress = createClientProgress();
const targetEditor = createTargetEditor({userId,onDirty:dirty=>{targetsDirty=dirty;},onSaved:row=>{state.data.targets=row;delete state.errors.targets;render();}});
const beginschermBlok = createBeginschermBlok({userId,onDirty:dirty=>{beginschermDirty=dirty;},editorOpen:()=>targetEditor.isOpen(),onSaved:row=>{state.data.targets=row;delete state.errors.targets;render();}});
const day = days => { const date = new Date(`${today()}T12:00:00Z`); date.setUTCDate(date.getUTCDate()-days); return date.toISOString().slice(0,10); };
const dateOf = row => row.log_date || row.week || row.valid_from || row.created_at?.slice(0,10);
const dataOf = row => row?.data || {};
const n = value => Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value).toLocaleString('nl-BE',{maximumFractionDigits:1}) : '—';
const label = key => ({slaap_uren:'Slaap (uur)',gewicht:'Gewicht (kg)',gewicht_kg:'Gewicht (kg)',weight_kg:'Gewicht (kg)',kcal:'Energie (kcal)',eiwit:'Eiwit (g)',kh:'Koolhydraten (g)',vet:'Vet (g)',stappen:'Stappen',energie:'Energie / 10',stress:'Stress / 10',text:'Tekst',actions:'Acties'}[key] || key.replaceAll('_',' '));
const hidden = HIDDEN_KEYS;
function values(data) { const pairs=Object.entries(data||{}).filter(([key,value])=>!hidden.has(key)&&value!==null&&value!==''&&typeof value!=='object');return pairs.length?`<dl class="coach-values">${pairs.map(([key,value])=>`<div><dt>${e(label(key))}</dt><dd>${e(typeof value==='boolean'?(value?'Ja':'Nee'):value)}</dd></div>`).join('')}</dl>`:'<p class="coach-muted">Geen aanvullende gegevens.</p>'; }
function nested(data) { return Object.entries(data||{}).filter(([key,value])=>!hidden.has(key)&&value&&typeof value==='object').map(([key,value])=>`<details><summary>${e(label(key))}</summary>${Array.isArray(value)?value.map(item=>typeof item==='object'?values(item):`<p>${e(item)}</p>`).join(''):values(value)}</details>`).join(''); }
function visibleRows(key){const from=state.range==='all'?null:day(Number(state.range)-1);return (state.data[key]||[]).filter(row=>{const date=key==='weekly'?weeklyDate(row):dateOf(row);return date&&date<=today()&&(!from||date>=from);});}
function records(key,render = row => values(dataOf(row))+nested(dataOf(row))) {if(state.errors[key])return `<p class="coach-load-error" role="alert">${e(state.errors[key])}</p>`;const rows=['notes','feedback'].includes(key)?state.data[key]||[]:visibleRows(key);return rows.length?rows.map(row=>`<article class="coach-record"><h3>${e(formatDate(dateOf(row)))}</h3>${render(row)}</article>`).join(''):'<p class="coach-empty">Geen registraties in deze periode.</p>';}
function section(title,content){return `<section class="coach-panel"><h2>${e(title)}</h2>${content}</section>`;}
function formStatus(id,message,error=false){const el=document.getElementById(id);if(el){el.textContent=message;el.dataset.error=String(error);}}
// Kompas switch on the client profile: the coach converts a client to self-service (or back) right here.
function kompasPanel(){
 if(state.errors.kompas)return `<p class="coach-load-error" role="alert">${e(state.errors.kompas)}</p>`;
 const s=state.data.kompas;if(!s)return '<p class="coach-muted">Kompas-status laden…</p>';
 const on=s.mode==='kompas'&&s.enabled;
 const grant=s.grant_status==='active'?['actief','on']:s.grant_status==='cancelled'?[s.current_period_end&&Date.parse(s.current_period_end)>Date.now()?`loopt af op ${formatDate(s.current_period_end.slice(0,10))}`:'gestopt','off']:['geen','off'];
 return `<dl class="kompas-state"><div><dt>Begeleidingstype</dt><dd data-tone="${on?'on':'off'}">${on?'Kompas (zelfstandig)':'Begeleiding'}</dd></div><div><dt>Toegang</dt><dd data-tone="${grant[1]}">${e(grant[0])}<small>${s.grant_source==='skool'?'Bron: Skool':'Bron: handmatig'}${s.changed_at?` · ${e(formatDate(s.changed_at.slice(0,10)))}`:''}</small></dd></div><div><dt>Kompas actief voor klant</dt><dd data-tone="${s.enabled?'on':'off'}" id="kompas-enabled">${s.enabled?'Ja':'Nee'}<small>Versie ${e(s.version)}</small></dd></div></dl><div class="kompas-coach-actions">${on?'<button type="button" class="knop knop--stil" id="kompas-disable">Terug naar begeleiding</button>':'<button type="button" class="knop" id="kompas-enable">Zet om naar Kompas</button>'}<a class="knop knop--stil" href="/coach/kompas.html?id=${encodeURIComponent(userId)}">Kompas-preview bekijken</a></div><p class="kompas-coach-status" id="kompas-status" role="status"></p><p class="coach-help">${on?`${e(clientName)} werkt zelfstandig: eigen schema’s, AI-advies op dagboek, voeding en training, en eigen voedingsdoelen. Terug naar begeleiding stopt dat meteen; programma’s, logs en doelen blijven bewaard.`:`Omzetten geeft ${e(clientName)} meteen eigen schema’s, AI-advies op dagboek, voeding en training, en de mogelijkheid om zelf voedingsdoelen aan te passen. Jij houdt fase, focus en afspraken in beheer.`}</p>`;
}
function wireKompas(){
 document.getElementById('kompas-enable')?.addEventListener('click',()=>changeKompas('enable',`${clientName} omzetten van begeleiding naar Kompas?\n\nDe klant krijgt meteen toegang tot eigen schema’s, AI-advies op dagboek, voeding en training, en kan zelf voedingsdoelen aanpassen. Programma’s, logs en jouw doelen blijven staan. Terugzetten kan altijd.`));
 document.getElementById('kompas-disable')?.addEventListener('click',()=>changeKompas('disable',`${clientName} terugzetten naar begeleiding?\n\nDe Kompas-toegang stopt meteen. Schema’s, logs en doelen blijven bewaard.`));
}
async function changeKompas(action,question){
 if(kompasBusy||!state.data.kompas||!confirm(question))return;
 const current=state.data.kompas;
 if(!kompasPending||kompasPending.action!==action||kompasPending.version!==current.version)kompasPending={requestId:crypto.randomUUID(),action,version:current.version};
 kompasBusy=true;const status=document.getElementById('kompas-status');container.querySelectorAll('#kompas-enable,#kompas-disable').forEach(b=>b.disabled=true);if(status){status.textContent='Kompas-status bijwerken…';delete status.dataset.error;}
 try{state.data.kompas=await setKompasMode({requestId:kompasPending.requestId,userId,action,expectedVersion:kompasPending.version});delete state.errors.kompas;kompasPending=null;kompasBusy=false;render();toast(action==='enable'?`${clientName} is nu Kompas-klant.`:`${clientName} is terug in begeleiding.`);}
 catch(error){kompasBusy=false;if(error.code==='VERSION_CONFLICT'||error.code==='REQUEST_CONFLICT'){kompasPending=null;try{state.data.kompas=await getKompasAccess(userId);}catch{}}render();const after=document.getElementById('kompas-status');if(after){after.textContent=error.message;after.dataset.error='true';}}
}
function overview(){
 return `${section('Kompas',kompasPanel())}${section('Doelen en afspraken',targetEditor.render(state.data.targets,state.errors.targets))}${section('Beginscherm van de klant',beginschermBlok.render(state.data.targets,state.errors.targets))}${section('Voortgangsrapporten',`<div class="coach-actions" style="margin-bottom:14px"><a class="knop knop--stil" href="/coach/rapport.html?id=${encodeURIComponent(userId)}">Nieuw voortgangsrapport →</a></div><div id="rapport-geschiedenis" data-client="${encodeURIComponent(userId)}"><p class="coach-muted">Rapportgeschiedenis laden…</p></div>`)}${section('Google-back-up',renderBackup(state.data.backup,state.errors.backup))}`;
}
function training(){return workoutEntry()+`<div class="coach-actions"><a class="knop knop--stil" href="/coach/programmas.html?id=${encodeURIComponent(userId)}">Programma’s bouwen en aanpassen →</a></div>`+section('Toegewezen programma’s',state.errors.programs?`<p class="coach-load-error">${e(state.errors.programs)}</p>`:(state.data.programs||[]).map(row=>`<article class="coach-record"><h3>${e(row.data?.name||row.data?.naam||row.data?.program_name||'Trainingsprogramma')}</h3>${values(row.data)}${(row.data?.workouts||[]).map(w=>`<details><summary>${e(w.name||w.naam||w.workout_name||'Workout')}</summary>${values(w)}${nested(w)}</details>`).join('')}</article>`).join('')||'<p class="coach-empty">Nog geen programma toegewezen.</p>')+section('Geregistreerde trainingen',records('workouts',row=>{const d=dataOf(row);return `<p>${e(d.workout_name||d.workout_id||'Training')}</p>${values(d)}${Array.isArray(d.sets)&&d.sets.length?`<div class="coach-table-wrap"><table class="coach-table"><thead><tr><th>Oefening</th><th>Herhalingen</th><th>Gewicht</th><th>RPE / RIR</th><th>Notitie</th></tr></thead><tbody>${d.sets.map(s=>`<tr><td>${e(s.exercise_name||s.exercise_id||'Oefening')}</td>${isCardioSet(s)?`<td>${e(n(s.duration_min))} min</td><td>${Number(s.distance_km)>0?`${e(n(s.distance_km))} km`:'—'}</td>`:`<td>${e(s.reps??s.reps_done??'—')}</td><td>${e(n(s.weight_kg??s.kg))} kg</td>`}<td>${e(s.rpe??s.rir??'—')}</td><td>${e(s.notes||'—')}</td></tr>`).join('')}</tbody></table></div>`:nested(d)}`;}));}
function workoutEntry(){
 const options=workoutOptions(state.data.programs||[]);
 const lines=workoutDraft.lines.map((line,index)=>{
  // Vorige prestatie van de klant: één keer per regel berekend, voedt zowel de
  // "Vorige keer"-regel (punt 20) als de grijze voorbeeldwaarden (punt 21).
  const previous=previousForLine(state.data.workouts||[],line),quick=previousSetHint(previous,0),prev=previousText(previous);
  return `<tr data-line="${index}">`
  +`<td data-label="Oefening"><div class="workout-entry-name"><button type="button" class="workout-entry-toggle" data-toggle-line="${index}" aria-expanded="${line.expanded?'true':'false'}" aria-controls="workout-entry-sets-${index}" aria-label="${line.expanded?'Sets dichtklappen':'Per set invullen'}" title="${line.expanded?'Sets dichtklappen':'Per set invullen'}">${chevron}</button><input type="text" data-field="exercise_name" value="${e(line.exercise_name)}" placeholder="Oefening" autocomplete="off" aria-label="Oefening"><button type="button" class="workout-entry-toggle workout-entry-swap" data-swap-line="${index}" aria-label="Oefening kiezen of wisselen" title="Oefening kiezen of wisselen">⇄</button><button type="button" class="workout-entry-toggle workout-entry-history" data-history-line="${index}" aria-label="Historiek van deze oefening" title="Historiek"${line.exercise_id||String(line.exercise_name||'').trim()?'':' disabled'}>${kalender}</button></div>${line.original_exercise_name?`<p class="workout-entry-swapped">Gewisseld van ${e(line.original_exercise_name)} · <button type="button" data-unswap-line="${index}">terugzetten</button></p>`:''}<p class="workout-entry-prev"${prev?'':' hidden'}>${e(prev)}</p></td>`
  +`<td data-label="Sets"><input type="number" data-field="sets" value="${e(line.sets)}" inputmode="numeric" min="1" max="20" step="1" placeholder="3" aria-label="Sets"></td>`
  +(line.perSet
   ?`<td class="workout-entry-summary" data-label="Per set" colspan="3">${e(summarizeSetRows(line)||'Nog niets ingevuld')}</td>`
   :`<td data-label="Herhalingen"><input type="number" data-field="reps" value="${e(line.reps)}" inputmode="numeric" min="1" max="1000" step="1" placeholder="${e(quick?.reps||'8')}" aria-label="Herhalingen"></td>`
    +`<td data-label="Gewicht (kg)"><input type="number" data-field="kg" value="${e(line.kg)}" inputmode="decimal" min="0" max="1500" step="0.5" placeholder="${e(quick?.kg||'60')}" aria-label="Gewicht in kilogram"></td>`
    +`<td data-label="RPE"><input type="number" data-field="rpe" value="${e(line.rpe)}" inputmode="decimal" min="1" max="10" step="0.5" placeholder="${e(quick?.rpe||'—')}" aria-label="RPE"></td>`)
  +`<td data-label=""><button type="button" class="knop knop--stil" data-remove-line="${index}"${workoutDraft.lines.length===1?' disabled':''}>Regel verwijderen</button></td></tr>`
  +(line.expanded?`<tr class="workout-entry-setrows" data-setrows="${index}"><td colspan="6"><div class="workout-entry-sets" id="workout-entry-sets-${index}">${(line.setRows||[]).map((row,position)=>{const hint=previousSetHint(previous,position);return `<div class="workout-entry-set" data-set-line="${index}" data-set-row="${position}"><span class="workout-entry-set-label">Set ${position+1}</span><label><span>Herhalingen</span><input type="number" data-set-field="reps" value="${e(row.reps)}" inputmode="numeric" min="1" max="1000" step="1" placeholder="${e(hint?.reps||'8')}"></label><label><span>Gewicht (kg)</span><input type="number" data-set-field="kg" value="${e(row.kg)}" inputmode="decimal" min="0" max="1500" step="0.5" placeholder="${e(hint?.kg||'60')}"></label><label><span>RPE</span><input type="number" data-set-field="rpe" value="${e(row.rpe)}" inputmode="decimal" min="1" max="10" step="0.5" placeholder="${e(hint?.rpe||'—')}"></label></div>`;}).join('')}<button type="button" class="knop knop--stil workout-entry-uniform" data-uniform-line="${index}">Zelfde voor elke set</button></div></td></tr>`:'');
 }).join('');
 return section('Workout loggen',`<p class="coach-help">Leg vast wat ${e(clientName)} deed. De training komt in zijn app te staan alsof hij ze zelf loggde, en telt mee in zijn geschiedenis.</p>`
  +`<form id="workout-entry-form" class="coach-form">`
  +`<label>Datum<input name="date" type="date" value="${e(workoutDraft.date)}" max="${e(today())}" required></label>`
  +`<label>Workout<select name="option" id="workout-entry-option"><option value="">Losse training</option>${options.map((option,index)=>`<option value="${index}"${String(index)===workoutDraft.option?' selected':''}>${e(option.label)}</option>`).join('')}</select></label>`
  +`<div class="coach-table-wrap"><table class="coach-table coach-entry-table"><thead><tr><th>Oefening</th><th>Sets</th><th>Herhalingen</th><th>Gewicht (kg)</th><th>RPE</th><th>Actie</th></tr></thead><tbody id="workout-entry-lines">${lines}</tbody></table></div>`
  +`<div class="coach-actions"><button type="button" class="knop knop--stil" id="workout-entry-add">Oefening toevoegen</button><button type="submit" class="knop" id="workout-entry-save"${workoutDraft.busy?' disabled':''}>Workout opslaan</button></div>`
  +`<p class="coach-status" id="workout-entry-status" role="status"${workoutDraft.error?' data-error="true"':''}>${e(workoutDraft.error)}</p></form>`);
}
function nutrition(){return section('Maaltijden en voedingsinname',records('nutrition',row=>{const d=dataOf(row);const photoLink=coachPhotoLink(row);return `${photoLink?`<a class="action-link" style="display:inline-flex;align-items:center;min-height:44px;margin-bottom:12px;" href="${e(photoLink)}">Maaltijdfoto bekijken ↗</a>`:''}${values(d)}${Array.isArray(d.items)&&d.items.length?`<div class="coach-table-wrap"><table class="coach-table"><thead><tr><th>Product</th><th>Hoeveelheid</th><th>kcal</th><th>E / K / V (g)</th></tr></thead><tbody>${d.items.map(it=>`<tr><td>${e(it.name||it.naam||'Product')}</td><td>${e(n(it.grams??it.gram))} g</td><td>${e(n(it.kcal))}</td><td>${e(n(it.eiwit??it.protein))} / ${e(n(it.kh??it.carbs))} / ${e(n(it.vet??it.fat))}</td></tr>`).join('')}</tbody></table></div>`:nested(d)}`;}));}
function feedback(){const f=state.feedbackDraft;return `<div class="coach-feedback"><section class="coach-panel"><p class="coach-label">Feedback voor je klant</p><h2>${f.id?'Concept verder schrijven':'Maak de volgende stap helder.'}</h2><form id="feedback-form" class="coach-form"><label>Datum<input name="log_date" type="date" value="${e(f.log_date)}" required max="${today()}"></label><label>Jouw feedback<textarea name="text" required maxlength="12000" placeholder="Wat valt op? Wat gaat goed? Waar leg je de focus?">${e(f.text)}</textarea></label><label>Concrete acties<textarea name="actions" maxlength="6000" placeholder="Maak de volgende stap concreet en haalbaar.">${e(f.actions)}</textarea></label><p class="coach-help">Een concept blijft privé. Publiceren maakt deze feedback zichtbaar voor je klant in de app.</p><div class="coach-actions"><button class="knop knop--stil" type="submit" value="draft">Concept opslaan</button><button class="knop" type="submit" value="published">Publiceren voor klant</button></div><p id="feedback-status" class="coach-status" role="status"></p></form></section><section class="coach-panel"><h2>Eerdere feedback</h2>${state.errors.feedback?`<p class="coach-load-error">${e(state.errors.feedback)}</p>`:(state.data.feedback||[]).length?(state.data.feedback||[]).map(row=>`<article class="coach-record"><div class="coach-section-title"><span class="coach-date">${e(formatDate(row.log_date))}</span><span class="status-pill">${row.status==='published'?'Gepubliceerd':'Concept'}</span></div><p>${e(row.data?.text||row.data?.algemeen||'')}</p>${row.data?.actions||row.data?.acties?`<p><strong>Acties</strong><br>${e(row.data.actions||row.data.acties)}</p>`:''}${row.status!=='published'?`<button type="button" class="knop knop--stil edit-draft" data-id="${e(row.id)}">Concept bewerken</button>`:''}</article>`).join(''):'<p class="coach-empty">Je eerste feedback maakt hier het verschil.</p>'}</section></div><section class="coach-panel coach-private"><p class="coach-label">Alleen voor bevoegde coaches</p><h2>Interne notities</h2><p class="coach-help">Deze notities worden afzonderlijk opgeslagen en zijn niet zichtbaar voor de klant.</p><form id="note-form" class="coach-form"><label>Nieuwe interne notitie<textarea name="text" required maxlength="12000" placeholder="Context voor je volgende gesprek…">${e(state.note)}</textarea></label><div class="coach-actions"><button class="knop knop--stil" type="submit">Interne notitie opslaan</button></div><p id="note-status" class="coach-status" role="status"></p></form>${records('notes',row=>`<p>${e(row.data?.text||'')}</p>`)}</section>`;}
function render(){
 const failed=['daily','weekly','workouts','nutrition','metrics'].filter(key=>state.errors[key]);
 container.innerHTML=`<div class="client-quick-actions"><a href="/coach/programmas.html?id=${encodeURIComponent(userId)}">Programma’s beheren</a><button type="button" id="jump-targets">Doelen en afspraken</button><button type="button" id="open-feedback">Schrijf feedback</button><a href="/coach/rapport.html?id=${encodeURIComponent(userId)}">Voortgangsrapport</a><a href="/coach/doc.html?klant=${encodeURIComponent(userId)}">Exporteer logboek ↗</a><button type="button" id="refresh-client">Vernieuwen</button></div>${failed.length?'<p class="client-load-warning" role="status">Niet alle gegevens konden worden geladen. De beschikbare registraties blijven zichtbaar en worden als onvolledig aangeduid.</p>':''}${progress.render()}<section id="client-records"><div class="client-records-heading"><h2>Gegevens en coaching</h2><label for="period">Registraties in deze periode<select id="period"><option value="14" ${state.range==='14'?'selected':''}>Laatste 14 dagen</option><option value="30" ${state.range==='30'?'selected':''}>Laatste 30 dagen</option><option value="90" ${state.range==='90'?'selected':''}>Laatste 90 dagen</option><option value="365" ${state.range==='365'?'selected':''}>Laatste jaar</option><option value="all" ${state.range==='all'?'selected':''}>Volledige geschiedenis</option></select></label></div><div class="coach-tabs" role="tablist" aria-label="Klantgegevens">${tabs.map(([id,title])=>`<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${state.tab===id}" tabindex="${state.tab===id?'0':'-1'}" data-tab="${id}">${title}</button>`).join('')}</div><div class="coach-tabpanel" id="panel-${state.tab}" role="tabpanel" aria-labelledby="tab-${state.tab}" tabindex="0">${state.tab==='overview'?overview():state.tab==='checkins'?section('Dagelijkse check-ins',records('daily'))+section('Weekreflecties',records('weekly')):state.tab==='training'?training():state.tab==='nutrition'?nutrition():state.tab==='progress'?section('Metingen en progressie',records('metrics')):feedback()}</div></section>`;
 progress.wire(render);
 const rapportPaneel=document.getElementById('rapport-geschiedenis');
 if(rapportPaneel)import('./report-history.js').then(m=>m.mountReportHistory(rapportPaneel,userId)).catch(()=>{rapportPaneel.innerHTML='<p class="coach-muted">De rapportgeschiedenis is nu niet beschikbaar.</p>';});
 document.getElementById('refresh-client').onclick=load;
 container.querySelectorAll('[data-tab]').forEach(button=>{button.onclick=()=>selectTab(button.dataset.tab);button.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();let index=tabs.findIndex(([id])=>id===state.tab);index=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectTab(tabs[index][0],true);}};});
 document.getElementById('period').onchange=event=>{state.range=event.target.value;render();document.getElementById('period').focus({preventScroll:true});};
 document.getElementById('open-feedback')?.addEventListener('click',()=>selectTab('feedback',true));
 document.getElementById('jump-targets')?.addEventListener('click',()=>{selectTab('overview');document.getElementById('edit-targets')?.click();document.getElementById('targets-form')?.scrollIntoView({behavior:'smooth',block:'center'});});
 targetEditor.wire(state.data.targets,render);
 beginschermBlok.wire(state.data.targets);
 wireKompas();
 wireFeedback();
 wireWorkoutEntry();
}
function wireWorkoutEntry(){
 const form=document.getElementById('workout-entry-form');if(!form)return;
 const options=workoutOptions(state.data.programs||[]);
 const selectElement=document.getElementById('workout-entry-option');
 form.elements.date.onchange=event=>{workoutDraft.date=event.target.value;};
 // Een gekozen workout vult de oefeningen en de voorgeschreven sets alvast in.
 selectElement.onchange=event=>{
  // Al ingevulde regels mogen niet stil verdwijnen door een andere keuze.
  if(workoutDraft.lines.some(line=>!lineIsEmpty(line))&&!confirm('Je hebt al iets ingevuld. Een andere workout kiezen vervangt de regels.')){
   event.target.value=workoutDraft.option;return;
  }
  workoutDraft.option=event.target.value;
  const option=pickedWorkout(options,event.target.value);
  workoutDraft.lines=option&&option.exercises.length
   ?option.exercises.map(exercise=>({...emptyLine(),exercise_id:exercise.exercise_id,exercise_name:exercise.exercise_name,sets:exercise.sets?String(exercise.sets):''}))
   :[emptyLine()];
  state.dirty=anyDirty();render();document.getElementById('workout-entry-option')?.focus();
 };
 form.querySelectorAll('[data-line] input[data-field]').forEach(input=>{
  input.oninput=()=>{
   const index=Number(input.closest('[data-line]').dataset.line),line=workoutDraft.lines[index];
   if(!line)return;
   line[input.dataset.field]=input.value;state.dirty=anyDirty();
   if(input.dataset.field==='exercise_name'){
    // Zelf typen maakt de regel vrije tekst: de oude programmaverwijzing klopt dan
    // niet meer, en de "vorige keer"-hint volgt live de getypte naam.
    line.exercise_id='';
    updateLineHints(index);
    return;
   }
   if(input.dataset.field!=='sets'||!line.perSet)return;
   // Alleen hertekenen als het aantal setregels echt verandert, en dan meteen de focus teruggeven.
   const next=syncSetRows(line);
   if(next.length===line.setRows.length)return;
   line.setRows=next;render();
   const again=document.querySelector(`[data-line="${index}"] [data-field="sets"]`);
   if(again){again.focus({preventScroll:true});try{again.setSelectionRange(again.value.length,again.value.length);}catch{/* number-invoer laat geen caret toe */}}
  };
 });
 // Uitvouwen: elke set krijgt zijn eigen regel, de eerste keer voorgevuld met wat er al stond.
 form.querySelectorAll('[data-toggle-line]').forEach(button=>{button.onclick=()=>{
  const line=workoutDraft.lines[Number(button.dataset.toggleLine)];if(!line)return;
  if(!line.perSet){line.setRows=seedSetRows(line);line.perSet=true;}
  line.expanded=!line.expanded;
  state.dirty=anyDirty();render();
  document.querySelector(`[data-toggle-line="${button.dataset.toggleLine}"]`)?.focus({preventScroll:true});
 };});
 form.querySelectorAll('[data-set-field]').forEach(input=>{input.oninput=()=>{
  const cell=input.closest('[data-set-line]');
  const line=workoutDraft.lines[Number(cell.dataset.setLine)],row=line?.setRows?.[Number(cell.dataset.setRow)];
  if(row){row[input.dataset.setField]=input.value;state.dirty=anyDirty();}
 };});
 // Terug naar één waarde voor alle sets, met de eerste ingevulde set als vertrekpunt.
 form.querySelectorAll('[data-uniform-line]').forEach(button=>{button.onclick=()=>{
  const line=workoutDraft.lines[Number(button.dataset.uniformLine)];if(!line)return;
  const first=(line.setRows||[]).find(row=>row.reps||row.kg||row.rpe)||{reps:'',kg:'',rpe:''};
  Object.assign(line,{perSet:false,expanded:false,setRows:[],reps:first.reps,kg:first.kg,rpe:first.rpe});
  state.dirty=anyDirty();render();
  document.querySelector(`[data-toggle-line="${button.dataset.uniformLine}"]`)?.focus({preventScroll:true});
 };});
 form.querySelectorAll('[data-remove-line]').forEach(button=>{button.onclick=()=>{
  const index=Number(button.dataset.removeLine);
  workoutDraft.lines=workoutDraft.lines.filter((_,position)=>position!==index);
  if(!workoutDraft.lines.length)workoutDraft.lines=[emptyLine()];
  state.dirty=anyDirty();render();
  // Toetsenbordfocus blijft bij de tabel in plaats van naar body te vallen.
  const next=Math.min(index,workoutDraft.lines.length-1);
  (document.querySelector(`[data-line="${next}"] [data-field="exercise_name"]`)||document.getElementById('workout-entry-add'))?.focus();
  formStatus('workout-entry-status','Regel verwijderd.');
 };});
 form.querySelectorAll('[data-swap-line]').forEach(button=>{button.onclick=()=>openEntrySwap(Number(button.dataset.swapLine));});
 form.querySelectorAll('[data-history-line]').forEach(button=>{button.onclick=()=>openEntryHistory(Number(button.dataset.historyLine));});
 form.querySelectorAll('[data-unswap-line]').forEach(button=>{button.onclick=()=>{
  const line=workoutDraft.lines[Number(button.dataset.unswapLine)];
  if(!line||(!line.original_exercise_id&&!line.original_exercise_name))return;
  line.exercise_id=line.original_exercise_id;line.exercise_name=line.original_exercise_name;
  line.original_exercise_id='';line.original_exercise_name='';
  state.dirty=anyDirty();render();
  document.querySelector(`[data-line="${button.dataset.unswapLine}"] [data-field="exercise_name"]`)?.focus({preventScroll:true});
 };});
 document.getElementById('workout-entry-add').onclick=()=>{workoutDraft.lines=[...workoutDraft.lines,emptyLine()];render();document.querySelector('[data-line]:last-child [data-field="exercise_name"]')?.focus();};
 form.onsubmit=async event=>{
  event.preventDefault();if(workoutDraft.busy)return;
  let row;
  // Dezelfde aanvraagcode bij een herhaalde poging: een verloren antwoord mag geen tweede sessie opleveren.
  try{row=buildWorkoutRow({userId,date:workoutDraft.date,workout:pickedWorkout(options),lines:workoutDraft.lines,requestId:workoutDraft.requestId,today:today()});}
  catch(error){workoutDraft.error=error.message;formStatus('workout-entry-status',error.message,true);return;}
  workoutDraft.busy=true;workoutDraft.error='';setBusy(form,true);formStatus('workout-entry-status','Workout opslaan…');
  try{
   // De workouts van voor deze sessie: daartegen worden de nieuwe records gemeten.
   const eerder=[...(state.data.workouts||[])];
   const saved=await saveRecord('workout_logs',row);
   state.data.workouts=[saved,...(state.data.workouts||[])].sort((a,b)=>String(dateOf(b)).localeCompare(String(dateOf(a)))||Number(b.id)-Number(a.id));
   workoutDraft=newWorkoutDraft();state.dirty=anyDirty();
   progress.update(state.data,state.errors,today());
   render();toast(`Workout opgeslagen voor ${clientName}.`);
   document.getElementById('workout-entry-add')?.focus({preventScroll:true});
   // Het overzicht van de klant-app, ook hier: spieren, nieuwe records, sets. Extra: mislukt het, dan staat de
   // workout er toch.
   toonKlaar(saved,eerder).catch(()=>{});
  }catch(error){
   // De melding staat in het concept, zodat ze een hertekening van het paneel overleeft.
   workoutDraft.busy=false;workoutDraft.error=error.message;render();
   document.getElementById('workout-entry-save')?.focus({preventScroll:true});
  }
 };
}
// Hints live bijwerken zonder volledige hertekening: een render op elke toetsaanslag
// zou de focus in het naamveld breken.
function updateLineHints(index){
 const line=workoutDraft.lines[index],rowEl=document.querySelector(`[data-line="${index}"]`);
 if(!line||!rowEl)return;
 const previous=previousForLine(state.data.workouts||[],line),quick=previousSetHint(previous,0),prev=previousText(previous);
 const prevEl=rowEl.querySelector('.workout-entry-prev');
 if(prevEl){prevEl.textContent=prev;prevEl.hidden=!prev;}
 const historyButton=rowEl.querySelector('[data-history-line]');
 if(historyButton)historyButton.disabled=!(line.exercise_id||String(line.exercise_name||'').trim());
 const place=(scope,selector,hint,fallback)=>{const el=scope.querySelector(selector);if(el)el.placeholder=hint||fallback;};
 place(rowEl,'[data-field="reps"]',quick?.reps,'8');place(rowEl,'[data-field="kg"]',quick?.kg,'60');place(rowEl,'[data-field="rpe"]',quick?.rpe,'—');
 document.querySelectorAll(`[data-setrows="${index}"] [data-set-line]`).forEach(cell=>{
  const hint=previousSetHint(previous,Number(cell.dataset.setRow));
  place(cell,'[data-set-field="reps"]',hint?.reps,'8');place(cell,'[data-set-field="kg"]',hint?.kg,'60');place(cell,'[data-set-field="rpe"]',hint?.rpe,'—');
 });
}
// Oefening kiezen of wisselen in het logpaneel (whiteboard punt 22): zelfde idee als de
// wissel in de klant-app — alleen deze sessie, het programma zelf blijft ongewijzigd.
let entryCatalog=null,entryDialog=null;
async function entryLibrary(){
 if(!entryCatalog){
  const response=await fetch('/data/exercises.json');
  if(!response.ok)throw new Error('De oefenbibliotheek kon niet geladen worden. Probeer opnieuw.');
  const data=await response.json();
  entryCatalog=(data.exercises||[]).sort((a,b)=>a.name_nl.localeCompare(b.name_nl));
 }
 return entryCatalog;
}
async function openEntrySwap(index){
 const line=workoutDraft.lines[index];if(!line)return;
 if(!entryDialog){entryDialog=document.createElement('dialog');entryDialog.className='entry-swap-dialog';entryDialog.setAttribute('aria-label','Oefening kiezen of wisselen');document.body.appendChild(entryDialog);}
 entryDialog.innerHTML='<p class="coach-muted">Oefenbibliotheek laden…</p>';
 entryDialog.showModal();
 let catalog;
 try{catalog=await entryLibrary();}
 catch(error){entryDialog.innerHTML=`<p class="coach-load-error" role="alert">${e(error.message)}</p><button type="button" class="knop knop--stil" id="entry-swap-close">Sluiten</button>`;document.getElementById('entry-swap-close').onclick=()=>entryDialog.close();return;}
 const current=String(line.exercise_name||'').trim();
 entryDialog.innerHTML=`<div class="entry-swap-head"><div><p class="eyebrow">${current?'Oefening wisselen':'Oefening kiezen'}</p><h2>${e(current||'Nieuwe oefening')}</h2></div><button type="button" id="entry-swap-close" aria-label="Sluiten">✕</button></div><p class="coach-help">${current?`Alleen voor deze sessie: het programma van ${e(clientName)} blijft ongewijzigd.`:'Kies een oefening uit de bibliotheek; vrij typen in de tabel kan ook.'}</p><label>Zoek<input id="entry-swap-search" type="search" placeholder="Naam, spiergroep of materiaal" autocomplete="off"></label><div class="entry-swap-list" id="entry-swap-results"></div>`;
 const results=document.getElementById('entry-swap-results');
 const show=()=>{
  const items=filterExercises(catalog,{query:document.getElementById('entry-swap-search').value}).filter(item=>item.id!==line.exercise_id).slice(0,40);
  results.innerHTML=items.map(item=>`<button type="button" class="entry-swap-item" data-pick="${e(item.id)}"><strong>${e(item.name_nl)}</strong><small>${[item.spiergroep,item.equipment].filter(Boolean).map(e).join(' · ')}</small></button>`).join('')||'<p class="coach-empty">Geen passende oefening gevonden.</p>';
  results.querySelectorAll('[data-pick]').forEach(button=>{button.onclick=()=>{const item=catalog.find(c=>c.id===button.dataset.pick);if(item)applyEntrySwap(index,item);};});
 };
 document.getElementById('entry-swap-close').onclick=()=>entryDialog.close();
 document.getElementById('entry-swap-search').oninput=show;
 show();document.getElementById('entry-swap-search').focus();
}
function applyEntrySwap(index,item){
 const line=workoutDraft.lines[index];if(!line)return;
 // Het origineel maar één keer vastleggen: wie de wissel nog eens wisselt, blijft
 // naar de oorspronkelijke programma-oefening verwijzen.
 if(!line.original_exercise_id&&!line.original_exercise_name&&(line.exercise_id||String(line.exercise_name||'').trim())){line.original_exercise_id=line.exercise_id;line.original_exercise_name=line.exercise_name;}
 line.exercise_id=item.id;line.exercise_name=item.name_nl;
 state.dirty=anyDirty();entryDialog.close();render();
 document.querySelector(`[data-line="${index}"] [data-field="exercise_name"]`)?.focus({preventScroll:true});
}
// Historiek van één oefening voor deze klant (18/11/2026, wens van Maxime: "hetzelfde agenda icoontje per oefening
// per klant zodat ik in een snelle oogopslag alle gegevens kan zien"). Zelfde inhoud als in de klant-app: de
// zwaarste set ooit en elke sessie met al haar sets.
let historyDialog=null;
function openEntryHistory(index){
 const line=workoutDraft.lines[index];if(!line)return;
 const name=String(line.exercise_name||'').trim();if(!line.exercise_id&&!name)return;
 if(!historyDialog){historyDialog=document.createElement('dialog');historyDialog.className='entry-swap-dialog entry-history-dialog';historyDialog.setAttribute('aria-label','Historiek van deze oefening');document.body.appendChild(historyDialog);historyDialog.addEventListener('click',event=>{if(event.target===historyDialog)historyDialog.close();});}
 const sessies=historyForLine(state.data.workouts||[],line),record=heaviestSet(sessies);
 const regel=set=>`${isCardioSet(set)?`${e(n(set.duration_min))} min${Number(set.distance_km)>0?` · ${e(n(set.distance_km))} km`:''}`:`${e(String(set.reps??'?'))} × ${e(String(set.weight_kg??'?'))} kg`}${set.rpe==null||set.rpe===''?'':` · RPE ${e(String(set.rpe))}`}`;
 historyDialog.innerHTML=`<div class="entry-swap-head"><div><p class="eyebrow">Historiek · ${e(clientName)}</p><h2>${e(name||'Oefening')}</h2></div><button type="button" id="entry-history-close" aria-label="Sluiten">✕</button></div>`
  +(state.errors.workouts?`<p class="coach-load-error" role="alert">${e(state.errors.workouts)}</p>`:'')
  +(record?`<p class="entry-history-record"><span>Zwaarste set</span>${e(String(record.reps))} × ${e(String(record.kg))} kg op ${e(formatDate(record.date))}</p>`:'')
  +(sessies.length?`<div class="entry-history-list">${sessies.map(sessie=>`<div class="entry-history-session"><span>${e(formatDate(sessie.date))}</span><p>${sessie.sets.map(regel).join(' / ')}</p></div>`).join('')}</div>`
   :state.errors.workouts?'':`<p class="coach-empty">${e(clientName)} heeft deze oefening nog niet gelogd.</p>`);
 document.getElementById('entry-history-close').onclick=()=>historyDialog.close();
 const knop=document.querySelector(`[data-history-line="${index}"]`);
 historyDialog.onclose=()=>knop?.isConnected&&knop.focus({preventScroll:true});
 historyDialog.showModal();document.getElementById('entry-history-close').focus();
}
// Het overzicht na een opgeslagen workout, zoals de klant het in zijn app ziet (workout-klaar.js): de lichaamsfiguur
// met wat er getraind is, de nieuwe records met een korte confetti, en dan de sets per spier. De figuur is die van
// de klant-app; welk lichaam getoond wordt, onthoudt deze browser per klant.
const LICHAAM_SLEUTEL=`mdk2-coach-spierkaart-${userId}`,spierkaarten=new Map();
let klaarDialog=null,klaarLichaam='man';
try{if(localStorage.getItem(LICHAAM_SLEUTEL)==='vrouw')klaarLichaam='vrouw';}catch{/* zonder opslag blijft de standaard */}
async function laadSpierkaart(model){
 if(!spierkaarten.has(model)){try{const antwoord=await fetch(`/data/spierkaart/${model}.json`);const kaart=antwoord.ok?await antwoord.json():null;if(geldigeKaart(kaart))spierkaarten.set(model,kaart);}catch{/* zonder figuur blijft de rest van het overzicht staan */}}
 return spierkaarten.get(model)||null;
}
async function toonKlaar(saved,eerder){
 const traag=belofte=>Promise.race([belofte,new Promise(klaar=>setTimeout(()=>klaar(null),2500))]);
 const [catalog,kaart]=await Promise.all([traag(entryLibrary().catch(()=>null)),traag(laadSpierkaart(klaarLichaam))]);
 const stand=spierenVanWorkout(saved,catalog||[]),records=recordsVanWorkout(eerder,saved);
 // Niets te tonen (alleen cardio, geen records): de melding "Workout opgeslagen" volstaat.
 if(!stand.getraind.length&&!records.length)return;
 if(!klaarDialog){klaarDialog=document.createElement('dialog');klaarDialog.className='klaar-venster klaar-blad';klaarDialog.setAttribute('aria-labelledby','klaar-titel');document.body.appendChild(klaarDialog);klaarDialog.addEventListener('click',event=>{if(event.target===klaarDialog)klaarDialog.close();});}
 const teken=(figuur,stil=false)=>{
  klaarDialog.classList.toggle('klaar-venster--stil',stil);
  klaarDialog.innerHTML=klaarHtml({naam:`${saved.data?.workout_name||'Workout'} · ${clientName}`,kaart:stand.getraind.length?figuur:null,...stand,records,oefeningen:oefeningenVanWorkout(saved),volume:workoutVolume(saved)});
  const tekening=klaarDialog.querySelector('.spierkaart');
  if(tekening)tekening.insertAdjacentHTML('afterend',`<div class="klaar-lichaam" role="group" aria-label="Lichaam">${['man','vrouw'].map(model=>`<button type="button" data-lichaam="${model}" aria-pressed="${model===klaarLichaam}">${model==='man'?'Man':'Vrouw'}</button>`).join('')}</div>`);
  klaarDialog.querySelectorAll('[data-lichaam]').forEach(knop=>{knop.onclick=async()=>{
   const gekozen=knop.dataset.lichaam==='vrouw'?'vrouw':'man',nieuw=await laadSpierkaart(gekozen);if(!nieuw)return;
   klaarLichaam=gekozen;try{localStorage.setItem(LICHAAM_SLEUTEL,gekozen);}catch{/* de keuze geldt dan alleen nu */}
   teken(nieuw,true);klaarDialog.querySelector(`[data-lichaam="${gekozen}"]`)?.focus({preventScroll:true});
  };});
  klaarDialog.querySelector('[data-sluit]').onclick=()=>klaarDialog.close();
 };
 teken(kaart);
 klaarDialog.onclose=()=>document.getElementById('workout-entry-add')?.focus({preventScroll:true});
 klaarDialog.showModal();klaarDialog.querySelector('#klaar-knop')?.focus({preventScroll:true});
}
function selectTab(tab,focus=false){state.tab=tab;history.replaceState(null,'',`#${tab}`);render();if(focus)document.getElementById(`tab-${tab}`)?.focus();}
function setBusy(form,busy){form.querySelectorAll('button,input,textarea').forEach(el=>el.disabled=busy);}
function wireFeedback(){
 const form=document.getElementById('feedback-form');if(!form)return;
 form.oninput=()=>{const data=new FormData(form);state.feedbackDraft={...state.feedbackDraft,...Object.fromEntries(data)};state.dirty=anyDirty();};
 form.onsubmit=async event=>{event.preventDefault();const status=event.submitter?.value||'draft';const payload={...state.feedbackDraft,status};setBusy(form,true);formStatus('feedback-status','Opslaan…');try{const saved=await saveFeedback(userId,payload);state.data.feedback=[saved,...(state.data.feedback||[]).filter(r=>r.id!==saved.id)];state.feedbackDraft=status==='draft'?{id:saved.id,log_date:saved.log_date,text:saved.data.text,actions:saved.data.actions||''}:{id:null,log_date:today(),text:'',actions:''};state.dirty=anyDirty();render();formStatus('feedback-status',status==='published'?'Gepubliceerd. Je klant kan deze feedback nu lezen.':'Concept opgeslagen. Alleen zichtbaar voor coaches.');toast(status==='published'?'Feedback gepubliceerd.':'Concept opgeslagen.');}catch(error){formStatus('feedback-status',error.message,true);setBusy(form,false);}};
 document.querySelectorAll('.edit-draft').forEach(button=>button.onclick=()=>{if(state.dirty&&!confirm('Je hebt niet-opgeslagen tekst. Dit concept openen en je huidige feedbacktekst vervangen?'))return;const row=state.data.feedback.find(r=>String(r.id)===button.dataset.id);state.feedbackDraft={id:row.id,log_date:row.log_date,text:row.data?.text||'',actions:row.data?.actions||''};state.dirty=anyDirty();render();document.querySelector('#feedback-form textarea').focus();});
 const noteForm=document.getElementById('note-form');noteForm.oninput=()=>{state.note=noteForm.elements.text.value;state.dirty=anyDirty();};noteForm.onsubmit=async event=>{event.preventDefault();const text=state.note.trim();if(!text){formStatus('note-status','Schrijf eerst een notitie.',true);return;}setBusy(noteForm,true);formStatus('note-status','Opslaan…');try{const saved=await saveRecord('coach_notes',{user_id:userId,log_date:today(),data:{text}});state.data.notes=[saved,...(state.data.notes||[])];state.note='';state.dirty=anyDirty();render();formStatus('note-status','Interne notitie opgeslagen.');}catch(error){formStatus('note-status',error.message,true);setBusy(noteForm,false);}};
}
async function load(){
 const version=++loadVersion;container.setAttribute('aria-busy','true');
 const refresh=document.getElementById('refresh-client');if(refresh){refresh.disabled=true;refresh.textContent='Gegevens laden…';}
 // Load complete history once. Chart and record ranges are display filters;
 // changing them must never replace the latest known client values.
 const options={userId,to:today()};
 const requests={backup:()=>getBackup(userId),daily:()=>listAllRecords('daily_logs',options),weekly:()=>listAllRecords('weekly_summaries',options),workouts:()=>listAllRecords('workout_logs',options),nutrition:()=>listAllRecords('nutrition_logs',options),metrics:()=>listAllRecords('body_metrics',options),targets:()=>getTargets(userId),kompas:()=>getKompasAccess(userId),programs:()=>listPrograms(userId),feedback:()=>listAllRecords('feedback',{userId}),notes:()=>listAllRecords('coach_notes',{userId})};
 await Promise.all(Object.entries(requests).map(async([key,fetch])=>{try{const result=await fetch();if(!['backup','targets','kompas'].includes(key)&&!Array.isArray(result))throw Error('Gegevens zijn niet beschikbaar.');if(version===loadVersion){state.data[key]=result;delete state.errors[key];}}catch(error){if(version===loadVersion){state.data[key]=['backup','targets','kompas'].includes(key)?null:[];state.errors[key]=error.message;}}}));
 if(version!==loadVersion)return;
 progress.update(state.data,state.errors,today());container.removeAttribute('aria-busy');render();
}
window.addEventListener('beforeunload',event=>{if(state.dirty||targetsDirty||beginschermDirty){event.preventDefault();event.returnValue='';}});
try {const session=await requireSession({coach:true});if(session){if(!userId)throw new Error('Kies eerst een klant via het klantenoverzicht.');const clients=await listClients();const client=clients.find(c=>c.id===userId);if(!client)throw new Error('Deze klant bestaat niet of je hebt geen toegang.');document.title=`${client.voornaam||'Klant'} — MDK Coaching`;document.getElementById('client-name').textContent=client.voornaam||'Klant';clientName=client.voornaam||client.email||'deze klant';document.getElementById('client-email').textContent=client.email;const index=clients.findIndex(c=>c.id===userId);if(clients.length>1){const next=clients[(index+1)%clients.length];const a=document.getElementById('next-client');a.hidden=false;a.href=`/coach/klant.html?id=${encodeURIComponent(next.id)}`;a.textContent=`${next.voornaam||'Volgende klant'} →`;}await load();if(state.tab!=='overview'&&new URLSearchParams(location.search).get('edit')!=='targets')document.getElementById(`tab-${state.tab}`)?.scrollIntoView({block:'start'});if(new URLSearchParams(location.search).get('edit')==='targets'&&!state.errors.targets){document.getElementById('jump-targets')?.click();if(document.getElementById('targets-form')){const url=new URL(location.href);url.searchParams.delete('edit');history.replaceState(null,'',url.pathname+url.search+url.hash);}}if(new URLSearchParams(location.search).get('log')==='workout'){selectTab('training');const form=document.getElementById('workout-entry-form');if(form){form.scrollIntoView({behavior:'smooth',block:'start'});document.getElementById('workout-entry-option')?.focus({preventScroll:true});const url=new URL(location.href);url.searchParams.delete('log');history.replaceState(null,'',url.pathname+url.search+url.hash);}}}}catch(error){container.innerHTML=renderError(error.message);document.getElementById('client-email').textContent='';}
