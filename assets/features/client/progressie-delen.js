// Delen vanaf Progressie (22/12/2026, werklijst nr. 16): een blad met een afbeelding in de stijl van de app. De klant kiest
// welke kaart, en deelt of bewaart ze. Onderaan het hoofdscherm staan diezelfde kaarten klein naast elkaar (gevraagd door Max
// op 23/12/2026). Enkel de kaarten waar iets op te zetten valt, bestaan; wat erop komt, staat in deelkaart-model.js.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {kaartGegevens,KAARTEN,bestandsnaam} from './deelkaart-model.js';
import {tekenDeelkaart,deelKaart,bewaarKaart,alsBlob,laadLettertypes,laadLogo} from './deelkaart.js';
import {keuzes} from './progressie-tekst.js';

// Kan dit toestel een afbeelding doorgeven aan zijn deelmenu (daar staan Instagram en TikTok in)? Zo niet, dan is er alleen
// "Bewaren": een website kan die apps niet zelf openen met een afbeelding.
const kanDelen=(()=>{try{return typeof navigator.canShare==='function'&&navigator.canShare({files:[new File([''],'kaart.png',{type:'image/png'})]});}catch{return false;}})();

async function haalKaarten({bron,vandaag}){
 const trainingen=await bron.trainingen();
 // De spierenkaart heeft de oefenlijst en de tekening nodig. Lukt dat niet, dan staan de twee andere er gewoon.
 const [catalogus,tekening]=await Promise.all([bron.catalogus().catch(()=>null),bron.lichaam().then(bron.spierkaart).catch(()=>null)]);
 const invoer={rijen:trainingen,catalogus:tekening?catalogus:null,vandaag},gegevens=new Map(Object.keys(KAARTEN).map(soort=>[soort,kaartGegevens(soort,invoer)]).filter(([,inhoud])=>inhoud));
 return {gegevens,tekening};
}

// ---- de kleine kaarten op het hoofdscherm ------------------------------------------------------------------------
// Dezelfde tekening als op het blad, verkleind. Eén keer per bezoek getekend; een ander lichaam kiezen wist ze (progressie-spieren.js).
async function tekenKlein({bron,vandaag}){
 const [{gegevens,tekening},logo]=await Promise.all([haalKaarten({bron,vandaag}),laadLogo(),laadLettertypes()]),groot=document.createElement('canvas'),klein=new Map();
 for(const [soort,inhoud] of gegevens){
  // Tussen twee kaarten is de pagina weer aan de beurt: een tik wacht nooit op het tekenen.
  await new Promise(verder=>setTimeout(verder));
  tekenDeelkaart(groot,inhoud,{logo,kaart:tekening});
  const canvas=Object.assign(document.createElement('canvas'),{width:432,height:540}),ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';ctx.drawImage(groot,0,0,canvas.width,canvas.height);
  klein.set(soort,canvas);
 }
 return klein;
}
export async function deelBlok({bron,vandaag,acties}){
 const klein=await bron.onthoud('deelkaartjes',()=>tekenKlein({bron,vandaag}));
 if(!klein.size)return null;
 return {
  html:`<h2 class="prog-kopje">${t('Delen')}</h2><div class="prog-deelkaarten">${[...klein.keys()].map(soort=>`<button type="button" class="prog-deelkaart" data-klein="${soort}" aria-label="${e(t('{kaart} delen',{kaart:t(KAARTEN[soort])}))}"><span>${e(t(KAARTEN[soort]))}</span></button>`).join('')}</div>`,
  klaar(vak){vak.querySelectorAll('[data-klein]').forEach(knop=>{knop.prepend(klein.get(knop.dataset.klein));knop.addEventListener('click',()=>acties.delen(knop,knop.dataset.klein));});},
 };
}

