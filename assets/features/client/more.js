import {requireSession,signOut,outbox,listAllRecords,saveRecord,getKenmerken,saveKenmerken,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import {AI_SCOPES,aiToestemmingUit,aiKeuze} from './consent-model.js';
import {GESLACHTEN,KENMERK_GRENZEN} from './kenmerken-model.js';
import {deelUit,deelNaam,meerRijen,leesHulp} from './meer-model.js';
import {laatsteFeedback} from './coach-blok.js';
import {VENSTER_TEKST} from '../../ui/ai-keuze-eens.js';
import {SKOOL_ADRES,privacyAdres} from '../../ui/adressen.js';
import {dagTekst} from '../../ui/datum.js';
import {t,taal,vertaalPagina} from '../../ui/taal.js';
await mountShell({active:'meer'});const root=document.getElementById('content');
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, kop) hier haar vertaling. Alle tekst hieronder
// gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst terug.
vertaalPagina(document);
// Sinds 22/12/2026 (nr. 22 van de werklijst): één rij per onderwerp. Hulp, Over jou en Wat het MDK’tje mag zien openen
// als deel van deze pagina, met een eigen adres. Dagboek staat op het beginscherm, Metingen bij Progressie, en de taal
// kiest de klant bovenaan elk scherm.
const deel=deelUit(location.search);
if(deel){
 document.getElementById('meer-titel').textContent=deelNaam(deel);document.getElementById('meer-terug').hidden=false;
 document.title=`${deelNaam(deel)} | MDK`;
}
document.documentElement.removeAttribute('data-deel');

// --- De rijen ---
function toonRijen(s){
 const gegevens={vandaag:today()};
 const rij=({sleutel,naam,regel,adres})=>`<a class="meer-rij" href="${adres}" data-rij="${sleutel}"><span class="meer-rij-tekst"><span class="meer-rij-naam">${e(naam)}</span><span class="meer-rij-regel">${e(regel)}</span></span><span class="meer-pijl" aria-hidden="true">›</span></a>`;
 function render(){
  const wachtend=outbox.pending(s.user.id).filter(entry=>!entry.saved);
  root.innerHTML=wachtendBlok(wachtend)+meerRijen(gegevens).map(kaart=>`<div class="meer-kaart">${kaart.map(rij).join('')}</div>`).join('')+`<button type="button" class="meer-uitloggen" id="signout"><span class="meer-rij-naam">${t('Uitloggen')}</span><span class="meer-rij-regel">${e(t('Je bent ingelogd als {email}',{email:s.email||s.user.email||''}))}</span></button>`;
  koppelWachtend(s,wachtend,render);
  document.getElementById('signout').onclick=async function(){
   if(wachtend.length&&!confirm(t('Er staat nog iets klaar om te versturen. Log je nu uit, dan gaat dat verloren. Toch uitloggen?')))return;
   this.disabled=true;try{await signOut();}catch(error){toast(error.message,{error:true});this.disabled=false;}
  };
 }
 render();
 // De onderregels worden ingevuld zodra de gegevens er zijn; lukt er een niet, dan blijft daar staan waar de rij over gaat.
 const vulAan=(vraag,zet)=>vraag.then(waarde=>{
  zet(waarde);
  for(const {sleutel,regel} of meerRijen(gegevens).flat()){const plek=root.querySelector(`[data-rij="${sleutel}"] .meer-rij-regel`);if(plek&&plek.textContent!==regel)plek.textContent=regel;}
 }).catch(()=>{});
 vulAan(listAllRecords('feedback',{userId:s.user.id}),rijen=>{gegevens.feedback=laatsteFeedback(rijen);});
 vulAan(getKenmerken(),kenmerken=>{gegevens.kenmerken=kenmerken;});
 vulAan(listAllRecords('consents',{userId:s.user.id}),rijen=>{gegevens.stand=aiToestemmingUit(rijen);});
}
// Wat zonder verbinding is ingevuld en nog niet verstuurd kon worden.
function wachtendBlok(wachtend){
 if(!wachtend.length)return '';
 const soort=entry=>entry.invalid?t('Onleesbaar concept'):entry.table==='workout_logs'?t('Training'):entry.table==='body_metrics'?t('Metingen'):entry.table==='daily_logs'?t('Dagboek'):t('Voeding');
 const wat=entry=>entry.invalid?t('Dit concept is niet meer te lezen.'):[dagTekst(entry.row?.log_date,today()),entry.row?.data?.workout_name||entry.row?.data?.items?.map(it=>it.name).join(', ')||''].filter(Boolean).join(', ');
 return `<section class="meer-wacht" aria-labelledby="meer-wacht-kop"><h2 id="meer-wacht-kop">${t('Nog niet verstuurd')}</h2><p>${t('Dit staat enkel op dit toestel. Verstuur het zodra je verbinding hebt.')}</p>${wachtend.map((entry,i)=>`<div class="meer-wacht-rij"><span class="meer-rij-tekst"><span class="meer-rij-naam">${soort(entry)}</span><span class="meer-rij-regel">${e(wat(entry))}</span></span><button type="button" class="knop knop--stil retry-pending" data-index="${i}">${entry.invalid?t('Verwijderen'):t('Versturen')}</button></div>`).join('')}</section>`;
}
function koppelWachtend(s,wachtend,render){
 root.querySelectorAll('.retry-pending').forEach(button=>button.onclick=async()=>{
  const entry=wachtend[Number(button.dataset.index)];
  if(entry.invalid){if(confirm(t('Dit concept verwijderen?'))){outbox.acknowledge(s.user.id,entry.key);render();}return;}
  button.disabled=true;
  try{await outbox.retry(s.user.id,entry.key);if(entry.table==='nutrition_logs'||entry.table==='body_metrics')outbox.acknowledge(s.user.id,entry.key);render();toast(t('Verstuurd en bewaard.'));}
  catch(error){toast(error.message,{error:true});button.disabled=false;}
 });
}

