import {requireSession,listClients,listAllRecords,getKompasAccess,setKompasMode} from '../../services/index.js';
import {mountShell,escapeHtml as e,formatDate,renderError,toast} from '../../ui/shell.js';
import {latestKompasPrograms,versionCount,programSummary,intakeSummary,statusLabel} from '../client/kompas-model.js';
await mountShell({role:'coach',active:'klanten'});
const root=document.getElementById('kompas-content'),userId=new URLSearchParams(location.search).get('id');
let session,client,state,rows=[],programs=[],pending=null,busy=false;
const name=()=>client?.voornaam||client?.email||'klant';
function grantLabel(s){
 if(s.grant_status==='active')return ['actief','on'];
 if(s.grant_status==='cancelled')return [s.current_period_end&&Date.parse(s.current_period_end)>Date.now()?`loopt af op ${formatDate(s.current_period_end.slice(0,10))}`:'gestopt','off'];
 return ['geen','off'];
}
function render(){
 const [grant,tone]=grantLabel(state);
 const by=state.changed_by?(state.changed_by===session.user.id?'door jou':'door een coach'):'';
 root.innerHTML=`<p class="kompas-preview-banner" role="status"><strong>Alleen-lezen preview</strong><span>Je bekijkt het Kompas van ${e(name())}. Alleen de klant zelf maakt of wijzigt schema’s en stelt vragen.</span></p>
 <section class="coach-panel"><h2>Kompas-status</h2><dl class="kompas-state"><div><dt>Begeleidingstype</dt><dd data-tone="${state.mode==='kompas'?'on':'off'}">${state.mode==='kompas'?'Kompas (zelfstandig)':'Begeleiding'}</dd></div><div><dt>Toegang</dt><dd data-tone="${tone}">${e(grant)}<small>${state.grant_source==='skool'?'Bron: Skool':'Bron: handmatig'}${state.changed_at?` · ${e(formatDate(state.changed_at.slice(0,10)))} ${by}`:''}</small></dd></div><div><dt>Kompas actief voor klant</dt><dd data-tone="${state.enabled?'on':'off'}" id="kompas-enabled">${state.enabled?'Ja':'Nee'}<small>Versie ${state.version}</small></dd></div></dl><div class="kompas-coach-actions">${state.mode==='kompas'&&state.enabled?'<button type="button" class="knop knop--stil" id="kompas-disable">Terug naar begeleiding</button>':'<button type="button" class="knop" id="kompas-enable">Zet om naar Kompas</button>'}</div><p class="kompas-coach-status" id="kompas-status" role="status"></p><p class="coach-help">Omzetten geeft ${e(name())} meteen toegang tot eigen schema’s, AI-advies op dagboek, voeding en training, en het zelf aanpassen van de voedingsdoelen. Terug naar begeleiding stopt die toegang meteen; programma’s, logs en jouw doelen blijven bewaard.</p></section>
 <section class="coach-panel"><h2>Kompas-schema’s van ${e(name())}</h2>${programs.length?programs.map(row=>{const p=row.data;return `<article class="kompas-program"><div class="kompas-program-head"><div><strong>${e(p.program_name||'Naamloos schema')}</strong><small>${e(programSummary(p))} · versie ${versionCount(rows,p.program_id)} · laatst ${e(formatDate(row.created_at?.slice(0,10)))}</small>${p.intake?`<small>${e(intakeSummary(p.intake))}${p.intake.limitations?` · beperkingen: ${e(p.intake.limitations)}`:''}</small>`:''}</div><span class="status-pill">${e(statusLabel(p.status))}</span></div>${p.description?`<small>${e(p.description)}</small>`:''}<details><summary>Workouts bekijken</summary>${(p.workouts||[]).map(w=>`<h3 style="font-size:14px;margin:10px 0 4px">${e(w.workout_name)}</h3><table><thead><tr><th>Oefening</th><th>Sets × reps</th><th>RPE</th><th>Kg</th></tr></thead><tbody>${(w.exercises||[]).map(x=>`<tr><td>${e(x.exercise_name||x.exercise_id)}</td><td>${e(x.sets)} × ${e(x.reps_target)}</td><td>${x.rpe_target!=null?e(x.rpe_target):'—'}</td><td>${x.weight_target_kg!=null?e(x.weight_target_kg):'—'}</td></tr>`).join('')}</tbody></table>`).join('')}</details></article>`;}).join(''):'<p class="coach-empty">Nog geen eigen Kompas-schema. Coachprogramma’s staan bij Programma’s.</p>'}</section>
 <section class="coach-panel"><h2>Adviesvragen</h2><p class="coach-help">AI-adviesvragen van de klant worden niet bewaard en zijn hier niet zichtbaar. Het advies gebruikt alleen de eigen registraties van de klant en markeert feiten en schattingen apart.</p></section>`;
 document.getElementById('kompas-enable')?.addEventListener('click',()=>change('enable',name()+' omzetten van begeleiding naar Kompas?\n\nDe klant krijgt meteen toegang tot eigen schema’s, AI-advies op dagboek, voeding en training, en kan zelf voedingsdoelen aanpassen. Programma’s, logs en jouw doelen blijven staan. Terugzetten kan altijd.'));
 document.getElementById('kompas-disable')?.addEventListener('click',()=>change('disable',name()+' terugzetten naar begeleiding?\n\nDe Kompas-toegang stopt meteen. Schema’s, logs en doelen blijven bewaard.'));
}
async function change(action,question){
 if(busy||!confirm(question))return;
 if(!pending||pending.action!==action||pending.version!==state.version)pending={requestId:crypto.randomUUID(),action,version:state.version};
 busy=true;const status=document.getElementById('kompas-status');root.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='Kompas-status bijwerken…';delete status.dataset.error;
 try{state=await setKompasMode({requestId:pending.requestId,userId,action,expectedVersion:pending.version});pending=null;busy=false;render();toast(action==='enable'?'Kompas ingeschakeld.':'Kompas gestopt; de klant is terug in begeleiding.');}
 catch(error){busy=false;if(error.code==='VERSION_CONFLICT'||error.code==='REQUEST_CONFLICT')pending=null;root.querySelectorAll('button').forEach(b=>b.disabled=false);status.textContent=error.message;status.dataset.error='true';if(error.code==='VERSION_CONFLICT'){try{state=await getKompasAccess(userId);render();document.getElementById('kompas-status').textContent=error.message;}catch{}}}
}
try{
 session=await requireSession({coach:true});
 if(session){
  if(!userId)throw Error('Kies eerst een klant.');
  client=(await listClients()).find(row=>row.id===userId);
  if(!client)throw Error('Deze klant is niet aan jou toegewezen.');
  document.getElementById('kompas-title').textContent=`Kompas van ${name()}`;document.getElementById('kompas-subtitle').textContent=client.email||'';
  document.getElementById('back-client').href=`/coach/klant.html?id=${encodeURIComponent(userId)}`;document.getElementById('build-link').href=`/coach/programmas.html?id=${encodeURIComponent(userId)}`;
  [state,rows]=await Promise.all([getKompasAccess(userId),listAllRecords('programs',{userId})]);programs=latestKompasPrograms(rows);render();
 }
}catch(error){root.innerHTML=renderError(error.message);}
