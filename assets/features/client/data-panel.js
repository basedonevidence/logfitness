// De datablokken van een Kompas-lid: "Mijn voeding-data", "Mijn training-data" en "Mijn dagboek-data". Tot 22/12/2026
// stonden ze onder Voeding, Workouts en de check-in; sinds werklijst nr. 26 staan ze op Progressie, bij het onderwerp
// waar ze over gaan (progressie-paneel.js). Wie geen Kompas heeft, haalt dit bestand nooit op.
import {listRecords,listAllRecords,saveRecord,today} from '../../services/index.js';
import {askAi} from '../../services/ai.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {KOMPAS_AI_UIT,toonKompasAiAan} from './kompas-ai-aan.js';
import {sectionRequestId,normalizeSectionAdvice,adviceIsEmpty,SECTION_META} from './kompas-advice-model.js';
import {nutritionTargets} from './training-helpers.js';
import {latestKompasPrograms} from './kompas-model.js';
import {laadEngelseLijst,lijstNaam} from './voedingslijst-taal.js';
import {recordTekst} from './records-model.js';
import {standVan,toonSlaap} from './dagboek-kaart-model.js';
import {groteLijn,groteStaven,waardeVlak} from './progressie-grafiek.js';
import {cijfer,hoofdletter,kortDag} from './progressie-tekst.js';
import {dayOptions,nutritionTotals,mealGroups,doelVerschil,sessionShape,journalRows,volumeTrend,workoutOptions,exerciseOptions,exerciseTrend,besteReeks} from './data-panel-model.js';
// Taalkeuze (fase 3, 19/11/2026): de vaste tekst van de panelen gaat door t(); in het Nederlands geeft t() exact de
// tekst terug. Wat de AI adviseert, de naam van een training, een oefening en een voedingsmiddel en wat de klant
// zelf noteerde blijven zoals ze zijn. De titels hieronder en de hints in kompas-advice-model.js blijven
// Nederlands (tests en de server lezen ze) en worden bij het tekenen vertaald.
import {t,taal} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';

export const PANEL_TITLES={dagboek:'Mijn dagboek-data',voeding:'Mijn voeding-data',training:'Mijn training-data'};
const DAY_WINDOW=30;
// "vandaag", "gisteren", "20 december"; `vooraan` is dezelfde dag vooraan een regel, met een hoofdletter.
const inZin=iso=>dagTekst(iso,today()),vooraan=iso=>hoofdletter(inZin(iso));
const row=(label,value)=>`<div class="mdk-dp-row"><span class="lbl">${label}</span><span class="val">${value}</span></div>`;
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
 const head=`<div class="mdk-dp-sub">${e(t('AI-advies van {datum} op basis van je eigen logs',{datum:inZin(date)}))}</div>`;
 if(adviceIsEmpty(a))return `${head}${empty(t('Nog te weinig data voor een advies. Log een paar dagen en probeer opnieuw.'))}`;
 return head
  +(a.opvalt.length?`<h4>${t('Wat opvalt')}</h4><ul>${a.opvalt.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`:'')
  +(a.acties.length?`<h4>${t('Wat je kan doen')}</h4><ul>${a.acties.map(x=>`<li>${e(x)}</li>`).join('')}</ul>`:'')
  +(a.aanmoediging?`<div class="aanm">${e(a.aanmoediging)}</div>`:'');
}
// Koppelt een knop en een vak aan het AI-advies van een onderdeel. Ook de pagina Voeding gebruikt dit, voor haar eigen knop.
export function wireAdvice({section,userId,button,box}){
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
 const label=document.createElement('label');label.className='mdk-dp-dag';
 const naam=document.createElement('span');naam.textContent=t('Dag');
 const select=document.createElement('select');select.className='mdk-dp-select';select.dataset.day='';select.setAttribute('aria-label',t('Kies een dag'));
 if(days.length)for(const day of days){const option=document.createElement('option');option.value=day;option.textContent=vooraan(day);option.selected=day===selected;select.append(option);}
 else{const option=document.createElement('option');option.textContent=t('nog geen dagen');select.append(option);select.disabled=true;}
 select.addEventListener('change',()=>onChange(select.value));
 label.append(naam,select);host.append(label);
}

