import { saveRecord, today } from '../../services/index.js';
import { escapeHtml as e, toast } from '../../ui/shell.js';
import { targetFields, goalFields, adherenceFields, phases, targetValue, adherenceValue, parseTargetInput, vakTekst } from './target-fields.js';
import { AANNAME } from './adherence.js';
import { datumVoluit } from './datum-woorden.js';
import { getalTekst } from './dagboek-woorden.js';

const gezet = value => value !== '' && value !== null && value !== undefined;
const faseNaam = data => phases.find(([key]) => key === data.fase)?.[1] || data.fase || '';
const afspraakTekst = (field, value) => value === '' ? field.key === 'workouts_per_week' ? 'Volgt het programma' : `Niet afgesproken, telt als ${AANNAME[field.key]}` : value === 0 ? 'Niet verwacht' : getalTekst(value, 0);

function agreementSummary(data) {
  const afspraken = adherenceFields.map(field => adherenceValue(data, field));
  return `<section class="coach-target-agreements" aria-label="Afspraken"><h3>Afspraken</h3><dl class="coach-values">${adherenceFields.map((field, i) => `<div><dt>${e(field.label)}</dt><dd>${e(afspraakTekst(field, afspraken[i]))}</dd></div>`).join('')}</dl>${afspraken.every(value => value === 0) ? '<p class="coach-help">Alles staat op 0: er is geen score.</p>' : ''}</section>`;
}
function agreementFields(input) {
  return `<fieldset class="coach-target-agreements" aria-describedby="targets-adherence-help"><legend>Afspraken</legend><p id="targets-adherence-help" class="coach-help">Vul 0 in als het niet meetelt.</p><div class="coach-target-agreement-fields">${adherenceFields.map(field => `<label>${e(field.label)}<input id="adherence-${field.key}" name="adherence_${field.key}" type="text" inputmode="numeric" maxlength="2" value="${e(input[`adherence_${field.key}`] ?? '')}" placeholder="${field.key === 'workouts_per_week' ? 'zoals het programma' : `telt als ${AANNAME[field.key]}`}" autocomplete="off"></label>`).join('')}</div></fieldset>`;
}
// Staat er iets in deze versie dat je een doel kunt noemen? Een rij kan ook enkel de vragen per klant dragen.
const heeftDoelen = data => Boolean(data.fase || data.doel || targetFields.some(field => gezet(targetValue(data, field))) || goalFields.some(field => gezet(data[field.key])) || adherenceFields.some(field => adherenceValue(data, field) !== ''));
export function targetSummary(row) {
  const data = row?.data || {};
  if (!heeftDoelen(data)) return '<p class="coach-empty">Nog geen doelen.</p>';
  const phase = faseNaam(data), veld = (label, value) => `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`;
  return `<div class="coach-target-context">${phase ? `<span class="status-pill">${e(phase)}</span>` : ''}${data.authored_by === 'client' ? '<span class="status-pill" data-authored="client">Door klant via Kompas</span>' : ''}<span class="coach-date">Sinds ${e(datumVoluit(row.valid_from, today()))}</span></div>${data.doel ? `<p class="coach-goal">${e(data.doel)}</p>` : ''}<dl class="coach-values">${targetFields.filter(field => gezet(targetValue(data, field))).map(field => veld(field.label, getalTekst(targetValue(data, field)))).join('')}${goalFields.filter(field => gezet(data[field.key])).map(field => veld(field.label, field.text ? String(data[field.key]) : getalTekst(data[field.key]))).join('')}</dl>${agreementSummary(data)}`;
}
// Eén regel voor onder "Meer" op een gsm: "Cut, 2.300 kcal, doelgewicht 78,2 kg".
export function doelenTekst(row) {
  const data = row?.data || {}, kcal = Number(targetValue(data, targetFields[0])), gewicht = Number(data.doel_gewicht_kg);
  const delen = [faseNaam(data), kcal > 0 ? `${getalTekst(kcal, 0)} kcal` : '', gewicht > 0 ? `doelgewicht ${getalTekst(gewicht)} kg` : ''].filter(Boolean).join(', ');
  return delen ? delen.charAt(0).toUpperCase() + delen.slice(1) : heeftDoelen(data) ? '' : 'Nog geen doelen';
}
// Een getal als gewoon tekstvak: zo werkt een komma op elk toestel. target-fields.js kijkt de grenzen na.
const getalVeld = (field, input, hint = '') => `<label>${e(field.label)}<input name="${field.key}" type="text" inputmode="${field.step === 1 ? 'numeric' : 'decimal'}" maxlength="8" value="${e(vakTekst(input[field.key]))}"${hint ? ` placeholder="${e(hint)}"` : ''} autocomplete="off"></label>`;
const HINT = { doel_gewicht_kg: 'bv. 76,5', doel_vet_pct: 'bv. 18', doel_spiermassa_kg: 'bv. 62', doel_oefening_kg: 'bv. 100', doel_workouts_jaar: 'bv. 150', onderhoud_kcal: 'bv. 2300' };

