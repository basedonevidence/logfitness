// Progressie (22/12/2026, werklijst nrs. 16 en 26): één pagina met een hoofdscherm en detailpagina's. Het hoofdscherm
// zegt in één zin hoe het gaat, met vier kaarten eronder; een tik op een kaart opent de rest. Dit bestand is de wijzer:
// welk deel bij welk adres hoort (?deel=gewicht), de terugknop, het venster en wat er staat zolang er geladen wordt.
// Wat een deel toont, staat in zijn eigen bestand (progressie-hoofd.js, progressie-gewicht.js, …).
//
// Een deel is een functie die haar gegevens leest en {html, klaar(root, signal), delen} teruggeeft. `signal` stopt zodra
// de klant naar een ander deel gaat: wat een deel aan de pagina hangt, verdwijnt dan mee. De naam van een deel staat
// hieronder; enkel een training noemt zichzelf ({titel}).
import {requireSession,today,bewaarVoorkeur} from '../../services/index.js';
import {mountShell,toast} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {bijTikNaast} from '../../ui/tik-naast.js';
import {t,taal} from '../../ui/taal.js';
import {PAGINA,plaatsVan,adresVan,ouderVan} from './progressie-detail-model.js';
import {maakBron} from './progressie-bron.js';
import {mislukt} from './progressie-tekst.js';
import {hoofdScherm} from './progressie-hoofd.js';
import {gewichtScherm,metingenScherm} from './progressie-gewicht.js';
import {krachtScherm,oefeningenScherm,recordsScherm,trainingenScherm,trainingScherm} from './progressie-kracht.js';
import {spierenScherm} from './progressie-spieren.js';
import {trainingenPerWeekScherm} from './progressie-training.js';
import {voedingScherm} from './progressie-voeding.js';
import {doelenScherm} from './progressie-doelen.js';
import {dagScherm} from './progressie-kalender.js';
import {dagboekScherm} from './progressie-paneel.js';
import {openDelen} from './progressie-delen.js';
import {koppelGrafieken} from './progressie-tik.js';
await mountShell({active:'progressie'});const root=document.getElementById('content'),dialoog=document.getElementById('oefening-venster');
const titel=document.querySelector('.prog-kop h1'),terug=document.querySelector('.prog-kop .terug'),deelKnop=document.querySelector('.prog-deel');
// progressie.html zelf draagt geen data-t (tests/taal.test.mjs, fase 1, legt dat vast). Daarom krijgt de vaste
// tekst van de pagina hier haar vertaling, en zegt de pagina zelf dat ze Engels is, zoals de andere vertaalde pagina's.
if(taal()!=='nl'){
 deelKnop.setAttribute('aria-label',t('Delen'));
 const laden=root.querySelector(':scope>.stil');if(laden)laden.textContent=t('Progressie laden…');
 for(const el of [document.querySelector('main'),dialoog])if(el)el.lang=taal();
 document.documentElement.lang=taal();
}

const SCHERMEN={
 '':[hoofdScherm,t('Progressie')],
 gewicht:[gewichtScherm,t('Gewicht')],'gewicht/metingen':[metingenScherm,t('Alle metingen')],
 kracht:[krachtScherm,t('Kracht')],'kracht/oefeningen':[oefeningenScherm,t('Alle oefeningen')],'kracht/records':[recordsScherm,t('Records')],'kracht/spieren':[spierenScherm,t('Spieren')],'kracht/trainingen':[trainingenScherm,t('Vorige trainingen')],'kracht/training':[trainingScherm,t('Training')],
 training:[trainingenPerWeekScherm,t('Training')],voeding:[voedingScherm,t('Voeding')],
 doelen:[doelenScherm,t('Jouw doelen')],dagboek:[dagboekScherm,t('Dagboek')],dag:[dagScherm,t('Kalender')],
};
const schermVan=({deel='',toon='',training=''})=>SCHERMEN[training?`${deel}/training`:toon?`${deel}/${toon}`:deel];

