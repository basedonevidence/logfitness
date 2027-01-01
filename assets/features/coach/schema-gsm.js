// De schemabouwer op gsm (nr. 33, 22/12/2026), tot 820 px breed. Eén ding per scherm:
//   het schema     een korte rij per training;
//   een training   een korte rij per oefening: beeldje, naam, "3 sets van 6 tot 8, 85 kg";
//   een oefening   een blad van onder met sets, herhalingen, kg, hoe zwaar en een notitie.
// Gedeeld door de coach (programs.js) en Kompas (../client/kompas.js). Die pagina's houden het schema zelf bij (de klad),
// bewaren het en openen de oefenbibliotheek; hier staat wat je ziet en aantikt. De woorden komen mee (taal), want de
// coachkant is altijd Nederlands. Op een computer blijft de gewone bouwer staan.
import {escapeHtml as e} from '../../ui/shell.js';
import {videoNaam} from '../oefening-met-video.js';
import {moveItem} from './program-domain.js';
import {NEDERLANDS,voorschrift,oefeningFout,schemaFoutPlaats,vakFout,leesVak,toonVak} from './schema-model.js';

export const GSM='(max-width:820px)';

// --- Het beeldje van een oefening (contract C7): een neutrale halter als er geen is ---------------------------------
const HALTER='<svg viewBox="0 0 64 64" focusable="false" aria-hidden="true"><g transform="rotate(-45 32 32)"><path d="M19 32H45"/><rect x="11" y="17" width="8" height="30" rx="4"/><rect x="45" y="17" width="8" height="30" rx="4"/><rect x="4" y="23" width="7" height="18" rx="3.5"/><rect x="53" y="23" width="7" height="18" rx="3.5"/></g></svg>';
const GEEN_BEELD=`<span class="bouw-beeld bouw-beeld--leeg" aria-hidden="true">${HALTER}</span>`;
export function oefeningBeeld(index,oefeningId){
 const naam=videoNaam(index,oefeningId);
 return naam?`<img class="bouw-beeld" src="/data/oefening-beeld/${naam}.jpg" alt="" width="160" height="160" loading="lazy" decoding="async">`:GEEN_BEELD;
}
if(typeof document!=='undefined')document.addEventListener('error',gebeurtenis=>{const beeld=gebeurtenis.target;if(beeld?.matches?.('img.bouw-beeld'))beeld.outerHTML=GEEN_BEELD;},true);

const PIJL_OP='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const PIJL_AF='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
const PIJL='<span class="bouw-pijl" aria-hidden="true">›</span>';
const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);

