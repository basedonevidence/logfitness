// De kaart "Jouw hoofddoel" op Vandaag, gelijk aan de twee apps (HoofddoelKaart in BeginScherm.swift, 23/12/2026): één
// doel heel groot, en daaronder hoogstens drie kleine doelen van de dag of de week. De coach kiest ze per klant. De
// cijfers rekent de server uit (actie doelen, `beginscherm`; regels in assets/services/beginscherm-doelen.js); dit
// bestand maakt er opmaak van. Een tik opent Progressie. De schakelaar staat in today.js.
import {t,getal} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {MENU_ICONEN,HOME_ICONEN} from '../../ui/iconen.js';
import {waardeTekst} from './doelen-kaart.js';

const WANDELAAR='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><circle cx="13.2" cy="3.9" r="1.9"/><path d="M12.4 8.6 10.8 14l3.4 2.9 1.2 4.6M10.8 14l-1.2 4-2.9 3.2M8 12.4l.9-3 3.5-.8 2.2 2.9 2.8 1"/></svg>';
const ICOON={stappen:WANDELAAR,voeding:MENU_ICONEN.voeding,workouts:MENU_ICONEN.training,checkin:HOME_ICONEN.dagboek};
const NAAM={gewicht:()=>t('Gewicht'),vet:()=>t('Vetpercentage'),spier:()=>t('Spiermassa'),workouts:()=>t('Trainingen'),stappen:()=>t('Stappen')};
const NAAM_KLEIN={stappen:()=>t('Stappen'),voeding:()=>t('Voeding'),workouts:()=>t('Training'),checkin:()=>t('Dagboek')};
const heel=n=>getal(n,{maximumFractionDigits:0});
const leeg=n=>n===null||n===undefined;

const naamVan=d=>d.soort==='oefening'?String(d.naam||t('Oefening')):NAAM[d.soort]?.()??String(d.soort??'');
// Onder het cijfer: wat er gemeten is, zonder datum.
export function watTekst(d){
 if(leeg(d.huidig))return t('{doel}: nog niets gelogd',{doel:naamVan(d)});
 return d.soort==='workouts'?t('Trainingen dit jaar'):d.soort==='gewicht'?t('Huidig'):naamVan(d);
}
// Met de richting erbij: "-2,8 kg te gaan".
export function teGaan(d){
 if(leeg(d.huidig))return '';
 if(d.richting==='gehaald')return t('Doel gehaald');
 return leeg(d.rest)?'':t('{rest} te gaan',{rest:(d.richting==='omlaag'?'-':'+')+waardeTekst(d.rest,d.eenheid)});
}
// Onder een klein cijfer: "van 10.000", "van 2.300 kcal", "van 4 deze week", "vandaag".
export function achterTekst(d){
 const week=d.soort==='workouts'||d.soort==='checkin';
 if(leeg(d.doel))return week?t('deze week'):d.soort==='voeding'?t('kcal vandaag'):t('vandaag');
 const doel=heel(d.doel);
 return d.soort==='voeding'?t('van {doel} kcal',{doel}):week?t('van {doel} deze week',{doel}):t('van {doel}',{doel});
}

const balk=(deel,soort)=>`<span class="doelkaart-balk doelkaart-balk--${soort}"><i style="width:${Math.round(100*(deel||0))}%"></i></span>`;
const kopHtml=()=>`<span class="doelkaart-kop">${t('Jouw hoofddoel')} <span aria-hidden="true">›</span></span>`;
function hoofdHtml(d){
 const links=leeg(d.huidig)?`<span class="doelkaart-leeg">${e(watTekst(d))}</span>`:`<span class="doelkaart-cijfer">${e(waardeTekst(d.huidig,d.eenheid))}</span><span class="doelkaart-wat">${e(watTekst(d))}</span>`;
 return `<span class="doelkaart-hoofd"><span class="doelkaart-links">${links}</span><span class="doelkaart-rechts"><span class="doelkaart-doel"><i>${t('Doel')}</i> ${e(waardeTekst(d.doel,d.eenheid))}</span>${teGaan(d)?`<span class="doelkaart-rest">${e(teGaan(d))}</span>`:''}${leeg(d.deel)?'':balk(d.deel,'hoofd')}</span></span>`;
}
// Niets geladen is geen nul: dan staat er "Nog niets".
const kleinWaarde=d=>leeg(d.huidig)?t('Nog niets'):heel(d.huidig);
const kleinHtml=d=>`<span class="doelkaart-klein"><span class="doelkaart-waarde">${ICOON[d.soort]||''}<b>${e(kleinWaarde(d))}</b></span><span class="doelkaart-achter">${e(achterTekst(d))}</span>${leeg(d.doel)?'':balk(d.deel,'klein')}</span>`;

