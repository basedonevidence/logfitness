// De kalender van Progressie (26/12/2026, schets van Max). Op het hoofdscherm staat hij tussen het bericht van je coach en de
// kaarten, in drie standen: een strook met dagen, een maand en een jaar. De strook draait onder je vinger als een wiel met
// balletjes; waar je landt, springt de dag naar boven met wat er gelogd is. Een tik op een dag of op "Meer zien" opent een apart
// scherm met dezelfde kalender en daaronder wat je die dag logde (dagScherm). Het rekenwerk staat in
// progressie-kalender-model.js.
import {t} from '../../ui/taal.js';
import {escapeHtml as e,toast} from '../../ui/shell.js';
import {HOME_ICONEN,WANDELAAR} from '../../ui/iconen.js';
import {itemsVan,maaltijdVan,MAALTIJDEN,somVanRijen,afgerond} from '../../services/voeding-rekenen.js';
import {adresVan,trainingInhoud,trainingNaam} from './progressie-detail-model.js';
import {dagTerug} from './progressie-model.js';
import {BOLLEN,perDagVan,dagUit,gelogdOp,strookDagen,strookPlek,opWiel,maandRooster,maandenVan,maandGemiddelde,dagInMaand,eersteJaar} from './progressie-kalender-model.js';
import {VASTE_VRAGEN,EXTRA_VRAGEN,COACH_VRAAG,isBeantwoord,rijVan,standVan,korteWeekdag,toonDag} from './dagboek-kaart-model.js';
import {cardioTekst} from './training-helpers.js';
import {setsTekst} from './spieren-model.js';
import {setTekst} from './records-model.js';
import {cijfer,hoofdletter,kortDag,maandTekst} from './progressie-tekst.js';

const VAK='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">',KNOPPEN={
 week:()=>[t('Week'),`${VAK}<rect x="3" y="7.5" width="18" height="9" rx="2.4"/><path d="M7.6 12h.01M12 12h.01M16.4 12h.01" stroke-width="2.4"/></svg>`],
 maand:()=>[t('Maand'),`${VAK}<rect x="3.5" y="5" width="17" height="15.5" rx="2.4"/><path d="M3.5 9.6h17M8 3.2v3.4M16 3.2v3.4"/><path d="M8 13.2h.01M12 13.2h.01M16 13.2h.01M8 16.8h.01M12 16.8h.01M16 16.8h.01" stroke-width="2.2"/></svg>`],
 jaar:()=>[t('Jaar'),`${VAK}<path d="M4 4.5h4v4H4zM10 4.5h4v4h-4zM16 4.5h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 15.5h4v4H4zM10 15.5h4v4h-4zM16 15.5h4v4h-4z"/></svg>`],
};
const ICOON={training:HOME_ICONEN.workouts,voeding:HOME_ICONEN.voeding,beweging:WANDELAAR,dagboek:HOME_ICONEN.dagboek};
const NAAM={training:()=>t('Training'),voeding:()=>t('Voeding'),beweging:()=>t('Beweging')};

// ---- de gegevens -------------------------------------------------------------------------------------------------
// De voeding van 90 dagen staat al klaar; pas wie verder terug bladert, haalt ook de rest op.
const verderTerug=(maand,vandaag)=>`${maand}-01`<dagTerug(vandaag,89);
async function haalDagen(bron,wat,alles){
 const [trainingen,dagboek,voeding]=await Promise.all([bron.trainingen(),bron.heelDagboek(),alles?bron.heleVoeding():bron.voeding()]);
 wat.dagen=perDagVan({trainingen,dagboek,voeding},wat.vandaag);wat.alles=alles;wat.geladen=true;
}
// Weten we al wat er in deze maand gegeten is? Zolang dat niet zo is, zegt de kalender niet dat er niets gelogd werd.
const voedingBekend=wat=>wat.alles||!verderTerug(wat.staat.maand,wat.vandaag);

