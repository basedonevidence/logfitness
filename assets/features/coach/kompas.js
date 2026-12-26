import {requireSession,listClients,listAllRecords,getKompasAccess,setKompasMode,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import {laadIndex} from '../oefening-met-video.js';
import {latestKompasPrograms,programSummary,intakeSummary,statusLabel} from '../client/kompas-model.js';
import {datumVoluit} from './program-domain.js';
import {voorschrift,toonVak} from './schema-model.js';
import {oefeningBeeld} from './schema-gsm.js';
await mountShell({role:'coach',active:'klanten'});
const root=document.getElementById('kompas-content'),userId=new URLSearchParams(location.search).get('id');
let session,client,state,videos=null,programs=[],pending=null,busy=false;
const name=()=>client?.voornaam||client?.email||'de klant',dag=moment=>datumVoluit(moment,today());
// Hoe het met de toegang staat, in gewone woorden: sinds wanneer, en wie of wat ze aanzette.
function grantLabel(s){
 if(s.grant_status==='active')return ['Actief','on'];
 if(s.grant_status==='cancelled')return [s.current_period_end&&Date.parse(s.current_period_end)>Date.now()?`Loopt af op ${dag(s.current_period_end)}`:'Gestopt','off'];
 return ['Nog nooit aangezet','off'];
}
const oefening=x=>`<div class="builder-read-exercise">${oefeningBeeld(videos,x.exercise_id)}<div><strong>${e(x.exercise_name||x.exercise_id)}</strong><span>${e([voorschrift(x)||[x.sets,x.reps_target].filter(Boolean).join(' × '),toonVak('rpe_target',x.rpe_target)&&`hoe zwaar: ${toonVak('rpe_target',x.rpe_target)}`].filter(Boolean).join(', '))}</span>${x.notes?`<p>${e(x.notes)}</p>`:''}</div></div>`;
function schema(row){
 const p=row.data,intake=p.intake;
 return `<article class="kompas-program"><div class="kompas-program-head"><strong>${e(p.program_name||'Zonder naam')}</strong><span class="status-pill">${e(statusLabel(p.status))}</span></div><small>${e(programSummary(p))}, gewijzigd op ${e(dag(row.created_at))}</small>${intake?`<small>${e(intakeSummary(intake))}</small>${intake.limitations?`<small>Beperkingen: ${e(intake.limitations)}</small>`:''}`:''}${p.description?`<p>${e(p.description)}</p>`:''}<details><summary>Trainingen bekijken</summary>${(p.workouts||[]).map(w=>`<section class="builder-read-workout"><h3>${e(w.workout_name||'Training')}</h3>${(w.exercises||[]).map(oefening).join('')}</section>`).join('')}</details></article>`;
}
function render(){
 const [grant,tone]=grantLabel(state),aan=state.mode==='kompas'&&state.enabled;
 const door=state.changed_by?(state.changed_by===session.user.id?'door jou':'door een coach'):'';
 const sinds=state.changed_at?[state.grant_source==='skool'?'Via Skool':door&&door.replace('door','Door'),dag(state.changed_at)].filter(Boolean).join(', '):'';
 root.innerHTML=`<section class="coach-panel"><dl class="kompas-state"><div><dt>Kompas</dt><dd data-tone="${state.enabled?'on':'off'}" id="kompas-enabled">${state.enabled?'Aan':'Uit'}</dd></div><div><dt>Toegang</dt><dd data-tone="${tone}">${e(grant)}${sinds?`<small>${e(sinds)}</small>`:''}</dd></div></dl><div class="kompas-coach-actions">${aan?'<button type="button" class="knop knop--stil" id="kompas-disable">Terug naar begeleiding</button>':'<button type="button" class="knop" id="kompas-enable">Zet om naar Kompas</button>'}</div><p class="kompas-coach-status" id="kompas-status" role="status"></p></section>
 <section class="coach-panel"><h2>Eigen schema’s</h2>${programs.map(schema).join('')||'<p class="coach-empty">Nog geen eigen schema.</p>'}</section>`;
 document.getElementById('kompas-enable')?.addEventListener('click',()=>change('enable',name()+' omzetten van begeleiding naar Kompas?\n\nDe klant maakt dan zelf schema’s, past zelf de voedingsdoelen aan en krijgt advies van de AI. Alles wat er staat, blijft staan. Terugzetten kan altijd.'));
 document.getElementById('kompas-disable')?.addEventListener('click',()=>change('disable',name()+' terugzetten naar begeleiding?\n\nDe toegang tot Kompas stopt meteen. Schema’s, logs en doelen blijven staan.'));
}
async function change(action,question){
 if(busy||!confirm(question))return;
 if(!pending||pending.action!==action||pending.version!==state.version)pending={requestId:crypto.randomUUID(),action,version:state.version};
 busy=true;const status=document.getElementById('kompas-status');root.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='Bewaren…';delete status.dataset.error;
 try{state=await setKompasMode({requestId:pending.requestId,userId,action,expectedVersion:pending.version});pending=null;busy=false;render();toast(action==='enable'?'Kompas staat aan.':'Kompas staat uit. De klant is terug in begeleiding.');}
 catch(error){busy=false;if(error.code==='VERSION_CONFLICT'||error.code==='REQUEST_CONFLICT')pending=null;root.querySelectorAll('button').forEach(b=>b.disabled=false);status.textContent=error.message;status.dataset.error='true';if(error.code==='VERSION_CONFLICT'){try{state=await getKompasAccess(userId);render();document.getElementById('kompas-status').textContent=error.message;}catch{}}}
}
try{
 session=await requireSession({coach:true});
 if(session){
  if(!userId)throw Error('Kies eerst een klant.');
  client=(await listClients()).find(row=>row.id===userId);
  if(!client)throw Error('Deze klant is niet aan jou toegewezen.');
  document.title=`Kompas van ${name()} · MDK`;document.getElementById('kompas-title').textContent=`Kompas van ${name()}`;document.getElementById('back-name').textContent=name();
  document.getElementById('back-client').href=`/coach/klant.html?id=${encodeURIComponent(userId)}`;document.getElementById('build-link').href=`/coach/programmas.html?id=${encodeURIComponent(userId)}`;
  const [toegang,rows,index]=await Promise.all([getKompasAccess(userId),listAllRecords('programs',{userId}),laadIndex()]);
  state=toegang;videos=index;programs=latestKompasPrograms(rows);render();
 }
}catch(error){root.innerHTML=renderError(error.message);}
