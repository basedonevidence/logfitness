import { saveRecord, today } from '../../services/index.js';
import { escapeHtml as e, formatDate, toast } from '../../ui/shell.js';
import { targetFields, goalFields, adherenceFields, phases, targetValue, adherenceValue, parseTargetInput } from './target-fields.js';
import { AANNAME } from './adherence.js';

function agreementSummary(data) {
  const complete = adherenceFields.every(field => adherenceValue(data, field) !== '');
  const active = adherenceFields.some(field => adherenceValue(data, field) > 0);
  return `<section class="coach-target-agreements" aria-label="Afspraken voor opvolging"><h3>Afspraken voor opvolging</h3><dl class="coach-values">${adherenceFields.map(field => {
    const value = adherenceValue(data, field);
    return `<div><dt>${e(field.label)}</dt><dd>${value === '' ? (field.key === 'workouts_per_week' ? 'Niet afgesproken \u00b7 volgt het programma' : `Niet afgesproken \u00b7 aanname ${AANNAME[field.key]}`) : value === 0 ? 'Niet verwacht' : e(value)}</dd></div>`;
  }).join('')}</dl><p class="coach-help">${!complete ? 'Voor een ontbrekende afspraak rekent de adherence-score met de aanname hierboven. Leg een eigen frequentie vast om dat te vervangen.' : !active ? 'Er zijn geen registraties afgesproken. Er wordt geen adherence-score gegeven.' : 'De adherence-score vergelijkt registraties met deze afspraken. Calorie- of macrodoelen bepalen de score niet.'}</p></section>`;
}
function agreementFields(input) {
  return `<fieldset class="coach-target-agreements" aria-describedby="targets-adherence-help"><legend>Afspraken voor opvolging</legend><p id="targets-adherence-help" class="coach-help">Leeg = nog niet afgesproken; de score rekent dan met een aanname: ${AANNAME.checkins_per_week} check-ins en ${AANNAME.nutrition_days_per_week} voedingsdagen per week, en voor workouts de frequentie uit het actieve programma met minstens ${AANNAME.workouts_per_week} per week. 0 = niet verwacht en blijft buiten het gemiddelde. 80% van een afspraak halen telt als 100%. We meten registratiefrequentie, geen voedingskwaliteit.</p><div class="coach-target-agreement-fields">${adherenceFields.map(field => `<label>${e(field.label)}<input id="adherence-${field.key}" name="adherence_${field.key}" type="number" inputmode="numeric" min="0" max="${field.max}" step="1" value="${e(input[`adherence_${field.key}`] ?? '')}" placeholder="Niet afgesproken"></label>`).join('')}</div></fieldset>`;
}
export function targetSummary(row) {
  if (!row) return '<p class="coach-empty">Nog geen doelen ingesteld. Leg samen de eerste focus vast.</p>';
  const data=row.data||{};
  const phase=phases.find(([key])=>key===data.fase)?.[1]||data.fase;
  return `<div class="coach-target-context">${phase?`<span class="status-pill">${e(phase)}</span>`:''}${data.authored_by==='client'?'<span class="status-pill" data-authored="client">Door klant via Kompas</span>':''}<span class="coach-date">Geldig vanaf ${e(formatDate(row.valid_from))}</span></div>${data.doel?`<p class="coach-goal">${e(data.doel)}</p>`:''}<dl class="coach-values">${targetFields.filter(field=>targetValue(data,field)!=='').map(field=>`<div><dt>${e(field.label)}</dt><dd>${e(Number(targetValue(data,field)).toLocaleString('nl-BE'))}</dd></div>`).join('')}${goalFields.filter(field=>data[field.key]!=null&&data[field.key]!=='').map(field=>`<div><dt>${e(field.label)}</dt><dd>${e(field.text?String(data[field.key]):Number(data[field.key]).toLocaleString('nl-BE'))}</dd></div>`).join('')}</dl>${agreementSummary(data)}`;
}
export function createTargetEditor({ userId, onSaved, onDirty }) {
  let editing=false, input=null, base=null, busy=false;
  return {
    isOpen:()=>editing,
    render(row,error) {
      if(error) return `<p class="coach-load-error" role="alert">${e(error)}</p><p class="coach-help">Herlaad de gegevens voordat je doelen aanpast.</p>`;
      if(!editing) return `${targetSummary(row)}<div class="coach-actions coach-target-actions"><button type="button" id="edit-targets" class="knop knop--stil">${row?'Doelen aanpassen':'Doelen instellen'}</button></div>`;
      return `<form id="targets-form" class="coach-form"><p class="coach-help">Sla een nieuwe doelversie op. De vorige versie blijft in de geschiedenis. Lege velden betekenen dat er geen target is afgesproken.</p><div class="coach-target-fields"><label>Geldig vanaf<input type="date" name="valid_from" value="${e(input.valid_from)}" max="${today()}" ${base?.valid_from?`min="${e(base.valid_from)}"`:''} required></label><label>Coachingfase<select name="fase"><option value="">Nog niet afgesproken</option>${input.fase&&!phases.some(([key])=>key===input.fase)?`<option value="${e(input.fase)}" selected>${e(input.fase)}</option>`:''}${phases.map(([key,label])=>`<option value="${key}" ${input.fase===key?'selected':''}>${label}</option>`).join('')}</select></label></div><label>Persoonlijk doel en focus<textarea name="doel" maxlength="2000" placeholder="Wat wil deze klant bereiken? Wat is de huidige focus?">${e(input.doel)}</textarea></label><div class="coach-target-fields">${targetFields.map(field=>`<label>${field.label}<input name="${field.key}" type="number" min="0" max="${field.max}" step="${field.step}" value="${e(input[field.key])}" placeholder="Niet ingesteld"></label>`).join('')}</div><fieldset class="coach-target-agreements"><legend>Doelen van de klant</legend><p class="coach-help">De klant ziet deze doelen op het beginscherm en op Progressie, naast wat er laatst gelogd is. Leeg = geen doel. Het doelgewicht op een oefening geldt voor de oefening met exact deze naam in de logs.</p><div class="coach-target-fields">${goalFields.map(field=>field.text?`<label>${field.label}<input name="${field.key}" type="text" maxlength="${field.max}" value="${e(input[field.key]??'')}" placeholder="Bv. Squat"></label>`:`<label>${field.label}<input name="${field.key}" type="number" inputmode="decimal" min="${field.min}" max="${field.max}" step="${field.step}" value="${e(input[field.key]??'')}" placeholder="Niet ingesteld"></label>`).join('')}</div></fieldset>${agreementFields(input)}<div class="coach-actions"><button type="submit" class="knop">Nieuwe doelversie opslaan</button><button id="cancel-targets" type="button" class="knop knop--stil">Annuleren</button></div><p id="targets-status" class="coach-status" role="status"></p></form>`;
    },
    wire(row, rerender) {
      document.getElementById('edit-targets')?.addEventListener('click',()=>{base=row;const data=row?.data||{};input={valid_from:today(),fase:data.fase||'',doel:data.doel||'',...Object.fromEntries(targetFields.map(field=>[field.key,targetValue(data,field)])),...Object.fromEntries(goalFields.map(field=>[field.key,data[field.key]??''])),...Object.fromEntries(adherenceFields.map(field=>[`adherence_${field.key}`,adherenceValue(data,field)]))};editing=true;rerender();document.querySelector('#targets-form input')?.focus();});
      const form=document.getElementById('targets-form');if(!form)return;
      const collect=()=>{input=Object.fromEntries(new FormData(form));};
      form.oninput=()=>{collect();onDirty(true);};form.onchange=()=>{collect();onDirty(true);};
      document.getElementById('cancel-targets').onclick=()=>{editing=false;input=null;onDirty(false);rerender();};
      form.onsubmit=async event=>{event.preventDefault();if(busy)return;collect();const status=document.getElementById('targets-status');try{const payload=parseTargetInput(input,base?.data||{},{today:today(),minDate:base?.valid_from});busy=true;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);status.textContent='Doelversie opslaan…';status.dataset.error='false';const saved=await saveRecord('targets',{user_id:userId,...payload});editing=false;input=null;onDirty(false);onSaved(saved);toast('Nieuwe doelversie opgeslagen.');}catch(error){status.textContent=error.message;status.dataset.error='true';form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=false);}finally{busy=false;}};
    }
  };
}