// ---- wat er staat ------------------------------------------------------------------------------------------------
// Waar de klant gebleven was op het hoofdscherm, zolang hij op Progressie is. Het aparte scherm heeft zijn eigen stand.
// `onderweg` is de dag die in het midden van de strook voorbijkomt zolang ze beweegt; `dag` is de dag waarop hij landde.
const hoofd={weergave:'week',dag:'',maand:'',onderweg:''};
function zetDag(staat,dag){staat.geraden=false;staat.onderweg='';staat.dag=dag;staat.maand=dag.slice(0,7);}

const wisselKnop=soort=>{const [naam,icoon]=KNOPPEN[soort]();return `<button type="button" class="kal-wissel" data-weergave="${soort}" aria-label="${e(naam)}">${icoon}</button>`;};
const dagNaam=(datum,dag,vandaag)=>[toonDag(datum,vandaag),...BOLLEN.filter(soort=>gelogdOp(dag)[soort]).map(soort=>NAAM[soort]())].join(', ');
const puntjes=dag=>{const gelogd=gelogdOp(dag);return `<span class="kal-punten">${BOLLEN.map(soort=>`<i class="${gelogd[soort]?'is-gelogd':''}">${ICOON[soort]}</i>`).join('')}</span>`;};
// Op het hoofdscherm brengt een dag je naar het aparte scherm; daar kiest hij enkel die dag. In de strook (met een `label` boven de
// dag) staat niet bij elke dag wat er gelogd is, en is één dag bereikbaar met Tab: naar de andere ga je met de pijltjes. Daar heeft
// elke dag zijn vaste plek van een dag breed, en draait hij op het wiel.
function dagVak(datum,{dagen,vandaag,scherm,staat,label=''}){
 const dag=dagUit(dagen,datum),gekozen=datum===staat.dag,nr=Number(datum.slice(8)),cijfers=label?`<small>${e(label)}</small><b><span>${nr}</span></b>`:`<b>${nr}</b>`,plek=dag=>label?`<span class="kal-plek">${dag}</span>`:dag;
 if(datum>vandaag)return plek(`<span class="kal-dag is-later" aria-hidden="true">${cijfers}</span>`);
 const binnen=`${cijfers}${label?'':puntjes(dag)}`,vast=`class="kal-dag${datum===vandaag?' is-vandaag':''}${gekozen?' is-gekozen':''}" data-dag="${datum}" aria-label="${e(dagNaam(datum,dag,vandaag))}"${gekozen?' aria-current="date"':''}${label?` tabindex="${gekozen?0:-1}" draggable="false"`:''}`;
 return plek(scherm?`<button type="button" ${vast}>${binnen}</button>`:`<a href="${e(adresVan({deel:'dag',dag:datum}))}" ${vast}>${binnen}</a>`);
}
const weekKop=(dag,vandaag)=>hoofdletter(toonDag(dag,vandaag));
// Een rij dagen tot en met vandaag. De dagen die nog komen, vullen ernaast de week aan; daar kan je niet landen.
function weekHtml(wat){
 const {staat,vandaag}=wat,vak=(datum,eerste=false)=>dagVak(datum,{...wat,label:eerste||datum.endsWith('-01')?kortDag(datum,vandaag):korteWeekdag(datum)});
 return `<div class="kal-kop">${wisselKnop('maand')}<h2>${e(weekKop(staat.dag,vandaag))}</h2></div><div class="kal-strook" data-schuif>${strookDagen(vandaag).map((datum,i)=>vak(datum,!i)).join('')}<span class="kal-straks" aria-hidden="true">${[1,2,3,4,5,6].map(n=>vak(dagTerug(vandaag,-n))).join('')}</span></div>`;
}
function maandHtml(wat){
 const {staat}=wat,rooster=maandRooster(staat.maand),week=maandRooster('2024-01').slice(0,7);
 return `<div class="kal-kop"><h2>${e(hoofdletter(maandTekst(staat.maand,wat.vandaag)))}</h2>${wisselKnop('week')}${wisselKnop('jaar')}</div><div class="kal-maand"><span class="kal-weekdagen" aria-hidden="true">${week.map(dag=>`<small>${e(korteWeekdag(dag))}</small>`).join('')}</span>${rooster.map(datum=>datum?dagVak(datum,wat):'<span></span>').join('')}</div>`;
}
function jaarHtml({dagen,vandaag,staat}){
 const jaar=Number(staat.maand.slice(0,4)),blader=(naar,naam,teken,kan)=>`<button type="button" class="kal-wissel" data-jaar="${naar}" aria-label="${e(naam)}"${kan?'':' disabled'}>${teken}</button>`;
 const pijl=pad=>`${VAK}<path d="${pad}"/></svg>`,heeft=new Set([...dagen.keys()].map(datum=>datum.slice(0,7)));
 return `<div class="kal-kop"><h2>${jaar}</h2>${blader(jaar-1,t('Vorig jaar'),pijl('m14.5 5-7 7 7 7'),jaar>eersteJaar(dagen,vandaag))}${blader(jaar+1,t('Volgend jaar'),pijl('m9.5 5 7 7-7 7'),jaar<Number(vandaag.slice(0,4)))}${wisselKnop('week')}${wisselKnop('maand')}</div><div class="kal-jaar">${maandenVan(jaar).map(maand=>{
  const naam=maandTekst(maand,`${jaar}-01-01`),kort=kortDag(`${maand}-01`,`${jaar}-01-01`).replace(/[\d\s]/g,'');
  return `<button type="button" class="kal-maandvak${heeft.has(maand)?' is-gelogd':''}" data-maand="${maand}" aria-label="${e(naam)}" aria-pressed="${maand===staat.maand}"${maand>vandaag.slice(0,7)?' disabled':''}>${e(kort)}</button>`;
 }).join('')}</div>`;
}
// Onder de kalender, naast elkaar: training, voeding en beweging van de gekozen dag, of gemiddeld in de gekozen maand. Wat niet
// gelogd is, is null.
function samenvatting({dagen,vandaag,staat}){
 if(staat.weergave==='jaar'){
  const g=maandGemiddelde(dagen,staat.maand,vandaag);
  return [t('Gemiddeld in {maand}',{maand:maandTekst(staat.maand,vandaag)}),{training:g.trainingen===null?null:t('{n} per week',{n:cijfer(g.trainingen)}),voeding:g.kcal===null?null:t('{n} kcal per dag',{n:cijfer(g.kcal,0)}),beweging:g.stappen===null?null:t('{n} stappen per dag',{n:cijfer(g.stappen,0)})}];
 }
 const dag=dagUit(dagen,staat.dag),aantal=dag.trainingen.length;
 return [staat.weergave==='maand'?toonDag(staat.dag,vandaag):'',{training:!aantal?null:aantal===1?trainingNaam(dag.trainingen[0])||t('1 training'):t('{n} trainingen',{n:aantal}),voeding:dag.kcal===null?null:`${cijfer(dag.kcal,0)} kcal`,beweging:dag.stappen===null?null:t('{n} stappen',{n:cijfer(dag.stappen,0)})}];
}
function somHtml(wat){
 const [kop,waarden]=samenvatting(wat);
 return `${kop?`<p class="kal-wanneer">${e(kop)}</p>`:''}<dl class="kal-som">${BOLLEN.map(soort=>{
  // Zolang we het niet weten, zegt de kalender niet dat er niets gelogd werd.
  const waarde=waarden[soort],er=waarde!==null,bekend=wat.geladen&&(soort!=='voeding'||voedingBekend(wat));
  return `<div><dt><i${er?' class="is-gelogd"':''}>${ICOON[soort]}</i>${e(NAAM[soort]())}</dt><dd${er?'':' class="is-leeg"'}>${e(er?waarde:bekend?t('niet gelogd'):'…')}</dd></div>`;
 }).join('')}</dl>`;
}
function binnenHtml(wat){
 const {staat}=wat,kalender=(staat.weergave==='week'?weekHtml:staat.weergave==='maand'?maandHtml:jaarHtml)(wat);
 return wat.scherm?kalender:`${kalender}<div class="kal-onder">${somHtml(wat)}</div><a class="knop kal-meer" href="${e(adresVan({deel:'dag',dag:staat.dag}))}">${t('Meer zien')}</a>`;
}

