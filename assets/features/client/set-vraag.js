// De vraag bij het afronden van een training (22/12/2026, nr. 1 van de werklijst): een set die begonnen is maar waar het
// gewicht of de herhalingen ontbreken, verdween vroeger zonder een woord. Nu vraagt de app het, één set per keer: de
// klant vult het in of laat de set weg. Gedeeld door de trainingspagina en Jouw MDK'tje (ook dat van de coach).
// Wat er ontbreekt en welke tekst erbij hoort, staat in set-regels.js; hier staat alleen het venster.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {mdktjeHtml} from '../../ui/mdktje.js';
import {bijTikNaast} from '../../ui/tik-naast.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {vraagTekst,bijeen,onvolledigeSets} from './set-regels.js';
import {leesVeld} from './workout-validation.js';

// De pagina's hoeven de stijl niet zelf te laden: dit venster staat ook in de chat en in het coachportaal.
if(typeof document!=='undefined')for(const href of ['/assets/ui/mdktje.css','/assets/features/client/set-vraag.css']){
 if(document.querySelector(`link[rel="stylesheet"][href="${href}"]`))continue;
 const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);
}

const VAK={
 kg:{eenheid:()=>'kg',naam:'Set {n} gewicht in kilogram',toetsen:'decimal'},
 reps:{eenheid:()=>t('herhalingen'),naam:'Set {n} herhalingen',toetsen:'numeric'},
 min:{eenheid:()=>t('minuten'),naam:'Set {n} minuten',toetsen:'decimal'},
};
// Eén vraag, als opmaak. `knop`: wat er op de hoofdknop staat.
export function vraagHtml(rij,{knop,lichaamsgewicht=false}={}){
 const {titel,regel,hulp}=vraagTekst({set:rij.set,nummer:rij.nummer,veld:rij.veld,naam:rij.oefening.name_nl,lichaamsgewicht}),vak=VAK[rij.veld];
 return `<form class="set-vraag-blad" novalidate>
  <button type="button" class="set-vraag-sluit" data-sluit>${t('Sluiten')}</button>
  ${mdktjeHtml({stand:'workout-puf',grootte:108,klasse:'set-vraag-figuur'})}
  <h2 id="set-vraag-titel">${e(titel)}</h2>
  <p class="set-vraag-regel">${e(bijeen(regel))}${hulp?` ${e(hulp)}`:''}</p>
  <label class="set-vraag-vak"><input type="text" inputmode="${vak.toetsen}" enterkeyhint="done" autocomplete="off" aria-label="${e(t(vak.naam,{n:rij.nummer}))}" aria-describedby="set-vraag-fout"><span aria-hidden="true">${e(vak.eenheid())}</span></label>
  <p class="set-vraag-fout" id="set-vraag-fout" role="alert"></p>
  <button type="submit" class="knop">${e(knop)}</button>
  <button type="button" class="set-vraag-weg">${t('Set weglaten')}</button>
 </form>`;
}

// De vraag die openstaat, volgt de training (27/12/2026). Nam het scherm dat ze stelt over wat er elders veranderde
// (training-volgen.js), dan roept het dit op. Staat er op die plaats nog net zo een set, dan blijft de vraag staan, met wat de klant al
// typte. Vulde hij ze elders in, wijzigde hij ze of haalde hij ze weg, dan gaat de vraag dicht. Is het scherm dat ze stelt
// intussen van de pagina, dan blijkt dat pas bij het antwoord. Een antwoord komt zo enkel in een set waar de vraag nog voor klopt.
let volgVraag=null;
export const kijkVraagNa=()=>volgVraag?.();

