// Zoekvensters boven het toetsenbord houden (zie zoek-blad-model.js en .zoek-blad in stijl.css).
//
// `lagen` zijn de lagen van de pagina (.modal-achter of .modal-achtergrond) waarin een zoekvenster kan staan.
// Zolang in zo'n venster getypt wordt en het toetsenbord open is, ligt de laag exact op het zichtbare deel van
// het venster. Daarbuiten blijft alles zoals de stijl het zegt. Op een computer en op een toestel waar het
// venster zelf krimpt, is er geen verschil tussen venster en zichtbaar deel en gebeurt er niets.
import {zoekBladPlaats,schuifVoorVeld,ZOEK_BLAD} from './zoek-blad-model.js';

const TEKSTVELD='textarea,input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=hidden])';
// Een toestel waar de vinger de aanwijzer is, toont bij het typen een toetsenbord op het scherm.
const AANRAKING=window.matchMedia?.('(pointer:coarse)').matches===true;

export function volgZoekBladen(lagen){
 const vv=window.visualViewport;
 lagen=[...lagen].filter(Boolean);
 if(!vv||!lagen.length)return;
 const stand=new WeakMap(),verlaten=new WeakMap();
 let peil=null;

 // Het zoekvenster van deze laag is in beeld en ligt bovenop (een venster erboven zet aria-hidden op true).
 const isOpen=laag=>laag.classList.contains('actief')&&laag.getAttribute('aria-hidden')!=='true'&&Boolean(laag.querySelector('.modal.zoek-blad'));
 // Het veld waarin getypt wordt, als dat in het zoekvenster van deze laag staat.
 function veldIn(laag){
  const el=document.activeElement;
  if(!(el instanceof Element)||!el.matches(TEKSTVELD)||!isOpen(laag))return null;
  const blad=el.closest('.modal.zoek-blad');
  return blad&&laag.contains(blad)?el:null;
 }
 function pas(laag){
  const vorig=stand.get(laag)||{sleutel:'',typt:false,veldOp:-Infinity};
  const veld=veldIn(laag),nu=performance.now(),veldOp=veld?nu:Math.max(vorig.veldOp,verlaten.get(laag)??-Infinity);
  // De hoogte van het venster komt van het document: die verandert op iOS niet als het toetsenbord opent.
  const plaats=zoekBladPlaats({vensterHoogte:document.documentElement.clientHeight||window.innerHeight,zichtbareHoogte:vv.height,zichtbareTop:vv.offsetTop,schaal:vv.scale,
   open:isOpen(laag),veldActief:Boolean(veld),sindsVeldMs:nu-veldOp,aanraking:AANRAKING,typte:vorig.typt});
  const sleutel=`${plaats.toetsenbord}|${plaats.top}|${plaats.hoogte}|${plaats.krap}|${plaats.laag}|${plaats.typt}`;
  stand.set(laag,{sleutel,typt:plaats.typt,veldOp});
  if(sleutel===vorig.sleutel)return;
  laag.classList.toggle('zoek-typt',plaats.typt);
  laag.classList.toggle('toetsenbord',plaats.toetsenbord);
  laag.classList.toggle('toetsenbord--krap',plaats.krap);
  laag.classList.toggle('toetsenbord--laag',plaats.laag);
  laag.style.top=plaats.toetsenbord?`${plaats.top}px`:'';
  laag.style.bottom=plaats.toetsenbord?'auto':'';
  laag.style.height=plaats.toetsenbord?`${plaats.hoogte}px`:'';
  // Alleen als de plaats echt veranderde, schuift de lijst: wie tijdens het typen door de resultaten bladert,
  // wordt niet teruggetrokken.
  const lijst=plaats.toetsenbord&&veld?veld.closest('.zoek-blad-lijst'):null;
  if(lijst){
   const l=lijst.getBoundingClientRect(),v=veld.getBoundingClientRect();
   lijst.scrollTop+=schuifVoorVeld({lijstTop:l.top,lijstOnder:l.bottom,veldTop:v.top,veldOnder:v.bottom});
  }
 }
 const pasAlle=()=>lagen.forEach(pas);
 // Opnieuw meten bij elke wijziging, en kort daarna nog eens: het zichtbare deel loopt op iOS soms achter op de
 // gebeurtenis zelf, of de gebeurtenis komt niet. De meting na 400 ms sluit ook de wachttijd na de focus af.
 const herMeet=()=>{pasAlle();setTimeout(pasAlle,120);setTimeout(pasAlle,ZOEK_BLAD.naFocusMs+50);setTimeout(pasAlle,1000);};
 // Zolang er in een zoekvenster getypt wordt, een paar keer per seconde nameten: dat vangt een gemiste
 // gebeurtenis op en een toetsenbord dat van hoogte wisselt.
 function naFocus(){
  const typt=lagen.some(veldIn);
  if(typt&&!peil)peil=setInterval(pasAlle,250);
  if(!typt&&peil){clearInterval(peil);peil=null;}
  herMeet();
 }
 vv.addEventListener('resize',herMeet);
 vv.addEventListener('scroll',pasAlle);
 window.addEventListener('resize',herMeet);
 window.addEventListener('orientationchange',herMeet);
 document.addEventListener('focusin',naFocus);
 // Bij het verlaten van een veld is de nieuwe focus pas een tel later bekend. Het ogenblik zelf wordt onthouden:
 // vanaf dan loopt de wachttijd waarin het blad nog blijft staan.
 document.addEventListener('focusout',event=>{
  const el=event.target;
  if(el instanceof Element&&el.matches(TEKSTVELD))for(const laag of lagen)if(laag.contains(el)&&el.closest('.modal.zoek-blad'))verlaten.set(laag,performance.now());
  setTimeout(naFocus,0);
 });
 // Openen, sluiten en een venster erboven: de laag zegt het met haar klasse en aria-hidden.
 for(const laag of lagen)new MutationObserver(()=>pas(laag)).observe(laag,{attributes:true,attributeFilter:['class','aria-hidden']});
 pasAlle();
}

// Tijdens het typen horen de resultaten meteen onder het zoekvak te staan: wat in de lijst boven de resultaten
// staat (knoppen, een maaltijd in opbouw), schuift dan uit beeld en blijft bereikbaar door terug te vegen.
// Zonder toetsenbord blijft de lijst staan waar ze staat.
export function toonResultatenBovenaan(lijst,resultaten){
 if(!lijst||!resultaten||!lijst.closest('.toetsenbord'))return;
 lijst.scrollTop=Math.max(0,Math.round(resultaten.getBoundingClientRect().top-lijst.getBoundingClientRect().top+lijst.scrollTop));
}