// ---- door de strook vegen ----------------------------------------------------------------------------------------
// Wie door het midden komt, groeit, en de datum erboven loopt mee. Pas als de strook op een dag blijft liggen en je
// vinger er af is, ben je geland. Dat is overal dezelfde regel (strookPlek), ook met de pijltjes en in een browser die het einde
// van het rollen niet meldt. Blijft ze na een onderbroken veeg tussen twee dagen liggen, dan gaat ze naar de dichtste.
const RUST=110,BLIJFT=400;// zo lang ligt ze dan stil, op een dag en ertussen, in milliseconden
function maakStrook(vak,{signal,staat,onderweg,geland}){
 let beeld=0,rust=0,vinger=false,bleef=-1,opHetWiel=[];
 function lees(){
  const strook=vak.querySelector('.kal-strook');if(!strook)return null;
  const alle=[...strook.querySelectorAll('.kal-dag')],dagen=alle.filter(el=>el.dataset.dag),breed=dagen[0].parentElement.getBoundingClientRect().width;
  return {strook,alle,dagen,breed,plek:strookPlek(strook.scrollLeft,breed,dagen.length)};
 }
 // Elke dag in beeld op zijn plaats op het wiel; progress.css tekent hem daar. Wie uit beeld is, wacht zoals de dagen aan de rand.
 function vorm({alle,plek}){
  const eerste=Math.max(0,plek.nr-6),nu=alle.slice(eerste,plek.nr+7);
  for(const el of opHetWiel)if(!nu.includes(el))el.removeAttribute('style');
  nu.forEach((el,i)=>{for(const [naam,waarde] of Object.entries(opWiel(eerste+i-plek.plaats)))el.style.setProperty(`--${naam}`,waarde.toFixed(4));});
  opHetWiel=nu;
 }
 function volg(){
  beeld=0;
  const nu=signal.aborted?null:lees();if(!nu)return;
  const dag=nu.dagen[nu.plek.nr].dataset.dag;vorm(nu);
  if(!nu.plek.geland||dag!==(staat.onderweg||staat.dag))onderweg(dag);
  wacht(nu);
 }
 function wacht(nu=lees()){clearTimeout(rust);if(nu&&!vinger&&staat.onderweg)rust=setTimeout(stil,nu.plek.geland?RUST:BLIJFT);}
 function stil(){
  const nu=signal.aborted||vinger?null:lees();if(!nu)return;
  const dag=nu.dagen[nu.plek.nr].dataset.dag,links=nu.strook.scrollLeft;
  if(nu.plek.geland||links===bleef){bleef=-1;geland(dag);}
  else{bleef=links;naar(dag);wacht();}
 }
 function naar(dag,vloeiend=true){
  const nu=lees(),nr=nu?nu.dagen.findIndex(el=>el.dataset.dag===dag):-1;if(nr<0)return;
  nu.strook.scrollTo({left:nr*nu.breed,behavior:vloeiend&&!matchMedia('(prefers-reduced-motion:reduce)').matches?'smooth':'instant'});
  if(!vloeiend)vorm(lees());
 }
 vak.addEventListener('scroll',()=>{if(!beeld)beeld=requestAnimationFrame(volg);},{capture:true,passive:true,signal});
 // Loslaten luistert op wat er aangeraakt werd: dat meldt zich ook nog als de kalender intussen opnieuw getekend is.
 const los=event=>{if(event.touches?.length)return;vinger=false;wacht();};
 vak.addEventListener('touchstart',event=>{vinger=true;clearTimeout(rust);for(const soort of ['touchend','touchcancel'])event.target.addEventListener(soort,los,{passive:true,signal});},{passive:true,signal});
 // Een andere breedte (een gedraaid scherm): de dag waarop je landde, blijft in het midden.
 addEventListener('resize',()=>{if(!staat.onderweg)naar(staat.dag,false);},{passive:true,signal});
 vak.addEventListener('keydown',event=>{
  const dag=event.target.closest?.('.kal-strook [data-dag]');if(!dag||event.metaKey||event.ctrlKey||event.altKey)return;
  const {dagen}=lees(),nr=dagen.indexOf(dag),doel=dagen[{ArrowLeft:Math.max(0,nr-1),ArrowRight:Math.min(dagen.length-1,nr+1),Home:0,End:dagen.length-1}[event.key]];if(!doel)return;
  event.preventDefault();doel.focus({preventScroll:true});naar(doel.dataset.dag);
 },{signal});
 return {naar,stop(){clearTimeout(rust);}};
}
// Laat de kalender werken in `vak`. `kies` krijgt de dag die op het aparte scherm gekozen is.
function koppel(vak,wat,{bron,signal,kies=null}){
 const {staat}=wat,zoekKnop=data=>Object.entries(data).filter(([naam])=>['weergave','jaar','maand','dag'].includes(naam)).map(([naam,waarde])=>vak.querySelector(`[data-${naam}="${waarde}"]`)).find(Boolean);
 const vulOnder=()=>{const onder=vak.querySelector('.kal-onder');if(onder)onder.innerHTML=somHtml(wat);};
 // Het bolletje springt op en wat er gelogd is, komt eronder tevoorschijn: van hoe het onderweg stond naar hoe het hoort.
 const spring=()=>{if(staat.onderweg)return;void vak.offsetWidth;vak.classList.remove('is-onderweg');};
 const strook=maakStrook(vak,{signal,staat,
  onderweg(dag){
   if(staat.onderweg===dag)return;
   staat.onderweg=dag;vak.classList.add('is-onderweg');
   vak.querySelector('.kal-kop h2').textContent=weekKop(dag,wat.vandaag);vak.querySelector('.kal-meer')?.setAttribute('href',adresVan({deel:'dag',dag}));
   for(const el of vak.querySelectorAll(`.kal-strook :is(.is-gekozen,[data-dag="${dag}"])`)){
    const nu=el.dataset.dag===dag;el.classList.toggle('is-gekozen',nu);el.tabIndex=nu?0:-1;
    if(nu)el.setAttribute('aria-current','date');else el.removeAttribute('aria-current');
   }
  },
  geland(dag){if(!staat.onderweg)return;zetDag(staat,dag);vulOnder();spring();kies?.(dag);},
 });
 function teken(beweeg=false){
  vak.classList.remove('is-onderweg');vak.innerHTML=binnenHtml(wat);strook.naar(staat.dag,false);
  if(beweeg){vak.classList.remove('kal-in');void vak.offsetWidth;vak.classList.add('kal-in');}
 }
 // De gegevens kwamen binnen: enkel wat er gelogd is, verandert. Waar de klant stond, blijft hij, en de strook ligt nog waar zijn
 // vinger haar heeft.
 function ververs(){
  if(staat.weergave==='week'){
   for(const el of vak.querySelectorAll('.kal-strook [data-dag]'))el.setAttribute('aria-label',dagNaam(el.dataset.dag,dagUit(wat.dagen,el.dataset.dag),wat.vandaag));
   vulOnder();return;
  }
  const focus=vak.contains(document.activeElement)?document.activeElement.dataset:null;
  teken();if(focus)zoekKnop(focus)?.focus({preventScroll:true});
 }
 async function laad(alles){
  try{await haalDagen(bron,wat,alles);}
  finally{
   if(!signal.aborted){
    // Een oude maand opent op de laatste dag waarop er iets gelogd is, en dat weten we nu pas.
    if(alles&&staat.geraden)staat.dag=dagInMaand(wat.dagen,staat.maand,wat.vandaag);
    ververs();spring();if(alles)kies?.(staat.dag);
   }
  }
 }
 vak.addEventListener('click',event=>{
  // Wie terugkomt van het aparte scherm, vindt hier de dag waarop hij tikte.
  const link=event.target.closest('a[data-dag]');if(link)zetDag(staat,link.dataset.dag);
  const knop=event.target.closest('button');
  if(!knop||!vak.contains(knop))return;
  const {weergave,jaar,maand,dag}=knop.dataset,vandaag=wat.vandaag;
  // In de strook schuift een tik naar die dag; daar landt hij zoals na een veeg.
  if(dag&&staat.weergave==='week'){strook.naar(dag);return;}
  // Wie nog onderweg was, gaat verder met de dag in het midden.
  strook.stop();if(staat.onderweg)zetDag(staat,staat.onderweg);
  if(dag)zetDag(staat,dag);
  else if(weergave){
   staat.weergave=weergave;
   // De strook loopt maar tot 90 dagen terug: een oudere dag maakt daar plaats voor vandaag.
   if(weergave==='week'&&staat.dag<strookDagen(vandaag)[0])zetDag(staat,vandaag);
  }else if(jaar||maand){
   const nieuw=maand||`${jaar}-${staat.maand.slice(5)}`,nu=vandaag.slice(0,7);
   staat.maand=nieuw>nu?nu:nieuw;staat.dag=dagInMaand(wat.dagen,staat.maand,vandaag);staat.geraden=true;
   // Op het aparte scherm kies je na een maand een dag.
   if(maand&&kies)staat.weergave='maand';
  }else return;
  teken(Boolean(weergave||jaar||(maand&&kies)));
  (zoekKnop(knop.dataset)||vak.querySelector('.kal-wissel:enabled'))?.focus({preventScroll:true});
  kies?.(staat.dag);
  if(!voedingBekend(wat))laad(true).catch(error=>toast(error.message,{error:true}));
 },{signal});
 strook.naar(staat.dag,false);
 return laad;
}

