// De klantpagina van de coach op een gsm (22/12/2026, nr. 8 van de werklijst): vijf tabs meteen onder de naam, de knoppen
// "Training loggen" en "Feedback" vooraan, één regel per dag, en de rest onder Meer. Een tik opent één scherm met een
// titel en "terug". Dit bestand bouwt enkel de inhoud: client.js laadt de gegevens, bedraadt de knoppen en tekent op een
// computer de brede pagina. Geen DOM, geen databank.
import {escapeHtml as e} from '../../ui/shell.js';
import {validCalendarDate} from './adherence.js';
import {datumVoluit,dagTitel,dagenTussen} from './datum-woorden.js';
import {dagRegel,dagboekRegel,voedingRegel,totaalRegel,trainingNaam,trainingRegel,oefeningenVan,maaltijdenVan,metingVelden} from './client-dagen.js';
import {dagboekVelden,weekVelden,getalTekst} from './dagboek-woorden.js';
import {coachPhotoLink} from './coach-photo-model.js';

export const TABS=Object.freeze([['overview','Overzicht'],['training','Training'],['nutrition','Voeding'],['checkins','Dagboek'],['meer','Meer']]);
// Schermen achter een tik: hun titel, en de tab waar "terug" naartoe gaat als iemand er rechtstreeks binnenkwam.
const SCHERMEN={loggen:['Training loggen','training'],feedback:['Feedback','overview'],progress:['Progressie','meer'],doelen:['Doelen en afspraken','meer'],vragen:['','meer'],beginscherm:['Beginscherm','meer'],rapport:['Voortgangsrapport','meer'],kompas:['Kompas','meer'],backup:['Google-back-up','meer']};
const DAG=/^dag-(\d{4}-\d{2}-\d{2})$/;
// Wat er in beeld hoort bij een adres (#...). Een onbekend adres opent gewoon het overzicht.
export function zichtVan(sleutel='',{naam='deze klant',vandaag}={}){
 const datum=DAG.exec(sleutel)?.[1];
 if(datum&&validCalendarDate(datum)&&datum<=vandaag)return {soort:'dag',id:sleutel,datum,titel:dagTitel(datum,vandaag),bij:'overview'};
 if(Object.hasOwn(SCHERMEN,sleutel)){const [titel,bij]=SCHERMEN[sleutel];return {soort:'scherm',id:sleutel,titel:titel||`Vragen voor ${naam}`,bij};}
 return {soort:'tab',id:TABS.some(([id])=>id===sleutel)?sleutel:'overview',titel:naam,bij:null};
}
// Dezelfde plek op de brede pagina: daar staan doelen, vragen en rapport samen onder Overzicht.
const BREED=new Set(['overview','training','nutrition','checkins','progress','feedback']);
export const breedVan=sleutel=>BREED.has(sleutel)?sleutel:sleutel==='loggen'?'training':'overview';

export const tabsHtml=actief=>`<div class="cg-tabs" role="tablist" aria-label="Klantgegevens">${TABS.map(([id,naam])=>`<button type="button" role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${id===actief}" tabindex="${id===actief?'0':'-1'}" data-tab="${id}">${naam}</button>`).join('')}</div>`;

// --- bouwstenen ----------------------------------------------------------------
const rij=({open,href,titel,onder='',citaat='',knop=''})=>{
 const tekst=`<span class="cg-tekst"><strong>${e(titel)}</strong>${onder?` <span>${e(onder)}</span>`:''}${citaat?` <span class="cg-citaat">“${e(citaat)}”</span>`:''}</span>`;
 // Een rij die iets doet in plaats van iets te openen, krijgt geen pijl.
 if(knop)return `<button type="button" class="cg-rij" id="${knop}">${tekst}</button>`;
 return `<a class="cg-rij" href="${open?`#${open}`:e(href)}"${open?` data-open="${open}"`:''}>${tekst}<span class="cg-pijl" aria-hidden="true">›</span></a>`;
};
const lijst=rijen=>`<div class="cg-rijen">${rijen.join('')}</div>`;
const kop=tekst=>`<h2 class="cg-kop">${e(tekst)}</h2>`;
const leeg=(tekst,knop='')=>`<p class="cg-leeg">${e(tekst)}</p>${knop}`;
const kaart=(inhoud,extra='')=>`<section class="cg-kaart${extra?` ${extra}`:''}">${inhoud}</section>`;
export const knoppen=()=>`<div class="cg-knoppen"><a class="cg-knop" href="#loggen" data-open="loggen">Training loggen</a><a class="cg-knop cg-knop--stil" href="#feedback" data-open="feedback">Feedback</a></div>`;
// Naam links, antwoord rechts. Een lang antwoord krijgt een eigen regel.
export const veldenHtml=velden=>`<dl class="cg-velden">${velden.map(({naam,waarde,lang})=>`<div${lang?' class="cg-lang"':''}><dt>${e(naam)}</dt><dd>${e(waarde)}</dd></div>`).join('')}</dl>`;

