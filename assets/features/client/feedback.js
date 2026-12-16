import {requireSession,listAllRecords} from '../../services/index.js';
import {mountShell,escapeHtml as e,formatDate,renderEmpty,renderError} from '../../ui/shell.js';
// Taalkeuze (fase 3, 19/11/2026): de vaste tekst volgt de taal van de klant. Wat de coach schreef (de feedback en de
// volgende stap) wordt nooit vertaald.
import {t,vertaalPagina} from '../../ui/taal.js';
await mountShell({active:'meer'});const root=document.getElementById('content');
vertaalPagina(document);
async function load(){try{const s=await requireSession();if(!s)return;const rows=(await listAllRecords('feedback',{userId:s.user.id})).filter(r=>r.status==='published');root.innerHTML=rows.length?rows.map(r=>`<article class="coach-message"><p class="eyebrow">${formatDate(r.log_date)}</p><p>${e(r.data?.text||r.data?.algemeen||'')}</p>${r.data?.actions?`<p class="coach-action"><strong>${t('Jouw volgende stap')}</strong><br>${e(r.data.actions)}</p>`:''}</article>`).join(''):renderEmpty(t('Nog geen gedeelde feedback.'),t('Zodra je coach feedback publiceert, vind je die hier.'));}catch(err){root.innerHTML=renderError(err.message)+`<button id="retry" class="knop knop--stil">${t('Opnieuw proberen')}</button>`;document.getElementById('retry').onclick=load;}}
await load();
