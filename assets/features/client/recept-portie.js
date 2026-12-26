// Het portievenster voor een recept uit het MDK-kookboek. Een recept staat tussen de zoekresultaten van de
// voedingspagina; na een tik op zijn naam kiest de klant hier een portie (small, medium, large). Het recept gaat naar de
// dag, of het wordt bewaard in Mijn maaltijden om het later snel terug te vinden.
// Versie 1.1 (22/12/2026): hetzelfde blad als bij een ander product (portie-blad.js). Bij welke maaltijd het hoort, koos
// de klant al met de plus; dat staat onder de titel, en de keuze hier is weg.
// De pagina levert haar eigen venster en opslag aan; dit tekent alleen de inhoud.
import {escapeHtml as e} from '../../ui/shell.js';
import {portieNamen,standaardPortie,portieLabel,receptItem,receptMaaltijd} from './kookboek-loggen-model.js';
import {bijJe,bladTitel} from './portie-blad.js';
import {macroTekst,kcalTekst} from './macro-tekst.js';
// Taalkeuze (fase 2): de tekst van dit venster gaat door t(). De titel van het recept en de namen van de porties
// komen uit het kookboek en blijven wat ze zijn.
import {t} from '../../ui/taal.js';

// portie: waarmee het blad opent (die van de vorige keer), anders de gewone. maaltijd: de naam van de maaltijd op het
// scherm; leeg als het recept naar een maaltijd gaat die de klant samenstelt of nakijkt (inOpbouw).
export function toonReceptPortie({inhoud,recept,portie:begin=null,maaltijd='',inOpbouw=false,opToevoegen,opBewaren=null}){
 let portie=recept.porties[begin]?begin:standaardPortie(recept),bezig=false,bewaard=null;
 const $=id=>inhoud.querySelector(`#${id}`);
 const toevoegLabel=inOpbouw?t('Toevoegen aan maaltijd'):t('Toevoegen aan dag');
 // Bewaren kan alleen buiten een maaltijd in opbouw: die bewaart zichzelf als geheel.
 const metBewaren=Boolean(opBewaren)&&!inOpbouw;

 inhoud.innerHTML=`${bladTitel(recept.titel)}
  <p class="blad-uitleg" id="recept-kcal"></p>
  <div class="pills recept-porties" id="recept-porties" role="group" aria-label="${t('Portie')}">${portieNamen(recept).map(naam=>`<button type="button" class="pill" data-portie="${e(naam)}">${e(portieLabel(naam))}</button>`).join('')}</div>
  <p class="portie-macro" id="recept-meta"></p>
  <p class="melding melding--fout" id="recept-melding" role="alert"></p>
  <button type="button" class="knop" id="recept-opslaan">${toevoegLabel}</button>
  ${metBewaren?`<button type="button" class="tekst-knop" id="recept-bewaar">${t('Bewaar in Mijn maaltijden')}</button>`:''}`;

 // De knop zegt of deze portie al in Mijn maaltijden staat; een andere portie is een andere maaltijd.
 function zetBewaar(){
  const knop=$('recept-bewaar');if(!knop)return;
  const klaar=bewaard===portie;
  knop.disabled=klaar||bezig;knop.textContent=t(klaar?'Bewaard in Mijn maaltijden':'Bewaar in Mijn maaltijden');
 }
 function zetPortie(){
  const p=recept.porties[portie];
  $('recept-kcal').textContent=maaltijd?bijJe(maaltijd,p.kcal):kcalTekst(p.kcal);
  $('recept-meta').textContent=macroTekst(p,{vezels:false});
  inhoud.querySelectorAll('[data-portie]').forEach(knop=>{const aan=knop.dataset.portie===portie;knop.classList.toggle('actief',aan);knop.setAttribute('aria-pressed',String(aan));});
  zetBewaar();
 }
 const zetFout=tekst=>{$('recept-melding').textContent=tekst||'';};

 inhoud.querySelectorAll('[data-portie]').forEach(knop=>knop.addEventListener('click',()=>{if(bezig)return;portie=knop.dataset.portie;zetFout('');zetPortie();}));
 $('recept-opslaan').addEventListener('click',async()=>{
  if(bezig)return;
  const knop=$('recept-opslaan');
  bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');zetBewaar();zetFout('');
  try{await opToevoegen(receptItem(recept,portie));}
  catch(fout){if(knop.isConnected)zetFout(t('Toevoegen lukt niet: {fout}',{fout:fout.message}));}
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
  catch(fout){if(knop.isConnected)zetFout(fout.message);}
  finally{bezig=false;if(knop.isConnected)zetBewaar();}
 });
 zetPortie();
}
