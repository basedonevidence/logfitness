// Terugvegen in de klant-app (23/12/2026). Wens van Maxime: "ik wil dat als je iets geselecteerd hebt dat er swipe naar right
// je terug naar het vorige scherm brengt met een mooie swipe weg animatie". Zoals in de twee apps: een veeg naar rechts, waar
// dan ook op het scherm, is altijd één stap terug, tot bij Vandaag. Het scherm volgt de vinger. Wie voorbij een derde loslaat,
// of snel genoeg veegt, ziet het wegschuiven; anders veert het terug. De regels staan in terugveeg-model.js, de stijl in
// terugveeg.css.
//
// Dit bestand kent de pagina's niet. Het zoekt de knop terug van wat bovenop ligt, en drukt die in als het scherm weg is:
//   een blad     "‹ Lunch" (.blad-terug) als die er staat, anders de knop die het sluit ([data-sluit]);
//   een pagina   "‹ Progressie" (.terug), of een andere knop met data-veeg;
//   een tabblad  heeft geen knop: dan naar het tabblad waar de klant vandaan kwam, en anders naar Vandaag.
// Wat een pagina zelf kan zeggen:
//   data-veeg    op een knop: dit is de knop terug;
//   data-onder   op .blad-terug: de id van het blad dat er echt onder ligt. Dat schuift dan mee in beeld;
//   data-vraagt  op een blad of op <main>: er staat iets wat nog niet bewaard is. De veeg veert dan terug en drukt op de knop,
//                zodat eerst de vraag komt (stop-vraag.js);
//   disabled     op de knop: nu even niet, want er wordt iets bewaard.
import {TABS,SLEUTEL,plek} from './overgang.js';
import {VEEG,VANDAAG,opSpelerbalk,richting,snelheid,gaatWeg,duur,hoever,vorigeX,naarTab,vorigeTab,scherm,zelfdeScherm,vorigScherm} from './terugveeg-model.js';

const LAAG='dialog[open],.modal-achter.actief,.modal-achtergrond.actief';
// Een keuze die de klant moet maken, en de vraag of hij wil stoppen: die schuift hij niet weg.
const BLIJFT='.ai-keuze,.stop-vraag';
const VAN_BLAD=['.blad-terug','[data-veeg]','[data-sluit]'],VAN_PAGINA=['[data-veeg]','.terug'];
// Balken die naast <main> in de pagina staan en bij haar horen: ze schuiven mee.
const HOORT_BIJ='.afrond-balk,#terugzet-pagina';
const STAP_MAX='(max-width:639px)';
const TABBLADEN='mdk-tabbladen',VORIG='mdk-vorig-scherm',VORMEN='mdk-schermvormen';

const hier=()=>location.pathname+location.search;
const lees=sleutel=>{try{return JSON.parse(sessionStorage.getItem(sleutel));}catch{return null;}};
// Uitloggen (en een verlopen sessie) wist alles van de app. Deze module schrijft bij het verlaten van een pagina, dus net daarna:
// zonder aanmelding onthoudt ze niets, anders bleef de naam van het laatste scherm toch op het toestel staan.
const aangemeld=()=>Object.keys(localStorage).some(sleutel=>/^mdk-v2-.+-auth$/.test(sleutel));
const schrijf=(sleutel,waarde)=>{try{if(aangemeld())sessionStorage.setItem(sleutel,JSON.stringify(waarde));}catch{/* zonder opslag gaat een tabblad altijd terug naar Vandaag */}};
const stop=event=>{if(event.cancelable)event.preventDefault();};
const staatEr=el=>el.getClientRects().length>0;
const rustig=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const bladVan=laag=>laag.localName==='dialog'?laag:laag.querySelector(':scope>.modal')||laag.firstElementChild;
const tabNaam=tab=>document.querySelector(`.mdk-navigation a[href="${tab}"] span:last-child`)?.textContent.trim()||'';
function knopIn(houder,keuzes){
 for(const keuze of keuzes)for(const el of houder.querySelectorAll(keuze))if(staatEr(el))return el;
 return null;
}
// "‹ Progressie" wordt "Progressie".
function knopNaam(knop){
 const kopie=knop.cloneNode(true);kopie.querySelectorAll('[aria-hidden="true"]').forEach(x=>x.remove());
 return kopie.textContent.replace(/^[‹\s]+/,'').trim();
}