// Eén regel per dag, met "Oudere dagen" als er meer zijn. `soort` onthoudt per tab hoeveel er al openstaan.
function dagenLijst(ctx,soort,dagen,regel,{citaat}={}){
 const aantal=ctx.aantal[soort],rijen=dagen.slice(0,aantal).map(dag=>rij({open:`dag-${dag.datum}`,titel:dagTitel(dag.datum,ctx.vandaag),onder:regel(dag),citaat:citaat?.(dag)||''}));
 return `${lijst(rijen)}${dagen.length>aantal?`<button type="button" class="cg-toon" data-meer="${soort}">Oudere dagen</button>`:''}`;
}

// --- Overzicht --------------------------------------------------------------------
// Het laatste bericht dat de klant ook echt kreeg: een concept telt niet mee.
export function berichtTekst(feedback=[],vandaag){
 const datum=feedback.filter(r=>r.status==='published'&&validCalendarDate(r.log_date||'')&&r.log_date<=vandaag).map(r=>r.log_date).sort().at(-1);
 if(!datum)return 'Je schreef nog geen bericht.';
 const dagen=dagenTussen(datum,vandaag);
 return `Je laatste bericht: ${dagen===0?'vandaag':dagen===1?'gisteren':datumVoluit(datum,vandaag)}.`;
}
function bekijken({reden,laatst,bericht}){
 return kaart(`${reden?'<h2>Even bekijken</h2>':''}<p>${e(reden||laatst)}.</p>${bericht?`<p>${e(bericht)}</p>`:''}`,'cg-bekijken');
}
export function overzicht(ctx){
 return `${knoppen()}${bekijken(ctx)}${ctx.dagen.length?`${kop('Laatste dagen')}${dagenLijst(ctx,'overview',ctx.dagen,dagRegel)}`:''}`;
}

// --- Training, Voeding, Dagboek ------------------------------------------------------
const STATUS={concept:'Concept',pauze:'Gepauzeerd',afgerond:'Afgerond',vorig:'Vorig programma'};
function programmaRij(row,href){
 const d=row.data||{},aantal=(d.workouts||[]).length,week=Number(d.workouts_per_week);
 const onder=[STATUS[d.status],`${aantal} ${aantal===1?'training':'trainingen'}`,week>0?`${week} keer per week`:''].filter(Boolean).join(', ');
 return rij({href,titel:d.program_name||d.name||d.naam||'Programma',onder:onder.charAt(0).toUpperCase()+onder.slice(1)});
}
export function training(ctx){
 const link=`/coach/programmas.html?id=${encodeURIComponent(ctx.id)}`,programmas=ctx.programmas||[],dagen=ctx.dagen.filter(dag=>dag.trainingen.length);
 return `${knoppen()}${kop('Programma')}${ctx.fouten.programs?leeg('Het programma kon niet laden.'):programmas.length?lijst(programmas.map(row=>programmaRij(row,link))):leeg('Nog geen programma.',`<a class="cg-toon" href="${e(link)}">Programma maken</a>`)}`
  +`${kop('Trainingen')}${dagen.length?dagenLijst(ctx,'training',dagen,dag=>dag.trainingen.map(r=>`${trainingNaam(r)}, ${trainingRegel(r)}`).join('. ')):leeg('Nog geen training gelogd.')}`;
}
export function voeding(ctx){
 const {doelen}=ctx,dagen=ctx.dagen.filter(dag=>dag.totaal||dag.getypt.length);
 const doel=[doelen?.kcal>0?`${getalTekst(doelen.kcal,0)} kcal`:'',doelen?.eiwit>0?`${getalTekst(doelen.eiwit,0)} g eiwit`:''].filter(Boolean).join(', ');
 return `${knoppen()}${doel?`<p class="cg-dim">Doel per dag: ${e(doel)}</p>`:''}${dagen.length?dagenLijst(ctx,'nutrition',dagen,voedingRegel):leeg('Nog geen voeding gelogd.')}`;
}
export function dagboek(ctx){
 const dagen=ctx.dagen.filter(dag=>dag.dagboek);
 return `${knoppen()}${dagen.length?dagenLijst(ctx,'checkins',dagen,dagboekRegel,{citaat:dag=>String(dag.dagboek.notities||'').trim()}):leeg('Het dagboek is nog leeg.')}${ctx.weken.length?`<details class="cg-vouw"><summary>Weekreflecties (${ctx.weken.length})</summary>${ctx.weken.map(({datum,data})=>`<article><h3>Week tot ${e(datumVoluit(datum,ctx.vandaag))}</h3>${veldenHtml(weekVelden(data))}</article>`).join('')}</details>`:''}`;
}