// ---- het venster -------------------------------------------------------------------------------------------------
const venster={
 vandaag:today,
 open(html,knop){
  dialoog.innerHTML=`<button type="button" class="dialog-sluit" data-sluit aria-label="${t('Sluiten')}">×</button>${html}`;
  dialoog.querySelector('[data-sluit]').onclick=()=>dialoog.close();
  dialoog.onclose=()=>{dialoog.removeAttribute('data-vraagt');if(knop?.isConnected)knop.focus({preventScroll:true});};
  dialoog.showModal();
  // Een schermlezer hoort waar het venster over gaat, en niet eerst de knop om het te sluiten.
  const kop=dialoog.querySelector('h2');if(kop){kop.tabIndex=-1;kop.focus({preventScroll:true});}
 },
 sluit(){if(dialoog.open)dialoog.close();},
};
koppelGrafieken();
// Een tik naast het venster, Escape en de terugknop van het toestel drukken op het kruisje: een formulier vraagt daar eerst of
// de klant wil stoppen. Een tik op de rand van het venster zelf doet niets. Escape bij een gekozen punt haalt eerst dat weg.
const drukKruisje=event=>{event.preventDefault();dialoog.querySelector('[data-sluit]').click();};
if(dialoog)bijTikNaast(dialoog,drukKruisje);
dialoog?.addEventListener('cancel',drukKruisje);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented&&dialoog?.open&&dialoog.contains(event.target))drukKruisje(event);});

// ---- een deel tonen ----------------------------------------------------------------------------------------------
let bron=null,plaats=plaatsVan(location.search,location.hash),diepte=history.state?.diepte||0,beurt=0,opruim=null;
const acties={
 // De klant verbergt de kaart Gewicht op zijn hoofdscherm, of zet ze terug. De keuze hoort bij zijn account.
 async gewichtVerbergen(aan,knop){
  if(knop)knop.disabled=true;
  try{await bewaarVoorkeur('gewicht_verborgen',aan);}
  catch(error){if(knop)knop.disabled=false;toast(error.message,{error:true});return;}
  bron.vergeet('overzicht');
  if(plaats.deel)ga({deel:''},{vervang:true,richting:-1});else await toon();
 },
 // Een andere dag op de kalender is geen stap verder: enkel het adres volgt, zodat herladen dezelfde dag toont.
 verplaats(naar){plaats=naar;try{history.replaceState({...history.state},'',adresVan(naar));}catch{/* te veel stappen kort na elkaar */}},
 // Het blad met de deelkaarten: vanaf het pictogram bovenaan, of vanaf een kleine kaart op het hoofdscherm (`soort`).
 async delen(knop,soort){
  knop.disabled=true;
  try{await openDelen({bron,vandaag:today(),venster,knop,soort});}
  catch(error){toast(error.message,{error:true});}
  finally{knop.disabled=false;}
 },
};
// richting: 1 dieper, -1 terug, 0 ter plaatse. y en focus: waar de klant stond toen hij dit scherm verliet.
async function toon({richting=0,y=0,focus='',eerste=false}={}){
 const mijn=++beurt,nu=plaats;
 opruim?.abort();const sein=opruim=new AbortController();
 // Wat al opgehaald is, staat er meteen. Duurt het langer, dan maakt het vorige scherm plaats voor de laadtekst.
 const wacht=setTimeout(()=>{if(mijn===beurt){zetKop(nu);root.innerHTML=`<p class="stil">${t('Progressie laden…')}</p>`;}},eerste?60000:160);
 let scherm;
 try{scherm=await schermVan(nu)[0]({plaats:nu,bron,vandaag:today(),venster,acties,ververs:()=>toon()});}
 catch(error){scherm={html:mislukt(error),klaar:()=>{document.getElementById('opnieuw').onclick=()=>toon();}};}
 finally{clearTimeout(wacht);}
 if(mijn!==beurt)return;
 zetKop(nu,scherm);
 root.innerHTML=scherm.html;scherm.klaar?.(root,sein.signal);
 if(richting)vloeiWissel(root,richting);
 scrollTo(0,y);
 if(eerste)return;
 // Een schermlezer hoort waar hij is; wie terugkomt, staat weer op de rij waar hij op tikte.
 const rij=focus&&[...root.querySelectorAll('a[href]')].find(a=>a.getAttribute('href')===focus);
 (rij||titel).focus({preventScroll:true});
}
function zetKop(nu,scherm={}){
 // "Alle spieren" staat bij Kracht en op het hoofdscherm: de knop terug brengt de klant naar waar hij vandaan kwam.
 const ouder=nu.toon&&history.state?.van===PAGINA?{deel:''}:ouderVan(nu),naam=scherm.titel||schermVan(nu)[1];
 terug.hidden=!ouder;
 if(ouder){terug.textContent=schermVan(ouder)[1];terug.href=adresVan(ouder);}
 titel.textContent=naam;titel.classList.toggle('prog-lang',naam.length>13);
 deelKnop.hidden=!scherm.delen;
 document.title=`${naam} | MDK`;
}

