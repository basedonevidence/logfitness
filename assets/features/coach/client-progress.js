import {escapeHtml as e} from '../../ui/shell.js';
import {buildClientProgress,selectClientSeries,CLIENT_PROGRESS_METRICS} from './client-progress-model.js';
import {datumVoluit} from './datum-woorden.js';
import {gevoelWoord} from './dagboek-woorden.js';
// De woorden op het scherm. De namen in het model gaan ook naar het rapport en naar de server en blijven zoals ze zijn.
const NAAM={energy:'Gevoel',strength:'Zwaarste set en geschatte 1RM',exerciseVolume:'Kilo’s per oefening',sessionVolume:'Kilo’s per training',kcal:'Calorieën',protein:'Eiwit',carbs:'Koolhydraten',fat:'Vet',topSet:'Zwaarste set',e1rm:'Geschatte 1RM'};
const GROEP={Welzijn:'Dagboek',Sessie:'Training',Kracht:'Training'};
const naamVan=({key,label})=>NAAM[key]||label;
const eenheidVan=unit=>unit==='kg × reps'?'kg':unit||'';
const number=value=>Number(value).toLocaleString('nl-BE',{maximumFractionDigits:1});
// De tekening is zo breed als de kaart waar ze in staat. Zo staan haar letters op ware grootte (nr. 11: niets onder 13 px).
const kaartBreedte=(id,venster=typeof window==='undefined'?1280:window.innerWidth)=>{
 if(venster<=820)return Math.max(320,venster-50);
 const pagina=Math.min(1500,venster-(venster<1000?0:220))-venster*.08;
 return Math.round(id==='history-chart'?pagina-46:(pagina-20)/2-46);
};
const shortDate=date=>new Date(`${date}T12:00:00Z`).toLocaleDateString('nl-BE',{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
const colors=['#c8aa67','#9dc3cb','#cb9fc8','#a7bc93'];
const ranges=[['14','14 dagen'],['30','30 dagen'],['90','90 dagen'],['365','1 jaar'],['all','Alles']];

const leegWoord=stat=>stat?.partial?'Niet geladen':'Nog niets';
const uren=waarde=>{const minuten=Math.round(waarde*60);return `${Math.floor(minuten/60)} u${minuten%60?` ${String(minuten%60).padStart(2,'0')}`:''}`;};
function statValue(stat){
 if(stat?.value==null)return leegWoord(stat);
 if(typeof stat.value!=='number')return e(stat.value);
 return stat.key==='energy'?e(gevoelWoord(stat.value)||number(stat.value)):stat.key==='sleep'?uren(stat.value):number(stat.value);
}
function currentStats(model){
 const datum=dag=>datumVoluit(dag,model.today),tijd=stat=>stat.date?`<time datetime="${e(stat.date)}">${e(datum(stat.date))}</time>`:'';
 const byKey=Object.fromEntries(model.stats.map(stat=>[stat.key,stat]));
 const primary=['lastCheckin','weight','sleep','steps','energy','mood','stress','lastWorkout'];
 const tiles=primary.map(key=>{
  const stat=byKey[key];if(!stat)return '';
  const training=byKey.trainingThisWeek,bijTraining=key==='lastWorkout';
  // Het dagboek toont enkel de dag; training telt hoeveel het er deze week zijn.
  const value=key==='lastCheckin'?stat.date?e(datum(stat.date)):leegWoord(stat):bijTraining&&training?training.value==null?'Niet geladen':number(training.value):statValue(stat);
  const unit=bijTraining&&training?training.value==null?'':'deze week':stat.value==null||['energy','sleep'].includes(key)?'':stat.unit==='/10'?'op 10':stat.unit;
  const detail=bijTraining?stat.value==null?stat.partial?'':'Nog geen training':`${stat.value}${byKey.sessionVolume?.value?`, ${number(Math.round(byKey.sessionVolume.value))} kg in totaal`:''}`:key==='sleep'&&typeof stat.value==='string'?'Zo getypt in het dagboek':'';
  return `<article class="client-stat" data-stat="${e(stat.key)}" data-status="${e(stat.status||'available')}"><h3>${bijTraining?'Training':key==='lastCheckin'?'Laatste dagboek':e(naamVan(stat))}</h3><strong>${value}${unit?` <small>${e(unit)}</small>`:''}</strong>${detail?`<p>${e(detail)}</p>`:''}${key==='lastCheckin'?'':tijd(stat)}${stat.value!=null&&(stat.partial||bijTraining&&training?.partial)?'<span class="client-partial">Niet alles is geladen</span>':''}</article>`;
 }).join('');
 const group=(title,keys)=>{
  const stats=keys.map(key=>byKey[key]).filter(Boolean),partial=stats.some(stat=>stat.partial&&stat.value!=null);
  return `<section class="client-stat-group ${keys.includes('kcal')?'client-nutrition-current':''}"><h3>${title}</h3><div class="client-stat-group-values">${stats.map(stat=>`<article data-stat="${e(stat.key)}" data-status="${e(stat.status)}"><h4>${e(naamVan(stat))}</h4><strong>${statValue(stat)}${stat.value!=null?`<small>${e(stat.unit)}</small>`:''}</strong>${tijd(stat)}${stat.derived&&stat.value!=null?'<span class="client-stat-bij">berekend</span>':''}</article>`).join('')}</div>${partial?'<p class="client-partial">Van een deel zijn de waarden niet bekend.</p>':''}</section>`;
 };
 return `<section id="client-current-stats" aria-labelledby="current-stats-heading"><div class="client-section-heading"><h2 id="current-stats-heading">Laatste waarden</h2></div><div class="client-stats-grid">${tiles}</div><div class="client-current-secondary">${group('Lichaam',['fatPct','muscleKg','leanKg'])}${group('Voeding',['kcal','protein','carbs','fat'])}</div></section>`;
}
function historyControls(model,selection){
 const groepVan=metric=>GROEP[metric.group]||metric.group,groups=[...new Set(CLIENT_PROGRESS_METRICS.map(groepVan))];
 return `<div class="client-history-controls"><label for="history-metric">Wat wil je volgen?<select id="history-metric">${groups.map(group=>`<optgroup label="${e(group)}">${CLIENT_PROGRESS_METRICS.filter(metric=>groepVan(metric)===group).map(metric=>`<option value="${e(metric.key)}" ${selection.metric===metric.key?'selected':''}>${e(naamVan(metric))}</option>`).join('')}</optgroup>`).join('')}</select></label><div id="history-range" class="client-chart-ranges" role="group" aria-label="Periode van de grafiek">${ranges.map(([key,label])=>`<button type="button" data-range="${key}" aria-pressed="${selection.range===key}">${label}</button>`).join('')}</div>${['strength','exerciseVolume'].includes(selection.metric)?`<label class="client-exercise-control" for="history-exercise">Oefening<select id="history-exercise" ${model.exercises.length?'':'disabled'}>${model.exercises.length?model.exercises.map(exercise=>`<option value="${e(exercise.id)}" ${selection.exerciseId===exercise.id?'selected':''}>${e(exercise.name)}</option>`).join(''):'<option value="">Nog geen oefening gelogd</option>'}</select></label>`:''}</div>`;
}
function chartData(result){
 const series=result.series.map((item,index)=>({...item,label:naamVan(item),unit:eenheidVan(item.unit),color:colors[index%colors.length],points:(item.points||[]).filter(point=>Number.isFinite(point.value)&&point.date).sort((a,b)=>a.date.localeCompare(b.date))}));
 const entries=series.flatMap((item,seriesIndex)=>item.points.map((point,pointIndex)=>({...point,label:item.label,unit:item.unit,seriesIndex,pointIndex}))).sort((a,b)=>a.date.localeCompare(b.date)||a.seriesIndex-b.seriesIndex);
 return {series,entries};
}
const metEenheid=point=>point.unit==='/10'?`${number(point.value)} op 10`:point.unit==='u'?uren(point.value):`${number(point.value)} ${point.unit||''}`.trim();
function pointText(point,vandaag){return [`${datumVoluit(point.date,vandaag)}: ${point.label.toLowerCase().replace('1rm','1RM')} ${metEenheid(point)}`,point.reps?`${point.reps} ${point.reps===1?'herhaling':'herhalingen'}`:'',point.sessionName||'',point.partial?'niet volledig':''].filter(Boolean).join(', ');}
const asNaam=unit=>unit==='/10'?'op 10':unit==='stappen'?'':unit;
function renderChart(id,title,result,vandaag){
 const {series,entries}=chartData(result),from=result.from||entries[0]?.date,to=result.to||entries.at(-1)?.date;
 const note=result.error?'<p class="client-chart-note client-partial">Niet alles kon laden. Een deel van de waarden kan ontbreken.</p>':'',unquantified=result.series.some(item=>(item.points||[]).length>0);
 if(!entries.length)return `<div class="client-chart-content" data-chart="${id}"><div class="client-chart-empty" role="status"><strong>${result.error?'Kon niet laden. Vernieuw de pagina.':unquantified?'Geen getallen in deze periode.':'Niets in deze periode.'}</strong></div></div>`;
 const units=[...new Set(series.filter(item=>item.points.length).map(item=>item.unit||''))].sort((a,b)=>a==='kg'?-1:b==='kg'?1:0);
 const entryIndexes=new Map(entries.map((entry,index)=>[`${entry.seriesIndex}:${entry.pointIndex}`,index]));
 const width=kaartBreedte(id),height=width<500?240:268,left=width<500?50:64,right=units.length>1?(width<500?50:68):24,top=26,bottom=42,plotWidth=width-left-right,plotHeight=height-top-bottom;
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
  return `<g style="--chart-line:${item.color}">${item.points.length>1?`<path d="${path}" class="client-chart-line"/>`:''}${item.points.map((point,pointIndex)=>{const index=entryIndexes.get(`${series.indexOf(item)}:${pointIndex}`);return `<circle cx="${x(point.date).toFixed(2)}" cy="${y(point.value,item.unit).toFixed(2)}" r="4" class="client-chart-point" data-chart-point="${index}" aria-hidden="true"><title>${e(pointText(entries[index],vandaag))}</title></circle>`;}).join('')}</g>`;
 }).join('');
 const initial=entries.at(-1);
 return `<div class="client-chart-content" data-chart="${id}"><div class="client-chart-legend">${series.map(item=>`<span><i style="background:${item.color}" aria-hidden="true"></i>${e(item.label)}${item.unit&&item.unit!=='stappen'?` <small>(${e(item.unit==='/10'?'op 10':item.unit)})</small>`:''}</span>`).join('')}</div><svg class="client-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-svg-title ${id}-svg-desc"><title id="${id}-svg-title">${e(title)}</title><desc id="${id}-svg-desc">${entries.length} ${entries.length===1?'waarde':'waarden'} van ${e(datumVoluit(from,vandaag))} tot ${e(datumVoluit(to,vandaag))}. Ze staan ook in de tabel onder de grafiek.</desc><g class="client-chart-axes">${ticks}${rightTicks}<text x="${left-10}" y="12" text-anchor="end">${e(asNaam(units[0]))}</text>${second?`<text x="${width-right+10}" y="12" text-anchor="start">${e(asNaam(units[1]))}</text>`:''}${dates.map((date,i)=>`<text x="${x(date)}" y="${height-12}" text-anchor="${i===0?'start':i===dates.length-1?'end':'middle'}">${e(shortDate(date))}</text>`).join('')}</g>${paths}</svg><div class="client-chart-inspector"><output id="${id}-value" aria-live="polite">${e(pointText(initial,vandaag))}</output><label class="client-scrubber-label">Meetpunt<input class="client-chart-scrubber" type="range" aria-label="Meetpunt in ${e(title)}" min="0" max="${entries.length-1}" step="1" value="${entries.length-1}" ${entries.length===1?'disabled':''}></label></div>${note}<details class="client-chart-table"><summary>${entries.length===1?'De waarde':`Alle ${entries.length} waarden`} in een tabel</summary><div class="coach-table-wrap"><table class="coach-table"><caption>${e(title)}</caption><thead><tr><th scope="col">Datum</th><th scope="col">Meting</th><th scope="col">Waarde</th></tr></thead><tbody>${entries.map(point=>`<tr><td>${e(datumVoluit(point.date,vandaag))}</td><td>${e(point.label)}${point.sessionName?`<small class="client-table-session">${e(point.sessionName)}</small>`:''}</td><td>${e(metEenheid(point))}${point.partial?', niet volledig':''}</td></tr>`).join('')}</tbody></table></div></details></div>`;
}
function bodyResult(model){
 const series=[['weight','Gewicht','kg'],['fatPct','Vetpercentage','%'],['muscleKg','Spiermassa','kg']].map(([key,label,unit])=>({key,label,unit,points:model.series[key]||[]}));
 const points=series.flatMap(item=>item.points),dates=points.map(point=>point.date).sort();
 return {series,from:dates[0],to:dates.at(-1),error:[model.errors?.metrics,model.errors?.daily,model.errors?.weekly].some(Boolean)};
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
   return `<div id="client-progress">${currentStats(model)}<div class="client-chart-overview"><section id="client-weight-chart" class="client-chart-panel"><h2>Gewicht, laatste 14 dagen</h2>${renderChart('weight-chart','Gewicht, laatste 14 dagen',weight,model.today)}</section><section id="client-body-chart" class="client-chart-panel"><h2>Lichaam, van bij het begin</h2>${renderChart('body-chart','Lichaam, van bij het begin',body,model.today)}</section></div><section id="client-history-chart" class="client-chart-panel"><div class="client-section-heading"><h2>Kies zelf</h2></div>${historyControls(model,selection)}<div id="client-history-result">${renderChart('history-chart',metric?naamVan(metric):'Verloop',history,model.today)}</div></section></div>`;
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
    const select=index=>{const point=entries[index];if(!point)return;slider.value=String(index);output.textContent=pointText(point,model.today);element.querySelectorAll('[data-chart-point]').forEach(circle=>circle.classList.toggle('selected',circle.dataset.chartPoint===String(index)));};
    slider.oninput=()=>select(Number(slider.value));
    for(const point of element.querySelectorAll('[data-chart-point]')){point.addEventListener('pointerenter',()=>select(Number(point.dataset.chartPoint)));point.addEventListener('click',()=>select(Number(point.dataset.chartPoint)));}
   }
  }
 };
}
