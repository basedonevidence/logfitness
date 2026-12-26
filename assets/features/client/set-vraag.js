// De vraag bij het afronden van een training (22/12/2026, nr. 1 van de werklijst): een set die begonnen is maar waar het
// gewicht of de herhalingen ontbreken, verdween vroeger zonder een woord. Nu vraagt de app het, één set per keer: de
// klant vult het in of laat de set weg. Gedeeld door de trainingspagina en Jouw MDK'tje (ook dat van de coach).
// Wat er ontbreekt en welke tekst erbij hoort, staat in set-regels.js; hier staat alleen het venster.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {mdktjeHtml} from '../../ui/mdktje.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {vraagTekst,bijeen} from './set-regels.js';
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

// Vraagt elke onvolledige set (de lijst van onvolledigeSets) en zet het antwoord meteen in de set. `bewaar` schrijft de
// training op het toestel na elk antwoord, zodat er niets verloren gaat als de klant halverwege stopt. Geeft true als
// alles beantwoord is, en false als de klant het venster sluit: dan rondt de training niet af, en gaat een getal dat al in
// het vak stond toch mee naar de set. `laatsteKnop` staat op de knop bij de laatste vraag; is de training al bewaard, dan is
// dat "Wijzigingen bewaren".
export function vraagOntbrekend(lijst,{bewaar=()=>{},isLichaamsgewicht=()=>false,laatsteKnop=t('Bewaren en afronden')}={}){
 if(!lijst.length)return Promise.resolve(true);
 return new Promise(klaar=>{
  const venster=document.createElement('dialog');
  venster.className='set-vraag';venster.setAttribute('aria-labelledby','set-vraag-titel');
  document.body.append(venster);volgToetsenbord(venster);
  let plaats=0,uitslag=false;
  // Onder deze hoogte (kleine telefoon, of het toetsenbord staat open) maakt het figuurtje plaats voor het vak.
  const zicht=window.visualViewport,meet=()=>venster.classList.toggle('krap',(zicht?.height??window.innerHeight)<470);
  zicht?.addEventListener('resize',meet);meet();
  const verder=()=>{bewaar();plaats++;if(plaats>=lijst.length){uitslag=true;venster.close();}else teken();};
  function teken(){
   const rij=lijst[plaats];
   venster.innerHTML=vraagHtml(rij,{knop:plaats===lijst.length-1?laatsteKnop:t('Bewaren'),lichaamsgewicht:isLichaamsgewicht(rij.oefening.id)});
   const vak=venster.querySelector('input'),fout=venster.querySelector('.set-vraag-fout');
   vak.oninput=()=>{vak.removeAttribute('aria-invalid');fout.textContent='';};
   venster.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    let waarde;try{waarde=leesVeld(rij.veld,vak.value);}catch(error){vak.setAttribute('aria-invalid','true');fout.textContent=error.message;vak.focus();return;}
    rij.set[rij.veld]=String(waarde);verder();
   };
   venster.querySelector('[data-sluit]').onclick=()=>venster.close();
   venster.querySelector('.set-vraag-weg').onclick=()=>{for(const veld of ['reps','kg','min','km','rpe'])if(veld in rij.set)rij.set[veld]='';verder();};
   vak.focus({preventScroll:true});
  }
  // Naast het blad tikken, Escape of een veeg: terug naar de training, zonder iets te verliezen.
  const hou=()=>{const rij=lijst[plaats];try{rij.set[rij.veld]=String(leesVeld(rij.veld,venster.querySelector('input').value));bewaar();}catch{/* nog geen geldig getal */}};
  venster.addEventListener('click',event=>{if(event.target===venster)venster.close();});
  venster.addEventListener('close',()=>{zicht?.removeEventListener('resize',meet);if(!uitslag)hou();venster.remove();klaar(uitslag);});
  venster.showModal();teken();
 });
}