// ---- van deel naar deel ------------------------------------------------------------------------------------------
// Elk deel heeft zijn eigen adres in de geschiedenis: de terugknop van de browser en een veeg terug werken vanzelf.
history.scrollRestoration='manual';
const hier=()=>adresVan(plaats),onthoud=extra=>{try{history.replaceState({...history.state,y:scrollY,...extra},'');}catch{/* te veel stappen kort na elkaar */}};
addEventListener('pagehide',()=>onthoud());
// De pagina van de app waar de klant vandaan kwam toen hij Progressie opende.
const vorigePagina=(()=>{try{return new URL(document.referrer).pathname;}catch{return '';}})();
function ga(naar,{vervang=false,richting=1,focus=''}={}){
 if(vervang)history.replaceState({diepte},'',adresVan(naar));
 else{onthoud({focus});history.pushState({diepte:++diepte,van:hier()},'',adresVan(naar));}
 plaats=naar;return toon({richting});
}
addEventListener('popstate',event=>{
 const vorige=hier(),stap=event.state?.diepte||0,richting=stap<diepte?-1:1;
 diepte=stap;plaats=plaatsVan(location.search,location.hash);venster.sluit();
 if(vorige!==hier())toon({richting,y:event.state?.y||0,focus:event.state?.focus||''});
});
document.addEventListener('click',event=>{
 if(event.defaultPrevented||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 const link=event.target.closest?.('a[href]');
 if(!link||link.origin!==location.origin||link.target)return;
 if(link.pathname!==PAGINA){
  // "‹ Training" of "‹ Voeding" (?van=): kwam de klant daar net vandaan, dan is dat één stap terug en staat hij weer waar
  // hij was. Anders is het een gewone link.
  if(link===terug&&!diepte&&history.length>1&&link.pathname===vorigePagina){event.preventDefault();history.back();}
  return;
 }
 event.preventDefault();
 const naar=plaatsVan(link.search,link.hash);
 // Wie van Training of Voeding kwam, blijft dat binnen hetzelfde deel.
 if(plaats.van&&naar.deel===plaats.deel)naar.van=plaats.van;
 const adres=adresVan(naar);
 if(adres===hier()){scrollTo({top:0,behavior:'smooth'});return;}
 // "‹ Progressie" is dezelfde stap terug als de knop van de browser, als de klant daar vandaan kwam. Kwam hij van een
 // andere pagina, dan komt het hoofdscherm in de plaats, en brengt de knop van de browser hem naar die pagina.
 if(link===terug){if(history.state?.van===adres)history.back();else ga(naar,{vervang:true,richting:-1});return;}
 ga(naar,{richting:naar.deel?1:-1,focus:link.getAttribute('href')});
});
deelKnop.addEventListener('click',()=>acties.delen(deelKnop));
// Terug uit het geheugen van de browser (de klant voegde net een meting toe): de cijfers opnieuw halen.
addEventListener('pageshow',event=>{if(event.persisted&&bron){bron.vergeet();toon({y:scrollY});}});

// De kop zegt meteen waar de klant is; tot dan bleef ze leeg als het adres een deel opent (assets/ui/overgang.js).
zetKop(plaats);document.documentElement.removeAttribute('data-deel');
async function start(){
 try{const sessie=await requireSession();if(!sessie)return;bron=maakBron(sessie.user.id);}
 catch(error){root.innerHTML=mislukt(error);document.getElementById('opnieuw').onclick=start;return;}
 await toon({y:history.state?.y||0,eerste:true});
 bron.warmOp();
}
await start();