// ---- voeding ----------------------------------------------------------------
// Wat er die dag gelogd is naast het doel: "1.126 van 2.300 kcal" en daaronder "nog 1.174". Boven het doel is enkel bij
// de calorieën roze, zoals de ring op Voeding: meer eiwit of vezels is geen waarschuwing.
function doelRegel(naam,waarde,doel,eenheid,roze=false){
 const v=doelVerschil(waarde,doel),met=(n,cijfers=1)=>`${cijfer(n,cijfers)} ${eenheid}`;
 if(!v)return row(naam,e(met(waarde)));
 const onder=v.rest===0?t('precies je doel'):v.boven?t('{n} boven je doel',{n:met(v.rest,0)}):t('nog {n}',{n:met(v.rest,0)});
 return row(naam,`${e(t('{n} van {doel}',{n:cijfer(waarde),doel:met(doel)}))}<small${v.boven&&roze?' class="is-boven"':''}>${e(onder)}</small>`);
}
async function voedingPanel({body,session,targets}){
 const userId=session.user.id,end=today();
 // De Engelse namen van de voedingslijst (alleen bij Engels opgehaald) tegelijk met de logs, zodat de namen onder
 // "Per maaltijd" meteen in de taal van de klant staan. Lukt dat niet, dan blijven ze Nederlands.
 const [rows]=await Promise.all([listAllRecords('nutrition_logs',{userId,from:windowStart(end),to:end}),laadEngelseLijst()]);
 const days=dayOptions(rows);
 let day=days[0]||end,dayRows=dayRowsFrom(rows,day),token=0;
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
 function draw(){
  body.innerHTML='';
  dayPicker(body,days,day,selectDay);
  const total=nutritionTotals(dayRows),goal=nutritionTargets(targets?.row()?.data);
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card"><div class="mdk-dp-sub">${t('Dagtotaal en je doel')}</div>${doelRegel(t('Calorieën'),total.kcal,goal.kcal,'kcal',true)}${doelRegel(t('Eiwit'),total.eiwit,goal.eiwit,'g')}${doelRegel(t('Koolhydraten'),total.kh,goal.kh,'g')}${doelRegel(t('Vet'),total.vet,goal.vet,'g')}${doelRegel(t('Vezels'),total.vezels,goal.vezels,'g')}</div>`);
  const meals=mealGroups(dayRows);
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${meals.length?`<div class="mdk-dp-sub">${t('Per maaltijd')}</div>${meals.map(group=>`<div class="mdk-dp-group"><span>${e(t(group.label))}</span><span class="mdk-dp-group-tot">${cijfer(group.items.reduce((n,item)=>n+(item.kcal||0),0),0)} kcal</span></div>${group.items.map(item=>row(`${e(lijstNaam(item.name))}${item.grams?`, ${e(cijfer(item.grams))} g`:''}`,`${cijfer(item.kcal,0)} kcal`)).join('')}`).join('')}`:empty(t('Nog niets gelogd voor deze dag.'))}</div>`);
  // De doelen zelf zet een lid op Voeding; deze regel brengt hem ernaartoe, op de plek waar hij ze ziet.
  body.insertAdjacentHTML('beforeend',`<a class="mdk-dp-regel" href="/app/voeding.html#doelen">${t('Voedingsdoelen aanpassen')}</a>`);
 }
 draw();
}

// ---- training ---------------------------------------------------------------
const kilo=n=>`${cijfer(n,0)} kg`;
// De grafieken zijn dezelfde als op de rest van Progressie, ook om aan te tikken: staven met de laatste in het geel, of een
// lijn. Met `toppen` loopt er een stippellijn over de staven.
const staven=(punten,label,toppen=false)=>groteStaven(punten.map((p,i)=>({waarde:p.waarde,nu:i===punten.length-1,lees:kilo(p.waarde),bij:kortDag(p.date,today())})),{label,links:vooraan(punten[0].date),rechts:inZin(punten.at(-1).date),toppen});
// Whiteboard 30/10, punt 5: één oefening over de trainingen heen, met de keuze tussen de beste set en het volume.
function comparer(host,sessions){
 const wrap=document.createElement('div');wrap.className='mdk-dp-card mdk-dp-block';
 wrap.insertAdjacentHTML('beforeend',`<h3 class="mdk-dp-kop">${t('Per oefening')}</h3>`);
 host.append(wrap);
 const options=exerciseOptions(sessions);
 if(!options.length){wrap.insertAdjacentHTML('beforeend',empty(t('Nog geen gelogde oefeningen. Rond een training af en vergelijk hier.')));return;}
 const select=document.createElement('select');select.className='mdk-dp-select';select.dataset.compare='';select.setAttribute('aria-label',t('Kies een oefening'));
 for(const name of options){const option=document.createElement('option');option.value=name;option.textContent=name;select.append(option);}
 wrap.append(select);
 const toggle=document.createElement('div');toggle.className='mdk-dp-toggle';toggle.setAttribute('role','group');toggle.setAttribute('aria-label',t('Weergave'));
 toggle.innerHTML=`<button type="button" data-metric="top" aria-pressed="true">${t('Beste set')}</button><button type="button" data-metric="volume" aria-pressed="false">${t('Totaal volume')}</button>`;
 wrap.append(toggle);
 const out=document.createElement('div');wrap.append(out);
 let metric='top';
 function draw(){
  const naam=select.value||options[0],trend=exerciseTrend(sessions,naam).slice(-12);
  const {soort,punten}=metric==='top'?besteReeks(trend):{soort:'kg',punten:trend.map(entry=>({date:entry.date,waarde:entry.volume}))};
  const tekst=n=>soort==='reps'?recordTekst('reps',{waarde:n}):soort==='min'?t('{n} min',{n:cijfer(n)}):`${cijfer(n,2)} kg`;
  if(punten.length<2){out.innerHTML=`<div class="mdk-dp-note">${t('Je deed deze oefening nog maar één keer. Na de volgende keer zie je hier je lijn.')}</div>`;return;}
  const eerste=punten[0],laatste=punten.at(-1);
  const beeld=metric==='top'
   ?groteLijn(waardeVlak(punten.map(p=>p.waarde)),{label:t('Beste set van {naam}, van {van} tot {tot}',{naam,van:inZin(eerste.date),tot:inZin(laatste.date)}),links:vooraan(eerste.date),rechts:inZin(laatste.date),waarden:[tekst(eerste.waarde),tekst(laatste.waarde)],lees:punten.map(p=>({lees:tekst(p.waarde),bij:kortDag(p.date,today())}))})
   :punten.some(p=>p.waarde>0)?`<div class="mdk-dp-sub">${e(t('laatste keer {kg}',{kg:kilo(laatste.waarde)}))}</div>${staven(punten,t('Totaal volume van {naam}, van {van} tot {tot}',{naam,van:inZin(eerste.date),tot:inZin(laatste.date)}),true)}`:'';
  out.innerHTML=beeld||empty(t('Van deze oefening staan er geen kilo’s.'));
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
 wrap.insertAdjacentHTML('beforeend',`<h3 class="mdk-dp-kop">${t('Eigen schema')}</h3>${concept?`<div class="mdk-dp-note">${t('Je hebt een schema dat nog niet af is. Open het, werk het af en zet het zelf actief.')}</div>`:''}<a class="knop knop--stil prog-knop" id="kompas-schema-bouwen" href="/app/kompas.html">${concept?t('Werk je schema af'):t('Schema bouwen')}</a>`);
}
async function trainingPanel({body,session}){
 const userId=session.user.id;
 // 40 trainingen diep: genoeg geschiedenis voor de oefeningen zonder alles op te halen.
 const rows=await listRecords('workout_logs',{userId,limit:40});
 const sessions=rows.map(sessionShape);
 body.innerHTML='';
 // Whiteboard 31/10: de lijst met trainingen is hier weg; de volumegrafiek vertelt het verhaal.
 if(!sessions.length)body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${empty(t('Nog geen trainingen gelogd. Rond er een af en ze verschijnt hier.'))}</div>`);
 else{
  // Whiteboard 31/10 (2e ronde): een keuze met de trainingen; de grafiek filtert mee, zodat de opbouw per training leest.
  const options=workoutOptions(sessions);
  const blok=document.createElement('div');blok.className='mdk-dp-card';body.append(blok);
  let gekozen='';
  const drawVolume=()=>{
   const trend=volumeTrend(gekozen?sessions.filter(entry=>entry.workoutId===gekozen):sessions).map(p=>({date:p.date,waarde:p.volume}));
   const naam=gekozen?options.find(option=>option.key===gekozen)?.label||'':'';
   const label=trend.length>1?t('Totaal volume per training van {van} tot {tot}',{van:inZin(trend[0].date),tot:inZin(trend.at(-1).date)}):'';
   const beeld=trend.length>1?staven(trend,naam?`${naam}: ${label}`:label):'';
   // Zelfde soort keuzeveld als bij de oefeningen eronder (wens Max, 31/10).
   blok.innerHTML=`<h3 class="mdk-dp-kop">${t('Totaal volume per training')}</h3>${options.length>1?`<select class="mdk-dp-select" data-workout aria-label="${t('Kies een training')}"><option value=""${gekozen===''?' selected':''}>${t('Alle trainingen')}</option>${options.map(option=>`<option value="${e(option.key)}"${option.key===gekozen?' selected':''}>${e(option.label)}</option>`).join('')}</select>`:''}${beeld||`<div class="mdk-dp-note">${trend.length>1?t('Bij deze trainingen staan er geen kilo’s.'):t('Nog maar één training hier. Na de volgende zie je hoe het loopt.')}</div>`}`;
   blok.querySelector('[data-workout]')?.addEventListener('change',event=>{gekozen=event.target.value;drawVolume();blok.querySelector('[data-workout]')?.focus({preventScroll:true});});
  };
  drawVolume();
  comparer(body,sessions);
 }
 await schemaSection(body,userId);
}