// ---- hoe het vorige scherm erbij lag ---------------------------------------------------------------------------------
// Van een scherm dat de klant verlaat, blijft staan waar bovenaan de titel en de kaarten stonden, en niets van wat erin
// staat. Bij het terugvegen ligt het zo al klaar, tot de pagina zelf er is.
function vormVan(main){
 const kop=main.querySelector('h1'),plaats=kop?.getBoundingClientRect(),vakken=[];
 (function zoek(ouder){
  for(const el of ouder.children){
   const vak=el.getBoundingClientRect(),y=vak.top+scrollY;
   if(vakken.length>=16||vak.width<80||vak.height<40||y>innerHeight)continue;
   const stijl=getComputedStyle(el);
   if(parseFloat(stijl.borderTopWidth)||!/, 0\)$|^transparent$/.test(stijl.backgroundColor))vakken.push([vak.left,y,vak.width,vak.height,parseFloat(stijl.borderTopLeftRadius)||0].map(Math.round));
   else zoek(el);
  }
 })(main);
 return {titel:kop?.textContent.trim()||'',kop:plaats?.height?[Math.round(plaats.left),Math.round(plaats.top+scrollY),parseFloat(getComputedStyle(kop).fontSize)]:null,vakken};
}
function bewaarVorm(){
 const main=document.querySelector('main');
 if(main)schrijf(VORMEN,{...lees(VORMEN),[scherm(hier())]:vormVan(main)});
}
const vormVoor=adres=>lees(VORMEN)?.[scherm(adres)]||null;

// ---- wat er beweegt ------------------------------------------------------------------------------------------------
// Elk beeld heeft: breedte (voor de regel van een derde), einde (zo ver schuift het weg), zet(dx) en wis().