// --- Hulp: de vragen uit /data/hulp.json, daaronder mailen of de groep op Skool ---
async function toonHulp(){
 let hulp=null;
 function render(){
  const {vragen,mail}=leesHulp(hulp,taal());
  root.innerHTML=(hulp?`<div class="meer-kaart meer-vragen">${vragen.map(({vraag,antwoord})=>`<details class="meer-vraag"><summary><span class="meer-rij-naam">${e(vraag)}</span><span class="meer-pijl" aria-hidden="true">›</span></summary><div class="meer-antwoord">${antwoord.map(alinea=>`<p>${e(alinea)}</p>`).join('')}</div></details>`).join('')}</div>`:`${renderError(t('De vragen konden niet worden geladen. Kijk of je verbinding hebt en probeer opnieuw.'))}<button type="button" class="knop knop--stil" id="hulp-opnieuw">${t('Opnieuw proberen')}</button>`)+`<section class="meer-contact" aria-labelledby="meer-contact-kop"><h2 id="meer-contact-kop">${t('Staat je vraag er niet bij?')}</h2><a class="knop" id="hulp-mail" href="mailto:${e(mail)}">${t('Mail ons')}</a><p class="meer-mail">${e(mail)}</p><a class="knop knop--stil" id="hulp-skool" href="${SKOOL_ADRES}" target="_blank" rel="noopener">${t('Vraag het in de groep op Skool')}</a></section>`;
  const opnieuw=document.getElementById('hulp-opnieuw');if(opnieuw)opnieuw.onclick=()=>{opnieuw.disabled=true;laad();};
 }
 async function laad(){
  hulp=null;
  try{const antwoord=await fetch('/data/hulp.json');if(antwoord.ok){const data=await antwoord.json();if(leesHulp(data,taal()).vragen.length)hulp=data;}}catch{/* geen verbinding: de melding hieronder zegt het */}
  render();
 }
 await laad();
}

// --- Over jou: geslacht, geboortejaar en beroep (18/11/2026, beslissing Maxime). Invullen hoeft niet. ---
// Het geslacht kiest mee welk figuur de klant na zijn training ziet (lichaam-model.js) en welke vragen het dagboek kan
// stellen; de drie staan bij de kopie zonder naam van de gesprekken, als de klant die aan heeft staan.
async function toonOverJou(s){
 const melding=error=>{root.innerHTML=renderError(t(error.message))+`<button type="button" class="knop knop--stil" id="over-jou-opnieuw">${t('Opnieuw proberen')}</button>`;const knop=document.getElementById('over-jou-opnieuw');knop.onclick=()=>{knop.disabled=true;toonOverJou(s);};};
 let kenmerken,bewaard=null;
 try{[kenmerken,bewaard]=await Promise.all([getKenmerken(),listAllRecords('consents',{userId:s.user.id}).then(rijen=>aiToestemmingUit(rijen).mdktje_bewaren.aan).catch(()=>null)]);}
 catch(error){melding(error);return;}
 root.innerHTML=`<p class="meer-uitleg">${t('Dit hoeft niet. Je geslacht bepaalt welk figuur je na je training ziet en welke vragen je dagboek kan stellen.')}${bewaard?` ${t('Wat je hier invult, staat ook bij je bewaarde gesprekken met het MDK’tje, samen met je gewicht en zonder je naam.')}`:''}</p><form class="meer-kenmerken" id="kenmerken-form" novalidate><div class="kenmerken-rij"><div><label for="kenmerk-geslacht">${t('Geslacht')}</label><select id="kenmerk-geslacht"><option value="">${t('Zeg ik niet')}</option>${GESLACHTEN.map(([sleutel,naam])=>`<option value="${sleutel}"${kenmerken.geslacht===sleutel?' selected':''}>${t(naam)}</option>`).join('')}</select></div><div><label for="kenmerk-jaar">${t('Geboortejaar')}</label><input id="kenmerk-jaar" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="${e(kenmerken.geboortejaar??'')}"></div></div><label for="kenmerk-beroep">${t('Beroep')}</label><input id="kenmerk-beroep" type="text" maxlength="${KENMERK_GRENZEN.beroepTekens}" autocomplete="off" value="${e(kenmerken.beroep??'')}"><button type="submit" class="knop" id="kenmerken-bewaar">${t('Bewaren')}</button></form>`;
 document.getElementById('kenmerken-form').onsubmit=async gebeurtenis=>{
  gebeurtenis.preventDefault();
  const knop=document.getElementById('kenmerken-bewaar');if(knop.disabled)return;knop.disabled=true;
  try{
   await saveKenmerken({geslacht:document.getElementById('kenmerk-geslacht').value,geboortejaar:document.getElementById('kenmerk-jaar').value,beroep:document.getElementById('kenmerk-beroep').value});
   document.dispatchEvent(new CustomEvent('mdk:bewaard'));toast(t('Bewaard.'));
  }
  // De meldingen van dit formulier staan in het woordenboek; een andere fout blijft zoals ze binnenkomt.
  catch(error){toast(t(error.message),{error:true});}
  finally{knop.disabled=false;}
 };
}