// ---- dagboek ----------------------------------------------------------------
const KEUZEVELD='Training',OP_TIEN=['Stemming','Stress'];
// Een waarde uit het dagboek zoals de klant ze leest, ook op zijn dagboekkaart: "Moe", "7 u 10", "80,4 kg", "6 op 10". Bewaard
// staat er een punt in een getal. Het veld Training draagt een vaste keuze ("Ja, krachttraining"), bewaard in het
// Nederlands. Wat de klant zelf schreef, blijft zoals het is.
function dagWaarde({label,value}){
 if(label===KEUZEVELD)return t(value);
 if(label==='Slaap')return toonSlaap(value);
 if(label==='Gevoel'){const stand=standVan(value);return stand?t(stand.naam):value;}
 const [,getalWaarde,eenheid='']=/^(\d+(?:[.,]\d+)?)( kg)?$/.exec(value)||[];
 if(!getalWaarde)return value;
 const n=cijfer(Number(getalWaarde.replace(',','.')));
 return OP_TIEN.includes(label)?t('{n} op 10',{n}):`${n}${eenheid}`;
}
async function dagboekPanel({body,session}){
 const userId=session.user.id;
 const rows=await listRecords('daily_logs',{userId,limit:DAY_WINDOW});
 const days=dayOptions(rows);
 let day=days[0]||today();
 function draw(){
  body.innerHTML='';
  dayPicker(body,days,day,value=>{day=value;draw();body.querySelector('[data-day]')?.focus({preventScroll:true});});
  const data=rows.find(entry=>entry.log_date===day)?.data||null;
  const fields=journalRows(data);
  // Whiteboard 31/10: hier geen cirkels; gewone rijen zoals in de andere panelen. Wie die dag enkel iets anders invulde
  // (water, spierherstel…), krijgt te lezen waar dat staat.
  body.insertAdjacentHTML('beforeend',`<div class="mdk-dp-card">${!data?empty(t('Deze dag staat nog niet in je dagboek.')):fields.length?fields.map(field=>row(e(t(field.label)),e(dagWaarde(field)))).join(''):empty(t('Van deze dag staat hier niets. Wat je invulde, vind je in je dagboek.'))}</div>`);
 }
 draw();
}

// ---- mount ------------------------------------------------------------------
export async function mountDataPanel({root,session,section,targets=null}){
 if(!root||!PANEL_TITLES[section])return null;
 root.innerHTML=`<section class="mdk-dp" data-panel="${e(section)}" aria-label="${e(t(PANEL_TITLES[section]))}"><div class="mdk-dp-head"><h2 class="mdk-dp-title" data-panel-title>${e(t(PANEL_TITLES[section]))}</h2><div class="mdk-dp-actions"><button type="button" class="mdk-dp-btn" data-advice="${e(section)}" title="${e(t(SECTION_META[section].hint))}">AI-advies</button><a class="mdk-dp-btn mdk-dp-vraag" href="/app/vraag.html">Jouw MDK’tje</a></div></div><div class="mdk-dp-card mdk-dp-advies kompas-section-answer" data-section="${e(section)}" hidden></div><div class="mdk-dp-body">${empty(t('Laden…'))}</div></section>`;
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