// ---- het blad ----------------------------------------------------------------------------------------------------
const beeld=pad=>`<svg viewBox="0 0 24 24"><path d="${pad}"/></svg>`;
const DELEN=beeld('M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V20h14v-7.5'),BEWAREN=beeld('M12 3.5V15M7 10.5l5 5 5-5M5 20h14'),BEWAARD=beeld('m5 12.5 4.5 5L19 6.5');
const rondeKnop=(id,naam,tekening)=>`<button type="button" class="deel-knop" id="${id}" disabled><span class="deel-rond" aria-hidden="true">${tekening}</span><span class="deel-naam" aria-live="polite">${naam}</span></button>`;

export async function openDelen({bron,vandaag,venster,knop,soort=''}){
 const {gegevens,tekening}=await haalKaarten({bron,vandaag});
 if(!gegevens.size){
  venster.open(`<h2 id="oefening-venster-titel">${t('Delen')}</h2><p class="prog-uitleg">${t('Train een keer, dan kan je hier een kaart delen met je maand in cijfers.')}</p><a class="knop" href="/app/programma.html">${t('Naar je training')}</a>`,knop);
  return;
 }
 let gekozen=gegevens.has(soort)?soort:[...gegevens.keys()][0];
 venster.open(`<h2 id="oefening-venster-titel">${t('Delen')}</h2>${gegevens.size>1?keuzes('deelkaart',t('Welke kaart'),[...gegevens.keys()].map(naam=>[naam,t(KAARTEN[naam])]),gekozen):''}
  <canvas class="deelkaart" id="deelkaart" width="1080" height="1350" role="img"></canvas>
  <div class="deel-knoppen">${kanDelen?rondeKnop('deel-knop',t('Delen'),DELEN):''}${rondeKnop('bewaar-knop',t('Bewaren'),BEWAREN)}</div><p class="deel-fout" role="alert"></p>`,knop);
 const canvas=document.getElementById('deelkaart'),blad=canvas.parentElement,deel=document.getElementById('deel-knop'),bewaar=document.getElementById('bewaar-knop'),fout=blad.querySelector('.deel-fout'),bewaard=new Set();
 const noem=()=>canvas.setAttribute('aria-label',`${gegevens.get(gekozen).titel}, ${gegevens.get(gekozen).periode}`);
 noem();
 const [logo]=await Promise.all([laadLogo(),laadLettertypes()]);
 if(!canvas.isConnected)return;
 const teken=()=>{noem();tekenDeelkaart(canvas,gegevens.get(gekozen),{logo,kaart:tekening});};
 // Van welke kaarten er al een afbeelding op het toestel staat, ziet de klant aan het vinkje.
 const toonBewaard=()=>{const klaar=bewaard.has(gekozen);bewaar.classList.toggle('is-bewaard',klaar);bewaar.firstElementChild.innerHTML=klaar?BEWAARD:BEWAREN;bewaar.lastElementChild.textContent=klaar?t('Bewaard'):t('Bewaren');};
 const doe=(el,werk)=>{
  el.disabled=false;
  el.onclick=async()=>{
   const deze=gekozen;el.disabled=true;fout.textContent='';
   try{if(await werk(bestandsnaam(deze,vandaag))==='bewaard')bewaard.add(deze);toonBewaard();}
   catch{fout.textContent=t('De kaart kon niet bewaard worden. Probeer het opnieuw.');}
   finally{el.disabled=false;}
  };
 };
 teken();
 blad.querySelectorAll('[data-deelkaart]').forEach(keuze=>{keuze.onclick=()=>{gekozen=keuze.dataset.deelkaart;blad.querySelectorAll('[data-deelkaart]').forEach(ander=>ander.setAttribute('aria-pressed',String(ander===keuze)));fout.textContent='';teken();toonBewaard();};});
 if(deel)doe(deel,naam=>deelKaart(canvas,naam));
 doe(bewaar,async naam=>{bewaarKaart(await alsBlob(canvas),naam);return 'bewaard';});
}