// --- Wat het MDK’tje mag zien: de toestemmingen voor de AI-functies (13/11/2026, beslissing Maxime) ---
// Schakelaars die uit staan tot de klant ze aanzet. Elke keuze wordt een eigen regel in `consents`; de recentste telt.
// De schakelaars staan sinds 19/11/2026 bij elke klant: iedereen heeft de chat. De regel naast de schakelaar zegt wat
// hij doet en is ook wat bewaard wordt, altijd in het Nederlands uit consent-model.js. Geen uitleg ernaast (keuze van
// Maxime); wie meer wil weten, tikt op "Lees meer" en leest daar dezelfde volledige tekst als in het keuzevenster.
async function toonToestemmingen(s){
 let keuzeRijen=null,keuzeFout='';
 async function laad(){
  keuzeFout='';
  try{keuzeRijen=await listAllRecords('consents',{userId:s.user.id});}catch(error){keuzeRijen=null;keuzeFout=error.message;}
  render();
 }
 function render(){
  if(keuzeFout){
   root.innerHTML=`${renderError(keuzeFout)}<button type="button" class="knop knop--stil" id="toestemming-opnieuw">${t('Opnieuw proberen')}</button>`;
   const opnieuw=document.getElementById('toestemming-opnieuw');opnieuw.onclick=()=>{opnieuw.disabled=true;laad();};return;
  }
  const stand=aiToestemmingUit(keuzeRijen);
  root.innerHTML=`<div class="meer-kaart meer-toestemmingen">${AI_SCOPES.map(scope=>`<div class="schakel-rij"><span class="meer-rij-naam" id="toestemming-${scope.key}">${e(t(scope.title))}</span><button type="button" class="schakelaar" role="switch" aria-checked="${stand[scope.key].aan}" aria-labelledby="toestemming-${scope.key}" data-toestemming="${scope.key}"><span aria-hidden="true"></span></button></div>`).join('')}</div><details class="meer-leesmeer"><summary>${t('Lees meer')}</summary><p>${t(VENSTER_TEKST)}</p><p>${t('Bewaart MDK je gesprekken, dan staat daar ook bij wat je bij Over jou invulde, en je gewicht.')}</p><p><a href="${privacyAdres()}">${t('Privacybeleid')}</a></p></details>`;
  root.querySelectorAll('[data-toestemming]').forEach(knop=>knop.onclick=async()=>{
   // De schakelaar springt meteen om; lukt het bewaren niet, dan springt hij terug.
   const aan=knop.getAttribute('aria-checked')!=='true';
   knop.setAttribute('aria-checked',String(aan));knop.disabled=true;
   try{const bewaard=await saveRecord('consents',{user_id:s.user.id,data:aiKeuze(knop.dataset.toestemming,aan,crypto.randomUUID())});keuzeRijen=[bewaard,...(keuzeRijen||[])];}
   catch(error){knop.setAttribute('aria-checked',String(!aan));toast(error.message,{error:true});}
   finally{knop.disabled=false;}
  });
 }
 await laad();
}

try {
 const s=await requireSession();
 if(s)await ({hulp:toonHulp,'over-jou':toonOverJou,mdktje:toonToestemmingen}[deel]||toonRijen)(s);
}catch(error){root.innerHTML=renderError(error.message);}
