import {requireSession,listRecords,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,formatDate,renderEmpty,renderError} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {JOURNAL_HIDDEN_KEYS} from './hidden-keys.js';
import {t,meervoud,vertaalPagina} from '../../ui/taal.js';

// Taalkeuze (fase 2, 18/11/2026): de titels en veldnamen hieronder blijven Nederlands en gaan pas door t() waar ze
// getoond worden; in het Nederlands geeft t() exact de tekst terug. Wat de klant zelf schreef, blijft zoals het is.
const GROUPS=[
 ['Lichaam en training',[['gewicht','Ochtendgewicht (kg)'],['slaap','Slaap'],['slaapScore','Slaap-score'],['stappen','Stappen'],['training','Training'],['trainingDetails','Trainingsdetails']]],
 ['Hoe je je voelde',[['energie','Energie (1–10)'],['stemming','Stemming (1–10)'],['stress','Stress (1–10)']]],
 ['Voeding',[['ontbijt','Ontbijt'],['lunch','Lunch'],['diner','Diner'],['tussendoor','Tussendoortjes, snacks en dranken'],['water','Water (liter)'],['honger','Honger']]],
 ['Slaap en herstel',[['spierherstel','Spierherstel (1–10)'],['hrv','HRV (ms)'],['rhr','Rusthartslag (bpm)'],['inslapen','Inslapen'],['doorslapen','Doorslapen'],['wakker','Wakker worden'],['helderheid','Mentale helderheid (1–10)']]],
 ['Extra signalen',[['bristol','Stoelgang Bristol-type'],['toiletFreq','Toiletfrequentie'],['morningWood','Morning wood'],['cyclus','Cyclusfase'],['notities','Eigen notities']]],
];
const known=new Set([...JOURNAL_HIDDEN_KEYS,...GROUPS.flatMap(([,fields])=>fields.map(([key])=>key))]);
// Velden met vaste keuzes uit de check-in (daglog.html). Hun bewaarde waarde is de Nederlandse keuze; in het Engels
// toont het dagboek de vertaling van die keuze. Een waarde die geen bekende keuze is, blijft staan.
const KEUZEVELDEN=new Set(['training','inslapen','doorslapen','wakker','bristol','morningWood']);
const present=value=>value!==undefined&&value!==null&&String(value).trim()!=='';
const plainLabel=key=>String(key).replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ');
function readable(value){
 if(Array.isArray(value))return value.map(readable).join('; ');
 if(value&&typeof value==='object')return Object.entries(value).map(([key,val])=>`${plainLabel(key)}: ${readable(val)}`).join('\n');
 if(typeof value==='boolean')return value?t('Ja'):t('Nee');
 return String(value??'');
}
function fieldsHtml(fields,data){return `<dl class="journal-fields">${fields.filter(([key])=>present(data[key])).map(([key,label])=>`<dt>${e(t(label))}</dt><dd>${e(KEUZEVELDEN.has(key)?t(readable(data[key])):readable(data[key]))}</dd>`).join('')}</dl>`;}
function recordHtml(row){
 const data=row.data||{};
 const brief=[['slaap',t('Slaap'),''],['stappen',t('Stappen'),''],['energie',t('Energie'),' / 10'],['gewicht',t('Gewicht'),' kg']];
 const groups=GROUPS.filter(([,fields])=>fields.some(([key])=>present(data[key])));
 const extra=Object.keys(data).filter(key=>!known.has(key)&&present(data[key])).map(key=>[key,plainLabel(key)]);
 return `<article class="journal-entry"><h2>${formatDate(row.log_date)}</h2><dl class="journal-overview">${brief.map(([key,label,unit])=>`<div><dt>${label}</dt><dd>${present(data[key])?e(readable(data[key]))+unit:t('Niet ingevuld')}</dd></div>`).join('')}</dl>${present(data.notities)?`<p class="journal-note">${e(readable(data.notities))}</p>`:''}${groups.length||extra.length?`<details class="journal-details"><summary>${t('Volledige check-in van {datum}',{datum:formatDate(row.log_date)})}</summary>${groups.map(([title,fields])=>`<section><h3>${t(title)}</h3>${fieldsHtml(fields,data)}</section>`).join('')}${extra.length?`<section><h3>${t('Overige geregistreerde informatie')}</h3>${fieldsHtml(extra,data)}</section>`:''}</details>`:`<p class="stil">${t('Voor deze dag is alleen de datum opgeslagen.')}</p>`}</article>`;
}
const $=id=>document.getElementById(id);
const PAGE_SIZE=50;
let session,page=0,request=0,applied,hasNext=false;
function setBusy(busy){$('journal-content').setAttribute('aria-busy',String(busy));$('journal-show').disabled=busy;$('journal-previous').disabled=busy||page===0;$('journal-next').disabled=busy||!hasNext;}
async function load(nextPage=0){
 // Bladeren: de nieuwe pagina schuift in beeld van de kant waar de klant naartoe gaat (oudere dagen staan rechts).
 const kant=Math.sign(nextPage-page);
 const token=++request;page=nextPage;setBusy(true);$('journal-content').innerHTML=`<p class="stil">${t('Je dagboek laden…')}</p>`;
 $('journal-page').textContent=t('Pagina {n}',{n:page+1});
 $('journal-range').textContent=t('{van} tot en met {tot} · nieuwste dagen eerst · 50 per pagina',{van:formatDate(applied.from),tot:formatDate(applied.to)});
 try{
  // One look-ahead record distinguishes a full final page from another page.
  const rows=await listRecords('daily_logs',{userId:session.user.id,...applied,offset:page*PAGE_SIZE,limit:PAGE_SIZE+1});
  if(token!==request)return;
  hasNext=rows.length>PAGE_SIZE;const visible=rows.slice(0,PAGE_SIZE);
  $('journal-content').innerHTML=visible.length?visible.map(recordHtml).join(''):renderEmpty(t('Geen check-ins in deze periode.'),t('Kies een andere periode of voeg een dagelijkse check-in toe.'));
  $('journal-page').textContent=meervoud(visible.length,'Pagina {pagina} · {n} dag','Pagina {pagina} · {n} dagen',{pagina:page+1});
  if(kant)vloeiWissel($('journal-content'),kant);
  setBusy(false);
 }catch(error){if(token!==request)return;hasNext=false;$('journal-content').innerHTML=renderError(error.message)+`<button class="knop knop--stil" id="journal-retry">${t('Opnieuw proberen')}</button>`;$('journal-retry').onclick=()=>load(page);setBusy(false);}
}
await mountShell({active:'vandaag'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (data-t in dagboek.html) hier haar vertaling.
vertaalPagina(document);
try{
 session=await requireSession();if(session){
  const end=today(),start=new Date(end+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-29);
  $('journal-from').value=start.toISOString().slice(0,10);$('journal-to').value=end;
  applied={from:$('journal-from').value,to:$('journal-to').value};
  $('journal-filter').addEventListener('submit',event=>{event.preventDefault();const from=$('journal-from').value,to=$('journal-to').value;if(!from||!to||from>to){$('journal-content').innerHTML=renderError(t('Kies een geldige periode. De einddatum moet op of na de begindatum liggen.'));return;}applied={from,to};load(0);});
  $('journal-previous').onclick=()=>{if(page>0)load(page-1);};$('journal-next').onclick=()=>{if(hasNext)load(page+1);};
  await load();
 }
}catch(error){$('journal-content').innerHTML=renderError(error.message);$('journal-content').setAttribute('aria-busy','false');}
