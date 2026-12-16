// Client data panels, rebuilt from Loggen 1 (assets/data-panel.js) on the Loggen 2 services.
// One panel per section, mounted inside the page it belongs to: "Mijn voeding-data" under the
// meals, "Mijn workout-data" under the programmes, "Mijn dagboek-data" under the check-in form.
// Kompas only: the host page mounts this after getKompasAccess confirms access, so a coaching
// client never sees a flash of it.
import {listRecords,listAllRecords,saveRecord,today} from '../../services/index.js';
import {askAi} from '../../services/ai.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {KOMPAS_AI_UIT,toonKompasAiAan} from './kompas-ai-aan.js';
import {sectionRequestId,normalizeSectionAdvice,adviceIsEmpty,SECTION_META} from './kompas-advice-model.js';
import {nutritionTargets} from './training-helpers.js';
import {latestKompasPrograms} from './kompas-model.js';
import {laadEngelseLijst,lijstNaam} from './voedingslijst-taal.js';
import {ddmm,dayOptions,nutritionTotals,mealGroups,macroBadge,sessionShape,journalRows,volumeTrend,workoutOptions,exerciseOptions,exerciseTrend} from './data-panel-model.js';
// Taalkeuze (fase 3, 19/11/2026): de vaste tekst van de panelen gaat door t(); in het Nederlands geeft t() exact de
// tekst terug. Wat de AI adviseert, de naam van een workout, een oefening en een voedingsmiddel en wat de klant
// zelf noteerde blijven zoals ze zijn. De titels hieronder en de hints in kompas-advice-model.js blijven
// Nederlands (tests en de server lezen ze) en worden bij het tekenen vertaald.
import {t,taal,getal} from '../../ui/taal.js';

