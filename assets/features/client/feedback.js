import {requireSession,listAllRecords,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError} from '../../ui/shell.js';
import {dagTekst} from '../../ui/datum.js';
// Taalkeuze (fase 3, 19/11/2026): de vaste tekst volgt de taal van de klant. Wat de coach schreef (de feedback en de
// volgende stap) wordt nooit vertaald.
import {t,vertaalPagina} from '../../ui/taal.js';
await mountShell({active:'meer'});const root=document.getElementById('content');
vertaalPagina(document);
// Elk bericht is een kaart met de dag erboven, het nieuwste eerst. Is er nog geen, dan zegt één zin dat, met een knop
// naar iets dat je wel kan doen (22/12/2026, nr. 5 van de werklijst).
const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);
const bericht=rij=>`<article class="meer-kaart coach-bericht"><h2>${e(hoofdletter(dagTekst(rij.log_date,today())))}</h2><p>${e(rij.data?.text||rij.data?.algemeen||'')}</p>${rij.data?.actions?`<div class="coach-stap"><h3>${t('Jouw volgende stap')}</h3><p>${e(rij.data.actions)}</p></div>`:''}</article>`;
const leeg=()=>`<p class="meer-uitleg">${t('Nog geen bericht. Schrijft je coach iets, dan lees je het hier.')}</p><a class="knop" href="/app/daglog.html">${t('Naar je dagboek')}</a>`;
async function load(){try{const s=await requireSession();if(!s)return;const rows=(await listAllRecords('feedback',{userId:s.user.id})).filter(r=>r.status==='published').sort((a,b)=>String(b.log_date).localeCompare(String(a.log_date)));root.innerHTML=rows.length?rows.map(bericht).join(''):leeg();}catch(err){root.innerHTML=renderError(err.message)+`<button id="retry" class="knop knop--stil">${t('Opnieuw proberen')}</button>`;document.getElementById('retry').onclick=load;}}
await load();