// ---- op het hoofdscherm ------------------------------------------------------------------------------------------
// De kalender staat er meteen; zodra bekend is wat er gelogd is, springt de gekozen dag op.
export function kalenderBlok({bron,vandaag}){
 if(!hoofd.dag||hoofd.dag>vandaag)zetDag(hoofd,vandaag);
 hoofd.onderweg='';
 const wat={dagen:new Map(),alles:false,geladen:false,vandaag,scherm:false,staat:hoofd};
 return {
  html:`<section class="prog-vak kal is-onderweg" id="kalender" aria-label="${t('Kalender')}" aria-busy="true">${binnenHtml(wat)}</section>`,
  klaar(root,signal){
   const vak=root.querySelector('#kalender');
   // Lukt het niet, dan staan er puntjes: de kalender is een extra, en een tik op een dag zegt wat er scheelt.
   koppel(vak,wat,{bron,signal})(!voedingBekend(wat)).catch(()=>{}).finally(()=>vak.removeAttribute('aria-busy'));
  },
 };
}

// ---- het aparte scherm -------------------------------------------------------------------------------------------
const uitklap=(titel,onder,rijen)=>`<details class="kal-uitklap"><summary><span class="prog-rij-tekst"><b>${e(titel)}</b>${onder?`<span>${e(onder)}</span>`:''}</span><svg class="kal-pijl" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><ul>${rijen.map(([naam,waarde,bij=''])=>`<li><span><b>${e(naam)}</b>${bij?`<small>${e(bij)}</small>`:''}</span>${waarde?`<span>${e(waarde)}</span>`:''}</li>`).join('')}</ul></details>`;
const deel=(soort,kop,binnen='',leeg=!binnen)=>`<section class="prog-vak kal-deel${leeg?' kal-deel--leeg':''}" data-deel="${soort}"><h3><i>${ICOON[soort]}</i>${e(kop)}</h3>${binnen}</section>`;