export const PANEL_TITLES={dagboek:'Mijn dagboek-data',voeding:'Mijn voeding-data',training:'Mijn workout-data'};
const DAY_WINDOW=30;
const row=(label,value)=>`<div class="mdk-dp-row"><span class="lbl">${label}</span><span class="val">${value}</span></div>`;
const badge=result=>result?`<span class="mdk-dp-badge ${result.tone}">${e(result.text)}</span>`:'';
const empty=text=>`<div class="mdk-dp-empty">${e(text)}</div>`;
// listRecords geeft log_date desc, id desc; de maaltijdsecties op de pagina tonen oudste eerst.
const dayRowsFrom=(rows,day)=>rows.filter(entry=>entry.log_date===day).reverse();
function windowStart(end){const date=new Date(`${end}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-(DAY_WINDOW-1));return date.toISOString().slice(0,10);}

// ---- AI advice, in the Loggen 1 shape: one button in the panel head, one card underneath ----
// Het bewaarde advies hoort bij de taal waarin het gevraagd is; voor Nederlands is de sleutel wat ze altijd was.
const cacheKey=(userId,section)=>`mdk2-kompas-section-${userId}-${section}${taal()==='nl'?'':`-${taal()}`}`;
function readCache(userId,section){try{const saved=JSON.parse(localStorage.getItem(cacheKey(userId,section))||'null');return saved&&typeof saved==='object'?saved:{};}catch{return {};}}
function writeCache(userId,section,value){try{localStorage.setItem(cacheKey(userId,section),JSON.stringify(value));}catch{}}
export function renderAdvice(advice,date){
 const a=normalizeSectionAdvice(advice);
 const head=`<div class="mdk-dp-sub">${e(t('AI-advies van {datum} op basis van je eigen logs',{datum:ddmm(date)}))}</div>`;
 if(adviceIsEmpty(a))return `${head}${empty(t('Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.'))}`;
 return head
  +(a.opvalt.length?`<h4>${t('Wat opvalt')}</h4><ul>${a.opvalt.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`:'')
  +(a.acties.length?`<h4>${t('Wat je kan doen')}</h4><ul>${a.acties.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`:'')
  +(a.aanmoediging?`<div class="aanm">${e(a.aanmoediging)}</div>`:'');
}
function wireAdvice({section,userId,button,box}){
 const cached=readCache(userId,section);
 let retry=cached.retry?.date===today()?cached.retry:null;
 // Whiteboard 31/10 (2e ronde): het advies blijft bewaard staan, met een × om het weg te halen.
 const close=()=>{writeCache(userId,section,{entry:null,retry});box.hidden=true;box.innerHTML='';};
 const show=(advice,date)=>{
  box.hidden=false;
  box.innerHTML=`<button type="button" class="mdk-dp-advies-x" aria-label="${t('Advies verwijderen')}">×</button>${renderAdvice(advice,date)}`;
  box.querySelector('.mdk-dp-advies-x').addEventListener('click',close);
 };
 if(cached.entry?.date&&cached.entry?.advice){show(cached.entry.advice,cached.entry.date);button.innerHTML=t('↻ AI-advies');}
 button.addEventListener('click',async()=>{
  if(button.disabled)return;
  button.disabled=true;button.innerHTML=`<span class="mdk-dp-spin"></span>${t('Even denken')}`;
  const date=today();
  try{
   // The same user, section and day reuse one ledger entry, so a second click costs no new AI request.
   const request_id=retry?.date===date?retry.request_id:await sectionRequestId(userId,section,date,undefined,taal());
   const advice=await askAi('kompas-section',{request_id,section});
   const entry={date,advice:normalizeSectionAdvice(advice)};
   writeCache(userId,section,{entry,retry});
   show(entry.advice,entry.date);
  }catch(error){
   // A failed ledger entry needs a fresh identity for the retry; it stays stable for the rest of the day.
   if(error.code==='AI_RESTART'||(error.status&&error.status>=500)){retry={date,request_id:crypto.randomUUID()};writeCache(userId,section,{entry:readCache(userId,section).entry||null,retry});}
   box.hidden=false;// Een melding van het eigen model krijgt haar vertaling; een melding van de server blijft zoals ze is.
   if(error.code===KOMPAS_AI_UIT)toonKompasAiAan(box,{userId,bewaar:saveRecord,verder:()=>button.click()});
   else box.innerHTML=empty(t(error.message)||t('Advies lukt even niet, probeer straks opnieuw.'));
  }
  button.disabled=false;button.innerHTML=t('↻ AI-advies');
  box.scrollIntoView({behavior:'smooth',block:'nearest'});
 });
}

function dayPicker(host,days,selected,onChange){
 const head=document.createElement('div');head.className='mdk-dp-head mdk-dp-picker';
 const label=document.createElement('span');label.className='mdk-dp-title';label.textContent=t('Dag');
 const select=document.createElement('select');select.className='mdk-dp-select';select.dataset.day='';select.setAttribute('aria-label',t('Kies een dag'));
 if(days.length)for(const day of days){const option=document.createElement('option');option.value=day.value;option.textContent=day.label;option.selected=day.value===selected;select.append(option);}
 else{const option=document.createElement('option');option.textContent=t('geen data');select.append(option);select.disabled=true;}
 select.addEventListener('change',()=>onChange(select.value));
 head.append(label,select);host.append(head);
}

// ---- voeding ----------------------------------------------------------------
async function voedingPanel({body,session,targets}){
 const userId=session.user.id,end=today();
 // De Engelse namen van de voedingslijst (alleen bij Engels opgehaald) tegelijk met de logs, zodat de namen onder
 // "Per maaltijd" meteen in de taal van de klant staan. Lukt dat niet, dan blijven ze Nederlands.
 const [rows]=await Promise.all([listAllRecords('nutrition_logs',{userId,from:windowStart(end),to:end}),laadEngelseLijst()]);
 const days=dayOptions(rows);
 let day=days[0]?.value||end,dayRows=dayRowsFrom(rows,day),token=0;
 async function selectDay(value){
  // Alleen het antwoord op de laatste keuze mag tekenen; een trage vorige keuze overschrijft niets meer.
  const mine=++token;
  try{
   const next=await listRecords('nutrition_logs',{userId,from:value,to:value,limit:500});
   if(mine!==token)return;
   day=value;dayRows=next.slice().reverse();draw();
  }catch(error){
   if(mine!==token)return;
   draw();
   body.insertAdjacentHTML('beforeend',empty(t(error.message)||t('Die dag laden lukt even niet. Probeer straks opnieuw.')));
  }
 }
 async function draw(){
  body.innerHTML='';
  dayPicker(body,days,day,selectDay);
  const total=nutritionTotals(dayRows),goal=nutritionTargets(targets?.row()?.data);
  const line=(label,value,unit,target)=>row(label,`${value}${unit}${target?` / ${target}${unit}`:''}${badge(macroBadge(value,target))}`);
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card"><div class="mdk-dp-sub">${t('Dagtotaal versus je targets')}</div>${line(t('Kcal'),total.kcal,'',goal.kcal)}${line(t('Eiwit'),total.eiwit,' g',goal.eiwit)}${line(t('Koolhydraten'),total.kh,' g',goal.kh)}${line(t('Vet'),total.vet,' g',goal.vet)}${line(t('Vezels'),total.vezels,' g',goal.vezels)}</div>`);
  // Doelen aanpassen staat alleen nog bovenaan de pagina (whiteboard 31/10);
  // targets levert hier enkel de doelwaarden voor de rijen hierboven.
  const meals=mealGroups(dayRows);
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${meals.length?`<div class="mdk-dp-sub">${t('Per maaltijd')}</div>${meals.map(group=>`<div class="mdk-dp-group"><span>${e(t(group.label))}</span><span class="mdk-dp-group-tot">${group.items.reduce((n,item)=>n+(item.kcal||0),0)} kcal</span></div>${group.items.map(item=>row(`${e(lijstNaam(item.name))}${item.grams?` (${e(item.grams)}g)`:''}`,`${item.kcal} kcal`)).join('')}`).join('')}`:empty(t('Nog niets gelogd voor deze dag.'))}</div>`);
 }
 draw();
}

// ---- training ---------------------------------------------------------------
// Compacte waarde voor as- en staaflabels: 7200 leest als 7,2k (in het Engels 7.2k).
const kiloText=value=>value>=10000?`${Math.round(value/1000)}k`:value>=1000?`${getal(Math.round(value/100)/10)}k`:String(Math.round(value));
// Eenvoudige staafgrafiek zonder bibliotheek: hoogte schaalt op het maximum.
// Whiteboard 31/10: een lijn over de staaftoppen heen, zodat de trend in één
// oogopslag leest. De lijn deelt de geometrie van de staven (72px hoog).
function barsHtml(points,ariaLabel){
 const max=Math.max(...points.map(point=>point.value),1);
 const hoogte=point=>Math.max(6,Math.round(point.value/max*72));
 const lijn=points.length>1?`<svg class="lijn" viewBox="0 0 ${points.length*100} 72" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.map((point,index)=>`${index*100+50},${72-hoogte(point)}`).join(' ')}"/></svg>`:'';
 return `<div class="mdk-dp-bars" role="img" aria-label="${e(ariaLabel)}"><div class="mdk-dp-bars-inner">${points.map(point=>`<div class="mdk-dp-bar"><span class="val">${e(point.text)}</span><span class="staaf" style="height:${hoogte(point)}px"></span><span class="dag">${e(ddmm(point.date))}</span></div>`).join('')}${lijn}</div></div>`;
}
// Whiteboard 30/10, punt 5: niet langer twee sessies van één workout naast elkaar,
// maar één oefening over sessies heen, met de schakelaar topgewicht/totaal volume.
function comparer(host,sessions){
 const wrap=document.createElement('div');wrap.className='mdk-dp-block';
 wrap.insertAdjacentHTML('beforeend',`<div class="mdk-dp-title">${t('Sessies vergelijken')}</div>`);
 host.append(wrap);
 const options=exerciseOptions(sessions);
 if(!options.length){wrap.insertAdjacentHTML('beforeend',empty(t('Nog geen gelogde oefeningen. Rond een workout af en vergelijk hier je sessies.')));return;}
 const head=document.createElement('div');head.className='mdk-dp-head';
 const select=document.createElement('select');select.className='mdk-dp-select';select.dataset.compare='';select.setAttribute('aria-label',t('Kies een oefening'));
 for(const name of options){const option=document.createElement('option');option.value=name;option.textContent=name;select.append(option);}
 head.append(select);wrap.append(head);
 const toggle=document.createElement('div');toggle.className='mdk-dp-toggle';toggle.setAttribute('role','group');toggle.setAttribute('aria-label',t('Weergave'));
 toggle.innerHTML=`<button type="button" data-metric="top" aria-pressed="true">${t('Topgewicht')}</button><button type="button" data-metric="volume" aria-pressed="false">${t('Totaal volume')}</button>`;
 wrap.append(toggle);
 const out=document.createElement('div');wrap.append(out);
 let metric='top';
 function draw(){
  out.innerHTML='';
  const name=select.value||options[0];
  const trend=exerciseTrend(sessions,name);
  const value=entry=>metric==='top'?(entry.best?entry.best.weight:null):entry.volume;
  const points=trend.filter(entry=>value(entry)!==null).map(entry=>({date:entry.date,value:value(entry),text:metric==='top'?String(value(entry)):kiloText(value(entry))}));
  // Whiteboard 31/10: alleen de grafiek; de rijenlijst eronder is weg.
  if(points.length>1)out.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${barsHtml(points.slice(-10),metric==='top'?t('Topgewicht van {naam} per sessie',{naam:name}):t('Totaal volume van {naam} per sessie',{naam:name}))}</div>`);
  else out.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card"><div class="mdk-dp-note">${t('Nog maar één sessie met deze oefening. Na je volgende sessie zie je hier de trend.')}</div></div>`);
 }
 // Een andere oefening of weergave: de grafiek ververst zacht.
 select.addEventListener('change',()=>{draw();vloeiWissel(out,0);});
 toggle.querySelectorAll('[data-metric]').forEach(button=>button.addEventListener('click',()=>{
  metric=button.dataset.metric;
  toggle.querySelectorAll('[data-metric]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
  draw();vloeiWissel(out,0);
 }));
 draw();
}
async function schemaSection(host,userId){
 const wrap=document.createElement('div');wrap.className='mdk-dp-block';host.append(wrap);
 let concept=false;
 try{concept=latestKompasPrograms(await listAllRecords('programs',{userId})).some(entry=>String(entry.data?.status||'')==='concept');}catch{/* a failed lookup never hides the builder */}
 // Whiteboard 31/10: geen uitlegtekst meer; de knop zelf is groter.
 wrap.insertAdjacentHTML('beforeend',`<div class="mdk-dp-title">${t('Workoutschema')}</div>${concept?`<div class="mdk-dp-card"><div class="mdk-dp-sub">${t('Je hebt een schema in concept.')}</div><div class="mdk-dp-note">${t('Open de bouwer om het af te werken en zelf actief te zetten.')}</div></div>`:''}<a class="mdk-dp-btn mdk-dp-link mdk-dp-link--groot" id="kompas-schema-bouwen" href="/app/kompas.html">${t('Workoutschema bouwen')}</a>`);
}
async function trainingPanel({body,session}){
 const userId=session.user.id;
 // 40 sessies diep: genoeg geschiedenis voor de oefening-trend zonder alles op te halen.
 const rows=await listRecords('workout_logs',{userId,limit:40});
 const sessions=rows.map(sessionShape);
 body.innerHTML='';
 // Whiteboard 31/10: de sessielijst is weg; de volumegrafiek vertelt het verhaal.
 if(!sessions.length)body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${empty(t('Nog geen gelogde sessies. Rond een workout af en ze verschijnen hier.'))}</div>`);
 else{
  // Whiteboard 31/10 (2e ronde): balkje met de workouts; de grafiek filtert mee,
  // zodat de volume-opbouw per workout leest.
  const options=workoutOptions(sessions);
  const blok=document.createElement('div');body.append(blok);
  let gekozen='';
  const drawVolume=()=>{
   const lijst=gekozen?sessions.filter(entry=>entry.workoutId===gekozen):sessions;
   const trend=volumeTrend(lijst);
   const naam=gekozen?options.find(option=>option.key===gekozen)?.label||'':'';
   // Zelfde type kiesveld als de oefening-kiezer eronder (wens Max, 31/10).
   blok.innerHTML=`${options.length>1?`<div class="mdk-dp-head"><select class="mdk-dp-select" data-workout aria-label="${t('Kies een workout')}"><option value=""${gekozen===''?' selected':''}>${t('Alle workouts')}</option>${options.map(option=>`<option value="${e(option.key)}"${option.key===gekozen?' selected':''}>${e(option.label)}</option>`).join('')}</select></div>`:''}<div class="mdk-dp-card"><div class="mdk-dp-sub">${t('Volume per sessie')}${naam?` · ${e(naam)}`:''}</div>${trend.length>1?barsHtml(trend.map(point=>({date:point.date,value:point.volume,text:kiloText(point.volume)})),naam?t('Trainingsvolume per sessie van {naam}, oudste links',{naam}):t('Trainingsvolume per sessie, oudste links')):`<div class="mdk-dp-note">${t('Nog maar één sessie hier. Na je volgende sessie zie je de trend.')}</div>`}</div>`;
   blok.querySelector('[data-workout]')?.addEventListener('change',event=>{gekozen=event.target.value;drawVolume();});
  };
  drawVolume();
 }
 comparer(body,sessions);
 await schemaSection(body,userId);
}

// ---- dagboek ----------------------------------------------------------------
const KEUZEVELD='Training';
async function dagboekPanel({body,session}){
 const userId=session.user.id;
 const rows=await listRecords('daily_logs',{userId,limit:DAY_WINDOW});
 const days=dayOptions(rows);
 let day=days[0]?.value||today();
 function draw(){
  body.innerHTML='';
  // Whiteboard 31/10: de doelen-knop bovenaan, in dezelfde stijl als de andere knoppen.
  body.insertAdjacentHTML('beforeend',`<a class="mdk-dp-btn mdk-dp-doelenlink mdk-dp-doelenlink--boven" href="/app/voeding.html#doelen">${t('Voedingsdoelen aanpassen')}</a>`);
  dayPicker(body,days,day,value=>{day=value;draw();});
  const data=rows.find(entry=>entry.log_date===day)?.data||null;
  const fields=journalRows(data);
  // Whiteboard 31/10: hier geen cirkels; gewone rijen zoals in de andere panelen.
  // Het veld Training draagt een vaste keuze uit de check-in ("Ja, krachttraining"), bewaard in het Nederlands:
  // in het Engels staat haar vertaling er. Wat de klant zelf schreef, blijft zoals het is.
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${!data?empty(t('Nog geen daglog voor deze dag.')):fields.length?fields.map(field=>row(e(t(field.label)),e(field.label===KEUZEVELD?t(field.value):field.value))).join(''):empty(t('Deze dag bevat geen ingevulde velden.'))}</div>`);
 }
 draw();
}