// Vraagt elke onvolledige set, één per keer, en zet het antwoord meteen in de set. `oefeningen` geeft de training zoals ze nu is
// (oefeningenInTraining) en `sessie` haar nummer: een nieuwe sessie krijgt nooit het antwoord op een vraag over de vorige. `bewaar`
// schrijft ze op het toestel na elk antwoord, zodat er niets verloren gaat als de klant halverwege stopt. Geeft true als er niets meer
// ontbreekt. Sluit de klant het venster, of gaat de vraag vanzelf dicht, dan is het false en rondt de training niet af; sluit de klant
// het zelf, dan gaat een getal dat al in het vak stond toch mee naar de set. `bewaard`: de training zit al in het logboek, en
// dan zegt de knop bij de laatste vraag dat de klant wijzigingen bewaart.
export function vraagOntbrekend({oefeningen,sessie=()=>null,bewaar=()=>{},isLichaamsgewicht=()=>false,bewaard=()=>false}){
 const open=()=>onvolledigeSets(oefeningen()),begonnen=sessie();
 if(!open().length)return Promise.resolve(true);
 return new Promise(klaar=>{
  const venster=document.createElement('dialog');
  venster.className='set-vraag';venster.setAttribute('aria-labelledby','set-vraag-titel');
  document.body.append(venster);volgToetsenbord(venster);
  // Een dubbele tik telt één keer (28/12/2026): de tweede tik was voor wat hier daarnet stond, niet voor deze vraag. Wie al typt, zag ze wel.
  let rustTot=0;
  venster.addEventListener('click',event=>{if(performance.now()<rustTot){event.preventDefault();event.stopImmediatePropagation();}},true);
  let rij,gevraagd,uitslag=null;    // de set van de vraag, wat er toen in stond, en de afloop (null: de klant sluit zelf)
  const sluit=afloop=>{uitslag=afloop;venster.close();};
  // Onder deze hoogte (kleine telefoon, of het toetsenbord staat open) maakt het figuurtje plaats voor het vak.
  const zicht=window.visualViewport,meet=()=>venster.classList.toggle('krap',(zicht?.height??window.innerHeight)<470);
  zicht?.addEventListener('resize',meet);meet();
  const knop=()=>open().length>1?t('Bewaren'):bewaard()?t('Wijzigingen bewaren'):t('Bewaren en afronden');
  const volg=volgVraag=()=>{
   // Is de vraag al afgelopen, of nam enkel een ander scherm iets over (een tweede kaart in de chat), dan verandert hier niets.
   if(uitslag!==null||oefeningen().some(({sets})=>sets.includes(rij.set)))return;
   const nu=sessie()===begonnen&&open().find(({sleutel,nummer,set})=>sleutel===rij.sleutel&&nummer===rij.nummer&&JSON.stringify(set)===gevraagd);
   if(!nu){sluit(false);return;}
   rij=nu;venster.querySelector('[type="submit"]').textContent=knop();
  };
  // Nam `bewaar` eerst nog iets over van elders, dan staat het antwoord nog niet in die nieuwste stand: nog eens.
  const zet=doe=>{const {set}=rij;doe(set);bewaar();if(uitslag===null&&rij.set!==set)zet(doe);};
  const verder=doe=>{zet(doe);if(uitslag!==null)return;if(open().length)teken();else sluit(true);};
  function teken(){
   [rij]=open();gevraagd=JSON.stringify(rij.set);
   venster.innerHTML=vraagHtml(rij,{knop:knop(),lichaamsgewicht:isLichaamsgewicht(rij.oefening.id)});
   const vak=venster.querySelector('input'),fout=venster.querySelector('.set-vraag-fout');
   rustTot=performance.now()+350;
   vak.oninput=()=>{rustTot=0;vak.removeAttribute('aria-invalid');fout.textContent='';};
   venster.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    let waarde;try{waarde=leesVeld(rij.veld,vak.value);}catch(error){vak.setAttribute('aria-invalid','true');fout.textContent=error.message;vak.focus();return;}
    verder(set=>{set[rij.veld]=String(waarde);});
   };
   venster.querySelector('[data-sluit]').onclick=()=>venster.close();
   venster.querySelector('.set-vraag-weg').onclick=()=>verder(set=>{for(const veld of ['reps','kg','min','km','rpe'])if(veld in set)set[veld]='';});
   vak.focus({preventScroll:true});
  }
  // Naast het blad tikken, Escape of een veeg: terug naar de training, zonder iets te verliezen.
  const hou=()=>{try{const waarde=String(leesVeld(rij.veld,venster.querySelector('input').value));zet(set=>{set[rij.veld]=waarde;});}catch{/* nog geen geldig getal */}};
  bijTikNaast(venster,()=>venster.close());
  venster.addEventListener('close',()=>{zicht?.removeEventListener('resize',meet);if(uitslag===null)hou();if(volgVraag===volg)volgVraag=null;venster.remove();klaar(uitslag===true);});
  venster.showModal();teken();
 });
}