// Wat de pagina meegeeft:
//  root, taal {t,meervoud,komma}   waar het scherm komt, en in welke woorden
//  klad()                          het schema in bewerking
//  staat()                         {vuil} iets gewijzigd, {nieuw} nog nooit bewaard, {oud} de naam van een oudere versie die
//                                  openstaat, {knop} een ander woord op de bewaarknop
//  gewijzigd()                     er is iets gewijzigd
//  bewaar()                        bewaart de klad; gooit een fout als dat niet lukt
//  terug()                         terug naar de lijst, of niet als je toch blijft; terugNaam() staat op de knop
//  laatLos()                       de wijzigingen mogen weg (je koos om weg te gaan)
//  naamloos(), onder()             de titel zolang er geen naam is, en de regel onder de titel
//  bibliotheek(wi,xi)              een oefening kiezen; daarna roept de pagina gekozen(wi,xi) aan
//  index()                         de lijst met video's, voor de beeldjes
//  schemaBlad, trainingBlad        {naam, velden} van de twee kleine bladen
//  nieuweTraining(n)               een nieuwe training; trainingBlad.meteen opent dan meteen haar blad
//  rijen(), trainingRijen(wi)      extra rijen onder de lijst: [{naam, doe}]
//  meld                            de vertaler van een fout bij het bewaren
//  wisselNaam                      hoe een andere oefening kiezen heet (bij de klant "Wissel oefening", zoals op het oefenblad)
//  wissel(richting)                de beweging naar een ander scherm (1 dieper, -1 terug)
//  vraagStoppen()                  de vraag of je wil stoppen zonder te bewaren (een belofte: true is stoppen), voor wie de
//                                  pagina verlaat met een open wijziging; zonder is het het gewone venster van de browser
//  sluitNaam                       geeft het blad van onder een knop "Sluiten" die niet in beeld staat: voor een schermlezer, en
//                                  bij de klant voor een veeg naar rechts. Ze sluit altijd, ook als er nog een vakje leeg is
//  tikNaast(blad,sluit)            wanneer een tik naast dat blad het sluit; zonder sluit elke klik erboven
export function schemaGsm({root,taal=NEDERLANDS,klad,staat,gewijzigd,bewaar,terug,terugNaam,laatLos,naamloos,onder=()=>'',bibliotheek,index,schemaBlad,trainingBlad,nieuweTraining,rijen=()=>[],trainingRijen=()=>[],meld=tekst=>tekst,wisselNaam='Andere oefening',wissel=()=>{},vraagStoppen=null,sluitNaam='',tikNaast}){
 const {t,meervoud}=taal;
 // plek: null is het schema, een getal is die training. weg: wat je net verwijderde, tot de tijd om is.
 let aan=false,plek=null,volgorde=false,melding='',bezig=false,weg=null,scrollSchema=0,extra=[];
 const naamVan=item=>item.exercise_name||item.workout_name||item.exercise_id||t('Zonder naam');

 // --- De balk onderaan: altijd in beeld, met wat er niet bewaard is ------------------------------------------------
 const balk=document.createElement('div');balk.className='bouw-balk';balk.hidden=true;
 balk.innerHTML=`<div class="bouw-weg" hidden><span></span><button type="button" data-balk="terugzetten">${e(t('Zet terug'))}</button></div><div class="bouw-balkrij"><p class="bouw-staat" role="status"></p><button type="button" class="knop bouw-hoofd" data-balk="bewaar"></button></div>`;
 document.body.append(balk);
 const zetTekst=(el,tekst)=>{if(el.textContent!==tekst)el.textContent=tekst;};
 function tekenBalk(){
  balk.hidden=!aan;document.body.classList.toggle('schema-open',aan);if(!aan)return;
  document.body.style.setProperty('--bouw-menu',`${document.querySelector('.mdk-navigation')?.offsetHeight||68}px`);
  const {vuil,nieuw,oud,knop:woord}=staat(),open=Boolean(vuil||nieuw||oud),regel=balk.querySelector('.bouw-staat'),knop=balk.querySelector('[data-balk="bewaar"]');
  zetTekst(regel,melding||(bezig?t('Bewaren…'):vuil||nieuw?t('Nog niet bewaard'):oud||t('Alles is bewaard')));
  regel.toggleAttribute('data-error',Boolean(melding));balk.toggleAttribute('data-open',open);
  zetTekst(knop,woord||t('Bewaren'));knop.disabled=bezig||!open;
  const strook=balk.querySelector('.bouw-weg');strook.hidden=!weg;
  if(weg)zetTekst(strook.querySelector('span'),t('{naam} verwijderd',{naam:weg.naam}));
 }
 function wijzig(){melding='';gewijzigd();tekenBalk();}
 // Verwijderen gaat meteen, met zes seconden "Zet terug". Er staat er hoogstens één.
 function verwijderd(naam,zetTerug){clearTimeout(weg?.klok);weg={naam,zetTerug,klok:setTimeout(()=>{weg=null;tekenBalk();},6000)};wijzig();}
 function vergeetWeg(){clearTimeout(weg?.klok);weg=null;}
 balk.addEventListener('click',gebeurtenis=>{
  const soort=gebeurtenis.target.closest('[data-balk]')?.dataset.balk;
  if(soort==='bewaar')bewaarNu();
  if(soort==='terugzetten'&&weg){const {zetTerug}=weg;vergeetWeg();zetTerug();wijzig();}
 });
 async function bewaarNu(){
  if(bezig||!aan)return;
  const fout=schemaFoutPlaats(klad(),taal);
  if(fout){wijsAan(fout);return;}
  // Terwijl er bewaard wordt, valt er niets te wijzigen en kan je niet terug.
  const vast=aan=>{root.inert=aan;const knop=root.querySelector('[data-doe="terug"]');if(knop)knop.disabled=aan;};
  bezig=true;melding='';vast(true);vergeetWeg();tekenBalk();
  try{await bewaar();}catch(error){melding=meld(error.message);}
  finally{bezig=false;vast(false);tekenBalk();}
 }
 // Brengt je naar wat er nog ontbreekt, met de melding erbij.
 function wijsAan({veld,melding:zin,wi=null,xi}){
  naar(wi);melding=zin;tekenBalk();
  if(xi!==undefined)openOefening(xi,{veld,fout:true});
  else if(wi!==null&&veld!=='exercises')openTrainingBlad({veld,fout:true});
  else if(wi===null&&veld!=='workouts')openSchemaBlad({veld,fout:true});
 }

 // --- De schermen ---------------------------------------------------------------------------------------------------
 const kop=(terugTekst,titel,regel)=>`<button type="button" class="bouw-terug" data-doe="terug" data-veeg aria-label="${e(t('Terug naar {naam}',{naam:terugTekst}))}"><span aria-hidden="true">‹</span><span>${e(terugTekst)}</span></button><h1 class="bouw-titel" tabindex="-1">${e(titel)}</h1>${regel?`<p class="bouw-onder">${e(regel)}</p>`:''}`;
 const tekst=(naam,regel,mist)=>`<span class="bouw-tekst"><strong>${e(naam)}</strong>${regel?`<small${mist?' data-mist':''}>${e(regel)}</small>`:''}</span>`;
 function lijst(items,rij){
  return items.length?`<ul class="bouw-lijst">${items.map((item,i)=>{
   const {naam,regel,mist,beeld='',attr}=rij(item,i);
   return `<li class="bouw-rij" data-plaats="${i}">${volgorde
    ?`<div class="bouw-rijknop">${beeld}${tekst(naam,regel,mist)}<span class="bouw-schuif"><button type="button" data-schuif="${i}:-1" aria-label="${e(t('{naam} omhoog',{naam}))}" ${i===0?'disabled':''}>${PIJL_OP}</button><button type="button" data-schuif="${i}:1" aria-label="${e(t('{naam} omlaag',{naam}))}" ${i===items.length-1?'disabled':''}>${PIJL_AF}</button></span></div>`
    :`<button type="button" class="bouw-rijknop" ${attr}="${i}">${beeld}${tekst(naam,regel,mist)}${PIJL}</button>`}</li>`;}).join('')}</ul>`:'';
 }
 const knoppen=(erbij,aantal)=>`<div class="bouw-knoppen">${volgorde?'':`<button type="button" class="bouw-knop" data-doe="erbij"><span aria-hidden="true">+</span>${e(erbij)}</button>`}${aantal>1?`<button type="button" class="bouw-knop" data-doe="volgorde">${e(volgorde?t('Klaar'):t('Volgorde'))}</button>`:''}</div>`;
 // De kleine rijen onder de lijst. Tijdens het verschuiven staan ze even niet in beeld.
 function meer(lijstje){extra=lijstje;return volgorde||!lijstje.length?'':`<ul class="bouw-lijst bouw-meer">${lijstje.map(({naam,gevaar},i)=>`<li class="bouw-rij"><button type="button" class="bouw-rijknop" data-extra="${i}"${gevaar?' data-gevaar':''}>${tekst(naam)}${gevaar?'':PIJL}</button></li>`).join('')}</ul>`;}
 function schemaScherm(schema){
  const trainingen=schema.workouts||[];
  return `${kop(terugNaam(),schema.program_name||naamloos(),onder())}${lijst(trainingen,training=>{
   const oefeningen=training.exercises||[],mist=!oefeningen.length||oefeningen.some(oefening=>oefeningFout(oefening,taal));
   const regel=!oefeningen.length?t('Nog geen oefeningen'):mist?t('Nog iets in te vullen'):[training.workout_focus,meervoud(oefeningen.length,'{n} oefening','{n} oefeningen')].filter(Boolean).join(', ');
   return {naam:training.workout_name||t('Zonder naam'),regel:hoofdletter(regel),mist,attr:'data-training'};
  })||`<p class="bouw-leeg">${e(t('Nog geen trainingen in dit schema.'))}</p>`}${knoppen(t('Training toevoegen'),trainingen.length)}${meer([{naam:schemaBlad.naam,doe:()=>openSchemaBlad()},...rijen()])}`;
 }
 function trainingScherm(schema,training,wi){
  const oefeningen=training.exercises||[];
  const regel=[training.workout_focus,training.duration_min?t('ongeveer {n} minuten',{n:training.duration_min}):''].filter(Boolean).join(', ');
  return `${kop(schema.program_name||naamloos(),training.workout_name||t('Zonder naam'),hoofdletter(regel))}${lijst(oefeningen,oefening=>{
   const fout=oefeningFout(oefening,taal);
   return {naam:naamVan(oefening),regel:fout?.melding||voorschrift(oefening,taal),mist:Boolean(fout),beeld:oefeningBeeld(index(),oefening.exercise_id),attr:'data-oefening'};
  })||`<p class="bouw-leeg">${e(t('Nog geen oefeningen in deze training.'))}</p>`}${knoppen(t('Oefening toevoegen'),oefeningen.length)}${meer([{naam:trainingBlad.naam,doe:()=>openTrainingBlad()},...trainingRijen(wi),...(schema.workouts.length>1?[{naam:t('Training verwijderen'),gevaar:true,doe:()=>wisTraining(wi)}]:[])])}`;
 }
 function teken(){
  const schema=klad();aan=true;
  if(plek!==null&&!schema.workouts?.[plek])plek=null;
  const scherm=document.createElement('section');scherm.className='bouw';scherm.dataset.scherm=plek===null?'schema':'training';
  scherm.innerHTML=plek===null?schemaScherm(schema):trainingScherm(schema,schema.workouts[plek],plek);
  scherm.addEventListener('click',tik);root.replaceChildren(scherm);tekenBalk();
 }
 // Naar een ander scherm: bovenaan beginnen, en terug op de plaats (en de rij) waar je was.
 function naar(nieuw,{teruggekomen=false}={}){
  if(aan&&nieuw===plek){volgorde=false;teken();return;}
  const vorige=plek,was=aan;
  if(was&&vorige===null&&nieuw!==null)scrollSchema=scrollY;
  plek=nieuw;volgorde=false;melding='';teken();bewaak();
  if(was)wissel(nieuw===null?-1:1);
  scrollTo({top:teruggekomen?scrollSchema:0,behavior:'instant'});
  const doel=teruggekomen&&vorige!==null?root.querySelector(`[data-training="${vorige}"]`):null;
  (doel||root.querySelector('.bouw-titel'))?.focus({preventScroll:true});
 }
 // Eén scherm omhoog: van een training naar het schema, van het schema naar de lijst.
 function omhoog(){if(plek!==null)naar(null,{teruggekomen:true});else terug();}
 function sluit(){if(!aan)return;aan=false;plek=null;volgorde=false;melding='';vergeetWeg();if(blad.open)blad.close();tekenBalk();laatVrij();}

 function tik(gebeurtenis){
  const knop=gebeurtenis.target.closest('button');if(!knop||bezig)return;
  const {doe,training,oefening,schuif,extra:rij}=knop.dataset;
  if(training!==undefined)naar(Number(training));
  else if(oefening!==undefined)openOefening(Number(oefening));
  else if(rij!==undefined)extra[Number(rij)].doe();
  else if(schuif)verschuif(...schuif.split(':').map(Number));
  else if(doe==='terug')omhoog();
  else if(doe==='volgorde'){volgorde=!volgorde;teken();root.querySelector('[data-doe="volgorde"]')?.focus({preventScroll:true});}
  else if(doe==='erbij'){if(plek===null)trainingErbij();else bibliotheek(plek,null);}
 }
 // De verschoven rij blijft onder je vinger: nog eens tikken schuift dezelfde rij verder.
 function verschuif(van,stap){
  const schema=klad(),items=plek===null?schema.workouts:schema.workouts[plek].exercises,nieuw=van+stap;if(nieuw<0||nieuw>=items.length)return;
  const rij=i=>root.querySelector(`[data-plaats="${i}"]`),was=rij(van).getBoundingClientRect().top;
  if(plek===null)schema.workouts=moveItem(items,van,nieuw);else schema.workouts[plek].exercises=moveItem(items,van,nieuw);
  teken();wijzig();
  scrollBy({top:rij(nieuw).getBoundingClientRect().top-was,behavior:'instant'});
  rij(nieuw).dataset.verschoven='';
  const knop=rij(nieuw).querySelector(`[data-schuif="${nieuw}:${stap}"]`);(knop.disabled?rij(nieuw).querySelector('[data-schuif]:not(:disabled)'):knop).focus({preventScroll:true});
  stem.textContent=t('{naam} staat nu op plaats {n} van {totaal}.',{naam:naamVan(items[van]),n:nieuw+1,totaal:items.length});
 }
 const stem=document.createElement('p');stem.className='bouw-stem';stem.setAttribute('aria-live','polite');document.body.append(stem);
 function trainingErbij(){
  const schema=klad();schema.workouts=[...(schema.workouts||[]),nieuweTraining((schema.workouts||[]).length+1)];
  wijzig();naar(schema.workouts.length-1);if(trainingBlad.meteen)openTrainingBlad({veld:'workout_name'});
 }
 function wisTraining(wi){
  const schema=klad(),[training]=schema.workouts.splice(wi,1);
  naar(null);verwijderd(naamVan(training),()=>{const plaats=Math.min(wi,schema.workouts.length);schema.workouts.splice(plaats,0,training);if(plek!==null&&plek>=plaats)plek++;teken();root.querySelector(`[data-training="${plaats}"]`)?.focus({preventScroll:true});});
 }
 function wisOefening(training,xi){
  const [oefening]=training.exercises.splice(xi,1);
  teken();verwijderd(naamVan(oefening),()=>{const plaats=Math.min(xi,training.exercises.length);training.exercises.splice(plaats,0,oefening);naar(klad().workouts.indexOf(training));root.querySelector(`[data-oefening="${plaats}"]`)?.focus({preventScroll:true});});
 }

 // --- Het blad van onder ----------------------------------------------------------------------------------------------
 const blad=document.createElement('dialog');blad.className='bouw-blad';document.body.append(blad);
 let bijSluiten=null;
 if(tikNaast)tikNaast(blad,()=>blad.close());
 else blad.addEventListener('click',gebeurtenis=>{if(gebeurtenis.target===blad&&gebeurtenis.clientY<blad.getBoundingClientRect().top)blad.close();});
 blad.addEventListener('close',()=>{if(blad.open)return;const doe=bijSluiten;bijSluiten=null;blad.replaceChildren();doe?.();});
 const focusRij=kiezer=>root.querySelector(kiezer)?.focus({preventScroll:true});
 const vakje=({veld,label,soort='tekst',voorbeeld='',max=120,keuzes},object)=>{
  const id=`bouw-${veld}`,waarde=toonVak(veld,object[veld],taal),vast=`id="${id}" data-veld="${veld}" aria-describedby="${id}-fout"`;
  const invoer=soort==='lang'?`<textarea ${vast} maxlength="${max}">${e(waarde)}</textarea>`
   :soort==='keuze'?`<select ${vast}>${keuzes(object[veld]).map(([sleutel,naam])=>`<option value="${e(sleutel)}" ${sleutel===object[veld]?'selected':''}>${e(naam)}</option>`).join('')}</select>`
   :`<input ${vast} type="text" ${soort==='tekst'?'':`inputmode="${soort==='heel'?'numeric':soort==='getal'?'decimal':'text'}"`} maxlength="${soort==='tekst'?max:soort==='reeks'?40:12}" autocomplete="off" enterkeyhint="done" value="${e(waarde)}" ${voorbeeld?`placeholder="${e(voorbeeld)}"`:''}>`;
  return `<div class="bouw-vak" data-soort="${soort}"><label for="${id}">${e(label)}</label>${invoer}<p class="bouw-fout" id="${id}-fout" role="alert"></p></div>`;
 };
 function toonFout(invoer,fout){zetTekst(blad.querySelector(`#${invoer.id}-fout`),fout);if(fout)invoer.setAttribute('aria-invalid','true');else invoer.removeAttribute('aria-invalid');return Boolean(fout);}
 // Een blad met vakjes die meteen in de klad schrijven. "Klaar" sluit pas als alles klopt; naast het blad tikken mag altijd.
 function openBlad({titel,beeld='',velden,object,knoppen=[],na},{veld,fout=false}={}){
  blad.setAttribute('aria-label',titel);
  blad.innerHTML=`<form class="bouw-form" novalidate>${sluitNaam?`<button type="button" class="bouw-sluit" data-sluit>${e(sluitNaam)}</button>`:''}<header class="bouw-bladkop">${beeld}<h2 tabindex="-1" ${veld?'':'autofocus'}>${e(titel)}</h2></header><div class="bouw-vakken">${velden.map(vak=>vakje(vak,object)).join('')}</div><button type="submit" class="knop bouw-hoofd">${e(t('Klaar'))}</button>${knoppen.length?`<div class="bouw-bladknoppen">${knoppen.map(({naam,gevaar},i)=>`<button type="button" class="bouw-knop" data-knop="${i}"${gevaar?' data-gevaar':''}>${e(naam)}</button>`).join('')}</div>`:''}</form>`;
  const invoeren=[...blad.querySelectorAll('[data-veld]')];
  const controleer=invoer=>toonFout(invoer,vakFout(invoer.dataset.veld,object[invoer.dataset.veld],taal));
  for(const invoer of invoeren){
   invoer.addEventListener('input',()=>{object[invoer.dataset.veld]=leesVak(invoer.dataset.veld,invoer.value);wijzig();if(invoer.hasAttribute('aria-invalid'))controleer(invoer);});
   invoer.addEventListener('change',()=>controleer(invoer));
  }
  blad.querySelector('form').addEventListener('submit',gebeurtenis=>{gebeurtenis.preventDefault();const [eerste]=invoeren.filter(controleer);if(eerste)eerste.focus();else blad.close();});
  blad.querySelector('[data-sluit]')?.addEventListener('click',()=>blad.close());
  blad.querySelectorAll('[data-knop]').forEach(knop=>knop.addEventListener('click',()=>{const {doe}=knoppen[Number(knop.dataset.knop)];bijSluiten=null;blad.close();doe();}));
  toonBlad(()=>{teken();na?.();});
  const invoer=veld&&blad.querySelector(`#bouw-${veld}`);
  if(invoer){invoer.focus();if(fout)controleer(invoer);else invoer.select?.();}
 }
 function toonBlad(na){bijSluiten=()=>{if(aan)na?.();};bewaak();blad.showModal();blad.scrollTop=0;}
 // Een blad met rijen om uit te kiezen. De rijen mogen nog onderweg zijn (een belofte).
 async function kies({titel,rijen:belofte}){
  blad.setAttribute('aria-label',titel);
  blad.innerHTML=`<header class="bouw-bladkop"><h2 tabindex="-1" autofocus>${e(titel)}</h2></header><div class="bouw-keuzes" aria-live="polite"><p class="bouw-leeg">${e(t('Laden…'))}</p></div><button type="button" class="knop bouw-hoofd" data-sluit>${e(t('Klaar'))}</button>`;
  blad.querySelector('[data-sluit]').addEventListener('click',()=>blad.close());
  const plaats=blad.querySelector('.bouw-keuzes');toonBlad();
  try{
   const keuzes=await belofte;
   plaats.innerHTML=`<ul class="bouw-lijst">${keuzes.map(({naam,regel,nu},i)=>`<li class="bouw-rij"><button type="button" class="bouw-rijknop" data-keuze="${i}"${nu?' aria-current="true"':''}>${tekst(naam,regel)}${PIJL}</button></li>`).join('')}</ul>`;
   plaats.querySelectorAll('[data-keuze]').forEach(knop=>knop.addEventListener('click',()=>{bijSluiten=null;blad.close();keuzes[Number(knop.dataset.keuze)].doe();}));
  }catch(error){plaats.innerHTML=`<p class="bouw-fout" role="alert">${e(meld(error.message))}</p>`;}
 }
 function openSchemaBlad(waar){openBlad({titel:schemaBlad.naam,velden:schemaBlad.velden,object:klad(),na:()=>focusRij('[data-extra="0"]')},waar);}
 function openTrainingBlad(waar){openBlad({titel:trainingBlad.naam,velden:trainingBlad.velden,object:klad().workouts[plek],na:()=>focusRij('[data-extra="0"]')},waar);}
 function openOefening(xi,waar){
  const wi=plek,training=klad().workouts[wi],oefening=training.exercises[xi],eigen=String(oefening.exercise_id).startsWith('custom:')||!oefening.exercise_name;
  openBlad({
   titel:naamVan(oefening),beeld:oefeningBeeld(index(),oefening.exercise_id),object:oefening,
   velden:[...(eigen?[{veld:'exercise_name',label:t('Naam')}]:[]),{veld:'sets',label:t('Sets'),soort:'heel'},{veld:'reps_target',label:t('Herhalingen'),soort:'reeks'},{veld:'weight_target_kg',label:t('Kg'),soort:'getal'},{veld:'rpe_target',label:t('Hoe zwaar'),soort:'getal',voorbeeld:t('1 tot 10')},{veld:'notes',label:t('Notitie'),soort:'lang',max:2000}],
   knoppen:[{naam:wisselNaam,doe:()=>{teken();bibliotheek(wi,xi);}},{naam:t('Verwijderen'),gevaar:true,doe:()=>wisOefening(training,xi)}],
   na:()=>focusRij(`[data-oefening="${xi}"]`),
  },waar);
 }

 // --- Weggaan ---------------------------------------------------------------------------------------------------------
 // De terugveeg of terugknop van het toestel gaat één scherm omhoog (of sluit wat openstaat) in plaats van de pagina te
 // verlaten. Daarvoor staat er één extra stap in de geschiedenis zolang de bouwer open is.
 let bewaakt=false,stil=false;
 function bewaak(){if(aan&&!bewaakt){history.pushState({schema:true},'');bewaakt=true;}}
 function laatVrij(){if(bewaakt){bewaakt=false;stil=true;history.back();}}
 addEventListener('popstate',()=>{
  if(stil){stil=false;return;}
  if(!bewaakt)return;
  bewaakt=false;if(!aan)return;
  const venster=document.querySelector('dialog[open]');
  if(venster)venster.close();else if(!bezig)omhoog();
  bewaak();
 });
 // Herladen midden in de bouwer: de extra stap van daarnet gaat er eerst af.
 if(history.state?.schema){stil=true;history.back();}
 // Een iPhone vraagt niets als je een pagina verlaat (beforeunload bestaat er niet): de vraag komt hier, bij de tik.
 document.addEventListener('click',gebeurtenis=>{
  const uitgang=gebeurtenis.target.closest?.('a[href]:not([target="_blank"]):not([href^="#"]),.taalknop button[aria-pressed="false"]');
  if(!uitgang||!aan||!staat().vuil)return;
  if(!vraagStoppen&&confirm('Je wijzigingen zijn nog niet bewaard. Toch weggaan?')){laatLos();return;}
  gebeurtenis.preventDefault();gebeurtenis.stopImmediatePropagation();
  // Het eigen venster antwoordt later: pas als je stopt, gaat dezelfde tik alsnog door.
  vraagStoppen?.().then(stopt=>{if(stopt){laatLos();uitgang.click();}});
 },true);

 return {
  // Het schema tonen (de klad staat klaar). veld: open meteen dat vakje van het schemablad, zoals de naam van een nieuw schema.
  toon({veld}={}){naar(null);if(veld)openSchemaBlad({veld});},
  opnieuw:teken,
  naarTraining(wi,{veld}={}){naar(wi);if(veld)openTrainingBlad({veld});},
  // Een oefening gekozen: terug naar haar training, met haar blad open om sets, herhalingen en kg te zetten.
  gekozen(wi,xi){naar(wi);wijzig();openOefening(xi);},
  gewijzigd:wijzig,
  kies,
  sluit,
  isOpen:()=>aan,
  plaats:()=>plek,
 };
}
