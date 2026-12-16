import {escapeHtml as e,formatDate} from '../../ui/shell.js';
import {buildClientProgress,selectClientSeries,CLIENT_PROGRESS_METRICS} from './client-progress-model.js';
const number=value=>Number(value).toLocaleString('nl-BE',{maximumFractionDigits:1});
const shortDate=date=>new Date(`${date}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
const colors=['#c8aa67','#9dc3cb','#cb9fc8','#a7bc93'];
const ranges=[['14','14 dagen'],['30','30 dagen'],['90','90 dagen'],['365','1 jaar'],['all','Alles']];

function statValue(stat){return stat?.value==null?'—':e(typeof stat.value==='number'?number(stat.value):stat.value);}
function currentStats(model){
 const byKey=Object.fromEntries(model.stats.map(stat=>[stat.key,stat]));
 const primary=['lastCheckin','weight','sleep','steps','energy','mood','stress','lastWorkout'];
 const tiles=primary.map(key=>{
  const stat=byKey[key];if(!stat)return '';
  const training=byKey.trainingThisWeek;
  const value=key==='lastCheckin'&&stat.date?e(shortDate(stat.date)):key==='lastWorkout'&&training?training.value==null?'—':number(training.value):statValue(stat);
  const unit=key==='lastWorkout'&&training?'× deze week':stat.unit;
  let detail=key==='lastWorkout'?(stat.value==null?'Nog geen workout':e(stat.value)):key==='lastCheckin'?(stat.value==null?'Nog geen check-in':e(stat.value)):stat.value==null?'Nog niet geregistreerd':stat.key==='sleep'&&typeof stat.value==='string'?'Zo genoteerd in de daglog':'';
  if(key==='lastWorkout'&&byKey.sessionVolume?.value!=null)detail+=` · ${number(byKey.sessionVolume.value)} kg × reps in de laatste sessie`;
  return `<article class="client-stat" data-stat="${e(stat.key)}" data-status="${e(stat.status||'available')}"><h3>${key==='lastWorkout'?'Training':e(stat.label)}</h3><strong>${value}${unit&&value!=='—'?`<small>${e(unit)}</small>`:''}</strong>${detail?`<p>${detail}</p>`:''}<time ${stat.date?`datetime="${e(stat.date)}"`:''}>${stat.date?e(formatDate(stat.date)):stat.partial?'Niet volledig beschikbaar':'Nog geen datum'}</time>${stat.partial||training?.partial&&key==='lastWorkout'?'<span class="client-partial">Gegevens onvolledig</span>':''}</article>`;
 }).join('');
 const group=(title,keys,{nutrition=false}={})=>{
  const stats=keys.map(key=>byKey[key]).filter(Boolean),partial=stats.some(stat=>stat.partial),hasValue=stats.some(stat=>stat.value!=null);
  return `<section class="client-stat-group ${nutrition?'client-nutrition-current':''}"><h3>${title}</h3><div class="client-stat-group-values">${stats.map(stat=>`<article data-stat="${e(stat.key)}" data-status="${e(stat.status)}"><h4>${e(stat.label.replace('Gelogde ','').replace('Gelogd ',''))}</h4><strong>${statValue(stat)}${stat.value!=null?`<small>${e(stat.unit)}</small>`:''}</strong><time ${stat.date?`datetime="${e(stat.date)}"`:''}>${stat.date?e(formatDate(stat.date)):'Nog niet geregistreerd'}</time></article>`).join('')}</div><p class="${partial?'client-partial':'client-stat-group-note'}">${partial?'Gegevens onvolledig. ':''}${nutrition?hasValue?'Gelogde inname op de getoonde datum; dit bevestigt niet dat de hele dag is gelogd.':'Nog geen berekenbare voedingswaarden.':byKey.leanKg?.derived?'Vetvrije massa is berekend uit gewicht en vetpercentage van dezelfde meting.':'De datum bij elke waarde toont wanneer die meting werd geregistreerd.'}</p></section>`;
 };
 return `<section id="client-current-stats" aria-labelledby="current-stats-heading"><div class="client-section-heading"><h2 id="current-stats-heading">In één oogopslag</h2><p>Laatste geregistreerde waarden</p></div><div class="client-stats-grid">${tiles}</div><div class="client-current-secondary">${group('Lichaamssamenstelling',['fatPct','muscleKg','leanKg'])}${group('Voeding · laatst gelogde dag',['kcal','protein','carbs','fat'],{nutrition:true})}</div></section>`;
}
function historyControls(model,selection){
 const groups=[...new Set(CLIENT_PROGRESS_METRICS.map(metric=>metric.group))];
 return `<div class="client-history-controls"><label for="history-metric">Wat wil je volgen?<select id="history-metric">${groups.map(group=>`<optgroup label="${e(group)}">${CLIENT_PROGRESS_METRICS.filter(metric=>metric.group===group).map(metric=>`<option value="${e(metric.key)}" ${selection.metric===metric.key?'selected':''}>${e(metric.label)}</option>`).join('')}</optgroup>`).join('')}</select></label><div id="history-range" class="client-chart-ranges" role="group" aria-label="Periode voor historische grafiek">${ranges.map(([key,label])=>`<button type="button" data-range="${key}" aria-pressed="${selection.range===key}">${label}</button>`).join('')}</div>${['strength','exerciseVolume'].includes(selection.metric)?`<label class="client-exercise-control" for="history-exercise">Oefening<select id="history-exercise" ${model.exercises.length?'':'disabled'}>${model.exercises.length?model.exercises.map(exercise=>`<option value="${e(exercise.id)}" ${selection.exerciseId===exercise.id?'selected':''}>${e(exercise.name)}</option>`).join(''):'<option value="">Nog geen geregistreerde oefening</option>'}</select></label>`:''}</div>`;
}
function chartData(result){
 const series=result.series.map((item,index)=>({...item,color:colors[index%colors.length],points:(item.points||[]).filter(point=>Number.isFinite(point.value)&&point.date).sort((a,b)=>a.date.localeCompare(b.date))}));
 const entries=series.flatMap((item,seriesIndex)=>item.points.map((point,pointIndex)=>({...point,label:item.label,unit:item.unit,seriesIndex,pointIndex}))).sort((a,b)=>a.date.localeCompare(b.date)||a.seriesIndex-b.seriesIndex);
 return {series,entries};
}
function pointText(point){return `${formatDate(point.date)} · ${point.label}: ${number(point.value)} ${point.unit||''}${point.partial?' · onvolledig':''}${point.reps?` · ${point.reps} herhalingen`:''}${point.sessionName?` · ${point.sessionName}`:''}`.trim();}
function renderChart(id,title,result){
 const {series,entries}=chartData(result),from=result.from||entries[0]?.date,to=result.to||entries.at(-1)?.date;
 const warnings=[result.error,result.note].filter(Boolean),unquantified=result.series.some(item=>(item.points||[]).length>0);
 const note=warnings.length?`<p class="client-chart-note ${result.error?'client-partial':''}">${warnings.map(e).join(' ')}</p>`:'';
 if(!entries.length)return `<div class="client-chart-content" data-chart="${id}"><div class="client-chart-empty" role="status"><span aria-hidden="true">⌁</span><strong>${result.error?'Gegevens niet beschikbaar':unquantified?'Geen berekenbare waarden':'Nog geen gegevens in deze periode'}</strong><p>${result.error?'Probeer de gegevens opnieuw te laden.':unquantified?'De registraties bevatten geen geldige getallen voor deze grafiek.':'Zodra je klant iets registreert, verschijnt het hier.'}</p></div>${note}</div>`;
 const units=[...new Set(series.filter(item=>item.points.length).map(item=>item.unit||''))].sort((a,b)=>a==='kg'?-1:b==='kg'?1:0);
 const entryIndexes=new Map(entries.map((entry,index)=>[`${entry.seriesIndex}:${entry.pointIndex}`,index]));
 const width=typeof window!=='undefined'&&window.innerWidth<600?Math.max(320,window.innerWidth-50):760,height=width<500?240:268,left=width<500?50:64,right=units.length>1?(width<500?50:68):24,top=26,bottom=42,plotWidth=width-left-right,plotHeight=height-top-bottom;
 const start=Date.parse(`${from}T12:00:00Z`),end=Date.parse(`${to}T12:00:00Z`),span=Math.max(end-start,86400000);
 const scaleByUnit=new Map(units.map(unit=>{const values=series.filter(item=>(item.unit||'')===unit).flatMap(item=>item.points.map(point=>point.value));const min=Math.min(...values),max=Math.max(...values),padding=Math.max((max-min)*.12,max===min?Math.abs(max)*.03:0,.1);return [unit,{min:Math.max(0,min-padding),max:max+padding}];}));
 const x=date=>left+(Date.parse(`${date}T12:00:00Z`)-start)/span*plotWidth;
 const y=(value,unit)=>{const scale=scaleByUnit.get(unit||'');return top+plotHeight-(value-scale.min)/(scale.max-scale.min||1)*plotHeight;};
 const primary=scaleByUnit.get(units[0]);
 const ticks=[0,.5,1].map(ratio=>{const value=primary.max-(primary.max-primary.min)*ratio,py=top+plotHeight*ratio;return `<line x1="${left}" y1="${py}" x2="${width-right}" y2="${py}" class="client-chart-gridline"/><text x="${left-10}" y="${py+4}" text-anchor="end">${e(number(value))}</text>`;}).join('');
 const second=units.length>1?scaleByUnit.get(units[1]):null;
 const rightTicks=second?[0,.5,1].map(ratio=>`<text x="${width-right+10}" y="${top+plotHeight*ratio+4}" text-anchor="start">${e(number(second.max-(second.max-second.min)*ratio))}</text>`).join(''):'';
 const middle=new Date(start+(end-start)/2).toISOString().slice(0,10);
 const dates=[...new Set(width<500?[from,to]:[from,middle,to])];
 const paths=series.filter(item=>item.points.length).map(item=>{
  const path=item.points.map((point,i)=>`${i?'L':'M'}${x(point.date).toFixed(2)},${y(point.value,item.unit).toFixed(2)}`).join(' ');
  return `<g style="--chart-line:${item.color}">${item.points.length>1?`<path d="${path}" class="client-chart-line"/>`:''}${item.points.map((point,pointIndex)=>{const index=entryIndexes.get(`${series.indexOf(item)}:${pointIndex}`);return `<circle cx="${x(point.date).toFixed(2)}" cy="${y(point.value,item.unit).toFixed(2)}" r="4" class="client-chart-point" data-chart-point="${index}" aria-hidden="true"><title>${e(pointText(entries[index]))}</title></circle>`;}).join('')}</g>`;
 }).join('');
 const initial=entries.at(-1);
 return `<div class="client-chart-content" data-chart="${id}"><div class="client-chart-legend">${series.map(item=>`<span><i style="background:${item.color}" aria-hidden="true"></i>${e(item.label)}${item.unit?` <small>(${e(item.unit)})</small>`:''}</span>`).join('')}</div><svg class="client-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-svg-title ${id}-svg-desc"><title id="${id}-svg-title">${e(title)}</title><desc id="${id}-svg-desc">${entries.length} geregistreerde waarden van ${e(formatDate(from))} tot ${e(formatDate(to))}. De volledige waarden staan in de tabel onder deze grafiek.</desc><g class="client-chart-axes">${ticks}${rightTicks}<text x="${left-10}" y="12" text-anchor="end">${e(units[0])}</text>${second?`<text x="${width-right+10}" y="12" text-anchor="start">${e(units[1])}</text>`:''}${dates.map((date,i)=>`<text x="${x(date)}" y="${height-12}" text-anchor="${i===0?'start':i===dates.length-1?'end':'middle'}">${e(shortDate(date))}</text>`).join('')}</g>${paths}</svg><div class="client-chart-inspector"><output id="${id}-value" aria-live="polite">${e(pointText(initial))}</output><label class="client-scrubber-label">Meetpunt<input class="client-chart-scrubber" type="range" aria-label="Meetpunt in ${e(title)}" min="0" max="${entries.length-1}" step="1" value="${entries.length-1}" ${entries.length===1?'disabled':''}></label></div>${entries.length===1?'<p class="client-chart-note">Eerste meting — nog geen trend.</p>':''}${note}<details class="client-chart-table"><summary>Bekijk ${entries.length===1?'de waarde':`alle ${entries.length} waarden`} als tabel</summary><div class="coach-table-wrap"><table class="coach-table"><caption>${e(title)}</caption><thead><tr><th scope="col">Datum</th><th scope="col">Meting</th><th scope="col">Waarde</th></tr></thead><tbody>${entries.map(point=>`<tr><td>${e(formatDate(point.date))}</td><td>${e(point.label)}${point.sessionName?`<small class="client-table-session">${e(point.sessionName)}</small>`:''}</td><td>${e(number(point.value))} ${e(point.unit||'')}${point.partial?' · onvolledig':''}</td></tr>`).join('')}</tbody></table></div></details></div>`;
}
function bodyResult(model){
 const series=[['weight','Gewicht','kg'],['fatPct','Vetpercentage','%'],['muscleKg','Spiermassa','kg']].map(([key,label,unit])=>({key,label,unit,points:model.series[key]||[]}));
 const points=series.flatMap(item=>item.points),dates=points.map(point=>point.date).sort();
 return {series,from:dates[0],to:dates.at(-1),error:[model.errors?.metrics,model.errors?.daily,model.errors?.weekly].filter(Boolean).length?'Een deel van de meetgegevens kon niet worden geladen. Getoonde waarden kunnen onvolledig zijn.':null,note:'Volledige geregistreerde geschiedenis. Gewicht en spiermassa worden in kg getoond; vetpercentage heeft een eigen %-as.'};
}
export function createClientProgress(){
 let selection={metric:'weight',range:'30',exerciseId:''},model=null,rerenderPage=null;
 let viewportWidth=typeof window==='undefined'?760:window.innerWidth,resizeTimer;
 if(typeof window!=='undefined')window.addEventListener('resize',()=>{if(window.innerWidth===viewportWidth)return;viewportWidth=window.innerWidth;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>rerenderPage?.(),80);});
 return {
  update(sources,errors,date){model=buildClientProgress(sources,errors,date);if(!model.exercises.some(exercise=>exercise.id===selection.exerciseId))selection.exerciseId=model.exercises[0]?.id||'';},
  render(){
   if(!model)return '';
   const weight=selectClientSeries(model,{metric:'weight',range:'14'}),body=bodyResult(model),history=selectClientSeries(model,selection);
   const metric=CLIENT_PROGRESS_METRICS.find(item=>item.key===selection.metric);
   return `<div id="client-progress">${currentStats(model)}<div class="client-chart-overview"><section id="client-weight-chart" class="client-chart-panel"><h2>Gewicht · laatste 14 dagen</h2>${renderChart('weight-chart','Gewicht over 14 dagen',weight)}</section><section id="client-body-chart" class="client-chart-panel"><h2>Lichaamssamenstelling · volledige geschiedenis</h2>${renderChart('body-chart','Lichaamssamenstelling',body)}</section></div><section id="client-history-chart" class="client-chart-panel"><div class="client-section-heading"><h2>Progressie doorheen de tijd</h2><p>Kies een meting en periode</p></div>${historyControls(model,selection)}<div id="client-history-result">${renderChart('history-chart',metric?.label||'Historiek',history)}</div></section></div>`;
  },
  wire(rerender){
   rerenderPage=rerender;
   const focusAfter=(id)=>{rerender();document.getElementById(id)?.focus({preventScroll:true});};
   document.getElementById('history-metric')?.addEventListener('change',event=>{selection.metric=event.target.value;focusAfter('history-metric');});
   document.getElementById('history-exercise')?.addEventListener('change',event=>{selection.exerciseId=event.target.value;focusAfter('history-exercise');});
   document.querySelectorAll('#history-range [data-range]').forEach(button=>button.onclick=()=>{selection.range=button.dataset.range;rerender();document.querySelector(`#history-range [data-range="${selection.range}"]`)?.focus({preventScroll:true});});
   for(const element of document.querySelectorAll('.client-chart-content[data-chart]')){
    const id=element.dataset.chart,result=id==='weight-chart'?selectClientSeries(model,{metric:'weight',range:'14'}):id==='body-chart'?bodyResult(model):selectClientSeries(model,selection),{entries}=chartData(result);
    const output=element.querySelector('output'),slider=element.querySelector('.client-chart-scrubber');if(!output||!slider)continue;
    const select=index=>{const point=entries[index];if(!point)return;slider.value=String(index);output.textContent=pointText(point);element.querySelectorAll('[data-chart-point]').forEach(circle=>circle.classList.toggle('selected',circle.dataset.chartPoint===String(index)));};
    slider.oninput=()=>select(Number(slider.value));
    for(const point of element.querySelectorAll('[data-chart-point]')){point.addEventListener('pointerenter',()=>select(Number(point.dataset.chartPoint)));point.addEventListener('click',()=>select(Number(point.dataset.chartPoint)));}
   }
  }
 };
}