// Lopende bewegingen meteen klaar: anders tekent de browser die, en niet de vinger.
const klaarMetBewegen=el=>el.getAnimations?.().forEach(beweging=>{try{beweging.finish();}catch{/* een beweging zonder einde */}});
// Het vorige scherm, dat links tevoorschijn komt terwijl dit wegschuift: zijn naam, en als de app het onthield ook zijn lege
// kaarten. top = waar de strook op het scherm begint.
function strookMet(naam,{inBlad=false,vorm=null,top=0}={}){
 const strook=document.createElement('div'),vorig=document.createElement('div'),titel=document.createElement(inBlad?'p':'h1');
 strook.className=`mdk-veeg-strook${inBlad?' mdk-veeg-strook--blad':''}`;strook.setAttribute('aria-hidden','true');
 vorig.className=`mdk-veeg-vorig${inBlad?'':' mdk-main scherm'}`;titel.textContent=vorm?.titel||naam;
 vorig.append(titel);strook.append(vorig);
 if(vorm?.kop){const [x,y,maat]=vorm.kop;titel.style.cssText=`position:absolute;left:${x}px;top:${y-top}px;font-size:${maat}px;white-space:nowrap`;}
 for(const [x,y,breed,hoog,rond] of vorm?.vakken||[]){
  const vak=document.createElement('i');
  vak.style.cssText=`left:${x}px;top:${y-top}px;width:${breed}px;height:${hoog}px;border-radius:${rond}px`;vorig.append(vak);
 }
 return {strook,zet(dx,breedte){
  strook.style.translate=`${dx-breedte}px 0`;
  vorig.style.translate=`${vorigeX(dx,breedte)-(dx-breedte)}px 0`;
  vorig.style.opacity=1-VEEG.donker*(1-hoever(dx,breedte));
 }};
}
// Een blad of venster schuift opzij, en het donker erachter wordt lichter.
function bladWeg(laag){
 const blad=bladVan(laag),vak=blad.getBoundingClientRect(),einde=innerWidth-vak.left+VEEG.rand,venster=laag===blad;
 const [r,g,b,a=1]=(getComputedStyle(laag).backgroundColor.match(/[\d.]+/g)||[0,0,0,0]).map(Number);
 klaarMetBewegen(laag);klaarMetBewegen(blad);laag.classList.add('mdk-veegt');
 return {
  breedte:vak.width,einde,
  zet(dx){
   const rest=1-hoever(dx,einde);
   blad.style.translate=`${dx}px 0`;
   if(venster)laag.style.setProperty('--veeg-donker',rest);else laag.style.backgroundColor=`rgba(${r},${g},${b},${a*rest})`;
  },
  wis(){blad.style.translate='';laag.style.removeProperty('--veeg-donker');if(!venster)laag.style.backgroundColor='';laag.classList.remove('mdk-veegt');},
 };
}
// Een stap in een blad: het blad dat eronder ligt, komt van links mee in beeld.
function stapWeg(laag,onder){
 const blad=bladVan(laag),vorig=bladVan(onder),breedte=blad.getBoundingClientRect().width;
 klaarMetBewegen(laag);klaarMetBewegen(blad);laag.classList.add('mdk-veegt');onder.classList.add('mdk-veeg-onder');
 return {
  breedte,einde:breedte+VEEG.rand,
  zet(dx){
   blad.style.translate=`${dx}px 0`;vorig.style.translate=`${vorigeX(dx,breedte)}px 0`;
   vorig.style.filter=`brightness(${1-VEEG.donker*(1-hoever(dx,breedte))})`;
  },
  wis(){blad.style.translate=vorig.style.translate=vorig.style.filter='';laag.classList.remove('mdk-veegt');onder.classList.remove('mdk-veeg-onder');},
 };
}
// Een stap die in hetzelfde blad getekend wordt: het blad blijft staan, wat erin staat schuift weg.
function inhoudWeg(laag,naam){
 const blad=bladVan(laag),breedte=blad.clientWidth,{strook,zet}=strookMet(naam,{inBlad:true});
 strook.style.top=`${blad.scrollTop}px`;strook.style.height=`${blad.clientHeight}px`;
 klaarMetBewegen(laag);klaarMetBewegen(blad);blad.append(strook);blad.classList.add('mdk-veeg-binnen');
 return {
  breedte,einde:breedte+VEEG.rand,
  zet(dx){blad.style.setProperty('--veeg-x',`${dx}px`);zet(dx,breedte);},
  wis(){strook.remove();blad.classList.remove('mdk-veeg-binnen');blad.style.removeProperty('--veeg-x');},
 };
}
// Een pagina: de balk bovenaan en het menu blijven staan.
function paginaWeg(main,naam,adres=''){
 const breedte=document.documentElement.clientWidth,delen=[main,...document.querySelectorAll(HOORT_BIJ)].filter(staatEr);
 const balk=document.querySelector('.mdk-brandbar'),top=Math.max(0,balk?balk.getBoundingClientRect().bottom:main.getBoundingClientRect().top);
 const links=naam?strookMet(naam,{vorm:adres?vormVoor(adres):null,top}):null;
 if(links){links.strook.style.top=`${top}px`;links.strook.classList.toggle('mdk-veeg-strook--rand',top===0);document.body.append(links.strook);}
 delen.forEach(el=>{klaarMetBewegen(el);el.classList.add('mdk-veegt');});
 return {
  breedte,einde:breedte+(links?0:VEEG.rand),
  zet(dx){for(const el of delen)el.style.translate=`${dx}px 0`;links?.zet(dx,breedte);},
  wis(){delen.forEach(el=>{el.style.translate='';el.classList.remove('mdk-veegt');});links?.strook.remove();},
 };
}
// Van de ene plaats naar de andere, met een vertraging op het einde.
function schuif(beeld,van,naar,ms){
 if(rustig()||van===naar){beeld.zet(naar);return Promise.resolve();}
 return new Promise(klaar=>{
  const begin=performance.now(),nood=setTimeout(einde,ms+250);let beurt=0;
  function einde(){cancelAnimationFrame(beurt);clearTimeout(nood);beeld.zet(naar);klaar();}
  (function stap(){
   const deel=Math.min(1,(performance.now()-begin)/ms);
   if(deel===1){einde();return;}
   beeld.zet(van+(naar-van)*(1-(1-deel)**3));beurt=requestAnimationFrame(stap);
  })();
 });
}

