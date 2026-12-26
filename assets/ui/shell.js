import './pwa.js';
import {t,taal,taalKlaar,locale} from './taal.js';
import {MENU_ICONEN} from './iconen.js';
// Whiteboard 31/10 (2e ronde): het tabblad Meer is weg; de pagina zelf blijft
// bereikbaar via de Account-kaart op de Vandaag-portal.
// 10/11: "Vraag je raak" (chat met het MDK Kompas) staat bewust niet in dit menu.
// 11/11: de ingang is een kaart op het beginscherm van een Kompas-lid, plus een link in het Kompas-gedeelte (kop
// van het datapaneel en de Kompas-pagina); de chatpagina zelf markeert het tabblad Vandaag.
// Meer is de vijfde tab (keuze van Maxime, 13/11/2026): uitloggen, metingen, coachfeedback, account en de toestemmingen.
// 22/12: het menu draagt de lijntekeningen van de tegels (assets/ui/iconen.js) in plaats van losse tekens.
const CLIENT_NAV=[['vandaag','Vandaag','/app/','vandaag'],['training','Training','/app/programma.html','training'],['voeding','Voeding','/app/voeding.html','voeding'],['progressie','Progressie','/app/progressie.html','progressie'],['meer','Meer','/app/meer.html','meer']];
// De beheeromgeving (27/11/2026): eigen navigatie, zelfde login als de coach. Alleen beheerders komen er binnen.
const BEHEER_NAV=[['klanten','Klanten','/beheer/','klanten'],['zaken','Zaken en coaches','/beheer/zaken.html','zaken'],['coach','Coachomgeving','/coach/','terug']];
const COACH_NAV=[['klanten','Klanten','/coach/','klanten'],['programmas','Programma’s','/coach/programmas.html','training'],['voedingsmiddelen','Voeding','/coach/voedingsmiddelen.html','voeding'],['oefeningen','Oefeningen','/coach/oefeningen.html','oefeningen'],['beheer','Account','/coach/beheer.html','account']];
export function escapeHtml(value=''){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function formatDate(iso){if(!iso)return '—';if(/^\d{4}-W\d{2}$/.test(String(iso)))return `Week ${String(iso).slice(6)} · ${String(iso).slice(0,4)}`;const d=new Date(String(iso).length===10?`${iso}T12:00:00Z`:iso);return Number.isNaN(+d)?'—':d.toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Brussels'});}
export function renderEmpty(title,detail=''){return `<div class="empty-state"><strong>${escapeHtml(title)}</strong>${detail?`<p>${escapeHtml(detail)}</p>`:''}</div>`;}
export function renderError(message){return `<div class="error-state" role="alert">${escapeHtml(message)}</div>`;}
export function toast(message,{error=false}={}){let el=document.getElementById('mdk-toasts');if(!el){el=document.createElement('div');el.id='mdk-toasts';el.setAttribute('aria-live','polite');document.body.append(el);}const item=document.createElement('p');item.className=`toast${error?' toast--error':''}`;item.textContent=message;el.append(item);setTimeout(()=>item.remove(),6000);}
// De balk en het menu als tekst. mountShell bouwt ze hiermee op; de klantpagina's dragen dezelfde tekst al in
// hun HTML (scripts/sync-klant-schil.mjs), zodat balk en menu er staan voor de scripts geladen zijn.
// De tekst van de klant-schil gaat door t() (assets/ui/taal.js): in het Nederlands blijft ze exact wat ze was. De
// coach-kant wordt niet vertaald.
export const brandbarHtml=coach=>`<a class="skip-link" href="#main-content">${coach?'Naar inhoud':t('Naar inhoud')}</a><span class="brandbar-kant"></span><a class="mdk-wordmark" aria-label="${coach?'MDK coach':t('MDK vandaag')}" href="${coach==='beheer'?'/beheer/':coach?'/coach/':'/app/'}"><img src="/assets/icons/logo-mdk.png" alt="" width="167" height="120" class="mdk-logo"><span>PERSONAL COACHING</span></a><span class="brandbar-kant brandbar-kant--rechts"><span class="workspace-label">${coach==='beheer'?'Beheer':coach?'Coach workspace':t('Jouw traject')}</span><span id="mdk-environment"></span></span>`;
export const navigatieHtml=(coach,active)=>(coach==='beheer'?BEHEER_NAV:coach?COACH_NAV:CLIENT_NAV).map(([key,label,url,icon])=>`<a href="${url}" ${key===active?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${MENU_ICONEN[icon]}</span><span>${coach?label:t(label)}</span></a>`).join('');
// De balk en het menu die al in de HTML staan, dragen Nederlandse tekst. Koos de klant Engels, dan krijgen ze hier
// hun vertaling; lang="en" zegt een schermlezer dat dit stuk Engels is, ook op een pagina die nog Nederlands is.
function vertaalSchil(brand,nav){
 const zet=(el,tekst)=>{if(el)el.textContent=tekst;};
 zet(brand.querySelector('.skip-link'),t('Naar inhoud'));
 brand.querySelector('.mdk-wordmark')?.setAttribute('aria-label',t('MDK vandaag'));
 zet(brand.querySelector('.workspace-label'),t('Jouw traject'));
 nav.setAttribute('aria-label',t('Hoofdnavigatie'));
 for(const a of nav.querySelectorAll('a')){const tab=CLIENT_NAV.find(([,,url])=>url===a.getAttribute('href'));if(tab)zet(a.querySelector('span:not(.nav-icon)'),t(tab[1]));}
 brand.lang=nav.lang=taal();
}
export async function mountShell({role='client',active='vandaag',title='',subtitle='',omgeving=''}={}){
 // De taalkeuze van de klant (19/11/2026): achteraf ingeladen, nooit aan de coach-kant. Eerst en meteen de taal van
 // het account (taal-account.js): wijkt die af van wat deze browser heeft, dan herlaadt de pagina één keer, zo vroeg
 // mogelijk. Daarnaast de twee knoppen voor rechtsboven in de balk (taalknop.js), die verderop hun plaats krijgen.
 const klant=!['coach','admin'].includes(role);
 if(klant)import('./taal-account.js').then(module=>module.volgAccountTaalEens()).catch(()=>{});
 const taalknop=klant?import('./taalknop.js').catch(()=>null):null;
 // De balk "Geen verbinding" (offline-balk.js): alleen bij de klant, achteraf ingeladen.
 // Het venster over AI (ai-keuze-eens.js) opent sinds 22/12/2026 niet meer hier, bij het openen van de app, maar pas
 // bij de eerste keer chat of een foto van eten (nr. 7 van de werklijst).
 if(klant)import('./offline-balk.js').then(module=>module.startOfflineBalk()).catch(()=>{});
 // Koos de klant Engels, dan eerst het woordenboek: wat hierna getekend wordt, staat dan meteen in de juiste taal.
 // In het Nederlands valt hier niets te wachten.
 if(taal()!=='nl')await taalKlaar();
 // Staan balk en menu al in de HTML (data-statisch), dan neemt de schil ze over in plaats van ze te bouwen.
 const vasteBalk=document.querySelector('.mdk-brandbar[data-statisch]'),vastMenu=document.querySelector('.mdk-navigation[data-statisch]');
 if(document.querySelector('.mdk-brandbar')&&!vasteBalk)return;
 const atmosphere=document.createElement('div');atmosphere.className='mdk-atmosphere';atmosphere.setAttribute('aria-hidden','true');atmosphere.innerHTML=Array.from({length:24},(_,i)=>`<i style="--x:${(i*37)%100}%;--duration:${18+i%7*3}s;--delay:-${i*2.7}s"></i>`).join('');
 if(vasteBalk)vasteBalk.after(atmosphere);else document.body.prepend(atmosphere);
 // omgeving 'beheer' (27/11/2026): de coach-schil met de navigatie van het beheer.
 const coach=['coach','admin'].includes(role)?(omgeving==='beheer'?'beheer':true):false;document.body.classList.add('mdk-shell',coach?'mdk-shell--coach':'mdk-shell--client');
 // Alleen in de klant-app: elke tik geeft een korte, zichtbare respons. Achteraf ingeladen en vrijblijvend,
 // net als het logo hieronder; de coach-kant laadt dit niet.
 if(!coach)import('./tik.js').then(({startTik})=>startTik()).catch(()=>{});
 // Terugvegen (terugveeg.js, 23/12/2026): een veeg naar rechts is één stap terug. ouder = het tabblad waar deze pagina bij hoort.
 if(!coach)import('./terugveeg.js').then(({startTerugveeg})=>startTerugveeg({ouder:CLIENT_NAV.find(([key])=>key===active)?.[2]})).catch(()=>{});
 const main=document.querySelector('main');if(main){main.classList.add('mdk-main');main.id||='main-content';if(!main.querySelector('h1')&&title){const h=document.createElement('header');h.className='page-heading';h.innerHTML=`<p class="eyebrow">${coach?'Coach workspace':'Personal coaching'}</p><h1>${escapeHtml(title)}</h1>${subtitle?`<p class="stil">${escapeHtml(subtitle)}</p>`:''}`;main.prepend(h);}}
 const brand=vasteBalk||document.createElement('header');
 if(vasteBalk)brand.removeAttribute('data-statisch');else{brand.className='mdk-brandbar';brand.innerHTML=brandbarHtml(coach);document.body.prepend(brand);}
 // Het merk in de balk draait mee. Achteraf ingeladen zodat het de opbouw niet ophoudt,
 // en afgeremd tot 30 beelden per seconde: dit staat op elke pagina en hoeft geen batterij
 // te kosten. Lukt het laden niet, dan blijft de platte afbeelding gewoon staan.
 import('./logo3d.js').then(({vervangLogo})=>vervangLogo(brand.querySelector('.mdk-logo'),{beeldsnelheid:30})).catch(()=>{});
 const nav=vastMenu||document.createElement('nav');
 if(vastMenu){
  // Het menu uit de HTML: alleen de actieve tab wordt nagelopen, voor het geval pagina en script verschillen.
  nav.removeAttribute('data-statisch');const actief=(coach==='beheer'?BEHEER_NAV:coach?COACH_NAV:CLIENT_NAV).find(([key])=>key===active)?.[2];
  nav.querySelectorAll('a').forEach(a=>{if(a.getAttribute('href')===actief)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 }else{nav.className='mdk-navigation';nav.setAttribute('aria-label',coach==='beheer'?'Beheernavigatie':coach?'Coachnavigatie':t('Hoofdnavigatie'));nav.innerHTML=navigatieHtml(coach,active);document.body.append(nav);}
 if(!coach&&taal()!=='nl')vertaalSchil(brand,nav);
 // De taalkeuze rechtsboven, in het rechtervak van de balk. De regel van de omgeving (leeg op de echte app) verhuist
 // daarvoor naar het linkervak, dat even breed is: zo blijft ze leesbaar naast de twee knoppen.
 if(!coach){
  const omgeving=brand.querySelector('#mdk-environment');if(omgeving)brand.querySelector('.brandbar-kant')?.append(omgeving);
  // Laadt de taalkeuze niet, dan verdwijnt ook haar plaatshouder uit de stijl (een leeg, verborgen vak).
  taalknop?.then(module=>{if(!module?.plaatsTaalknop(brand,{meld:tekst=>toast(tekst,{error:true})}))brand.querySelector('.brandbar-kant--rechts')?.insertAdjacentHTML('beforeend','<span class="taalknop" hidden></span>');}).catch(()=>{});
 }
 try{const vroeg=await Promise.resolve(globalThis.__mdkConfig).catch(()=>null);let c=vroeg&&typeof vroeg==='object'?vroeg:null;if(!c){const r=await fetch('/runtime-config.json',{cache:'no-store'});if(!r.ok)throw Error();c=await r.json();}const mode=c.mode;if(mode==='demo'){const banner=document.createElement('div');banner.className='demo-banner';banner.setAttribute('role','status');banner.textContent=t('DEMO · Fictieve testdata · Geen verbinding met je echte coachinggegevens');brand.after(banner);}document.getElementById('mdk-environment').textContent=({demo:'DEMO',local:t('LOKAAL · TESTDATA'),staging:''}[mode]??t('NIET VERBONDEN'));}catch{document.getElementById('mdk-environment').textContent=t('NIET VERBONDEN');}
}
