import {requireSession,listAllRecords,saveRecord,exportMijnGegevens,verwijderMijnAccount,signOut,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError} from '../../ui/shell.js';
import {datumTekst,dagVanTijd} from '../../ui/datum.js';
import {CONSENT_SCOPES,AI_SCOPES,consentState,consentEvent} from './consent-model.js';
// Taalkeuze (fase 3, 19/11/2026): alle vaste tekst van deze pagina gaat door t(); in het Nederlands geeft die exact
// de Nederlandse tekst terug. De teksten van de toestemmingen (consent-model.js) blijven in het Nederlands in de code
// staan en worden bij het tonen vertaald; wat bewaard wordt, is zoals voorheen de Nederlandse tekst. Een tekst uit
// een eerdere registratie die niet (meer) in het woordenboek staat, blijft staan zoals ze bewaard is.
import {t,locale} from '../../ui/taal.js';
import {vertaalVasteTekst} from './vaste-tekst.js';
// Sinds 22/12/2026 (nr. 22 van de werklijst) in dezelfde vorm als Meer: eerst wat je hier komt doen (wachtwoord,
// downloaden, verwijderen), dan waarvoor je gegevens dienen, en je eerdere keuzes achter een tik.
const root=document.getElementById('account-content');
let session,rows=[],historyLimit=20;
const dagVan=iso=>datumTekst(dagVanTijd(iso),today());
const stamp=iso=>iso?t('{datum}, {uur}',{datum:dagVan(iso),uur:new Date(iso).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'})}):t('Datum onbekend');
// De stand van één onderwerp in een eerdere registratie.
const keuzeTekst=(row,key)=>row.data?.[key]==='ja'?t('Toegestaan'):row.data?.[key]==='nee'?(row.data?.withdrawn_scopes?.includes(key)?t('Ingetrokken'):t('Niet toegestaan')):t('Niet gekozen');
// Waar de klant koos, in gewone woorden. Van een andere app of een oude registratie staat er wat er toen bij bewaard is.
const waar=row=>({'app-account':t('Gekozen bij Account en gegevens.'),'app-meer':t('Gekozen bij Meer.'),'app-chat':t('Gekozen in de chat met je MDK’tje.'),'app-keuzevenster':t('Gekozen in het venster over AI.')})[row.data?.bron]||row.data?.context||t('Waar je dit koos, is niet bewaard.');
// Wat de klant las toen hij koos: waar het was, de tekst zelf en de versie, zoals ze toen bewaard zijn.
const toenHtml=(row,teksten)=>`<details class="meer-leesmeer"><summary>${t('Wat je toen las')}</summary><p>${e(waar(row))}</p>${teksten}<p class="consent-meta">${e(t('Versie {versie}',{versie:row.data?.versie||t('onbekend')}))}</p></details>`;
// Een keuze die de klant met een schakelaar, in de chat of in het venster over AI maakte: alleen wat er toen stond.
const aiKeuzeHtml=row=>`<article class="consent-event"><h3>${e(stamp(row.created_at))}</h3>${AI_SCOPES.filter(scope=>['ja','nee'].includes(row.data?.[scope.key])).map(scope=>`<p>${e(t(row.data?.scope_text?.[scope.key]||scope.title))}: <strong>${row.data[scope.key]==='ja'?t('Aan'):t('Uit')}</strong></p>`).join('')}${toenHtml(row,row.data?.venster_tekst?`<p class="scope-text">${e(t(row.data.venster_tekst))}</p>`:'')}</article>`;
const keuzeHtml=row=>`<article class="consent-event"><h3>${e(stamp(row.created_at))}</h3>${CONSENT_SCOPES.map(scope=>`<p>${t(scope.title)}: <strong>${keuzeTekst(row,scope.key)}</strong></p>`).join('')}${toenHtml(row,CONSENT_SCOPES.map(scope=>`<p class="scope-text"><strong>${t(scope.title)}</strong><br>${e(row.data?.scope_text?.[scope.key]?t(row.data.scope_text[scope.key]):t('De tekst van toen is niet bewaard.'))}</p>`).join(''))}</article>`;
function renderHistory(open=false){
 if(!rows.length)return '';
 return `<details class="consent-history"${open?' open':''}><summary><h2>${t('Je eerdere keuzes')}</h2><span class="meer-pijl" aria-hidden="true">›</span></summary>${rows.slice(0,historyLimit).map(row=>row.data?.type==='ai-toestemming'?aiKeuzeHtml(row):keuzeHtml(row)).join('')}${historyLimit<rows.length?`<button type="button" id="consent-more" class="knop knop--stil">${t('Meer tonen')}</button>`:''}</details>`;
}
function render(message=''){
 const state=consentState(rows),nu=({label,row})=>row?t('Nu: {stand}, sinds {datum}',{stand:t(label).toLowerCase(),datum:dagVan(row.created_at)}):t(label);
 root.setAttribute('aria-busy','false');
 root.innerHTML=`${renderGegevens()}<section class="account-keuzes" aria-labelledby="keuzes-kop"><h2 id="keuzes-kop">${t('Waarvoor je gegevens dienen')}</h2><p class="meer-uitleg">${t('Je kiest voor elk apart, en je kan je keuze altijd veranderen.')}</p><form id="consent-form">${CONSENT_SCOPES.map(scope=>`<fieldset class="consent-scope"><legend>${t(scope.title)}</legend><p>${e(t(scope.text))}</p><p class="consent-state">${e(nu(state[scope.key]))}</p><div class="consent-choices"><label><input type="radio" name="${scope.key}" value="ja" ${state[scope.key].value==='ja'?'checked':''} required>${t('Ik geef toestemming')}</label><label><input type="radio" name="${scope.key}" value="nee" ${state[scope.key].value==='nee'?'checked':''} required>${t('Geen toestemming')}</label></div></fieldset>`).join('')}<button class="knop" type="submit" id="consent-save">${t('Keuzes bewaren')}</button><div id="consent-message" class="consent-save-message" role="status">${e(message)}</div></form></section>${renderHistory()}`;
 function bindHistory(){document.getElementById('consent-more')?.addEventListener('click',()=>{historyLimit+=20;root.querySelector('.consent-history').outerHTML=renderHistory(true);bindHistory();});}
 bindHistory();bindGegevens();
 document.getElementById('consent-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=document.getElementById('consent-save'),message=document.getElementById('consent-message');if(button.disabled)return;
  const form=new FormData(event.currentTarget),choices=Object.fromEntries(CONSENT_SCOPES.map(({key})=>[key,form.get(key)]));
  // De melding van het model staat in het woordenboek; de registratie zelf blijft in het Nederlands.
  let data;try{data=consentEvent(choices,state,crypto.randomUUID());}catch(error){message.innerHTML=renderError(t(error.message));return;}
  button.disabled=true;button.textContent=t('Bewaren…');message.textContent='';
  try{
   const saved=await saveRecord('consents',{user_id:session.user.id,data});
   rows=[saved,...rows];render(t('Je keuzes zijn bewaard.'));
  }catch(error){
   // A lost response is not proof of failure. Read the audit event before allowing a new write.
   try{rows=await listAllRecords('consents',{userId:session.user.id});const saved=rows.find(row=>row.data?.client_event_id===data.client_event_id);if(saved){render(t('Je keuzes zijn bewaard.'));return;}}
   catch{message.innerHTML=renderError(t('We weten niet of je keuzes bewaard zijn. Kijk of je verbinding hebt en laad ze opnieuw.'))+`<button type="button" id="consent-reload" class="knop knop--stil">${t('Opnieuw laden')}</button>`;document.getElementById('consent-reload').onclick=load;button.textContent=t('Keuzes bewaren');return;}
   render();for(const {key} of CONSENT_SCOPES){const input=document.querySelector(`input[name="${key}"][value="${choices[key]}"]`);if(input)input.checked=true;}document.getElementById('consent-message').innerHTML=renderError(t('Je keuzes zijn niet bewaard. {fout}',{fout:error.message}));
  }
 });
}
// Je gegevens (26/11/2026, AVG art. 15, 17 en 20): alles downloaden en het account verwijderen; het wachtwoord staat er
// sinds 22/12/2026 bij. Verwijderen vraagt eerst het woord VERWIJDER in een veld: dat kan niet per ongeluk.
const rij=(naam,regel)=>`<span class="meer-rij-tekst"><span class="meer-rij-naam">${naam}</span><span class="meer-rij-regel">${regel}</span></span><span class="meer-pijl" aria-hidden="true">›</span>`;
const renderGegevens=()=>`<div class="meer-kaart account-gegevens"><a class="meer-rij" id="wachtwoord-kiezen" href="/app/login.html?wachtwoord=kiezen">${rij(t('Wachtwoord'),t('Instellen of wijzigen'))}</a><button type="button" class="meer-rij" id="gegevens-download">${rij(t('Mijn gegevens downloaden'),t('Alles wat van jou in de app staat, in één bestand'))}</button><div><button type="button" class="meer-rij" id="account-weg" aria-expanded="false" aria-controls="account-weg-stap">${rij(t('Account verwijderen'),t('Je account en je gegevens in de app'))}</button><div id="account-weg-stap" hidden><p>${t('Je account en je gegevens in de app worden gewist. Dat kan je niet terugdraaien.')}</p><label for="account-weg-woord">${t('Typ VERWIJDER')}</label><input id="account-weg-woord" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="knop knop--stil knop--gevaar" id="account-weg-definitief" disabled>${t('Definitief verwijderen')}</button></div></div></div><div id="gegevens-melding" class="account-melding" role="status"></div>`;
function bindGegevens(){
 const melding=document.getElementById('gegevens-melding');
 const download=document.getElementById('gegevens-download');
 download.onclick=async()=>{
  if(download.disabled)return;download.disabled=true;melding.textContent='';
  try{
   const data=await exportMijnGegevens();
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download=`mdk-gegevens-${data.gemaakt.slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  }catch(error){melding.innerHTML=renderError(t(error.message));}
  finally{download.disabled=false;}
 };
 const weg=document.getElementById('account-weg'),stap=document.getElementById('account-weg-stap'),woord=document.getElementById('account-weg-woord'),definitief=document.getElementById('account-weg-definitief');
 weg.onclick=()=>{stap.hidden=!stap.hidden;weg.setAttribute('aria-expanded',String(!stap.hidden));if(!stap.hidden)woord.focus();};
 woord.oninput=()=>{definitief.disabled=woord.value.trim().toUpperCase()!=='VERWIJDER';};
 definitief.onclick=async()=>{
  if(definitief.disabled)return;definitief.disabled=true;melding.textContent='';
  try{await verwijderMijnAccount('VERWIJDER');try{await signOut();}catch{/* het account bestaat niet meer */}location.replace('/app/login.html');}
  catch(error){melding.innerHTML=renderError(t(error.message));definitief.disabled=false;}
 };
}
async function load(){root.setAttribute('aria-busy','true');root.innerHTML=`<p class="stil">${t('Je instellingen laden…')}</p>`;try{rows=await listAllRecords('consents',{userId:session.user.id});render();}catch(error){root.setAttribute('aria-busy','false');root.innerHTML=renderError(error.message)+`<button class="knop knop--stil" id="account-retry">${t('Opnieuw proberen')}</button>`;document.getElementById('account-retry').onclick=load;}}
await mountShell({active:'meer'});
// De vaste tekst van de pagina (titel, kop, laadtekst) krijgt bij Engels hier haar vertaling. De pagina zelf draagt
// geen data-t: tests/taal.test.mjs eist dat van app/account.html.
vertaalVasteTekst(document,[document.querySelector('main')]);
try{session=await requireSession();if(session){document.getElementById('account-identity').textContent=session.email||session.user.email;await load();}}catch(error){root.innerHTML=renderError(error.message);root.setAttribute('aria-busy','false');}
