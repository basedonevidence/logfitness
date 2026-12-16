// Mijn maaltijden op de voedingspagina: de klant kiest een maaltijd die hij eerder bewaarde, kiest het aantal
// porties en voegt ze toe aan de dag. De knop staat bij de andere manieren om toe te voegen (achter de plus van
// een maaltijd). De pagina levert haar eigen venster en opslag aan, zodat dit venster zich gedraagt zoals Zoeken.
// Beheren (delen, verwijderen, samenstellen) blijft op de pagina Mijn maaltijden.
import {listPersonalMeals} from '../../services/meals.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {PORTIES,leesMaaltijden,zoekMaaltijden,maaltijdTotalen,totalenRegel,maaltijdItems,geldigePorties,decimaal} from './mijn-maaltijden-model.js';
// Taalkeuze (fase 2): alle tekst van dit venster gaat door t(); in het Nederlands geeft die exact dezelfde tekst
// terug. De namen van de maaltijden en hun ingrediënten zijn van de klant en blijven wat ze zijn; de namen van de
// maaltijdmomenten (maaltijdLabels) geeft de pagina al in de gekozen taal mee.
import {t} from '../../ui/taal.js';
// Fase 4: een ingrediënt uit de voedingslijst (en een maaltijd die de app zelf naar zulke ingrediënten noemde) staat
// in het Engels met zijn Engelse naam op het scherm en is er ook op te zoeken. Bewaard wordt de Nederlandse naam.
import {laadEngelseLijst,lijstNaam,maaltijdNaam,engelseNamen} from './voedingslijst-taal.js';

// Pas vanaf zoveel maaltijden staat er een zoekveld: een korte lijst overzie je zo.
const ZOEK_VANAF=6;