function trainingDeel(rijen,namen){
 if(!rijen.length)return deel('training',t('Geen training gelogd'));
 return deel('training',rijen.length===1?t('1 training gelogd'):t('{n} trainingen gelogd',{n:rijen.length}),rijen.map(rij=>{
  const oefeningen=trainingInhoud(rij),programma=namen.get(String(rij.data?.program_id??''))||'',naam=trainingNaam(rij)||t('Training'),aantal=oefeningen.reduce((som,o)=>som+o.sets.length,0);
  return uitklap(programma||naam,[programma?naam:'',setsTekst(aantal)].filter(Boolean).join(', '),oefeningen.map(o=>[o.naam||t('Oefening'),'',o.sets.map(s=>o.cardio?cardioTekst({duration_min:s.minuten,distance_km:s.km}):s.reps===null?'':setTekst({kg:s.kg??0,reps:s.reps})).filter(Boolean).join(', ')]));
 }).join(''));
}
const MAALTIJD={ontbijt:()=>t('Ontbijt'),lunch:()=>t('Lunch'),diner:()=>t('Diner'),snack:()=>t('Snack')};
function voedingDeel(rijen){
 if(!rijen.length)return deel('voeding',t('Geen voeding gelogd'));
 const som=afgerond(somVanRijen(rijen));
 return deel('voeding',t('Voeding gelogd'),uitklap(`${cijfer(som.kcal,0)} kcal`,t('{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet',{eiwit:cijfer(som.eiwit,0),kh:cijfer(som.kh,0),vet:cijfer(som.vet,0)}),MAALTIJDEN.flatMap(maaltijd=>{
  const eigen=rijen.filter(rij=>maaltijdVan(rij)===maaltijd);
  return eigen.length?[[MAALTIJD[maaltijd](),`${cijfer(afgerond(somVanRijen(eigen)).kcal,0)} kcal`,eigen.flatMap(itemsVan).map(item=>String(item?.name||'').trim()).filter(Boolean).join(', ')]]:[];
 })));
}
function dagboekDeel({dagboek:data,ingevuld},gewichtVerborgen){
 // Enkel cijfers van een toestel zijn geen ingevuld dagboek.
 if(!ingevuld)return deel('dagboek',t('Geen dagboek gelogd'));
 const vragen=[...VASTE_VRAGEN,...EXTRA_VRAGEN,COACH_VRAAG].filter(vraag=>vraag.id!=='stappen'&&!(gewichtVerborgen&&vraag.id==='gewicht')&&isBeantwoord(vraag,data));
 const gevoel=standVan(data?.energie),rijen=[...(gevoel?[[t('Gevoel'),t(gevoel.naam)]]:[]),...vragen.map(vraag=>{const rij=rijVan(vraag,{dag:data});return [rij.naam,rij.waarde,rij.eigenTekst?rij.onder:''];})];
 return rijen.length?deel('dagboek',t('Dagboek gelogd'),uitklap(rijen.slice(0,2).map(([naam,waarde])=>waarde?`${naam}: ${waarde}`:naam).join(', '),'',rijen)):deel('dagboek',t('Geen dagboek gelogd'));
}
// Hier valt niets uit te klappen, maar met stappen is het niet leeg.
const bewegingDeel=stappen=>deel('beweging',stappen===null?t('Geen beweging gelogd'):t('{n} stappen',{n:cijfer(stappen,0)}),'',stappen===null);