// ---- mount ------------------------------------------------------------------
export async function mountDataPanel({root,session,section,targets=null}){
 if(!root||!PANEL_TITLES[section])return null;
 root.innerHTML=`<section class="mdk-dp" data-panel="${e(section)}" aria-label="${e(t(PANEL_TITLES[section]))}"><div class="mdk-dp-head"><span class="mdk-dp-title" data-panel-title>${e(t(PANEL_TITLES[section]))}</span><div class="mdk-dp-actions"><button type="button" class="mdk-dp-btn" data-advice="${e(section)}" title="${e(t(SECTION_META[section].hint))}">AI-advies</button><a class="mdk-dp-btn mdk-dp-vraag" href="/app/vraag.html">Jouw MDK’tje</a></div></div><div class="mdk-dp-card mdk-dp-advies kompas-section-answer" data-section="${e(section)}" hidden></div><div class="mdk-dp-body">${empty(t('Laden…'))}</div></section>`;
 // De knop en de link in de kop staan letterlijk in de opmaak (een test leest ze zo); bij Engels krijgen ze hier hun vertaling.
 if(taal()!=='nl'){root.querySelector('[data-advice]').textContent=t('AI-advies');root.querySelector('.mdk-dp-vraag').textContent=t('Jouw MDK’tje');}
 const body=root.querySelector('.mdk-dp-body');
 wireAdvice({section,userId:session.user.id,button:root.querySelector('[data-advice]'),box:root.querySelector('.mdk-dp-advies')});
 async function refresh(){
  try{
   if(section==='voeding')await voedingPanel({body,session,targets});
   else if(section==='training')await trainingPanel({body,session});
   else await dagboekPanel({body,session});
  }catch(error){body.innerHTML=empty(t(error.message)||t('Je data laden lukt even niet. Probeer straks opnieuw.'));}
 }
 await refresh();
 return {refresh};
}