export function createMijnMaaltijdenFlow({trigger,inhoud,maaltijden,maaltijdLabels,maaltijd=()=>null,open=()=>{},sluit=()=>{},voegToe,eigenMaaltijd=null,laad=listPersonalMeals}){
 let lijst=null,fout='',tekst='',gekozen=null,porties=1,moment=null,bezig=false,ronde=0;
 const $=id=>inhoud.querySelector(`#${id}`);
 const pil=(waarde,label,actief)=>`<button type="button" class="pill ${actief?'actief':''}" aria-pressed="${actief}" data-maaltijd="${e(waarde)}">${e(label)}</button>`;

 // Bij elke opening opnieuw gelezen: de klant kan net een maaltijd bewaard hebben. Wat er al stond blijft
 // intussen in beeld, en het venster tekent alleen opnieuw als de lijst echt veranderde.
 async function laadLijst(){
  const dit=++ronde,voor=JSON.stringify(lijst);
  try{const [rijen]=await Promise.all([laad(),laadEngelseLijst()]);if(dit!==ronde)return;lijst=leesMaaltijden(rijen,engelseNamen);fout='';}
  catch(err){if(dit!==ronde)return;if(lijst)return;fout=err?.message||t('Je maaltijden konden niet laden. Probeer opnieuw.');}
  if(gekozen||!$('maaltijden-resultaten'))return;
  if(JSON.stringify(lijst)!==voor){
   // Wie al aan het zoeken was, houdt het zoekveld.
   const zocht=document.activeElement?.id==='maaltijden-invoer';
   tekenLijst();
   if(zocht)$('maaltijden-invoer')?.focus();
  }else if(fout)tekenResultaten();
 }

 function resultaten(){
  if(!lijst)return fout?`<p class="zoek-leeg" role="alert">${e(fout)}</p><button type="button" class="knop-merk" id="maaltijden-opnieuw">${t('Opnieuw proberen')}</button>`:`<p class="zoek-leeg" role="status">${t('Je maaltijden laden…')}</p>`;
  if(!lijst.length)return `<p class="zoek-leeg">${t('Nog geen maaltijden bewaard.')}</p>`;
  const zichtbaar=zoekMaaltijden(lijst,tekst);
  if(!zichtbaar.length)return `<p class="zoek-leeg">${t('Geen maaltijd gevonden.')}</p>`;
  return zichtbaar.map(m=>{const totalen=maaltijdTotalen(m);return `<div class="zoek-rij" role="button" tabindex="0" data-maaltijd-id="${e(m.id)}" aria-label="${t('{naam}, {kcal} kcal, porties kiezen',{naam:e(maaltijdNaam(m.naam)),kcal:totalen.kcal})}"><div class="zoek-info"><div class="zoek-naam">${e(maaltijdNaam(m.naam))}</div><div class="zoek-meta">${t('{kcal} kcal · {eiwit}g E',{kcal:totalen.kcal,eiwit:e(decimaal(totalen.eiwit))})}</div></div></div>`;}).join('');
 }
 function tekenResultaten(){
  const vak=$('maaltijden-resultaten');if(!vak)return;
  vak.innerHTML=resultaten();
  $('maaltijden-opnieuw')?.addEventListener('click',()=>{fout='';tekenResultaten();laadLijst();});
  vak.querySelectorAll('[data-maaltijd-id]').forEach(rij=>{
   const kies=()=>{gekozen=lijst.find(m=>m.id===rij.dataset.maaltijdId)||null;if(!gekozen)return;porties=1;tekenPortie();};
   rij.addEventListener('click',kies);
   rij.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();kies();}});
  });
 }
 // Met een zoekveld is het venster een zoekvenster (.zoek-blad in stijl.css): het veld staat vast bovenaan en de
 // lijst scrolt eronder, ook boven het toetsenbord. Zonder zoekveld en bij het kiezen van de porties niet.
 function zoekVenster(aan){
  inhoud.classList.toggle('zoek-blad-kolom',aan);
  inhoud.closest('.modal')?.classList.toggle('zoek-blad',aan);
 }
 function tekenLijst(){
  gekozen=null;
  const metZoek=(lijst?.length||0)>=ZOEK_VANAF;
  if(!metZoek)tekst='';
  zoekVenster(metZoek);
  inhoud.innerHTML=`${metZoek?`<label for="maaltijden-invoer" class="zoek-blad-kop">${t('Zoek in je maaltijden')}</label>
   <input type="text" id="maaltijden-invoer" placeholder="${t('Bv. havermout')}" autocomplete="off" value="${e(tekst)}">`:''}
   <div class="zoek-blad-lijst"><div id="maaltijden-resultaten"></div>
   ${eigenMaaltijd?`<button type="button" class="knop-eigen" id="maaltijden-eigen">${t('+ Eigen maaltijd toevoegen')}</button>`:''}</div>`;
  tekenResultaten();
  const invoer=$('maaltijden-invoer');
  // Een andere zoekterm geeft een andere lijst: die begint bovenaan.
  invoer?.addEventListener('input',()=>{tekst=invoer.value;tekenResultaten();inhoud.querySelector('.zoek-blad-lijst').scrollTop=0;});
  invoer?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('maaltijden-resultaten').querySelector('[data-maaltijd-id]')?.click();}});
  $('maaltijden-eigen')?.addEventListener('click',()=>eigenMaaltijd());
 }

 function tekenPortie(){
  zoekVenster(false);
  inhoud.innerHTML=`<div class="portie-kop"><h2>${e(maaltijdNaam(gekozen.naam))}</h2><span class="portie-kcal" id="maaltijden-kcal"></span></div>
   <p class="portie-meta" id="maaltijden-meta"></p>
   ${gekozen.items.length>1?`<p class="portie-meta" id="maaltijden-delen">${e(gekozen.items.map(item=>lijstNaam(item.name)).join(' · '))}</p>`:''}
   <p class="modal-label">${t('Aantal porties')}</p>
   <div class="portie-invoer">
    <input type="range" id="maaltijden-schuif" aria-label="${t('Aantal porties kiezen met de schuif')}" min="${PORTIES.min}" max="${PORTIES.max}" step="${PORTIES.stap}" value="${Math.min(PORTIES.max,Math.max(PORTIES.min,porties))}">
    <input type="number" id="maaltijden-porties" aria-label="${t('Aantal porties')}" min="0.1" max="${PORTIES.hoogste}" step="any" inputmode="decimal" value="${porties}">
   </div>
   <p class="modal-label">${t('Maaltijd')}</p>
   <div class="pills" id="maaltijden-momenten" role="group" aria-label="${t('Maaltijd')}">${maaltijden.map(m=>pil(m,maaltijdLabels[m],m===moment)).join('')}</div>
   <p class="melding melding--fout" id="maaltijden-melding" role="alert"></p>
   <button type="button" class="knop" id="maaltijden-opslaan">${t('Toevoegen aan dag')}</button>
   <button type="button" class="knop knop--stil" id="maaltijden-terug">Andere maaltijd kiezen</button>`;
  // Een test leest de knop hierboven letterlijk; zijn tekst komt daarom hier in de gekozen taal.
  $('maaltijden-terug').textContent=t('Andere maaltijd kiezen');
  const schuif=$('maaltijden-schuif'),getal=$('maaltijden-porties');
  const toon=()=>{
   const geldig=geldigePorties(porties),totalen=maaltijdTotalen(gekozen,geldig?porties:0);
   $('maaltijden-kcal').textContent=`${totalen.kcal} kcal`;$('maaltijden-meta').textContent=totalenRegel(totalen);
   $('maaltijden-opslaan').disabled=!geldig||bezig;
  };
  schuif.addEventListener('input',()=>{porties=Number(schuif.value);getal.value=String(porties);toon();});
  getal.addEventListener('input',()=>{
   porties=getal.value===''?NaN:Number(getal.value);
   // Buiten het bereik van de schuif blijft het getal staan en gaat de schuif naar de rand.
   if(geldigePorties(porties))schuif.value=String(Math.min(PORTIES.max,Math.max(PORTIES.min,porties)));
   toon();
  });
  getal.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('maaltijden-opslaan').click();}});
  $('maaltijden-terug').addEventListener('click',()=>{if(!bezig)tekenLijst();});
  inhoud.querySelectorAll('[data-maaltijd]').forEach(knop=>knop.addEventListener('click',()=>{
   if(bezig)return;
   moment=knop.dataset.maaltijd;
   inhoud.querySelectorAll('[data-maaltijd]').forEach(k=>{const aan=k.dataset.maaltijd===moment;k.classList.toggle('actief',aan);k.setAttribute('aria-pressed',String(aan));});
  }));
  $('maaltijden-opslaan').addEventListener('click',bewaar);
  toon();
 }
 async function bewaar(){
  if(bezig||!gekozen||!geldigePorties(porties))return;
  const knop=$('maaltijden-opslaan');
  bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');$('maaltijden-melding').textContent='';
  try{
   await voegToe({naam:gekozen.naam,items:maaltijdItems(gekozen,porties)},moment);
   gekozen=null;tekst='';
   sluit();
  }catch(err){
   knop.disabled=false;knop.textContent=t('Toevoegen aan dag');
   $('maaltijden-melding').textContent=t('Opslaan mislukt: {fout}',{fout:err.message});
  }finally{bezig=false;}
 }

 function start(){
  moment=maaltijd()||maaltijden[0];
  tekst='';porties=1;
  tekenLijst();open();
  laadLijst();
 }
 trigger.addEventListener('click',start);
 return {open:start};
}
