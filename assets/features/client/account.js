import {requireSession,listAllRecords,saveRecord,exportMijnGegevens,verwijderMijnAccount,signOut} from '../../services/index.js';
import {mountShell,escapeHtml as e,formatDate,renderEmpty,renderError} from '../../ui/shell.js';
import {CONSENT_SCOPES,CONSENT_VERSION,SOURCE_VERSION,AI_SCOPES,consentState,consentEvent} from './consent-model.js';
// Taalkeuze (fase 3, 19/11/2026): alle vaste tekst van deze pagina gaat door t(); in het Nederlands geeft die exact
// de Nederlandse tekst terug. De teksten van de toestemmingen (consent-model.js) blijven in het Nederlands in de code
// staan en worden bij het tonen vertaald; wat bewaard wordt, is zoals voorheen de Nederlandse tekst. Een tekst uit
// een eerdere registratie die niet (meer) in het woordenboek staat, blijft staan zoals ze bewaard is.
import {t,locale} from '../../ui/taal.js';
import {vertaalVasteTekst} from './vaste-tekst.js';
const root=document.getElementById('account-content');
let session,rows=[],historyLimit=20;
const stamp=iso=>iso?`${formatDate(iso)} · ${new Date(iso).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'})}`:t('Datum onbekend');
const versieRegel=row=>`<p class="consent-meta">${e(t('Versie {versie} · {bron}',{versie:row.data?.versie||t('onbekend'),bron:row.data?.bron||t('bron niet vastgelegd')}))}</p>`;
// De stand van één onderwerp in een eerdere registratie.
const keuzeTekst=(row,key)=>row.data?.[key]==='ja'?t('Toegestaan'):row.data?.[key]==='nee'?(row.data?.withdrawn_scopes?.includes(key)?t('Ingetrokken'):t('Niet toegestaan')):t('Niet geregistreerd');
// Een keuze die de klant op de pagina Meer maakte (een schakelaar voor een AI-functie): alleen wat er toen stond.
const aiKeuzeHtml=row=>`<article class="consent-event"><h3>${e(stamp(row.created_at))}</h3>${AI_SCOPES.filter(scope=>['ja','nee'].includes(row.data?.[scope.key])).map(scope=>`<p>${e(t(row.data?.scope_text?.[scope.key]||scope.title))}: <strong>${row.data[scope.key]==='ja'?t('Aan'):t('Uit')}</strong></p>`).join('')}${versieRegel(row)}</article>`;
function renderHistory(){
 return `<section class="consent-history"><h2>${t('Je keuzes door de tijd')}</h2>${rows.length?rows.slice(0,historyLimit).map(row=>row.data?.type==='ai-toestemming'?aiKeuzeHtml(row):`<article class="consent-event"><h3>${e(stamp(row.created_at))}</h3>${CONSENT_SCOPES.map(scope=>`<p>${t(scope.title)}: <strong>${keuzeTekst(row,scope.key)}</strong></p>`).join('')}${versieRegel(row)}<details><summary>${t('Context en geregistreerde tekst')}</summary><p>${e(t(row.data?.context||'Deze eerdere registratie bevat geen contexttekst.'))}</p>${CONSENT_SCOPES.map(scope=>`<p class="scope-text"><strong>${t(scope.title)}</strong><br>${e(t(row.data?.scope_text?.[scope.key]||'De exacte tekst is niet bij deze eerdere registratie opgeslagen.'))}</p>`).join('')}</details></article>`).join(''):renderEmpty(t('Nog geen keuzes geregistreerd.'),t('Je kunt beide onderwerpen hieronder afzonderlijk instellen.'))}${historyLimit<rows.length?`<button type="button" id="consent-more" class="knop knop--stil">${t('Meer geschiedenis tonen')}</button>`:''}</section>`;
}
function render(message=''){
 const state=consentState(rows);root.setAttribute('aria-busy','false');
 root.innerHTML=`<p class="account-intro">${t('Je kiest afzonderlijk waarvoor je gegevens gebruikt mogen worden. Kies ‘Geen toestemming’ om een eerdere toestemming in te trekken. Je eerdere keuzes blijven in je geschiedenis staan.')}</p><form id="consent-form">${CONSENT_SCOPES.map(scope=>`<fieldset class="consent-scope"><legend>${t(scope.title)}</legend><p>${e(t(scope.text))}</p><p class="consent-state">${t('Geregistreerd: {stand}',{stand:t(state[scope.key].label)})}${state[scope.key].row?` · ${e(stamp(state[scope.key].row.created_at))}`:''}</p><div class="consent-choices"><label><input type="radio" name="${scope.key}" value="ja" ${state[scope.key].value==='ja'?'checked':''} required>${t('Ik geef toestemming')}</label><label><input type="radio" name="${scope.key}" value="nee" ${state[scope.key].value==='nee'?'checked':''} required>${t('Geen toestemming')}</label></div></fieldset>`).join('')}<button class="knop" type="submit" id="consent-save">${t('Mijn keuzes opslaan')}</button><div id="consent-message" class="consent-save-message" role="status">${e(message)}</div></form>${renderHistory()}${renderGegevens()}<a class="account-link" href="/app/meer.html">${t('Terug naar Meer')}</a>`;
 function bindHistory(){document.getElementById('consent-more')?.addEventListener('click',()=>{historyLimit+=20;root.querySelector('.consent-history').outerHTML=renderHistory();bindHistory();});}
 bindHistory();bindGegevens();
 document.getElementById('consent-form').addEventListener('submit',async event=>{
  event.preventDefault();const button=document.getElementById('consent-save'),message=document.getElementById('consent-message');if(button.disabled)return;
  const form=new FormData(event.currentTarget),choices=Object.fromEntries(CONSENT_SCOPES.map(({key})=>[key,form.get(key)]));
  // De melding van het model staat in het woordenboek; de registratie zelf blijft in het Nederlands.
  let data;try{data=consentEvent(choices,state,crypto.randomUUID());}catch(error){message.innerHTML=renderError(t(error.message));return;}
  button.disabled=true;button.textContent=t('Keuzes opslaan…');message.textContent='';
  try{
   const saved=await saveRecord('consents',{user_id:session.user.id,data});
   rows=[saved,...rows];render(t('Je keuzes zijn opgeslagen.'));
  }catch(error){
   // A lost response is not proof of failure. Read the audit event before allowing a new write.
   try{rows=await listAllRecords('consents',{userId:session.user.id});const saved=rows.find(row=>row.data?.client_event_id===data.client_event_id);if(saved){render(t('Je keuzes zijn opgeslagen.'));return;}}
   catch{message.innerHTML=renderError(t('Opslaan is niet bevestigd en je huidige status kon niet opnieuw worden opgehaald. Controleer je verbinding en herlaad de status voordat je opnieuw opslaat.'))+`<button type="button" id="consent-reload" class="knop knop--stil">${t('Status opnieuw laden')}</button>`;document.getElementById('consent-reload').onclick=load;button.textContent=t('Wacht op statuscontrole');return;}
   render();for(const {key} of CONSENT_SCOPES){const input=document.querySelector(`input[name="${key}"][value="${choices[key]}"]`);if(input)input.checked=true;}document.getElementById('consent-message').innerHTML=renderError(t('Je wijziging is niet bevestigd: {fout}. Controleer je keuzes en probeer opnieuw.',{fout:error.message}));
  }
 });
}
// Je gegevens (26/11/2026, AVG art. 15, 17 en 20): het privacybeleid, alles downloaden en het account verwijderen.
// Verwijderen vraagt eerst het woord VERWIJDER in een veld: dat kan niet per ongeluk.
const renderGegevens=()=>`<section class="account-gegevens" aria-labelledby="gegevens-kop"><h2 id="gegevens-kop">${t('Je gegevens')}</h2><a class="knop knop--stil" href="/privacy.html">${t('Privacybeleid')}</a><button type="button" class="knop knop--stil" id="gegevens-download">${t('Mijn gegevens downloaden')}</button><button type="button" class="knop knop--stil knop--gevaar" id="account-weg">${t('Account verwijderen')}</button><div id="account-weg-stap" hidden><label for="account-weg-woord">${t('Typ VERWIJDER')}</label><input id="account-weg-woord" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="knop knop--gevaar" id="account-weg-definitief" disabled>${t('Definitief verwijderen')}</button></div><div id="gegevens-melding" role="status"></div></section>`;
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
 const stap=document.getElementById('account-weg-stap'),woord=document.getElementById('account-weg-woord'),definitief=document.getElementById('account-weg-definitief');
 document.getElementById('account-weg').onclick=()=>{stap.hidden=false;woord.focus();};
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
