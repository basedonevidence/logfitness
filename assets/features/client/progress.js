import {requireSession,listAllRecords,listCustomExercises,today,getTargets,getKompasAccess,saveKompasDoelen,leesStand} from '../../services/index.js';
import {mountShell,escapeHtml as e,formatDate,renderEmpty,renderError} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {oefenOverzicht,sessiesPerOefening,nieuweRecords,soortenVan,recordTekst,setTekst,nl,SOORT_LABEL,STATUS_LABEL} from './records-model.js';
import {spierSets,niveau,kaartSvg,geldigeKaart,setsTekst,dagTerug,SPIEREN} from './spieren-model.js';
import {voegCatalogusSamen} from '../catalog-items.js';
import {kaartGegevens,KAARTEN,bestandsnaam} from './deelkaart-model.js';
import {tekenDeelkaart,deelKaart,bewaarKaart,alsBlob,laadLettertypes,laadLogo} from './deelkaart.js';
import {coachBlokHtml,koppelCoachBlok,laatsteFeedback} from './coach-blok.js';
import {t,taal,meervoud,datum as inDatum} from '../../ui/taal.js';
import {lokaalLichaam,leesLichaam,bewaarLichaam} from './lichaam.js';
import {reeksVan,periodeVan,lijnVan,padenVan,volumeWekenVan,voedingDagenVan,staafSchaal} from './progressie-model.js';
import {doelenStand,doelenVan,DOEL_SOORTEN,DOEL_OEFENING,ONDERHOUD_KCAL} from '../../services/doelen-rekenen.js';
import {doelenVan as voedingDoelenVan} from '../../services/voeding-rekenen.js';
import {doelenLijstHtml,waardeTekst} from './doelen-kaart.js';
import {workoutVolume,totaalVolume} from './volume-model.js';
await mountShell({active:'progressie'});const root=document.getElementById('content'),venster=document.getElementById('oefening-venster');
// Taalkeuze (fase 2, 18/11/2026): alle tekst hieronder gaat door t(); in het Nederlands geeft die exact de
// Nederlandse tekst terug. Namen van oefeningen en workouts en de feedback van de coach worden nooit vertaald.
// progressie.html zelf draagt geen data-t (tests/taal.test.mjs, fase 1, legt dat vast). Daarom krijgt de vaste
// tekst van de pagina hier haar vertaling, en zegt de pagina zelf dat ze Engels is, zoals de andere vertaalde pagina's.
if(taal()!=='nl'){
 const zet=(kiezer,tekst)=>{const el=document.querySelector(kiezer);if(el)el.textContent=tekst;};
 document.title=t('Progressie — MDK');
 zet('.page-heading .eyebrow',t('Jouw ontwikkeling'));zet('.page-heading h1',t('Elke stap telt.'));zet('#content>.stil',t('Progressie laden…'));
 for(const el of [document.querySelector('main'),venster])if(el)el.lang=taal();
 document.documentElement.lang=taal();
}
// Hoeveel rijen er per lijst meteen staan; de rest komt achter een knop. Zo blijft de pagina kort (24/11/2026: ze
// was met een gevuld account zeven schermen lang).
const EERSTE_OEFENINGEN=5,EERSTE_SPIEREN=4,EERSTE_RECORDS=3,EERSTE_METINGEN=3,EERSTE_TRAININGEN=3;
// Gewicht en lichaamssamenstelling: zoveel dagen worden gelezen; de klant kiest 30 of 90 dagen voor de grafiek.
const GEWICHT_DAGEN=90;
let oefeningen=[],allesTonen=false;
let records=[],recenteTrainingen=[],gewicht=[],vet=[],spier=[],gewichtPeriode=30;
// De doelen (11/12/2026): de stand van elk doel, wat er gezet is (ook de onderhoudscalorieën), de voedingsdoelen
// en de afspraak over workouts per week voor de stippellijnen, en of de klant ze zelf mag aanpassen (Kompas).
let doelStand=null,gezet=doelenVan(null),voedingDoelen=voedingDoelenVan(null),afspraakWorkouts=null,doelRij=null,lid=false;
let voeding=[],voedingPeriode=14;
const open={spieren:false,records:false,metingen:false,trainingen:false};
// "27 okt": een datum zonder jaar, voor onder een grafiek en in een verschil.
const kortDatum=iso=>inDatum(new Date(`${iso}T12:00:00Z`),{day:'numeric',month:'short',timeZone:'Europe/Brussels'});
// Een verschil met zijn teken: "+0,6" of "−1,7".
const metTeken=n=>`${n>0?'+':n<0?'−':''}${nl(Math.abs(n))}`;
const meerKnop=(lijst,tekst,n)=>`<button type="button" class="knop knop--stil lijst-meer" data-meer="${lijst}">${t(tekst,{n})}</button>`;
// De spierkaart: welke spieren de klant trainde in de gekozen periode. Het lichaam (man of vrouw) volgt sinds
// 19/11/2026 één regel, dezelfde als op het blad na een workout (lichaam-model.js): de eigen keuze bij het account,
// anders het geslacht van "Over jou", anders een oude keuze op dit toestel, anders man. Tot die regel gelezen is
// (samen met de trainingen, zie load), geldt wat dit toestel al weet.
const kaarten=new Map();
let trainingen=[],catalogus=null,periode=7,lichaam=lokaalLichaam(),spierStand=null;
async function laadKaart(model){
 if(!kaarten.has(model)){try{const antwoord=await fetch(`/data/spierkaart/${model}.json`);const kaart=antwoord.ok?await antwoord.json():null;if(geldigeKaart(kaart))kaarten.set(model,kaart);}catch{/* zonder kaart blijft de sectie weg */}}
 return kaarten.get(model)||null;
}
const keuze=(soort,waarde,label,actief)=>`<button type="button" class="keuze${actief?' actief':''}" aria-pressed="${actief}" data-${soort}="${waarde}">${t(label)}</button>`;
function spierSectie(){
 const kaart=kaarten.get(lichaam);
 if(!kaart||!catalogus||!trainingen.length)return '';
 spierStand=spierSets(trainingen,catalogus,{vanaf:dagTerug(today(),periode-1),tot:today()});
 const niveaus=Object.fromEntries(spierStand.spieren.map(s=>[s.spier,niveau(s.sets,periode)])),getraind=spierStand.spieren.filter(s=>s.sets>0),meeste=getraind[0]?.sets||1;
 return `<section id="spieren"><div class="section-heading"><h2>${t('Spieren')}</h2><div class="keuzes" role="group" aria-label="${t('Periode')}">${keuze('periode',7,'7 dagen',periode===7)}${keuze('periode',30,'30 dagen',periode===30)}</div></div>
  <div class="spierkaart">${kaartSvg(kaart.kanten.voor,niveaus,t('Voorkant van het lichaam'))}${kaartSvg(kaart.kanten.achter,niveaus,t('Achterkant van het lichaam'))}</div>
  <div class="keuzes keuzes--midden" role="group" aria-label="${t('Lichaam')}">${keuze('lichaam','man','Man',lichaam==='man')}${keuze('lichaam','vrouw','Vrouw',lichaam==='vrouw')}</div>
  ${(open.spieren?getraind:getraind.slice(0,EERSTE_SPIEREN)).map(s=>`<button type="button" class="data-row oefening-rij spier-rij" data-spier="${s.spier}"><span class="row-main"><span class="row-title">${e(t(s.label))}</span></span><span class="spier-balk" aria-hidden="true"><i style="width:${Math.max(4,Math.round(100*s.sets/meeste))}%"></i></span><span class="spier-sets">${e(setsTekst(s.sets))}</span></button>`).join('')}${!open.spieren&&getraind.length>EERSTE_SPIEREN?meerKnop('spieren','Alle {n} spieren tonen',getraind.length):''}</section>`;
}
function tekenSpieren(){const sectie=document.getElementById('spieren');if(sectie)sectie.outerHTML=spierSectie();}
// Na een keuze van de klant (periode, lichaam): de kaart ververst zacht; de knoppen zelf blijven staan.
function wisselSpieren(){tekenSpieren();vloeiWissel(document.querySelector('#spieren .spierkaart'),0);}
function openSpier(spier,trigger){
 const s=spierStand?.spieren.find(item=>item.spier===spier);if(!s||!(s.sets>0))return;
 venster.innerHTML=`<button type="button" class="dialog-sluit" data-sluit aria-label="${t('Sluiten')}">×</button><h2 id="oefening-venster-titel">${e(t(s.label))}</h2>
  <p class="verloop-regel"><span>${e(setsTekst(s.sets))} · ${t('{n} dagen',{n:periode})}</span></p>
  <table class="record-tabel record-tabel--smal"><tbody>${s.oefeningen.map(o=>`<tr><th scope="row">${e(o.naam)}</th><td><strong>${e(setsTekst(o.sets))}</strong></td></tr>`).join('')}</tbody></table>`;
 venster.querySelector('[data-sluit]').onclick=()=>venster.close();
 venster.onclose=()=>{if(trigger?.isConnected&&trigger.focus)trigger.focus({preventScroll:true});};
 venster.showModal();
}
const pil=verloop=>verloop?`<span class="status-pill status-pill--${verloop.status}">${t(STATUS_LABEL[verloop.status])}</span>`:'';
// De beste set van een oefening in één regel: zwaarste set, of op lichaamsgewicht de meeste herhalingen.
const besteRegel=o=>o.ooit.gewicht?setTekst(o.ooit.gewicht):o.ooit.reps?recordTekst('reps',o.ooit.reps):'';
const oefenRij=o=>`<button type="button" class="data-row oefening-rij" data-oefening="${e(o.sleutel)}"><span class="row-main"><span class="row-title">${e(o.naam)}</span><span class="row-detail">${[besteRegel(o),meervoud(o.aantal,'{n} sessie','{n} sessies')].filter(Boolean).map(e).join(' · ')}</span></span>${pil(o.verloop)}</button>`;
const recordRij=r=>`<button type="button" class="data-row oefening-rij" data-oefening="${e(r.sleutel)}"><span class="row-main"><span class="row-title">${e(r.naam)}</span><span class="row-detail">${e(t(SOORT_LABEL[r.soort]))} · ${e(recordTekst(r.soort,r))} · ${formatDate(r.datum)}</span></span><span class="status-pill status-pill--record">${t('Record')}</span></button>`;
function recordSectie(){
 if(!records.length)return '';
 const zichtbaar=open.records?records:records.slice(0,EERSTE_RECORDS);
 return `<section id="records"><div class="section-heading"><h2>${t('Records')}</h2><span class="stil">${records.length}</span></div>${zichtbaar.map(recordRij).join('')}${records.length>zichtbaar.length?meerKnop('records','Alle {n} records tonen',records.length):''}</section>`;
}
// Gewicht: het laatste gewicht, het verschil over de gekozen periode en het verloop als lijn. Daaronder, als de
// klant ze meet, vetpercentage en spiermassa, en de laatste metingen. Geen kleur voor "goed" of "slecht": of een
// kilo erbij of eraf de bedoeling is, hangt af van het doel van de klant.
const verschilTekst=(p,eenheid)=>p.verschil===null?'':p.verschil===0?t('Gelijk gebleven sinds {datum}',{datum:kortDatum(p.eerste.datum)}):`${metTeken(p.verschil)} ${eenheid} ${t('sinds {datum}',{datum:kortDatum(p.eerste.datum)})}`;
function gewichtGrafiek(p){
 const lijn=lijnVan(p.punten,{doel:gezet.gewicht});if(!lijn)return '';
 const paden=padenVan(lijn),laatste=lijn.punten.at(-1);
 // Het doelgewicht als stippellijn, in een eigen kleur naast de lijn van het gewicht zelf.
 const doelLijn=lijn.doel?`<span class="gewicht-as gewicht-doel" style="top:${lijn.doel.y}%"><b>${e(t('Doel {doel}',{doel:waardeTekst(lijn.doel.waarde,'kg')}))}</b></span>`:'';
 return `<figure class="gewicht-grafiek"><div class="gewicht-vlak" role="img" aria-label="${e(t('Gewicht van {van} tot {tot}: van {eerste} kg naar {laatste} kg',{van:kortDatum(p.eerste.datum),tot:kortDatum(p.laatste.datum),eerste:nl(p.eerste.waarde),laatste:nl(p.laatste.waarde)}))}">
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="gewicht-veld" d="${paden.veld}"/><path class="gewicht-lijn" d="${paden.lijn}"/></svg>
  <span class="gewicht-as" style="top:${lijn.yHoog}%"><b>${e(nl(lijn.hoog))}</b></span>${lijn.hoog>lijn.laag?`<span class="gewicht-as gewicht-as--onder" style="top:${lijn.yLaag}%"><b>${e(nl(lijn.laag))}</b></span>`:''}${doelLijn}
  ${lijn.punten.length<=45?lijn.punten.slice(0,-1).map(punt=>`<i class="gewicht-punt" style="left:${punt.x}%;top:${punt.y}%"></i>`).join(''):''}<i class="gewicht-punt gewicht-punt--laatste" style="left:${laatste.x}%;top:${laatste.y}%"></i>
 </div><figcaption><span>${e(kortDatum(p.eerste.datum))}</span><span>${e(kortDatum(p.laatste.datum))}</span></figcaption></figure>`;
}
function samenstelling(reeks,label,eenheid){
 if(!reeks.length)return '';
 const p=periodeVan(reeks,today(),gewichtPeriode);
 return `<div><strong>${e(nl(reeks.at(-1).waarde))} <small>${eenheid}</small></strong><span>${t(label)}</span>${p.verschil!==null?`<em>${e(verschilTekst(p,eenheid))}</em>`:''}</div>`;
}
function gewichtSectie(){
 const kop=`<div class="section-heading"><h2>${t('Gewicht')}</h2><a class="action-link" href="/app/metingen.html">${t('Meting toevoegen')}</a></div>`;
 if(!gewicht.length)return `<section id="gewicht">${kop}${renderEmpty(t('Nog geen gewicht geregistreerd.'),t('Voeg een meting toe om je ontwikkeling te volgen.'))}</section>`;
 const p=periodeVan(gewicht,today(),gewichtPeriode),laatste=gewicht.at(-1),metingen=[...p.punten].reverse();
 // De keuze 30 of 90 dagen staat er alleen als er iets ouder dan 30 dagen te tonen valt.
 const kiesbaar=periodeVan(gewicht,today(),30).punten.length<gewicht.length;
 const zichtbaar=open.metingen?metingen:metingen.slice(0,EERSTE_METINGEN),delen=samenstelling(vet,'Vetpercentage','%')+samenstelling(spier,'Spiermassa','kg');
 return `<section id="gewicht">${kop}
  <div class="gewicht-kop"><p class="gewicht-nu"><strong>${e(nl(laatste.waarde))} <small>kg</small></strong><span>${e(verschilTekst(p,'kg')||formatDate(laatste.datum))}</span></p>${kiesbaar?`<div class="keuzes" role="group" aria-label="${t('Periode')}">${keuze('gewichtperiode',30,'30 dagen',gewichtPeriode===30)}${keuze('gewichtperiode',90,'90 dagen',gewichtPeriode===90)}</div>`:''}</div>
  ${gewichtGrafiek(p)}${delen?`<div class="samenstelling">${delen}</div>`:''}
  ${zichtbaar.length?`<div class="progress-table-wrap"><table class="progress-table"><thead><tr><th scope="col">${t('Datum')}</th><th scope="col">${t('Gewicht (kg)')}</th></tr></thead><tbody>${zichtbaar.map(r=>`<tr><td>${formatDate(r.datum)}</td><td>${e(nl(r.waarde))}</td></tr>`).join('')}</tbody></table></div>`:''}${metingen.length>zichtbaar.length?meerKnop('metingen','Alle {n} metingen tonen',metingen.length):''}</section>`;
}
// Trainingen: hoeveel per week, de laatste acht weken, en daaronder de recentste trainingen van de laatste 30 dagen.
function trainingSectie(){
 const kop=`<div class="section-heading"><h2>${t('Je trainingen')}</h2><a class="action-link" href="/app/programma.html">${t('Naar je schema')}</a></div>`,stand=volumeWekenVan(trainingen,today());
 if(!stand.totaal&&!recenteTrainingen.length)return `<section id="trainingen">${kop}${renderEmpty(t('Je eerste training begint hier.'),t('Voltooide trainingsregistraties verschijnen in dit overzicht.'))}</section>`;
 const zichtbaar=open.trainingen?recenteTrainingen:recenteTrainingen.slice(0,EERSTE_TRAININGEN),aantalSets=r=>Array.isArray(r.data?.sets)?r.data.sets.length:0;
 // De afspraak met de coach (workouts per week) als stippellijn; de schaal rekt mee zodat ze er altijd in staat.
 const weekTop=Math.max(stand.hoogste,afspraakWorkouts||0),afspraakLijn=afspraakWorkouts&&weekTop?`<span class="staaf-lijn staaf-lijn--doel" style="bottom:calc((100% - 21px)*${Math.round(100*afspraakWorkouts/weekTop)/100})"></span>`:'';
 // Het totale volume per week (gewicht maal herhalingen), in een eigen kleur onder de trainingen per week.
 const volumeGrafiek=stand.hoogsteVolume>0?`<figure class="week-grafiek week-grafiek--volume"><p class="week-titel">${t('Totaal volume per week')}</p><div class="week-staven" role="img" aria-label="${e(t('Totaal volume per week, de laatste {n} weken',{n:stand.weken.length}))}: ${stand.weken.map(w=>`${nl(w.volume)} kg`).join(', ')}">${stand.weken.map(w=>`<div class="week${w.huidig?' week--nu':''}"><b>${e(kortGetal(w.volume))}</b><i style="height:calc((100% - 21px)*${w.volume?Math.max(.04,Math.round(100*w.volume/stand.hoogsteVolume)/100):0})"></i></div>`).join('')}</div><figcaption><span>${e(kortDatum(stand.weken[0].start))}</span><span>${t('Deze week')}</span></figcaption></figure>`:'';
 const grafiek=stand.totaal?`<figure class="week-grafiek week-grafiek--aantal"><p class="week-titel">${t('Trainingen per week')}${afspraakLijn?`<span class="week-afspraak">${e(t('Afspraak {n} per week',{n:afspraakWorkouts}))}</span>`:''}</p><div class="week-staven" role="img" aria-label="${e(t('Trainingen per week, de laatste {n} weken',{n:stand.weken.length}))}: ${stand.weken.map(w=>w.aantal).join(', ')}">${stand.weken.map(w=>`<div class="week${w.huidig?' week--nu':''}"><b>${w.aantal}</b><i style="height:calc((100% - 21px)*${w.aantal?Math.max(.08,Math.round(100*w.aantal/weekTop)/100):0})"></i></div>`).join('')}${afspraakLijn}</div><figcaption><span>${e(kortDatum(stand.weken[0].start))}</span><span>${t('Deze week')}</span></figcaption></figure>`:'';
 // Het totale volume (gewicht maal herhalingen) van de trainingen van de laatste 30 dagen, onder de weekstaven.
 const volume=totaalVolume(recenteTrainingen),volumeRegel=volume>0?`<p class="volume-regel">${t('Totaal volume, laatste 30 dagen')} <strong>${e(nl(volume))} kg</strong></p>`:'';
 return `<section id="trainingen">${kop}${grafiek}${volumeGrafiek}${volumeRegel}${zichtbaar.map(r=>`<div class="data-row"><div class="row-main"><div class="row-title">${e(r.data?.workout_name||r.data?.training||t('Training'))}</div><p class="row-detail">${formatDate(r.log_date)}</p></div>${aantalSets(r)?`<span class="stil training-sets">${e(setsTekst(aantalSets(r)))}${workoutVolume(r)>0?` · ${e(nl(workoutVolume(r)))} kg`:''}</span>`:''}</div>`).join('')}${recenteTrainingen.length>zichtbaar.length?meerKnop('trainingen','Alle {n} trainingen tonen',recenteTrainingen.length):''}</section>`;
}
// "12,4k": een groot getal kort, voor boven een smalle staaf.
const kortGetal=v=>v>=1000?`${nl(Math.round(v/100)/10)}k`:nl(v);
// De doelen van de klant: per doel wat er laatst gelogd is, het doel en hoe ver het nog is. Een Kompas-lid past ze
// hier zelf aan; voor wie in begeleiding is, zet de coach ze.
function doelenSectie(){
 const lijst=doelenLijstHtml(doelStand);
 const kop=`<div class="section-heading"><h2>${t('Jouw doelen')}</h2>${lid?`<button type="button" class="action-link doelen-knop" id="doelen-aanpassen">${lijst?t('Pas je doelen aan'):t('Stel je doelen in')}</button>`:''}</div>`;
 // Zonder doelen: een Kompas-lid krijgt de uitnodiging om er te zetten; voor wie in begeleiding is, staat de sectie
 // er pas als de coach doelen zette. Zo blijft de pagina kort.
 if(!lijst)return lid?`<section id="doelen">${kop}${renderEmpty(t('Nog geen doelen ingesteld.'),t('Stel een doel in en volg hier hoe ver je staat.'))}</section>`:'';
 return `<section id="doelen">${kop}<div class="doelen-lijst">${lijst}</div>${lid?'':`<p class="stil doelen-noot">${t('Je coach stelt je doelen in.')}</p>`}</section>`;
}
// Het formulier van een Kompas-lid. Een leeg veld is geen doel. De oefening kiest de klant uit wat hij al logde,
// of typt ze zelf: het doel geldt voor de oefening met die naam.
const DOEL_VELD_LABEL={doel_gewicht_kg:'Doelgewicht (kg)',doel_vet_pct:'Vetpercentage (%)',doel_spiermassa_kg:'Spiermassa (kg)',doel_oefening_kg:'Doelgewicht op die oefening (kg)',doel_workouts_jaar:'Workouts dit jaar',target_stappen:'Stappen per dag'};
function openDoelen(trigger){
 const data=doelRij?.data||{},waarde=sleutel=>data[sleutel]==null?'':String(data[sleutel]).replace('.',taal()==='nl'?',':'.');
 const getalVeld=d=>`<label>${e(t(DOEL_VELD_LABEL[d.sleutel]))}<input name="${d.sleutel}" type="text" inputmode="${d.stap===1?'numeric':'decimal'}" autocomplete="off" value="${e(waarde(d.sleutel))}"></label>`;
 const velden=DOEL_SOORTEN.map(d=>d.soort==='oefening'?`<label>${e(t('Oefening'))}<input name="${DOEL_OEFENING}" type="text" maxlength="80" list="doel-oefeningen" autocomplete="off" value="${e(String(data[DOEL_OEFENING]??''))}"></label><datalist id="doel-oefeningen">${oefeningen.filter(o=>o.gewogen).map(o=>`<option value="${e(o.naam)}"></option>`).join('')}</datalist>${getalVeld(d)}`:getalVeld(d)).join('');
 venster.innerHTML=`<button type="button" class="dialog-sluit" data-sluit aria-label="${t('Sluiten')}">×</button><h2 id="oefening-venster-titel">${t('Jouw doelen')}</h2>
  <form class="doelen-form" id="doelen-form" novalidate><p class="stil">${t('Laat een veld leeg als je daar geen doel voor hebt.')}</p>${velden}<label>${e(t('Onderhoud (kcal per dag)'))}<input name="${ONDERHOUD_KCAL}" type="text" inputmode="numeric" autocomplete="off" value="${e(waarde(ONDERHOUD_KCAL))}"></label>
  <p class="doelen-status" id="doelen-status" role="status"></p><button type="submit" class="knop">${t('Doelen bewaren')}</button></form>`;
 venster.querySelector('[data-sluit]').onclick=()=>venster.close();
 venster.onclose=()=>{const knop=document.getElementById('doelen-aanpassen');(knop||trigger)?.focus?.({preventScroll:true});};
 const form=document.getElementById('doelen-form'),status=document.getElementById('doelen-status');
 form.onsubmit=async event=>{
  event.preventDefault();
  const knop=form.querySelector('button[type=submit]');knop.disabled=true;status.dataset.error='false';status.textContent=t('Doelen bewaren…');
  try{await saveKompasDoelen(Object.fromEntries(new FormData(form)));venster.close();await load();document.getElementById('doelen')?.scrollIntoView({block:'start'});}
  catch(error){status.dataset.error='true';status.textContent=error.message;knop.disabled=false;if(error.field)form.elements[error.field]?.focus();}
 };
 venster.showModal();
}
// De gelogde voeding per dag als staven, met het doel en het onderhoud als stippellijn. Een dag zonder log blijft
// leeg en telt niet mee in het gemiddelde.
function voedingSectie(){
 const stand=voedingDagenVan(voeding,today(),{dagen:voedingPeriode}),doel=voedingDoelen.kcal,onderhoud=gezet.onderhoudKcal;
 if(!voedingDagenVan(voeding,today(),{dagen:30}).gelogd&&!doel&&!onderhoud)return '';
 const kop=`<div class="section-heading"><h2>${t('Je voeding')}</h2><a class="action-link" href="/app/voeding.html">${t('Naar je voeding')}</a></div>`;
 const schaal=staafSchaal(stand.dagen.map(d=>d.kcal),[{waarde:doel,soort:'doel'},{waarde:onderhoud,soort:'onderhoud'}]);
 const lijnen=schaal.lijnen.map(l=>`<span class="staaf-lijn staaf-lijn--${l.soort}" style="bottom:${l.hoogte}%"></span>`).join('');
 const staven=stand.dagen.map(d=>`<div class="dag${d.vandaag?' dag--nu':''}${d.gelogd?'':' dag--leeg'}"><i style="height:${d.gelogd?Math.max(2,schaal.hoogte(d.kcal)):0}%"></i></div>`).join('');
 const legende=`<ul class="grafiek-legende"><li class="legende--voeding">${t('Gelogde kcal per dag')}</li>${doel?`<li class="legende--doel">${e(t('Doel {doel}',{doel:waardeTekst(doel,'kcal')}))}</li>`:''}${onderhoud?`<li class="legende--onderhoud">${e(t('Onderhoud {kcal}',{kcal:waardeTekst(onderhoud,'kcal')}))}</li>`:''}</ul>`;
 const eiwitDoel=voedingDoelen.eiwit;
 const gemiddeld=stand.gelogd?`<p class="volume-regel">${t('Gemiddeld per gelogde dag')} <strong>${e(nl(stand.gemiddeldKcal))} kcal</strong> · ${t('eiwit')} <strong>${e(nl(stand.gemiddeldEiwit))} g</strong>${eiwitDoel?` <span class="stil">(${e(t('Doel {doel}',{doel:waardeTekst(eiwitDoel,'g')}))})</span>`:''}</p>`:`<p class="volume-regel">${t('Nog geen voeding gelogd in deze periode.')}</p>`;
 const beschrijving=t('Gelogde kcal per dag, de laatste {n} dagen',{n:voedingPeriode})+(stand.gelogd?`: ${t('gemiddeld {kcal} kcal op {n} gelogde dagen',{kcal:nl(stand.gemiddeldKcal),n:stand.gelogd})}`:'');
 return `<section id="voeding">${kop}<div class="gewicht-kop"><p class="week-titel">${t('Gelogde voeding')}</p><div class="keuzes" role="group" aria-label="${t('Periode')}">${keuze('voedingperiode',14,'14 dagen',voedingPeriode===14)}${keuze('voedingperiode',30,'30 dagen',voedingPeriode===30)}</div></div>
  <figure class="voeding-grafiek"><div class="voeding-staven" role="img" aria-label="${e(beschrijving)}">${staven}${lijnen}</div><figcaption><span>${e(kortDatum(stand.dagen[0].datum))}</span><span>${t('Vandaag')}</span></figcaption></figure>${legende}${gemiddeld}</section>`;
}
const SECTIES={spieren:spierSectie,records:recordSectie,gewicht:gewichtSectie,trainingen:trainingSectie,doelen:doelenSectie,voeding:voedingSectie};
// Eén sectie opnieuw tekenen; de rest van de pagina blijft staan.
function tekenSectie(id){const sectie=document.getElementById(id);if(sectie)sectie.outerHTML=SECTIES[id]();}
function oefenSectie(){
 if(!oefeningen.length)return '';
 const zichtbaar=allesTonen?oefeningen:oefeningen.slice(0,EERSTE_OEFENINGEN),rest=oefeningen.length-zichtbaar.length;
 return `<section id="oefeningen"><div class="section-heading"><h2>${t('Je oefeningen')}</h2><span class="stil">${oefeningen.length}</span></div>${zichtbaar.map(oefenRij).join('')}${rest>0?`<button type="button" class="knop knop--stil oefeningen-meer" id="oefeningen-meer">${t('Alle {n} oefeningen tonen',{n:oefeningen.length})}</button>`:''}</section>`;
}
// Het verloop als staafjes: één per sessie, de hoogste van de reeks is de maat, de laatste krijgt de accentkleur.
function grafiek(reeks){
 const punten=reeks.filter(p=>p.score!==null);
 if(punten.length<2)return '';
 const max=Math.max(...punten.map(p=>p.score)),min=Math.min(...punten.map(p=>p.score)),bodem=min*0.85,breedte=100/punten.length;
 const staven=punten.map((p,i)=>{const hoogte=max===bodem?60:Math.max(6,60*(p.score-bodem)/(max-bodem));return `<rect class="verloop-staaf${i===punten.length-1?' verloop-staaf--laatste':''}" x="${(i*breedte+breedte*0.15).toFixed(2)}" y="${(64-hoogte).toFixed(2)}" width="${(breedte*0.7).toFixed(2)}" height="${hoogte.toFixed(2)}" rx="1"><title>${e(formatDate(p.datum))}: ${e(setTekst(p))}</title></rect>`;}).join('');
 return `<figure class="verloop-grafiek"><svg viewBox="0 0 100 64" preserveAspectRatio="none" role="img" aria-label="${t('Verloop over de laatste {n} sessies',{n:punten.length})}">${staven}</svg><figcaption><span>${formatDate(punten[0].datum)}</span><span>${formatDate(punten.at(-1).datum)}</span></figcaption></figure>`;
}
function openOefening(sleutel,trigger){
 const o=oefeningen.find(item=>item.sleutel===sleutel);if(!o)return;
 const rijen=soortenVan(o).filter(soort=>o.ooit[soort]).map(soort=>`<tr><th scope="row">${e(t(SOORT_LABEL[soort]))}</th><td><strong>${e(recordTekst(soort,o.ooit[soort]))}</strong><small>${formatDate(o.ooit[soort].datum)}</small></td><td>${o.recent[soort]?`<strong>${e(recordTekst(soort,o.recent[soort]))}</strong><small>${formatDate(o.recent[soort].datum)}</small>`:'<span class="stil">—</span>'}</td></tr>`).join('');
 const v=o.verloop;
 venster.innerHTML=`<button type="button" class="dialog-sluit" data-sluit aria-label="${t('Sluiten')}">×</button><h2 id="oefening-venster-titel">${e(o.naam)}</h2>
  ${v?`<p class="verloop-regel">${pil(v)}<span>${e(setTekst(v.eerder))} → ${e(setTekst(v.recent))}</span></p>`:''}
  ${grafiek(o.reeks)}
  <table class="record-tabel"><thead><tr><td></td><th scope="col">${t('Ooit')}</th><th scope="col">${t('30 dagen')}</th></tr></thead><tbody>${rijen}</tbody></table>`;
 venster.querySelector('[data-sluit]').onclick=()=>venster.close();
 venster.onclose=()=>{if(trigger?.isConnected)trigger.focus({preventScroll:true});};
 venster.showModal();
}
// Deelkaarten: een afbeelding in de stijl van de app om te delen of te bewaren. Alleen de kaarten waar iets op
// te zetten valt, staan er; de kaart zelf wordt pas getekend wanneer de klant ze opent.
const kaartInvoer=()=>({rijen:trainingen,catalogus:kaarten.get(lichaam)?catalogus:null,vandaag:today()});
function deelSectie(){
 const beschikbaar=Object.keys(KAARTEN).filter(soort=>kaartGegevens(soort,kaartInvoer()));
 if(!beschikbaar.length)return '';
 return `<section id="delen"><div class="section-heading"><h2>${t('Delen')}</h2></div><div class="keuzes keuzes--ruim">${beschikbaar.map(soort=>`<button type="button" class="keuze" data-deelkaart="${soort}">${e(t(KAARTEN[soort]))}</button>`).join('')}</div></section>`;
}
// Kan dit toestel een afbeelding doorgeven aan zijn deelmenu? Zo niet, dan is er alleen "Bewaren".
const kanDelen=(()=>{try{return typeof navigator.canShare==='function'&&navigator.canShare({files:[new File([''],'kaart.png',{type:'image/png'})]});}catch{return false;}})();
async function openDeelkaart(soort,trigger){
 const gegevens=kaartGegevens(soort,kaartInvoer());if(!gegevens)return;
 venster.innerHTML=`<button type="button" class="dialog-sluit" data-sluit aria-label="${t('Sluiten')}">×</button><h2 id="oefening-venster-titel">${e(t(KAARTEN[soort]))}</h2>
  <canvas class="deelkaart" id="deelkaart" width="1080" height="1350" role="img" aria-label="${e(gegevens.titel)}, ${e(gegevens.periode)}"></canvas>
  <div class="deel-knoppen">${kanDelen?'<button type="button" class="knop" id="deel-knop" disabled>Delen</button>':''}<button type="button" class="knop${kanDelen?' knop--stil':''}" id="bewaar-knop" disabled>Bewaren</button></div>`;
 // De twee knoppen staan letterlijk in de opmaak hierboven (tests/deelkaart.test.mjs leest die regel); in het Engels
 // krijgen ze hier hun vertaling.
 if(taal()!=='nl')for(const [id,tekst] of [['deel-knop',t('Delen')],['bewaar-knop',t('Bewaren')]]){const knop=document.getElementById(id);if(knop)knop.textContent=tekst;}
 venster.querySelector('[data-sluit]').onclick=()=>venster.close();
 venster.onclose=()=>{if(trigger?.isConnected)trigger.focus({preventScroll:true});};
 venster.showModal();
 const [logo]=await Promise.all([laadLogo(),laadLettertypes()]);
 const canvas=document.getElementById('deelkaart');if(!canvas)return;
 tekenDeelkaart(canvas,gegevens,{logo,kaart:kaarten.get(lichaam)});
 const naam=bestandsnaam(soort,today()),deel=document.getElementById('deel-knop'),bewaar=document.getElementById('bewaar-knop');
 if(deel){deel.disabled=false;deel.onclick=async()=>{deel.disabled=true;try{await deelKaart(canvas,naam);}catch{/* het deelmenu werd gesloten */}finally{deel.disabled=false;}};}
 bewaar.disabled=false;bewaar.onclick=async()=>{bewaar.disabled=true;try{bewaarKaart(await alsBlob(canvas),naam);}finally{bewaar.disabled=false;}};
}
function teken(){
 const sectie=document.getElementById('oefeningen');if(sectie)sectie.outerHTML=oefenSectie();
}
root.addEventListener('click',async event=>{
 const rij=event.target.closest('[data-oefening]');
 if(rij){openOefening(rij.dataset.oefening,rij);return;}
 const meer=event.target.closest('[data-meer]');
 if(meer){
  // De lijst klapt open; de focus gaat naar de eerste rij die erbij kwam.
  const lijst=meer.dataset.meer,sectie={metingen:'gewicht'}[lijst]||lijst,rij={spieren:'.spier-rij',records:'.oefening-rij',metingen:'tbody tr',trainingen:'.data-row'}[lijst],aantal={spieren:EERSTE_SPIEREN,records:EERSTE_RECORDS,metingen:EERSTE_METINGEN,trainingen:EERSTE_TRAININGEN}[lijst];
  if(!(lijst in open))return;
  open[lijst]=true;tekenSectie(sectie);
  const eerste=document.querySelectorAll(`#${sectie} ${rij}`)[aantal];
  if(eerste){if(!eerste.matches('button'))eerste.tabIndex=-1;eerste.focus({preventScroll:true});}
  return;
 }
 const gewichtKnop=event.target.closest('[data-gewichtperiode]');
 if(gewichtKnop){gewichtPeriode=Number(gewichtKnop.dataset.gewichtperiode)===90?90:30;open.metingen=false;tekenSectie('gewicht');vloeiWissel(document.querySelector('#gewicht .gewicht-grafiek'),0);document.querySelector(`#gewicht [data-gewichtperiode="${gewichtPeriode}"]`)?.focus({preventScroll:true});return;}
 const voedingKnop=event.target.closest('[data-voedingperiode]');
 if(voedingKnop){voedingPeriode=Number(voedingKnop.dataset.voedingperiode)===30?30:14;tekenSectie('voeding');document.querySelector(`#voeding [data-voedingperiode="${voedingPeriode}"]`)?.focus({preventScroll:true});return;}
 const doelenKnop=event.target.closest('#doelen-aanpassen');
 if(doelenKnop){openDoelen(doelenKnop);return;}
 const periodeKnop=event.target.closest('[data-periode]');
 if(periodeKnop){periode=Number(periodeKnop.dataset.periode)===30?30:7;wisselSpieren();document.querySelector(`#spieren [data-periode="${periode}"]`)?.focus({preventScroll:true});return;}
 const lichaamKnop=event.target.closest('[data-lichaam]');
 if(lichaamKnop){
  const gekozen=lichaamKnop.dataset.lichaam==='vrouw'?'vrouw':'man';
  // De keuze gaat naar het account van de klant (en blijft op dit toestel staan als dat niet lukt): ze overleeft
  // uitloggen en geldt ook op het blad na een workout.
  if(await laadKaart(gekozen)){lichaam=gekozen;bewaarLichaam(gekozen);wisselSpieren();document.querySelector(`#spieren [data-lichaam="${lichaam}"]`)?.focus({preventScroll:true});}
  return;
 }
 const spier=event.target.closest('[data-spier]');
 if(spier){openSpier(spier.dataset.spier,spier.closest('button'));return;}
 const deelKnop=event.target.closest('[data-deelkaart]');
 if(deelKnop){await openDeelkaart(deelKnop.dataset.deelkaart,deelKnop);return;}
 if(event.target.closest('#oefeningen-meer')){allesTonen=true;teken();document.querySelector('#oefeningen .oefening-rij:nth-of-type('+(EERSTE_OEFENINGEN+1)+')')?.focus({preventScroll:true});}
});
// Een tik naast het venster sluit het.
venster?.addEventListener('click',event=>{if(event.target===venster)venster.close();});
async function load(){try{const s=await requireSession();if(!s)return;const vanaf=dagTerug(today(),29),range={userId:s.user.id,from:dagTerug(today(),GEWICHT_DAGEN-1),to:today()};
 // Records en verloop kijken naar alle trainingen; de cijfers bovenaan naar de laatste 30 dagen; het gewicht en de
 // lichaamssamenstelling naar de laatste 90 dagen (de klant kiest 30 of 90 voor de grafiek).
 // De feedback van de coach hoort sinds 18/11/2026 bij Progressie (ze stond eerder op het beginscherm). Ze is extra:
 // lukt het ophalen niet, dan staat de rest van de pagina er gewoon.
 // Het lichaam van de spierfiguur wordt tegelijk gelezen; dat mislukt nooit (een fout valt terug op de volgende stap).
 // De doelen en de voeding zijn extra: lukt een van die lezingen niet, dan staat de rest van de pagina er gewoon.
 // De stand van de doelen rekent de server uit; zonder verbinding rekent de pagina zelf met dezelfde regels.
 const [daily,alleWorkouts,metrics,feedback,gelezenLichaam,doelen,kompas,eten,serverStand]=await Promise.all([listAllRecords('daily_logs',range),listAllRecords('workout_logs',{userId:s.user.id,to:today()}),listAllRecords('body_metrics',range),listAllRecords('feedback',{userId:s.user.id}).catch(()=>[]),leesLichaam(),
  getTargets(s.user.id).catch(()=>null),getKompasAccess(s.user.id).catch(()=>null),listAllRecords('nutrition_logs',{userId:s.user.id,from:vanaf,to:today()}).catch(()=>[]),leesStand('doelen',{vandaag:today()}).catch(()=>null)]);
 doelRij=doelen;lid=kompas?.enabled===true;voeding=eten;voedingPeriode=14;
 gezet=doelenVan(doelen?.data);voedingDoelen=voedingDoelenVan(doelen?.data);
 const afspraak=doelen?.data?.adherence?.workouts_per_week;afspraakWorkouts=Number.isInteger(afspraak)&&afspraak>0?afspraak:null;
 doelStand=Array.isArray(serverStand?.doelen)?serverStand:{doelen:doelenStand(doelen?.data,{metingen:metrics,dagboek:daily,trainingen:alleWorkouts},today())};
 lichaam=gelezenLichaam;
 const workouts=alleWorkouts.filter(r=>String(r.log_date)>=vanaf).sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 oefeningen=oefenOverzicht(alleWorkouts,today());allesTonen=false;trainingen=alleWorkouts;
 // De spierkaart is extra: lukt de oefenlijst of de tekening niet, dan staat de rest van de pagina er gewoon.
 if(alleWorkouts.length){
  const [lijst,eigen]=await Promise.all([fetch('/data/exercises.json').then(r=>r.ok?r.json():null).catch(()=>null),listCustomExercises().catch(()=>[]),laadKaart(lichaam)]);
  catalogus=lijst?.exercises?voegCatalogusSamen(lijst.exercises,eigen):null;
 }
 records=nieuweRecords(sessiesPerOefening(alleWorkouts),today());recenteTrainingen=workouts;
 const bronnen={metingen:metrics,dagboek:daily};
 gewicht=reeksVan('gewicht',bronnen,today());vet=reeksVan('vet',bronnen,today());spier=reeksVan('spier',bronnen,today());
 gewichtPeriode=30;for(const lijst of Object.keys(open))open[lijst]=false;
 const ingecheckt=new Set(daily.filter(r=>String(r.log_date)>=vanaf).map(r=>r.log_date)).size;
 // Volgorde: eerst wat de coach zei en de cijfers, dan de twee verlopen (gewicht, trainingen per week), dan het
 // detail (spieren, records, oefeningen). Wie geen gewicht bijhoudt, krijgt die sectie onderaan.
 root.innerHTML=`${coachBlokHtml(laatsteFeedback(feedback))}<p class="eyebrow progress-kop">${t('Laatste 30 dagen')}</p><div class="progress-summary"><div><strong>${workouts.length}</strong><span>${t('Trainingen')}</span></div><div><strong>${ingecheckt}</strong><span>${t('Dagen ingecheckt')}</span></div><div><strong>${records.length}</strong><span>${t('Nieuwe records')}</span></div></div>${doelenSectie()}${gewicht.length?gewichtSectie():''}${trainingSectie()}${voedingSectie()}${spierSectie()}${recordSectie()}${oefenSectie()}${gewicht.length?'':gewichtSectie()}${deelSectie()}`;
 koppelCoachBlok();
 // Wie van de kaart op het beginscherm komt, landt bij zijn doelen.
 if(location.hash==='#doelen')document.getElementById('doelen')?.scrollIntoView({block:'start'});
 }catch(err){root.innerHTML=renderError(err.message)+`<button id="retry" class="knop knop--stil">${t('Opnieuw proberen')}</button>`;document.getElementById('retry').onclick=load;}}
await load();
