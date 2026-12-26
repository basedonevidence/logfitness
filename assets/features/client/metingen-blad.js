// De twee bladen van een meting (22/12/2026, nummer 21): "Meer van je weegschaal" en "Taille". In het Dagboek bewaart een
// blad vanzelf; hier hoort alles bij één meting en bewaart de knop. Sluit je zonder te bewaren, dan blijft wat je typte
// staan: de rij op de pagina zegt dan dat het nog niet bewaard is.
import {t} from '../../ui/taal.js';
import {volgToetsenbord} from './sheet-keyboard.js';
import {getalVak,pasMaat} from './dagboek-blad.js';

const maak=(tag,klasse='',tekst='')=>{const el=document.createElement(tag);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};

/**
 * @param id       van het blad, ook voor de aandacht achteraf
 * @param velden   één veld wordt een groot vak, meer velden worden rijen met een klein vak rechts
 * @param bijTyp   (veld, tekst) → de pagina houdt bij wat er getypt is
 * @param bewaar   () → belofte van {} (gelukt), {fouten: {veld: tekst}} of {fout: tekst}
 * @param bijDicht () → de pagina zet de aandacht terug op de rij
 */
export function maakMetingBlad({id,titel,velden,bijTyp,bewaar,bijDicht=()=>{}}){
 const dialoog=maak('dialog','dk-blad'),formulier=maak('form'),kop=maak('h2','',titel),sluit=maak('button','dk-sluit'),inhoud=maak('div',velden.length>1?'dk-velden':''),stand=maak('p','dk-blad-stand is-fout'),voet=maak('div','dk-blad-voet'),knop=maak('button','dk-knop',t('Bewaren'));
 dialoog.id=id;kop.id=`${id}-titel`;kop.tabIndex=-1;dialoog.setAttribute('aria-labelledby',kop.id);
 formulier.noValidate=true;knop.type='submit';sluit.type='button';sluit.dataset.sluit='';sluit.setAttribute('aria-label',t('Sluiten'));sluit.append(maak('span','','×'));sluit.firstChild.setAttribute('aria-hidden','true');
 stand.setAttribute('role','alert');stand.hidden=true;
 voet.append(knop);formulier.append(sluit,kop,inhoud,stand,voet);dialoog.append(formulier);document.body.append(dialoog);volgToetsenbord(dialoog);

 const vakken=new Map();
 let bezig=false;
 for(const veld of velden){
  const naam=t(veld.naam),eenheid=veld.eenheid==='%'?'%':veld.eenheid?t(veld.eenheid):'',{om,invoer}=getalVak({voorbeeld:t(veld.voorbeeld),eenheid,label:naam});
  const fout=maak('p','dk-blad-stand is-fout'),bij=maak('p','dk-bij');
  invoer.id=`${id}-${veld.veld}`;fout.id=`${invoer.id}-fout`;fout.setAttribute('role','alert');fout.hidden=true;bij.hidden=true;invoer.setAttribute('aria-describedby',fout.id);
  const zetFout=tekst=>{fout.textContent=tekst;fout.hidden=!tekst;om.classList.toggle('is-fout',!!tekst);if(tekst)invoer.setAttribute('aria-invalid','true');else invoer.removeAttribute('aria-invalid');};
  invoer.addEventListener('input',()=>{zetFout('');zetStand('');bijTyp(veld.veld,invoer.value);});
  if(velden.length===1)inhoud.append(om,bij,fout);
  else{
   // In een rij staat het vak klein, rechts van zijn naam. Een tik op de naam gaat ook naar het vak.
   const rij=maak('div','dk-veld'),links=maak('label','dk-veld-naam');links.htmlFor=invoer.id;
   links.append(maak('b','',naam));if(veld.op)links.append(' ',maak('small','',t(veld.op)));
   om.classList.add('dk-vak--klein');rij.append(links,om,fout);inhoud.append(rij);
  }
  vakken.set(veld.veld,{invoer,zetFout,bij});
 }
 function zetStand(tekst){stand.textContent=tekst;stand.hidden=!tekst;}
 const dicht=()=>{if(dialoog.open)dialoog.close();};
 formulier.addEventListener('submit',async gebeurtenis=>{
  gebeurtenis.preventDefault();
  if(bezig)return;
  bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');zetStand('');
  const uit=await bewaar().catch(fout=>({fout:fout.message}));
  bezig=false;knop.disabled=false;knop.textContent=t('Bewaren');
  for(const [veld,vak] of vakken)vak.zetFout(uit.fouten?.[veld]||'');
  const eerste=velden.find(veld=>uit.fouten?.[veld.veld]);
  if(eerste){vakken.get(eerste.veld).invoer.focus();return;}
  if(uit.fout){zetStand(uit.fout);return;}
  dicht();
 });
 sluit.addEventListener('click',dicht);
 dialoog.addEventListener('click',gebeurtenis=>{
  if(gebeurtenis.target!==dialoog)return;
  const vlak=dialoog.getBoundingClientRect();
  if(gebeurtenis.clientX<vlak.left||gebeurtenis.clientX>vlak.right||gebeurtenis.clientY<vlak.top||gebeurtenis.clientY>vlak.bottom)dicht();
 });
 dialoog.addEventListener('close',bijDicht);

 return {
  // waarden: {veld: tekst}, wat er nu staat of getypt is; onder: {veld: tekst}, bv. de vorige keer.
  open(waarden,onder={}){
   zetStand('');
   for(const [veld,{invoer,zetFout,bij}] of vakken){zetFout('');invoer.value=waarden[veld]||'';pasMaat(invoer);bij.textContent=onder[veld]||'';bij.hidden=!onder[veld];}
   dialoog.showModal();dialoog.scrollTop=0;
   // Eén vak: het toetsenbord meteen open, en overtypen is genoeg. Bij de lijst zie je eerst wat er allemaal kan.
   const enige=velden.length===1?vakken.get(velden[0].veld).invoer:null;
   if(enige){enige.focus();enige.select();}else kop.focus({preventScroll:true});
  },
  isOpen:()=>dialoog.open,
 };
}
