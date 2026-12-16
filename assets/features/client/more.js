import {requireSession,signOut,outbox,listAllRecords,saveRecord,getKenmerken,saveKenmerken} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import {AI_SCOPES,aiToestemmingUit,aiKeuze} from './consent-model.js';
import {GESLACHTEN,KENMERK_GRENZEN} from './kenmerken-model.js';
import {t,taal,zetTaal,vertaalPagina,TALEN,TAALNAMEN} from '../../ui/taal.js';
await mountShell({active:'meer'});const root=document.getElementById('content');
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, kop) hier haar vertaling. Alle tekst hieronder
// gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst terug.
vertaalPagina(document);
try {
 const s=await requireSession();
 if(s){
  // Weekreflectie, schema en dagboek-archief staan bewust niet in dit menu (schema via Training, archief via de check-in).
  const links=[[t('Dagelijkse check-in'),t('Slaap, energie, herstel en je dag'),'/app/daglog.html'],[t('Metingen'),t('Gewicht en lichaamssamenstelling'),'/app/metingen.html'],[t('Coachfeedback'),t('Persoonlijke feedback en acties'),'/app/feedback.html'],[t('Account en gegevens'),t('Je toestemming, je gegevens downloaden of verwijderen'),'/app/account.html'],[t('Privacybeleid'),t('Welke gegevens, waarom en hoe lang'),'/privacy.html']];
  // De toestemmingen voor de AI-functies (13/11/2026, beslissing Maxime): schakelaars op deze pagina, standaard
  // aan. Elke keuze wordt een eigen regel in `consents`; de recentste telt. De schakelaars van het MDK’tje staan
  // sinds 19/11/2026 bij elke klant: iedereen heeft de chat. Geen uitleg: de regel naast de schakelaar zegt wat
  // hij doet. In het Engels leest de klant de vertaling van die regel; de keuze zelf wordt bewaard met de
  // Nederlandse tekst uit consent-model.js.
  let keuzeRijen=null,keuzeFout='',kenmerken=null;
  function toestemmingen(){
   if(keuzeFout)return `<section class="meer-toestemmingen" aria-label="${t('Toestemmingen')}"><p class="eyebrow">${t('Toestemmingen')}</p>${renderError(keuzeFout)}<button type="button" class="knop knop--stil" id="toestemming-opnieuw">${t('Opnieuw proberen')}</button></section>`;
   if(!keuzeRijen)return '';
   const stand=aiToestemmingUit(keuzeRijen);
   return `<section class="meer-toestemmingen" aria-label="${t('Toestemmingen')}"><p class="eyebrow">${t('Toestemmingen')}</p>${AI_SCOPES.map(scope=>`<div class="data-row schakel-rij"><span class="row-title" id="toestemming-${scope.key}">${e(t(scope.title))}</span><button type="button" class="schakelaar" role="switch" aria-checked="${stand[scope.key].aan}" aria-labelledby="toestemming-${scope.key}" data-toestemming="${scope.key}"><span aria-hidden="true"></span></button></div>`).join('')}</section>`;
  }
  async function laadToestemmingen(){
   keuzeFout='';
   try{
    keuzeRijen=await listAllRecords('consents',{userId:s.user.id});
   }catch(error){keuzeRijen=null;keuzeFout=error.message;}
   if(!keuzeFout)kenmerken=await getKenmerken().catch(()=>null);
   render();
  }
  // Over jou (18/11/2026, beslissing Maxime): geslacht, geboortejaar en beroep. Ze staan bij de kopie zonder naam van
  // de gesprekken met het MDK’tje, dus het blok is er voor elke klant die die schakelaar aan heeft staan (tot
  // 19/11/2026 alleen voor een Kompas-lid). Invullen hoeft niet. Laden de gegevens niet (de tabel bestaat nog niet),
  // dan blijft het blok weg.
  function overJou(){
   if(!kenmerken||!keuzeRijen||!aiToestemmingUit(keuzeRijen).mdktje_bewaren.aan)return '';
   return `<section class="meer-kenmerken" aria-label="${t('Over jou')}"><p class="eyebrow">${t('Over jou')}</p>${t('<p class="stil">Vul je dit in, dan staat het bij je bewaarde gesprekken, samen met je gewicht en zonder je naam. Het hoeft niet.</p>')}<form id="kenmerken-form" novalidate><div class="kenmerken-rij"><div><label for="kenmerk-geslacht">${t('Geslacht')}</label><select id="kenmerk-geslacht"><option value="">${t('Zeg ik niet')}</option>${GESLACHTEN.map(([sleutel,naam])=>`<option value="${sleutel}"${kenmerken.geslacht===sleutel?' selected':''}>${t(naam)}</option>`).join('')}</select></div><div><label for="kenmerk-jaar">${t('Geboortejaar')}</label><input id="kenmerk-jaar" type="text" inputmode="numeric" maxlength="4" placeholder="1990" autocomplete="off" value="${e(kenmerken.geboortejaar??'')}"></div></div><label for="kenmerk-beroep">${t('Beroep')}</label><input id="kenmerk-beroep" type="text" maxlength="${KENMERK_GRENZEN.beroepTekens}" autocomplete="off" value="${e(kenmerken.beroep??'')}"><button type="submit" class="knop knop--stil" id="kenmerken-bewaar">${t('Bewaren')}</button></form></section>`;
  }
  // Taal (18/11/2026): Nederlands of Engels. Nederlands is de standaard; de keuze staat in deze browser en de pagina
  // herlaadt in de gekozen taal. De namen van de talen staan elk in hun eigen taal en worden niet vertaald.
  function taalBlok(){
   return `<section class="meer-taal" aria-label="${t('Taal')}"><p class="eyebrow">${t('Taal')}</p><div class="taal-keuze">${TALEN.map(code=>`<button type="button" class="knop knop--stil taal-knop" data-taal="${code}" lang="${code}" aria-pressed="${code===taal()}">${TAALNAMEN[code]}</button>`).join('')}</div></section>`;
  }
  function render(){
   const pending=outbox.pending(s.user.id).filter(entry=>!entry.saved);
   root.innerHTML=`${pending.length?`<section><h2>${t('Wacht op bevestiging')}</h2><p class="stil">${t('Deze registraties zijn lokaal bewaard. Probeer opnieuw zodra je verbinding hebt.')}</p>${pending.map((entry,i)=>`<div class="data-row"><div class="row-main"><strong>${entry.invalid?t('Onleesbaar concept'):entry.table==='workout_logs'?t('Workout'):entry.table==='body_metrics'?t('Metingen'):t('Voeding')} · ${e(entry.row?.log_date||'')}</strong><p class="row-detail">${e(entry.invalid?t('Dit lokale concept kan niet worden hersteld.'):entry.row?.data?.workout_name||entry.row?.data?.items?.map(it=>it.name).join(', ')||t('Registratie'))}</p></div><button class="knop knop--stil retry-pending" style="width:auto;margin:0" data-index="${i}">${entry.invalid?t('Concept verwijderen'):t('Opnieuw versturen')}</button></div>`).join('')}</section>`:''}`+links.map(([title,detail,url])=>`<a class="data-row" href="${url}"><div class="row-main"><div class="row-title">${title}</div><p class="row-detail">${detail}</p></div><span aria-hidden="true">↗</span></a>`).join('')+toestemmingen()+overJou()+taalBlok()+`<section class="account-actions"><p class="eyebrow">${t('Account')}</p><p class="stil">${e(s.email||s.user.email)}</p><a class="knop knop--stil" id="wachtwoord-kiezen" href="/app/login.html?wachtwoord=kiezen">${t('Wachtwoord instellen of wijzigen')}</a><button class="knop knop--stil" id="signout">${t('Uitloggen')}</button></section>`;
   root.querySelectorAll('.retry-pending').forEach(button=>button.onclick=async()=>{
    const entry=pending[Number(button.dataset.index)];
    if(entry.invalid){if(confirm(t('Dit onleesbare lokale concept verwijderen?'))){outbox.acknowledge(s.user.id,entry.key);render();}return;}
    button.disabled=true;
    try{await outbox.retry(s.user.id,entry.key);if(entry.table==='nutrition_logs'||entry.table==='body_metrics')outbox.acknowledge(s.user.id,entry.key);render();toast(t('Registratie bevestigd en opgeslagen.'));}
    catch(error){toast(error.message,{error:true});button.disabled=false;}
   });
   const opnieuw=document.getElementById('toestemming-opnieuw');if(opnieuw)opnieuw.onclick=()=>{opnieuw.disabled=true;laadToestemmingen();};
   root.querySelectorAll('[data-toestemming]').forEach(knop=>knop.onclick=async()=>{
    // De schakelaar springt meteen om; lukt het bewaren niet, dan springt hij terug.
    const aan=knop.getAttribute('aria-checked')!=='true';
    knop.setAttribute('aria-checked',String(aan));knop.disabled=true;
    try{const bewaard=await saveRecord('consents',{user_id:s.user.id,data:aiKeuze(knop.dataset.toestemming,aan,crypto.randomUUID())});keuzeRijen=[bewaard,...(keuzeRijen||[])];}
    catch(error){knop.setAttribute('aria-checked',String(!aan));toast(error.message,{error:true});}
    finally{knop.disabled=false;}
    // Het blok Over jou hoort bij deze schakelaar: het komt en gaat mee.
    if(knop.dataset.toestemming==='mdktje_bewaren')render();
   });
   const formulier=document.getElementById('kenmerken-form');
   if(formulier)formulier.onsubmit=async gebeurtenis=>{
    gebeurtenis.preventDefault();
    const knop=document.getElementById('kenmerken-bewaar');knop.disabled=true;
    try{kenmerken=await saveKenmerken({geslacht:document.getElementById('kenmerk-geslacht').value,geboortejaar:document.getElementById('kenmerk-jaar').value,beroep:document.getElementById('kenmerk-beroep').value});render();toast(t('Bewaard.'));}
    // De meldingen van dit formulier staan in het woordenboek; een andere fout blijft zoals ze binnenkomt.
    catch(error){toast(t(error.message),{error:true});knop.disabled=false;}
   };
   // De taalkeuze: bewaren en de pagina herladen in de gekozen taal.
   root.querySelectorAll('[data-taal]').forEach(knop=>knop.onclick=()=>{
    if(knop.dataset.taal===taal())return;
    if(zetTaal(knop.dataset.taal))location.reload();else toast(t('Je keuze kon niet worden bewaard.'),{error:true});
   });
   document.getElementById('signout').onclick=async function(){
    if(pending.length&&!confirm(t('Er wachten nog registraties op bevestiging. Uitloggen verwijdert de lokale kopieën. Toch uitloggen?')))return;
    this.disabled=true;try{await signOut();}catch(error){toast(error.message,{error:true});this.disabled=false;}
   };
  }
  render();
  laadToestemmingen();
 }
}catch(error){root.innerHTML=renderError(error.message);}
