// Het blok "Van je coach": de laatste gedeelde feedback, afgekapt tot een paar regels met "Lees verder".
// Tot 18/11/2026 stond het bovenaan het beginscherm; op vraag van Maxime staat het nu op Progressie en is het
// beginscherm er (voorlopig) zonder, zodat de kaarten daar meer plaats krijgen. Het beginscherm kan het blok weer
// tonen met de schakelaar COACH_BLOK_OP_BEGINSCHERM in today.js.
import {escapeHtml as e,formatDate} from '../../ui/shell.js';
// Taalkeuze (fase 2, 18/11/2026): de vaste tekst van het blok volgt de taal van de klant. Wat de coach schreef (de
// feedback en de volgende stap) wordt nooit vertaald.
import {t} from '../../ui/taal.js';

// De recentste gepubliceerde feedback uit een lijst (de lijst komt met de nieuwste eerst).
export const laatsteFeedback=rijen=>(Array.isArray(rijen)?rijen:[]).filter(rij=>rij?.status==='published').sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date)))[0]||null;

// `leeg`: wat er staat als er nog geen feedback gedeeld is; zonder `leeg` komt er dan geen blok.
export function coachBlokHtml(feedback,{leeg=false}={}){
 if(!feedback)return leeg?`<section class="home-coach home-coach--leeg" aria-label="${t('Van je coach')}"><p class="eyebrow">${t('Van je coach')}</p><p>${t('Je coach kijkt met je mee. Nieuwe feedback verschijnt hier zodra die gedeeld is.')}</p></section>`:'';
 return `<section class="home-coach" aria-label="${t('Van je coach')}"><div class="home-coach-kop"><p class="eyebrow">${t('Van je coach')} · ${e(formatDate(feedback.log_date))}</p><a class="action-link" href="/app/feedback.html">${t('Alle feedback')}</a></div><p class="home-coach-tekst" id="home-coach-tekst">${e(feedback.data?.text||feedback.data?.algemeen||'')}</p>${feedback.data?.actions?`<p class="coach-action"><strong>${t('Jouw volgende stap')}</strong><span class="coach-action-tekst" id="home-coach-actie">${e(feedback.data.actions)}</span></p>`:''}<button type="button" class="home-coach-meer" id="home-coach-meer" aria-expanded="false" aria-controls="home-coach-tekst home-coach-actie" hidden>${t('Lees verder')}</button></section>`;
}

// Lange feedback wordt op drie regels afgekapt, de volgende stap op twee; de knop verschijnt alleen als er echt meer is.
export function koppelCoachBlok(){
 const tekst=document.getElementById('home-coach-tekst'),actie=document.getElementById('home-coach-actie'),meer=document.getElementById('home-coach-meer');
 const afgekapt=el=>Boolean(el)&&el.scrollHeight>el.clientHeight+2;
 if(tekst&&meer&&(afgekapt(tekst)||afgekapt(actie)||afgekapt(actie?.parentElement))){meer.hidden=false;meer.onclick=()=>{const open=tekst.parentElement.classList.toggle('open');meer.setAttribute('aria-expanded',String(open));meer.textContent=open?t('Minder'):t('Lees verder');};}
}