export async function dagScherm({plaats,bron,vandaag,acties}){
 // Het eindpunt is een maand met daaronder de dag; week en jaar blijven één tik ver.
 const staat={weergave:'maand',dag:'',maand:'',onderweg:''},wat={dagen:new Map(),alles:false,geladen:false,vandaag,scherm:true,staat};
 zetDag(staat,plaats.dag&&plaats.dag<=vandaag?plaats.dag:vandaag);
 const [,programmas,stand]=await Promise.all([haalDagen(bron,wat,verderTerug(staat.maand,vandaag)),bron.programmas().catch(()=>[]),bron.overzicht().catch(()=>null)]);
 const namen=new Map(programmas.map(rij=>[String(rij.data?.program_id??''),String(rij.data?.program_name??'').trim()]));
 const inhoud=()=>{const dag=dagUit(wat.dagen,staat.dag);return `<h2 class="prog-kopje">${e(toonDag(staat.dag,vandaag))}</h2>${trainingDeel(dag.trainingen,namen)}${voedingBekend(wat)||dag.voeding.length?voedingDeel(dag.voeding):deel('voeding',t('Voeding laden…'))}${bewegingDeel(dag.stappen)}${dagboekDeel(dag,stand?.gewicht_verborgen===true)}`;};
 return {
  html:`<section class="prog-vak kal" id="kalender" aria-label="${t('Kalender')}">${binnenHtml(wat)}</section><div id="dag-inhoud" aria-live="polite">${inhoud()}</div>`,
  klaar(root,signal){
   const onder=root.querySelector('#dag-inhoud');
   koppel(root.querySelector('#kalender'),wat,{bron,signal,kies(dag){
    acties.verplaats({...plaats,dag});
    onder.innerHTML=inhoud();onder.classList.remove('kal-in');void onder.offsetWidth;onder.classList.add('kal-in');
   }});
  },
 };
}
