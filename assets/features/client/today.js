import {requireSession,getClientOverview,getKompasAccess,outbox,today} from '../../services/index.js';
import {verstuurWachtende,wachtenden,toonWachtrij} from './wachtrij.js';
import {standVanDeDag,dagKaarten} from './today-model.js';
import {availableProgram} from './program-availability.js';
import {mountShell,escapeHtml as e,renderError} from '../../ui/shell.js';
import {t,vertaalPagina} from '../../ui/taal.js';
import {coachBlokHtml,koppelCoachBlok,laatsteFeedback} from './coach-blok.js';
import {HOME_ICONEN,SKOOL_LOGO} from './home-iconen.js';
import {mdktjeSpeler} from '../../ui/mdktje.js';
import {kiesScenario,GEZIEN_SLEUTEL} from './mdktje-scenario.js';
// Het blok "Van je coach" staat sinds 18/11/2026 niet meer op het beginscherm (wens van Maxime: "het tekstvak
// feedback van de coach mag even uit, zodat je de andere velden iets groter kan maken"). De feedback staat nu
// bovenaan Progressie. Zet deze schakelaar op true om het blok hier weer te tonen.
const COACH_BLOK_OP_BEGINSCHERM=false;
const SKOOL_ADRES='https://www.skool.com/meer-dan-krachttraining-6412/about';
await mountShell({role:'client',active:'vandaag'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, welkom) hier haar vertaling. Alle tekst
// hieronder gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst terug.
vertaalPagina(document);
const root=document.getElementById('content');
let gebruiker=null,botje=null;
async function load(){
 botje?.stop();botje=null;
 root.innerHTML=`<p class="stil">${t('Je dag laden…')}</p>`;
 try{const s=await requireSession();if(!s)return;
 // Registraties die niet bij de server raakten (de verbinding viel weg), gaan nu eerst mee: zo telt de stand
 // van de dag ze al. Lukt het niet, dan staat er onderaan deze functie een regel met een knop.
 gebruiker=s.user.id;
 const wacht=await verstuurWachtende(outbox,gebruiker).catch(()=>({klaar:[],open:wachtenden(outbox,gebruiker)}));
 const name=s.profile?.voornaam||s.user.user_metadata?.voornaam;
 document.getElementById('groet').textContent=name?t('Welkom {naam}',{naam:name}):t('Welkom terug');
 // De Kompas-status mee in dezelfde ronde: de tegel "Jouw MDK’tje" is er voor elke klant (19/11/2026), maar alleen
 // een Kompas-lid kan er iets laten aanpassen. Lukt de lezing niet, dan staat de tegel er met de gewone ondertitel.
 const [o,kompas]=await Promise.all([getClientOverview(s.user.id),getKompasAccess(s.user.id).catch(()=>null)]);
 // De stand van de dag (13/11): het dagboek, de voeding en de training zeggen op hun kaart wat er vandaag al gedaan
 // is. De kaart Workouts gaat naar de programma's (vraag van Maxime, 19/11/2026); haar ondertitel zegt welke
 // workout de volgende is. Alleen schema's die de klant ook op de trainingspagina ziet, tellen mee.
 const kaart=dagKaarten(standVanDeDag({...o,programs:o.programs.filter(p=>availableProgram(p.data))},today()));
 // De opstelling van het beginscherm (18/11/2026, schets van Maxime "Opstelling app 2"): bovenaan een brede knop naar
 // Skool met het logo van Skool, daaronder tegels met een groot pictogram, het woord eronder en daaronder de
 // ondertitel: Workouts, Dagboek, Voeding en Jouw MDK’tje. Sinds 19/11/2026 (beslissing Maxime) heeft elke klant
 // het MDK’tje, dus altijd vier tegels. Voor wie in begeleiding is, kan het MDK’tje niets inplannen of aanpassen:
 // zijn ondertitel belooft dat dan ook niet. Het Kookboek staat niet meer op het beginscherm: het is een knop op
 // de voedingspagina (wens Maxime, 18/11).
 // De ondertitel van Workouts, Dagboek en Voeding komt uit today-model.js, al in de gekozen taal: de stand van
 // vandaag als er een is ("Vandaag ingevuld", de volgende workout, de kcal van de dag), anders de vaste omschrijving.
 // De naam van een workout is van de coach en wordt niet vertaald. Een vinkje in de hoek zegt wat vandaag al gedaan is.
 const lid=kompas?.enabled===true;
 const tegels=[['workouts','Workouts',kaart.workouts.href,kaart.workouts.detail,kaart.workouts.klaar],['dagboek','Dagboek',kaart.dagboek.href,kaart.dagboek.detail,kaart.dagboek.klaar],['voeding','Voeding',kaart.voeding.href,kaart.voeding.detail,false],['mdktje','Jouw MDK’tje','/app/vraag.html',lid?t('Stel je vraag of laat iets aanpassen'):t('Stel je vraag over voeding of training'),false]];
 const tegel=([soort,titel,href,ondertitel,klaar])=>`<a class="home-card home-tegel home-tegel--${soort}${klaar?' home-card--klaar':''}" href="${e(href)}">${soort==='mdktje'?'<span class="home-icoon" id="home-mdktje"></span>':`<span class="home-icoon">${HOME_ICONEN[soort]}</span>`}<strong>${e(t(titel))}</strong><small>${e(ondertitel)}</small>${klaar?'<span class="home-vink" aria-hidden="true">✓</span>':''}</a>`;
 const skool=`<a class="home-card home-breed home-breed--skool" href="${SKOOL_ADRES}" target="_blank" rel="noopener" aria-label="${e(t('Skool community'))}">${SKOOL_LOGO}<small>${e(t('Jouw tribe & coachingomgeving'))}</small></a>`;
 const coachBlok=COACH_BLOK_OP_BEGINSCHERM?coachBlokHtml(laatsteFeedback(o.feedback),{leeg:true}):'';
 // Na een workout: de bevestiging, met de nieuwe records van die training (door de workoutpagina klaargezet).
 const naWorkout=new URLSearchParams(location.search).get('workout')==='opgeslagen';
 let records=[];
 if(naWorkout){try{const bewaard=JSON.parse(sessionStorage.getItem('mdk2-workout-records')||'[]');sessionStorage.removeItem('mdk2-workout-records');if(Array.isArray(bewaard))records=bewaard.filter(r=>typeof r?.naam==='string'&&typeof r?.tekst==='string').slice(0,3);}catch{/* geen records te tonen */}}
 const recordBlok=records.length?`<a class="home-workout-records" href="/app/progressie.html">${records.map(r=>`<span><strong>${t('Nieuw record')}</strong>${e(r.naam.slice(0,80))} · ${e(r.tekst.slice(0,80))}</span>`).join('')}</a>`:'';
 root.innerHTML=`${naWorkout?`<p class="home-workout-confirmed" role="status">${t('✓ Workout afgerond en opgeslagen. Goed gewerkt.')}</p>${recordBlok}`:''}${coachBlok}<nav class="home-cards home-tegels" aria-label="${t('Jouw coaching')}">${skool}${tegels.map(tegel).join('')}</nav><p class="home-footer">${t('Persoonlijke coaching · Kleine stappen. Blijvend resultaat.')}</p>`;
 // Het MDK'tje op zijn kaart: 's ochtends met koffie, 's nachts in slaap, en één keer een animatie bij wat er net
 // gebeurde (een record, een workout, nieuwe feedback, de check-in ...). De keuze staat in mdktje-scenario.js;
 // wat hij vandaag al deed, staat in deze browser, zodat hij niet bij elk bezoek hetzelfde doet.
 const plek=document.getElementById('home-mdktje');
 if(plek){
  const sleutel=GEZIEN_SLEUTEL+gebruiker;let bewaard=null;
  try{bewaard=localStorage.getItem(sleutel);}catch{/* zonder opslag kiest hij elke keer opnieuw */}
  const keuze=kiesScenario({uur:new Date().getHours(),vandaag:today(),overzicht:o,naWorkout,records:records.length,gezien:bewaard});
  // Op de tegel is het MDK’tje het pictogram zelf: groot, met het woord eronder. De maat staat in home-tegels.css.
  botje=mdktjeSpeler({grootte:72,basis:keuze.basis});plek.replaceChildren(botje.element);
  if(keuze.eenmalig){botje.speel(keuze.eenmalig);try{localStorage.setItem(sleutel,JSON.stringify(keuze.gezien));}catch{/* dan speelt hij het een volgende keer opnieuw */}}
 }
 if(wacht.open.length){const blok=document.createElement('div');blok.className='melding melding--info';blok.id='home-wachtrij';blok.setAttribute('role','status');blok.style.margin='0 0 16px';root.prepend(blok);toonWachtrij(blok,wacht.open.length,load);}
 koppelCoachBlok();
 if(sessionStorage.getItem('mdk2-shared-meal')){const link=document.createElement('a');link.className='knop knop--stil';link.href='/app/maaltijden.html';link.textContent=t('Bekijk de maaltijd die met je gedeeld is');root.prepend(link);}

 }catch(err){root.innerHTML=renderError(err.message)+`<button class="knop knop--stil" id="retry">${t('Opnieuw proberen')}</button>`;document.getElementById('retry').onclick=load;}}
await load();
// Komt de verbinding terug terwijl er nog iets wacht, dan opnieuw.
addEventListener('online',()=>{if(gebruiker&&wachtenden(outbox,gebruiker).length)load();});