export function startTerugveeg({ouder='',inlog=false}={}){
 // v = de vinger die bezig is. bezig = een scherm schuift weg of veert terug; dan telt geen enkele tik. ronde telt op als de
 // pagina verlaten wordt: wat er dan nog liep, raakt niets meer aan als de browser ze later terugzet.
 let v=null,bezig=false,inBeeld=null,stilTot=0,omhoog=false,geveegd=false,ronde=0;

 // ---- waar de klant vandaan kwam ----------------------------------------------------------------------------------
 // Elk adres in de geschiedenis onthoudt zelf van welke pagina de klant kwam. Kwam hij er met een knop terug, dan niet:
 // dan ligt die pagina dieper, en brengt een veeg hem naar het tabblad waar dit scherm bij hoort.
 function noteer(terug){
  const nu=plek(hier()),soort=performance.getEntriesByType('navigation')[0]?.type;
  if(TABS.includes(nu))schrijf(TABBLADEN,naarTab(lees(TABBLADEN),nu,{terug:terug||soort==='back_forward'}));
  if(terug||soort!=='navigate'||history.state?.mdkVan!==undefined)return;
  const vorig=lees(VORIG);
  try{history.replaceState({...history.state,mdkVan:vorig?.adres||'',mdkNaam:vorig?.naam||''},'');}catch{/* dan is het vorige scherm het tabblad */}
 }
 if(!inlog)noteer(false);
 addEventListener('pagehide',()=>{
  const nu=plek(hier());
  if(!inlog){schrijf(VORIG,omhoog?null:{adres:hier(),naam:TABS.includes(nu)?tabNaam(nu):document.querySelector('main h1')?.textContent.trim()||''});if(!inBeeld)bewaarVorm();}
  // Het scherm is al weggeschoven: de volgende pagina verschijnt zacht en schuift niet nog eens.
  if(geveegd)try{sessionStorage.setItem(SLEUTEL,'');}catch{/* dan schuift ze gewoon */}
  ronde+=1;inBeeld?.wis();inBeeld=null;laatLos();bezig=false;
 });
 addEventListener('pageshow',event=>{if(!event.persisted)return;omhoog=geveegd=false;if(!inlog)noteer(true);});

 // ---- wat er weg moet -----------------------------------------------------------------------------------------------
 function maakPlan(doel){
  const laag=doel.closest(LAAG);
  if(laag){
   const knop=knopIn(laag,VAN_BLAD);
   if(laag.matches(BLIJFT)||knop?.disabled)return null;
   const terug=knop?.matches('.blad-terug'),onder=terug&&knop.dataset.onder?document.getElementById(knop.dataset.onder):null;
   const stap=onder?.matches(LAAG)&&matchMedia(STAP_MAX).matches,binnen=Boolean(terug&&!knop.dataset.onder);
   return {laag,knop,binnen,vraagt:laag.hasAttribute('data-vraagt'),teken:()=>stap?stapWeg(laag,onder):binnen?inhoudWeg(laag,knopNaam(knop)):bladWeg(laag)};
  }
  // Ligt er een blad open en is dit er geen deel van (een melding bijvoorbeeld), dan niets.
  const main=document.querySelector('main');
  if(!main||document.querySelector(LAAG))return null;
  const knop=knopIn(main,VAN_PAGINA);
  if(knop)return knop.disabled?null:{main,knop,vraagt:main.hasAttribute('data-vraagt'),teken:()=>paginaWeg(main,inlog?'':knopNaam(knop),knop.pathname?knop.pathname+knop.search:'')};
  if(inlog)return null;
  const nu=plek(hier());
  if(nu===VANDAAG)return null;
  let adres,naam;
  if(TABS.includes(nu)||location.pathname===ouder){adres=vorigeTab(lees(TABBLADEN));naam=tabNaam(adres);}
  else{
   adres=vorigScherm(history.state?.mdkVan,hier());naam=adres?history.state.mdkNaam||'':tabNaam(ouder);adres||=ouder;
   if(!adres)return null;
  }
  return {main,adres,teken:()=>paginaWeg(main,naam,adres)};
 }

 // ---- weg ermee -------------------------------------------------------------------------------------------------------
 // Drukt op de knop, zoals de klant zelf. Geeft true als de pagina daardoor verlaten wordt.
 function druk({knop,laag}){
  if(!knop){if(laag.dispatchEvent(new Event('cancel',{cancelable:true})))laag.close?.();return false;}
  let vertrekt=false;
  const naKlik=event=>{
   const link=event.target.closest?.('a[href]');
   if(!link)return;
   // Een pagina mag de klik zelf afhandelen (Progressie doet dat): ook dan komt er een andere pagina.
   if(event.defaultPrevented){vertrekt=link.pathname!==location.pathname;return;}
   vertrekt=true;
   // Was dat ook het vorige scherm in de geschiedenis, dan gaat de klant er echt naar terug, op de plaats waar hij stond.
   if(zelfdeScherm(history.state?.mdkVan,link.pathname+link.search)){event.preventDefault();history.back();}
  };
  addEventListener('click',naKlik);
  try{knop.click();}finally{removeEventListener('click',naKlik);}
  return vertrekt;
 }
 function naarAdres(adres){
  const tab=plek(adres);
  if(TABS.includes(tab))schrijf(TABBLADEN,naarTab(lees(TABBLADEN),tab,{terug:true}));
  if(zelfdeScherm(history.state?.mdkVan,adres))history.back();else location.href=adres;
  return true;
 }
 // Kijkt of er iets anders komt te staan in een deel van de pagina. tot(ms) wacht daarop, hoogstens zo lang. Gebeurt het
 // meteen bij de tik, dan is het klaar voor de browser opnieuw tekent.
 function volg(deel,telt){
  let anders=false,meld=null;
  const lees=lijst=>{if(lijst.some(wissel=>wissel.type!=='attributes'||wissel.attributeName==='hidden'))anders=true;};
  const kijk=new MutationObserver(lijst=>{lees(lijst);if(telt())meld?.(true);});
  kijk.observe(deel,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','class','open']});
  return {
   anders(){lees(kijk.takeRecords());return anders;},
   async tot(ms){
    const gelukt=telt()||await new Promise(klaar=>{const klok=setTimeout(()=>klaar(false),ms);meld=uit=>{clearTimeout(klok);klaar(uit);};});
    kijk.disconnect();return gelukt;
   },
   stop:()=>kijk.disconnect(),
  };
 }
 // Brengt de knop de klant naar een andere pagina (en niet naar een ander deel van deze)?
 const anderePagina=({adres,knop})=>Boolean(adres||(knop?.pathname&&knop.pathname!==location.pathname));
 async function voerUit(plan,beeld,geschoven){
  const {laag,main,binnen}=plan,mijn=ronde;let gelukt=false;
  if(laag){
   laag.classList.add('mdk-veeg-uit');
   const wissel=volg(laag,()=>!laag.isConnected||!laag.matches(LAAG)||(binnen&&wissel.anders()));
   druk(plan);gelukt=await wissel.tot(700);
  }else{
   geveegd=omhoog=true;
   const wissel=volg(main,()=>wissel.anders()),vertrekt=plan.knop?druk(plan):naarAdres(plan.adres);
   // Gaat de klant naar een andere pagina, dan blijft dit scherm weg tot ze er is.
   if(vertrekt){wissel.stop();await new Promise(klaar=>setTimeout(klaar,6000));}else gelukt=await wissel.tot(1500);
   await geschoven;
   if(mijn!==ronde)return;
   geveegd=false;
  }
  if(!gelukt)await schuif(beeld,beeld.einde,0,320);
  else if(inlog&&!rustig()){main.classList.add('mdk-veeg-in');main.addEventListener('animationend',()=>main.classList.remove('mdk-veeg-in'),{once:true});}
  beeld.wis();
  // De eigen beweging van een blad dat sluit, hoeft niet meer: het is al weg.
  if(laag){void laag.offsetWidth;laag.classList.remove('mdk-veeg-uit');}
 }
 async function los(geannuleerd,nu){
  const {plan,beeld,dx,punten}=v,tempo=snelheid(punten,nu),weg=!geannuleerd&&gaatWeg(dx,tempo,beeld.breedte),mijn=ronde;
  laatLos();bezig=true;
  try{
   if(weg&&!plan.vraagt){
    const tijd=duur(dx,tempo,beeld.einde),geschoven=schuif(beeld,dx,beeld.einde,tijd).then(()=>{stilTot=performance.now()+400;});
    // Een andere pagina moet nog binnenkomen: die vraagt de app al terwijl dit scherm wegschuift. Wel pas halverwege, als het
    // zo goed als weg is: een pagina die er meteen staat, zou de beweging anders afkappen.
    await (anderePagina(plan)?Promise.race([geschoven,new Promise(klaar=>setTimeout(klaar,tijd/2))]):geschoven);
    await voerUit(plan,beeld,geschoven);
   }else{
    await schuif(beeld,dx,0,320);beeld.wis();
    if(weg)druk(plan);
   }
  }finally{if(mijn===ronde){inBeeld=null;bezig=false;}}
 }

 // ---- de vinger -------------------------------------------------------------------------------------------------------
 // Iets anders wil de vinger zelf: een schuifknop, een grafiek waar je met je duim over schuift (data-schuif), de tijdsbalk van
 // een video, het streepje in een tekst (dat versleep je traag, een veeg gaat meteen), geselecteerde tekst, een lijst die opzij staat.
 function vanIemandAnders({doel,y,rand},na){
  if(doel.closest('input[type="range"],.mdk-navigation,[data-schuif]'))return true;
  // Wat er in een speler zit, ziet de pagina op een iPhone niet: onder de vinger ligt enkel de video. Dus telt waar hij begint.
  const speler=rand?null:doel.closest('video[controls]');
  if(speler&&opSpelerbalk(y,speler.getBoundingClientRect().bottom))return true;
  const veld=doel.closest('input,textarea');
  if(veld&&veld===document.activeElement&&veld.value&&na>VEEG.meteen)return true;
  if((getSelection()?.type==='Range'&&!document.activeElement?.matches('input,textarea'))||(visualViewport?.scale||1)>1.01)return true;
  for(let el=doel;el&&el!==document.body;el=el.parentElement)if(el.scrollLeft>0)return true;
  return false;
 }
 // Langs de linkerrand gaat een iPhone zelf een pagina terug. Ligt er een blad open, dan zou de klant dat helemaal kwijt zijn:
 // daar neemt de app de vinger over, en doet ze ook het tikken en het schuiven dat de browser dan niet meer doet.
 const schuiver=el=>{for(;el;el=el.parentElement)if(el.scrollHeight>el.clientHeight+1&&/auto|scroll/.test(getComputedStyle(el).overflowY))return el;return null;};
 function tik({x,y}){
  const el=document.elementFromPoint(x,y);if(!el)return;
  el.closest('input,textarea,select,button,a[href]')?.focus({preventScroll:true});
  el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window,clientX:x,clientY:y}));
 }
 function begin(event){
  // Staat er een video op volledig scherm (Android), dan is elke aanraking van de speler: de pagina eronder ziet niemand.
  if(document.fullscreenElement)return;
  if(bezig){stop(event);return;}
  // Een tweede vinger: een veeg die bezig is, trekt er zich niets van aan; anders is het geen veeg meer.
  if(v){if(v.plan)stop(event);else laatLos();return;}
  const vinger=event.changedTouches[0],doel=event.target?.closest?event.target:event.target?.parentElement;
  if(event.touches.length!==1||!vinger||!doel)return;
  const rand=vinger.clientX<VEEG.rand;
  if(rand){
   if(!document.querySelector(LAAG)&&!(inlog&&knopIn(document,['[data-veeg]'])))return;
   stop(event);
  }
  v={id:vinger.identifier,x:vinger.clientX,y:vinger.clientY,doel,rand,schuift:null,plan:null,beeld:null,gezien:null,van:0,dx:0,punten:[[event.timeStamp,vinger.clientX]]};
  // Verdwijnt het element onder de vinger (het werd opnieuw getekend), dan hoort alleen dat element nog waar hij is.
  doel.addEventListener('touchmove',beweeg,{passive:false});
  for(const soort of ['touchend','touchcancel'])doel.addEventListener(soort,einde);
 }
 function laatLos(){
  if(!v)return;
  v.doel.removeEventListener('touchmove',beweeg);
  for(const soort of ['touchend','touchcancel'])v.doel.removeEventListener(soort,einde);
  v=null;
 }
 const zelfde=event=>[...event.changedTouches].find(vinger=>vinger.identifier===v.id);
 function beweeg(event){
  if(!v||event===v.gezien)return;
  v.gezien=event;
  const vinger=zelfde(event);
  if(!vinger){if(v.plan)stop(event);return;}
  const dx=vinger.clientX-v.x,dy=vinger.clientY-v.y;
  if(v.schuift){v.schuift.el.scrollTop=v.schuift.van-dy;return;}
  if(!v.plan){
   const wat=richting(dx,dy);
   if(wat==='wacht')return;
   const plan=wat==='veeg'&&event.cancelable&&event.touches.length===1&&!vanIemandAnders(v,event.timeStamp-v.punten[0][0])?maakPlan(v.doel):null;
   if(!plan){
    const el=v.rand?schuiver(v.doel):null;
    if(el)v.schuift={el,van:el.scrollTop};else laatLos();
    return;
   }
   // De knop onder de vinger laat los (tik.js) en het toetsenbord gaat dicht.
   document.dispatchEvent(new Event('pointercancel'));document.activeElement?.blur?.();
   v.plan=plan;v.beeld=inBeeld=plan.teken();v.van=dx;
  }
  stop(event);
  v.dx=Math.max(0,dx-v.van);v.punten.push([event.timeStamp,vinger.clientX]);if(v.punten.length>12)v.punten.shift();
  v.beeld.zet(v.dx);
 }
 function einde(event){
  if(!v||!zelfde(event))return;
  const weg=event.type==='touchcancel';
  if(v.plan){stop(event);los(weg,event.timeStamp);return;}
  const vinger=v;laatLos();
  if(vinger.rand&&!vinger.schuift&&!weg)tik(vinger);
 }
 // De terugknop van een Android-toestel sluit een <dialog> vanzelf, maar kent de bladen niet die een laag in de pagina zijn:
 // die drukt hier op dezelfde knop, in plaats van de hele pagina te verlaten.
 function volgTerugknop(){
  if(typeof CloseWatcher!=='function'||!matchMedia('(pointer:coarse)').matches)return;
  let wacht=null;
  const lagen=()=>[...document.querySelectorAll('.modal-achter.actief,.modal-achtergrond.actief')];
  const kijk=()=>{
   const open=lagen().length>0;
   if(open&&!wacht){
    wacht=new CloseWatcher();
    wacht.onclose=()=>{
     wacht=null;const laag=lagen().find(x=>!x.inert)||lagen().at(-1),knop=laag&&knopIn(laag,VAN_BLAD);
     if(knop&&!knop.disabled)druk({laag,knop});
     kijk();
    };
   }else if(!open&&wacht){const oud=wacht;wacht=null;oud.destroy();}
  };
  new MutationObserver(kijk).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});
 }
 function luister(){
  document.addEventListener('touchstart',begin,{passive:false,capture:true});
  document.addEventListener('touchmove',beweeg,{passive:false,capture:true});
  document.addEventListener('touchend',einde,{passive:false,capture:true});
  document.addEventListener('touchcancel',einde,{capture:true});
  document.addEventListener('click',event=>{
   if(!event.target?.closest)return;
   omhoog=Boolean(event.target.closest('.terug,[data-veeg]'));
   // Een stap binnen dezelfde pagina (een deel van Progressie): daarna ligt dit scherm er niet meer.
   if(event.target.closest('main a[href]')?.pathname===location.pathname&&!bezig)bewaarVorm();
   // Wie net een stap wegveegde en al opnieuw tikt, sluit niet per ongeluk ook het blad eronder.
   if(event.isTrusted&&performance.now()<stilTot&&event.target.matches('dialog,.modal-achter,.modal-achtergrond')){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  volgTerugknop();
 }
 const stijl=document.createElement('link');stijl.rel='stylesheet';stijl.href='/assets/ui/terugveeg.css';
 stijl.addEventListener('load',luister,{once:true});document.head.append(stijl);
}