// `nieuwste`: haalt vlak voor het bewaren de laatste doelenversie op. Wat dit formulier niet toont (de vragen per klant,
// het beginscherm), komt daaruit mee, ook als het intussen op een ander toestel veranderde.
export function createTargetEditor({ userId, nieuwste, onSaved, onDirty }) {
  let editing=false, input=null, base=null, busy=false;
  return {
    isOpen:()=>editing,
    render(row,error) {
      if(error) return `<p class="coach-load-error" role="alert">${e(error)}</p>`;
      if(!editing) return `${targetSummary(row)}<div class="coach-actions coach-target-actions"><button type="button" id="edit-targets" class="knop knop--stil">${row&&heeftDoelen(row.data||{})?'Doelen aanpassen':'Doelen instellen'}</button></div>`;
      return `<form id="targets-form" class="coach-form"><div class="coach-target-fields"><label>Geldig vanaf<input type="date" name="valid_from" value="${e(input.valid_from)}" max="${today()}" ${base?.valid_from?`min="${e(base.valid_from)}"`:''} required></label><label>Fase<select name="fase"><option value="">Nog niet afgesproken</option>${input.fase&&!phases.some(([key])=>key===input.fase)?`<option value="${e(input.fase)}" selected>${e(input.fase)}</option>`:''}${phases.map(([key,label])=>`<option value="${key}" ${input.fase===key?'selected':''}>${label}</option>`).join('')}</select></label></div><label>Persoonlijk doel en focus<textarea name="doel" maxlength="2000" placeholder="Wat wil deze klant bereiken?">${e(input.doel)}</textarea></label><div class="coach-target-fields">${targetFields.map(field=>getalVeld(field,input)).join('')}</div><fieldset class="coach-target-agreements"><legend>Doelen op het beginscherm en Progressie</legend><div class="coach-target-fields">${goalFields.map(field=>field.text?`<label>${field.label}<input name="${field.key}" type="text" maxlength="${field.max}" value="${e(input[field.key]??'')}" placeholder="bv. Back Squat, zoals in het schema"></label>`:getalVeld(field,input,HINT[field.key])).join('')}</div></fieldset>${agreementFields(input)}<div class="coach-actions"><button type="submit" class="knop">Doelen opslaan</button><button id="cancel-targets" type="button" class="knop knop--stil">Annuleren</button></div><p id="targets-status" class="coach-status" role="status"></p></form>`;
    },
    wire(row, rerender) {
      document.getElementById('edit-targets')?.addEventListener('click',()=>{base=row;const data=row?.data||{};input={valid_from:today(),fase:data.fase||'',doel:data.doel||'',...Object.fromEntries(targetFields.map(field=>[field.key,targetValue(data,field)])),...Object.fromEntries(goalFields.map(field=>[field.key,data[field.key]??''])),...Object.fromEntries(adherenceFields.map(field=>[`adherence_${field.key}`,adherenceValue(data,field)]))};editing=true;rerender();document.querySelector('#targets-form input')?.focus();});
      const form=document.getElementById('targets-form');if(!form)return;
      const collect=()=>{input=Object.fromEntries(new FormData(form));};
      form.oninput=()=>{collect();onDirty(true);};form.onchange=()=>{collect();onDirty(true);};
      document.getElementById('cancel-targets').onclick=()=>{editing=false;input=null;onDirty(false);rerender();};
      const sluit=dicht=>form.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=dicht;});
      form.onsubmit=async event=>{event.preventDefault();if(busy)return;collect();const status=document.getElementById('targets-status');try{
        // Eerst de invoer nakijken, dan pas naar de server.
        parseTargetInput(input,base?.data||{},{today:today(),minDate:base?.valid_from});
        busy=true;sluit(true);status.textContent='Doelen opslaan…';status.dataset.error='false';
        const vorige=await nieuwste(),payload=parseTargetInput(input,vorige?.data||{},{today:today(),minDate:vorige?.valid_from});
        const saved=await saveRecord('targets',{user_id:userId,...payload});editing=false;input=null;onDirty(false);onSaved(saved);toast('Doelen opgeslagen.');
      }catch(error){status.textContent=error.message;status.dataset.error='true';sluit(false);}finally{busy=false;}};
    }
  };
}
