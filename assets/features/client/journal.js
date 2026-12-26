import {requireSession,listRecords,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderEmpty,renderError} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {JOURNAL_HIDDEN_KEYS} from './hidden-keys.js';
import {standVan,toonDag,toonDatum,toonOud} from './dagboek-kaart-model.js';
import {t,meervoud,vertaalPagina} from '../../ui/taal.js';

// Eerdere dagen (22/12/2026, nummer 15): de lijst achter het Dagboek, om terug te lezen. Bovenaan elke dag staat wat ook
// op de kaart staat; al de rest zit achter één tik. Alleen wat ingevuld is, komt in beeld. Een dag van vroeger houdt zijn
// oude velden: het eten en de helderheid vraagt het Dagboek niet meer, maar ze blijven hier te lezen.
//
// Taalkeuze (fase 2, 18/11/2026): de titels en veldnamen hieronder blijven Nederlands en gaan pas door t() waar ze
// getoond worden. Een vast antwoord ("Ja, krachttraining") krijgt in het Engels zijn vertaling; wat de klant zelf schreef,
// blijft zoals het is (toonOud).
const KAART=[['energie','Gevoel'],['slaap','Slaap'],['stappen','Stappen'],['gewicht','Gewicht']];
const GROUPS=[
 ['Hoofd',[['stemming','Stemming'],['stress','Stress'],['helderheid','Helder denken']]],
 ['Slaap',[['slaapScore','Slaapscore'],['inslapen','Inslapen'],['doorslapen','Doorslapen'],['wakker','Wakker worden']]],
 ['Lichaam',[['water','Water'],['honger','Honger'],['spierherstel','Spierherstel'],['toiletFreq','Naar het toilet'],['bristol','Stoelgang'],['morningWood','Ochtenderectie'],['cyclus','Cyclus']]],
 ['Hartslag',[['rhr','Hartslag in rust'],['hrv','Hartslagvariatie']]],
 ['Training',[['training','Getraind'],['trainingDetails','Wat je deed']]],
 ['Eten',[['ontbijt','Ontbijt'],['lunch','Lunch'],['diner','Diner'],['tussendoor','Tussendoor']]],
];
const known=new Set([...JOURNAL_HIDDEN_KEYS,'notities',...KAART.map(([key])=>key),...GROUPS.flatMap(([,fields])=>fields.map(([key])=>key))]);
// "NVT" kon je vroeger aantikken bij een vraag die niet voor jou was: dat is geen antwoord.
const present=value=>value!==undefined&&value!==null&&!['','NVT'].includes(String(value).trim());
const plainLabel=key=>String(key).replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ');
// Gegevens met een onbekende naam (uit een oude app): zoals ze bewaard zijn.
function readable(value){
 if(Array.isArray(value))return value.map(readable).join('; ');
 if(value&&typeof value==='object')return Object.entries(value).map(([key,val])=>`${plainLabel(key)}: ${readable(val)}`).join('\n');
 if(typeof value==='boolean')return value?t('Ja'):t('Nee');
 return String(value??'');
}
// Het gevoel staat er als woord, zoals op de kaart; al de rest met zijn eenheid.
const waarde=(key,value)=>{const stand=key==='energie'?standVan(value):null;return stand?t(stand.naam):toonOud(key,value);};
const fieldsHtml=(fields,data)=>`<dl class="journal-fields">${fields.filter(([key])=>present(data[key])).map(([key,label])=>`<div><dt>${e(t(label))}</dt><dd>${e(waarde(key,data[key]))}</dd></div>`).join('')}</dl>`;
const extraHtml=(keys,data)=>`<dl class="journal-fields">${keys.map(key=>`<div><dt>${e(plainLabel(key))}</dt><dd>${e(readable(data[key]))}</dd></div>`).join('')}</dl>`;
function recordHtml(row){
 const data=row.data||{},heeft=fields=>fields.some(([key])=>present(data[key]));
 const groups=GROUPS.filter(([,fields])=>heeft(fields)),extra=Object.keys(data).filter(key=>!known.has(key)&&present(data[key]));
 const inhoud=[
  heeft(KAART)?fieldsHtml(KAART,data):'',
  present(data.notities)?`<p class="journal-note">${e(readable(data.notities))}</p>`:'',
  groups.length||extra.length?`<details class="journal-details"><summary>${t('Meer van deze dag')}</summary>${groups.map(([title,fields])=>`<section><h3>${t(title)}</h3>${fieldsHtml(fields,data)}</section>`).join('')}${extra.length?`<section><h3>${t('Andere gegevens')}</h3>${extraHtml(extra,data)}</section>`:''}</details>`:'',
 ].join('');
 return `<article class="journal-entry"><h2>${e(toonDag(row.log_date,today()))}</h2>${inhoud||`<p class="stil">${t('Hier vulde je niets in.')}</p>`}</article>`;
}
const $=id=>document.getElementById(id);
const PAGE_SIZE=50;
let session,page=0,request=0,applied,hasNext=false;
function setBusy(busy){$('journal-content').setAttribute('aria-busy',String(busy));$('journal-show').disabled=busy;$('journal-previous').disabled=busy||page===0;$('journal-next').disabled=busy||!hasNext;$('journal-pagination').hidden=page===0&&!hasNext;}
async function load(nextPage=0){
 // Bladeren: de nieuwe pagina schuift in beeld van de kant waar de klant naartoe gaat (oudere dagen staan rechts).
 const kant=Math.sign(nextPage-page);
 const token=++request;page=nextPage;setBusy(true);$('journal-content').innerHTML=`<p class="stil">${t('Je dagboek laden…')}</p>`;
 $('journal-page').textContent=t('Pagina {n}',{n:page+1});
 $('journal-range').textContent=t('{van} tot en met {tot}, nieuwste dagen eerst.',{van:toonDatum(applied.from,today()),tot:toonDatum(applied.to,today())});
 try{
  // One look-ahead record distinguishes a full final page from another page.
  const rows=await listRecords('daily_logs',{userId:session.user.id,...applied,offset:page*PAGE_SIZE,limit:PAGE_SIZE+1});
  if(token!==request)return;
  hasNext=rows.length>PAGE_SIZE;const visible=rows.slice(0,PAGE_SIZE);
  $('journal-content').innerHTML=visible.length?visible.map(recordHtml).join(''):`${renderEmpty(t('In deze periode vulde je niets in.'))}<a class="knop knop--stil" href="/app/daglog.html">${t('Open je Dagboek')}</a>`;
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
  $('journal-filter').addEventListener('submit',event=>{event.preventDefault();const from=$('journal-from').value,to=$('journal-to').value;if(!from||!to||from>to){$('journal-content').innerHTML=renderError(t('Kies twee datums, met de vroegste eerst.'));return;}applied={from,to};load(0);});
  $('journal-previous').onclick=()=>{if(page>0)load(page-1);};$('journal-next').onclick=()=>{if(hasNext)load(page+1);};
  await load();
 }
}catch(error){$('journal-content').innerHTML=renderError(error.message);$('journal-content').setAttribute('aria-busy','false');}