// --- één dag, helemaal ------------------------------------------------------------------
const trainingDeel=dag=>dag.trainingen.map(row=>kaart(`<h2>${e(trainingNaam(row))}</h2><p class="cg-dim">${e(trainingRegel(row,{volume:true}))}</p><dl class="cg-oefeningen">${oefeningenVan(row).map(({naam,regels,notities})=>`<div><dt>${e(naam)}</dt>${regels.map(regel=>`<dd>${e(regel)}</dd>`).join('')}${notities.map(tekst=>`<dd class="cg-citaat">“${e(tekst)}”</dd>`).join('')}</div>`).join('')}</dl>`));
function voedingDeel(dag){
 if(!dag.voeding.length)return [];
 return [kaart(`<h2>Voeding</h2><p class="cg-dim">${e(totaalRegel(dag.totaal))}</p>${maaltijdenVan(dag).map(({naam,rijen,items,totaal})=>`<div class="cg-maaltijd"><h3>${e(naam)} <span>${e(getalTekst(totaal.kcal,0))} kcal</span></h3><ul>${items.map(item=>`<li><span>${e(item.naam)}</span> <span>${e([item.gram===null?'':`${getalTekst(item.gram,0)} g`,item.kcal===null?'':`${getalTekst(item.kcal,0)} kcal`].filter(Boolean).join(', '))}</span></li>`).join('')}</ul>${rijen.map(row=>coachPhotoLink(row)).filter(Boolean).map((link,i)=>`<a class="cg-toon" href="${e(link)}">Foto bekijken${i?` (${i+1})`:''}</a>`).join('')}</div>`).join('')}`)];
}
const dagboekDeel=dag=>{const velden=dag.dagboek?dagboekVelden(dag.dagboek):[];return velden.length?[kaart(`<h2>Dagboek</h2>${veldenHtml(velden)}`)]:[];};
const metingDeel=dag=>dag.metingen.flatMap(row=>{const velden=metingVelden(row.data);return velden.length?[kaart(`<h2>Meting</h2>${veldenHtml(velden)}`)]:[];});
// Het deel van de tab waar de coach vandaan komt, staat bovenaan.
export function dagScherm(ctx,datum,vanuit='overview'){
 const dag=ctx.dagen.find(d=>d.datum===datum);
 if(!dag)return leeg('Op deze dag staat niets.');
 const delen={training:trainingDeel(dag),nutrition:voedingDeel(dag),checkins:dagboekDeel(dag),meting:metingDeel(dag)};
 return Object.keys(delen).sort((a,b)=>Number(b===vanuit)-Number(a===vanuit)).flatMap(naam=>delen[naam]).join('')||leeg('Op deze dag staat niets.');
}

// --- Meer -----------------------------------------------------------------------------
export function meer(ctx){
 const id=encodeURIComponent(ctx.id),{onder={}}=ctx;
 return lijst([
  rij({open:'progress',titel:'Progressie'}),
  rij({open:'doelen',titel:'Doelen en afspraken',onder:onder.doelen}),
  rij({open:'vragen',titel:`Vragen voor ${ctx.naam}`,onder:onder.vragen}),
  rij({open:'beginscherm',titel:'Beginscherm van de klant',onder:onder.beginscherm}),
  rij({open:'rapport',titel:'Voortgangsrapport'}),
  rij({open:'kompas',titel:'Kompas',onder:onder.kompas}),
  rij({href:`/coach/doc.html?klant=${id}`,titel:'Logboek exporteren'}),
  rij({knop:'meer-uitlegmail',titel:'Uitlegmail sturen',onder:ctx.mail}),
  rij({open:'backup',titel:'Google-back-up'}),
  ...(ctx.volgende?[rij({href:`/coach/klant.html?id=${encodeURIComponent(ctx.volgende.id)}`,titel:'Volgende klant',onder:ctx.volgende.naam})]:[]),
 ])+'<button type="button" class="cg-toon" id="refresh-client">Vernieuwen</button>';
}

const TAB={overview:overzicht,training,nutrition:voeding,checkins:dagboek,meer};
export const tabInhoud=(id,ctx)=>TAB[id](ctx);
