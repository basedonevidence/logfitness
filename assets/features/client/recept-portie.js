// Het portievenster voor een recept uit het MDK-kookboek. Een recept staat tussen de zoekresultaten van de
// voedingspagina; na de tik kiest de klant hier een portie (small, medium, large) en een maaltijd. Het recept
// gaat naar de dag, of het wordt bewaard in Mijn maaltijden om het later snel terug te vinden.
// De pagina levert haar eigen venster en opslag aan; dit tekent alleen de inhoud.
import {escapeHtml as e} from '../../ui/shell.js';
import {portieNamen,standaardPortie,portieLabel,receptItem,receptMaaltijd,portieRegel} from './kookboek-loggen-model.js';
// Taalkeuze (fase 2): de tekst van dit venster gaat door t(). De titel van het recept en de namen van de porties
// komen uit het kookboek en blijven wat ze zijn.
import {t} from '../../ui/taal.js';

// zonderMoment: het recept gaat naar een maaltijd die de klant nakijkt (na een foto of een beschrijving); welke
// maaltijd dat is (ontbijt, lunch, ...) kiest hij daar, dus hier staat die keuze niet.
export function toonReceptPortie({inhoud,recept,maaltijden,maaltijdLabels,moment=null,inOpbouw=false,zonderMoment=false,opMoment=()=>{},opToevoegen,opBewaren=null}){
 let portie=standaardPortie(recept),gekozenMoment=maaltijden.includes(moment)?moment:maaltijden[0],bezig=false,bewaard=null;
 const $=id=>inhoud.querySelector(`#${id}`);
 const pil=(waarde,label,actief,soort)=>`<button type="button" class="pill ${actief?'actief':''}" aria-pressed="${actief}" data-${soort}="${e(waarde)}">${e(label)}</button>`;
 const toevoegLabel=inOpbouw?t('Toevoegen aan maaltijd'):t('Toevoegen aan dag');
 // Bewaren kan alleen buiten een maaltijd in opbouw: die bewaart zichzelf als geheel.
 const metBewaren=Boolean(opBewaren)&&!inOpbouw;

 inhoud.innerHTML=`<div class="keuze-venster">
  <p class="kicker">${t('MDK-kookboek')}</p>
  <div class="portie-kop"><h2>${e(recept.titel)}</h2><span class="portie-kcal" id="recept-kcal"></span></div>
  <p class="portie-meta" id="recept-meta"></p>
  <p class="modal-label">${t('Portie')}</p>
  <div class="pills" id="recept-porties" role="group" aria-label="${t('Portie')}">${portieNamen(recept).map(naam=>pil(naam,portieLabel(naam),naam===portie,'portie')).join('')}</div>
  ${zonderMoment?'':`<p class="modal-label">${t('Maaltijd')}</p>
  <div class="pills" id="recept-maaltijden" role="group" aria-label="${t('Maaltijd')}">${maaltijden.map(m=>pil(m,maaltijdLabels[m],m===gekozenMoment,'maaltijd')).join('')}</div>`}
  <p class="melding melding--fout" id="recept-melding" role="alert"></p>
  <button type="button" class="knop" id="recept-opslaan">${toevoegLabel}</button>
  ${metBewaren?`<button type="button" class="knop knop--stil" id="recept-bewaar">${t('Bewaar in Mijn maaltijden')}</button>`:''}
 </div>`;

 const zetPillen=(soort,waarde)=>inhoud.querySelectorAll(`[data-${soort}]`).forEach(knop=>{const aan=knop.dataset[soort]===waarde;knop.classList.toggle('actief',aan);knop.setAttribute('aria-pressed',String(aan));});
 // De knop zegt of deze portie al in Mijn maaltijden staat; een andere portie is een andere maaltijd.
 function zetBewaar(){
  const knop=$('recept-bewaar');if(!knop)return;
  const klaar=bewaard===portie;
  knop.disabled=klaar||bezig;knop.textContent=t(klaar?'Bewaard in Mijn maaltijden':'Bewaar in Mijn maaltijden');
 }
 function zetPortie(){
  const p=recept.porties[portie];
  $('recept-kcal').textContent=`${Math.round(p.kcal)} kcal`;$('recept-meta').textContent=portieRegel(p);
  zetPillen('portie',portie);zetBewaar();
 }
 const zetFout=tekst=>{$('recept-melding').textContent=tekst||'';};

 inhoud.querySelectorAll('[data-portie]').forEach(knop=>knop.addEventListener('click',()=>{if(bezig)return;portie=knop.dataset.portie;zetFout('');zetPortie();}));
 inhoud.querySelectorAll('[data-maaltijd]').forEach(knop=>knop.addEventListener('click',()=>{if(bezig)return;gekozenMoment=knop.dataset.maaltijd;zetPillen('maaltijd',gekozenMoment);opMoment(gekozenMoment);}));
 $('recept-opslaan').addEventListener('click',async()=>{
  if(bezig)return;
  const knop=$('recept-opslaan');
  bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');zetBewaar();zetFout('');
  try{await opToevoegen(receptItem(recept,portie),gekozenMoment);}
  catch(fout){zetFout(t('Opslaan mislukt: {fout}',{fout:fout.message}));}
  finally{
   bezig=false;
   // Lukte het, dan heeft de pagina het venster gesloten; anders kan de klant opnieuw proberen.
   if(knop.isConnected){knop.disabled=false;knop.textContent=toevoegLabel;zetBewaar();}
  }
 });
 $('recept-bewaar')?.addEventListener('click',async()=>{
  if(bezig||bewaard===portie)return;
  const knop=$('recept-bewaar'),dezePortie=portie;
  bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');zetFout('');
  try{await opBewaren(receptMaaltijd(recept,dezePortie));bewaard=dezePortie;}
  catch(fout){zetFout(fout.message);}
  finally{bezig=false;zetBewaar();}
 });
 zetPortie();
}