// `stand` is het deel `beginscherm` van de server. `kcal` is wat er vandaag op de tegel Voeding staat: daar telt ook mee
// wat nog op verbinding wacht. Het woord bij een klein doel staat niet op het scherm; een schermlezer hoort het wel.
export function doelkaartHtml(stand,{kcal=null}={}){
 const hoofd=stand?.hoofddoel||null,klein=(Array.isArray(stand?.klein)?stand.klein:[]).map(d=>d.soort==='voeding'&&kcal!==null?{...d,huidig:kcal,deel:d.doel>0?Math.max(0,Math.min(1,kcal/d.doel)):null}:d);
 const zonder=t('Je hebt nog geen doel. Zet er een bij Progressie.');
 const label=[t('Jouw hoofddoel'),...(hoofd?[leeg(hoofd.huidig)?'':waardeTekst(hoofd.huidig,hoofd.eenheid),watTekst(hoofd),`${t('Doel')} ${waardeTekst(hoofd.doel,hoofd.eenheid)}`,teGaan(hoofd)]:[zonder]),...klein.flatMap(d=>[NAAM_KLEIN[d.soort]?.()??d.soort,kleinWaarde(d),achterTekst(d)])].filter(Boolean).join(', ');
 return `<a class="home-card home-breed doelkaart" href="/app/progressie.html" aria-label="${e(label)}">${kopHtml()}${hoofd?hoofdHtml(hoofd):`<span class="doelkaart-leeg doelkaart-leeg--stil">${zonder}</span>`}${klein.length?`<span class="doelkaart-rij">${klein.map(kleinHtml).join('')}</span>`:''}</a>`;
}

// Zolang de cijfers onderweg zijn, houdt de kaart haar plaats vrij, zodat de tegels eronder niet verspringen. Hoe hoog
// ze vorige keer was, onthoudt het toestel (zoals `mdk2-begin-kaart-hoogte` op de iPhone).
export const HOOGTE_SLEUTEL='mdk2-begin-kaart-hoogte',HOOGTE_EERST=236;
const opslag=()=>{try{return localStorage;}catch{return null;}};
export function bewaardeHoogte(plek=opslag()){
 let n=0;try{n=Number(plek?.getItem(HOOGTE_SLEUTEL));}catch{/* geen opslag */}
 return Number.isFinite(n)&&n>=80&&n<=600?Math.round(n):HOOGTE_EERST;
}
export const doelkaartPlek=(hoogte=bewaardeHoogte())=>`<div class="home-card home-breed doelkaart doelkaart--laadt" style="min-height:${hoogte}px" aria-hidden="true">${kopHtml()}</div>`;

// De stijl hoort bij de kaart en komt pas mee als de kaart er is. Klaar zodra ze geladen is, en hoogstens anderhalve seconde later.
const STIJL='/assets/features/client/home-doelkaart.css';
export function laadStijl(doc=document){
 if(doc.querySelector(`link[href="${STIJL}"]`))return Promise.resolve();
 const blad=Object.assign(doc.createElement('link'),{rel:'stylesheet',href:STIJL});
 return new Promise(klaar=>{blad.onload=blad.onerror=klaar;setTimeout(klaar,1500);doc.head.append(blad);});
}

// Past het grote cijfer niet op zijn regel, dan krimpt het, tot 55 % van zijn maat.
export function pasCijfer(kaart){
 const cijfer=kaart?.querySelector('.doelkaart-cijfer');
 if(!cijfer)return;
 cijfer.style.fontSize='';
 const plaats=cijfer.clientWidth,nodig=cijfer.scrollWidth;
 if(plaats>0&&nodig>plaats)cijfer.style.fontSize=`${Math.max(.55,plaats/nodig)*parseFloat(getComputedStyle(cijfer).fontSize)}px`;
}
// Vult de vrijgehouden plaats. Zonder stand (de eerste keer zonder verbinding) valt ze weg.
export function vulDoelkaart(plek,stand,opties){
 if(!plek?.isConnected)return null;
 if(!stand){plek.closest('.met-doelkaart')?.classList.remove('met-doelkaart');plek.remove();return null;}
 const mal=document.createElement('template');mal.innerHTML=doelkaartHtml(stand,opties);
 const kaart=mal.content.firstElementChild;plek.replaceWith(kaart);
 const bewaar=()=>{if(kaart.offsetHeight)try{opslag()?.setItem(HOOGTE_SLEUTEL,String(kaart.offsetHeight));}catch{/* dan de vaste hoogte */}};
 pasCijfer(kaart);bewaar();
 // Het lettertype kan later komen, en het toestel kan draaien: dan opnieuw passen en de hoogte bijhouden.
 document.fonts?.ready?.then(()=>pasCijfer(kaart));
 // Pas in de volgende tel: wie de maat verandert terwijl ze gemeten wordt, krijgt een foutmelding van de browser.
 let breed=kaart.offsetWidth;
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>requestAnimationFrame(()=>{if(kaart.offsetWidth!==breed){breed=kaart.offsetWidth;pasCijfer(kaart);}bewaar();})).observe(kaart);
 return kaart;
}
