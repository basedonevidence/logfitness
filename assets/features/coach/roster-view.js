import {escapeHtml as e,formatDate} from '../../ui/shell.js';
const n=value=>Number(value).toLocaleString('nl-BE',{maximumFractionDigits:1});
// Halter: dezelfde lijnstijl als de andere pictogrammen in de app.
const dumbbell='<svg class="roster-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3.5 9.5v5M7 6.5v11M17 6.5v11M20.5 9.5v5M7 12h10"/></svg>';
const sourceNames={daily:'Check-ins',nutrition:'Voeding',workouts:'Training',metrics:'Metingen',weekly:'Weekreflecties',targets:'Afspraken'};
export function activityLabel(entry){
 if(!entry.latest)return entry.unavailable?'Activiteit niet volledig beschikbaar':'Nog niets gelogd in deze periode';
 return entry.daysSince===0?'Vandaag actief':entry.daysSince===1?'Gisteren actief':`${entry.daysSince} dagen geleden actief`;
}
function chart(series,{label,unit='',from,to,tone='gold'}={}){
 const points=(series||[]).filter(p=>Number.isFinite(p.value)&&p.date).sort((a,b)=>a.date.localeCompare(b.date));
 if(!points.length)return '<p class="roster-chart-empty">Nog geen metingen in deze periode.</p>';
 const low=Math.min(...points.map(p=>p.value)),high=Math.max(...points.map(p=>p.value));
 const start=Date.parse(from||points[0].date),end=Date.parse(to||points.at(-1).date),span=Math.max(end-start,86400000);
 const xy=points.map(p=>({x:12+(Date.parse(p.date)-start)/span*276,y:68-(p.value-low)/(high-low||1)*48}));
 const path=xy.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
 const description=`${label}: ${points.map(p=>`${formatDate(p.date)} ${n(p.value)} ${unit}`).join('; ')}`;
 return `<svg class="roster-sparkline ${tone}" role="img" aria-label="${e(description)}" viewBox="0 0 300 90" preserveAspectRatio="none"><path class="chart-rule" d="M12 20H288M12 44H288M12 68H288"/>${points.length>1?`<path class="chart-area" d="${path}L${xy.at(-1).x.toFixed(1)},82L${xy[0].x.toFixed(1)},82Z"/><path class="chart-line" d="${path}"/>`:''}${xy.map(p=>`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3"/>`).join('')}</svg>${points.length===1?'<p class="roster-chart-note">Eerste meting · nog geen trend</p>':''}`;
}
function weight(entry){
 const w=entry.weight;
 return `<section class="roster-weight"><div class="roster-chart-heading"><h3>Gewichtsverloop</h3><span>14 dagen</span></div><div class="roster-weight-value"><strong>${w?`${n(w.latest)} <small>kg</small>`:'—'}</strong>${w?.delta!=null?`<span>${w.delta>0?'+':''}${n(w.delta)} kg <small>sinds ${e(formatDate(w.firstDate))}</small></span>`:''}</div>${chart(w?.series,{label:'Gewichtsverloop',unit:'kg',from:entry.window.from,to:entry.window.to})}<div class="roster-chart-range"><span>${e(formatDate(entry.window.from))}</span><span>${w?`Laatste: ${e(formatDate(w.latestDate))}`:'Vandaag'}</span></div>${w?.partial||entry.summary.metrics.error||entry.summary.daily.error?'<p class="roster-unknown">Metingen mogelijk onvolledig</p>':''}</section>`;
}
function bodyComposition(entry){
 const b=entry.bodyComposition,series=b?.series||[];
 return `<section class="roster-body-composition roster-expanded"><div class="roster-chart-heading"><h3>Lichaamssamenstelling</h3><span>Historiek</span></div><div class="roster-composition-lines">${[['fatPct','Vetpercentage','%','rose'],['muscleKg','Spiermassa','kg','mint']].map(([key,label,unit,tone])=>{const pts=series.filter(p=>Number.isFinite(p[key])).map(p=>({date:p.date,value:p[key]}));return `<div><div class="roster-composition-label"><span>${label}</span><strong>${pts.length?n(pts.at(-1).value)+' '+unit:'—'}</strong></div>${chart(pts,{label,unit,from:series[0]?.date,to:entry.window.to,tone})}${pts.length?`<small class="roster-composition-date">${e(formatDate(pts[0].date))} – ${e(formatDate(pts.at(-1).date))}</small>`:''}</div>`;}).join('')}</div>${b?.partial?'<p class="roster-unknown">Historiek mogelijk onvolledig</p>':''}</section>`;
}
function wellness(entry){
 const fields=[['sleep','Slaap'],['steps','Stappen'],['energy','Energie'],['mood','Stemming'],['stress','Stress']];
 return `<dl class="roster-wellness roster-expanded">${fields.map(([key,label],i)=>{const item=entry.wellness?.[key];return `<div ${i>2?'class="roster-expanded"':''}><dt>${label}</dt><dd>${item?e(typeof item.value==='number'?n(item.value):item.value):'—'}${item?.unit?`<small> ${e(item.unit)}</small>`:''}</dd><small>${item?e(formatDate(item.date)):entry.summary.daily.error?'Niet beschikbaar':'Nog niet gelogd'}</small></div>`;}).join('')}</dl>`;
}
function adherence(entry){
 const a=entry.adherence||{score:null,state:'unknown',label:'Nog geen score',reason:'Afspraken of gegevens ontbreken.',components:[],assumed:[]};
 const assumed=a.assumed||[],id=encodeURIComponent(entry.client.id);
 // De aanname staat er voluit bij, met de link waarmee de coach ze vervangt door een echte afspraak.
 const aanname=assumed.length?`<p class="adherence-assumption">Nog geen afspraak vastgelegd voor ${assumed.map(x=>e(String(x.label).toLowerCase())).join(', ')}. We rekenen voorlopig met ${assumed.map(x=>`<strong>${n(x.perWeek)} ${e(String(x.label).toLowerCase())}</strong>${x.uitProgramma?' volgens het programma':''}`).join(', ')} per week.</p>`:'';
 return `<details class="adherence-details"><summary>Bekijk score <span aria-hidden="true">＋</span></summary><div class="adherence-explanation">${entry.unavailable?`<p>Gegevens onvolledig</p><ul>${Object.entries(entry.errors).map(([key,error])=>`<li>${e(sourceNames[key]||key)}: ${e(error)}</li>`).join('')}</ul>`:''}<p>${e(a.reason||'Training, check-ins en voeding tellen samen mee.')}</p>${a.from&&a.to?`<p class="adherence-period">${e(formatDate(a.from))} – ${e(formatDate(a.to))} · ${a.days} afgeronde dagen</p>`:''}<dl>${(a.components||[]).map(c=>`<div><dt>${e(c.label||sourceNames[c.key])}${c.assumed?'<small class="adherence-assumed">aanname</small>':''}</dt><dd>${c.expected===0?'Niet verwacht (0)':c.expected==null?'Afspraak ontbreekt':`${n(c.actual)} / ${n(c.expected)} <small>${c.score==null?'':n(c.score)+'%'}</small>`}${c.selfReported?`<small class="adherence-self-report">${n(c.selfReported)} via check-in</small>`:''}</dd></div>`).join('')}</dl><p class="adherence-rule">80% van je afspraken halen = 100% adherence.</p>${aanname}<p>De score meet registratie volgens je afspraken, niet de kwaliteit van voeding of training. Vandaag telt pas mee als de dag voorbij is.</p><a href="/coach/klant.html?id=${id}&edit=targets">Afspraken bekijken of aanpassen →</a></div></details>`;
}
function sourceMeters(entry){
 const days=entry.window.days.length;
 return `<section class="roster-source-meters" aria-label="Registraties afgelopen ${days} dagen"><p class="roster-meter-period">Gelogde dagen · afgelopen ${days} dagen</p>${[['daily','Daglogs + reflecties'],['nutrition','Voeding'],['workouts','Workouts']].map(([key,label])=>{
  const source=entry.summary[key],unknown=!!(source.error||source.partial||entry.errors.daily||(key==='daily'&&entry.errors.weekly));
  const count=Math.min(days,source.days||0),description=unknown?'Niet beschikbaar':`${count} van ${days} dagen${key==='workouts'?`, ${source.count||0} sessies`:''}`;
  return `<div class="roster-source-row" data-source="${key}"><div class="roster-meter-label"><span>${label}</span><span>${unknown?'Niet beschikbaar':`${key==='workouts'?`${n(source.count||0)} sessies · `:''}${count}/${days}`}</span></div><div class="roster-source-meter${unknown?' is-unavailable':''}" data-source="${key}" ${unknown?`aria-label="${label}: Niet beschikbaar"`:`role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${days}" aria-valuenow="${count}" aria-valuetext="${e(description)}"`}><span style="width:${unknown?0:count/days*100}%"></span></div></div>`;
 }).join('')}</section>`;
}
export function miniChart(entry){
 const id=encodeURIComponent(entry.client.id),w=entry.weight,name=entry.client.voornaam||'deze klant';
 const partial=!!(w?.partial||entry.summary?.metrics?.error||entry.summary?.daily?.error);
 const value=w?`${n(w.latest)} kg${w.delta!=null?` · ${w.delta>0?'+':''}${n(w.delta)} kg`:''}`:'Geen gewicht gelogd';
 const body=w?chart(w.series,{label:'Gewicht',unit:'kg',from:entry.window.from,to:entry.window.to}):'<p class="roster-chart-empty">Geen gewicht in deze 14 dagen</p>';
 return `<a class="roster-mini-chart" href="/coach/klant.html?id=${id}#progress" data-mini-chart="${w?'weight':'empty'}" aria-label="Progressie van ${e(name)} openen: gewicht laatste 14 dagen, ${e(w?`${n(w.latest)} kg op ${formatDate(w.latestDate)}`:'nog geen gewicht gelogd')}"><span class="roster-chart-heading"><span class="roster-mini-title">Gewicht · 14 dagen</span><span>${e(value)}</span></span>${body}<span class="roster-chart-range"><span>${e(formatDate(entry.window.from))}</span><span class="roster-mini-cta">Progressie ↗</span></span>${partial?'<span class="roster-unknown">Metingen mogelijk onvolledig</span>':''}</a>`;
}
export function kompasBadge(entry){
 const k=entry.kompas;if(!k||k.unavailable||k.mode!=='kompas')return '';
 return `<span class="roster-kompas" data-enabled="${k.enabled?'true':'false'}">Kompas · ${k.enabled?'toegang actief':'toegang gestopt'}</span>`;
}
export function renderRosterCard(entry){
 const id=encodeURIComponent(entry.client.id),a=entry.adherence||{score:null,state:'unknown',label:'Nog geen score'};
 const initials=(entry.client.voornaam||entry.client.email||'?').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
 return `<article class="roster-client" data-client-id="${e(entry.client.id)}" data-adherence="${e(a.state)}"><div class="roster-client-top"><a class="client-identity" href="/coach/klant.html?id=${id}"><span class="avatar" aria-hidden="true">${e(initials)}</span><div><strong>${e(entry.client.voornaam||'Klant')}</strong><small>${e(entry.client.email||'')}</small></div></a><div class="adherence-badge"><span class="adherence-score">${a.score==null?'—':n(a.score)+'%'}</span><span class="adherence-label"><i aria-hidden="true"></i>${e(a.label)}</span></div></div><p class="roster-last-activity">${e(activityLabel(entry))}<span>Adherence</span></p>${kompasBadge(entry)}${sourceMeters(entry)}${miniChart(entry)}<div class="roster-progress roster-expanded">${weight(entry)}${bodyComposition(entry)}</div>${wellness(entry)}<section class="roster-activity roster-expanded"><h3>Gelogde dagen</h3><div class="roster-day-grid" role="img" aria-label="${e(`${entry.activityDays.length} dagen met registraties: ${entry.activityDays.map(formatDate).join(', ')}`)}">${entry.window.days.map(date=>`<span class="${entry.activityDays.includes(date)?'logged':''}" title="${e(formatDate(date))}: ${entry.activityDays.includes(date)?'registratie':'geen registratie'}" aria-hidden="true"></span>`).join('')}</div><small>Alle registraties · inclusief vandaag</small></section>${adherence(entry)}${entry.unavailable?`<details class="roster-errors roster-expanded"><summary>Gegevens onvolledig</summary><ul>${Object.entries(entry.errors).map(([key,error])=>`<li>${e(sourceNames[key]||key)}: ${e(error)}</li>`).join('')}</ul></details>`:''}<nav class="roster-client-actions" aria-label="Acties voor ${e(entry.client.voornaam||'klant')}"><a href="/coach/klant.html?id=${id}">Overzicht ↗</a><a class="roster-log-workout" href="/coach/klant.html?id=${id}&amp;log=workout#training" title="Workout loggen voor deze klant" aria-label="Workout loggen voor ${e(entry.client.voornaam||'deze klant')}">${dumbbell}<span>Workout</span></a><a class="roster-expanded" href="/coach/programmas.html?id=${id}">Programma</a><a class="roster-expanded" href="/coach/klant.html?id=${id}#feedback">Feedback</a><a href="/coach/doc.html?klant=${id}" class="roster-expanded">Logboek</a><a href="/coach/klant.html?id=${id}&edit=targets" class="roster-expanded">Afspraken</a><a href="/coach/klant.html?id=${id}#training" class="roster-expanded">Trainingen</a><a href="/coach/kompas.html?id=${id}" class="roster-expanded">Kompas</a></nav></article>`;
}
