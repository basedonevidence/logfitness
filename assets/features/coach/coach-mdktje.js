// Het MDK’tje van de coach (25/11/2026, wens Maxime): een knop bovenaan het coachdashboard opent dit paneel. De coach
// kiest een klant, ziet eerst wat die de voorbije dagen logde en stelt dan vragen. Het MDK’tje wijzigt niets.
// Coachen in de chat (25/11/2026, wens Maxime): "ik wil nu Anton coachen" of de knop Training coachen toont de
// workouts van de klant en daarna oefening per oefening (dezelfde kaart als in de chat van de klant). De coach vult
// de sets in en rondt af: dan pas komt de training in het logboek van de klant. Intussen blijft de chat werken.
// De gesprekken blijven per klant bewaard; lukt dat niet (de tabel bestaat nog niet), dan werkt de chat gewoon.
// Sinds 26/11/2026 (wens Maxime) opent het paneel als een chat: het MDK’tje vraagt over welke klant het gaat, en de
// coach typt een naam, "ik wil nu Anton coachen" of meteen een vraag over een klant (leesStartzin).
// Sinds 27/11/2026 (wens Maxime) leeft het figuurtje zoals bij de klant: op de knop van het dashboard staat hij
// zoals op het beginscherm van de klant (koffie 's ochtends, slapen 's nachts, de feestdag van vandaag), in de kop
// van het paneel zoals in de chat (zwaaien bij het openen, meelezen, nadenken, praten bij een antwoord).
import {listClients} from '../../services/index.js';
import {getCoachOverzicht,askCoachQuestion,listCoachChats,getCoachChat,saveCoachChat,deleteCoachChat} from '../../services/coach-mdktje.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {mdktjeHtml,mdktjeSpeler,kleinStand} from '../../ui/mdktje.js';
import {lokaleDag} from '../../ui/mdktje-feestdagen.js';
import {kiesScenario} from '../client/mdktje-scenario.js';
import {COACH_MDKTJE,klantNaam,zoekKlanten,gesprekDag,gesprekTitel,voorOpslag,uitOpslag,knipGesprek,INGEKORT_NOTITIE,wilCoachen,leesStartzin,trainingRegel,botjeBasis,startGebaar,kaartGebaar,COACH_GEZIEN_SLEUTEL} from './coach-mdktje-model.js';
import {trainingKaart,volumeTekst} from '../client/mdktje-training.js';

const STARTVRAGEN=['Wat is er nieuw sinds vorige week?','Hoe zit het met de voeding tegenover het doel?','Wat valt op in de trainingen?'];

export function mountCoachMdktje({knop=document.getElementById('coach-mdktje-open'),dialog=document.getElementById('coach-mdktje'),laadKlanten=listClients,maakKaart=trainingKaart}={}){
 if(!knop||!dialog)return null;
 const inhoud=dialog.querySelector('#coach-mdktje-inhoud');
 // Op de knop: zijn basis volgt het uur, en één keer per dag speelt hij wat bij de dag hoort (een feestdag, 's avonds
 // een geeuw). De keuze is die van het beginscherm van de klant, zonder de gegevens van een klant.
 const knopPlek=knop.querySelector('[data-mdktje]');
 if(knopPlek){
  let bewaard=null;try{bewaard=localStorage.getItem(COACH_GEZIEN_SLEUTEL);}catch{/* zonder opslag kiest hij elke keer opnieuw */}
  const keuze=kiesScenario({uur:new Date().getHours(),vandaag:lokaleDag(),overzicht:null,gezien:bewaard});
  const knopBotje=mdktjeSpeler({grootte:26,basis:keuze.basis});knopPlek.replaceChildren(knopBotje.element);
  if(keuze.eenmalig){knopBotje.speel(keuze.eenmalig);try{localStorage.setItem(COACH_GEZIEN_SLEUTEL,JSON.stringify(keuze.gezien));}catch{/* dan speelt hij het een volgende keer opnieuw */}}
 }
 // De stand van het paneel. `beurt` telt elke wissel van klant of gesprek: een antwoord dat te laat komt, wordt
 // dan niet meer bij het verkeerde gesprek gezet.
 let klanten=null,klantenFout='',klant=null,berichten=[],gesprekId=null,bezig=false,overzicht=null,overzichtFout='',gesprekken=null,opslagFout=false,beurt=0,startBerichten=[],startKeuze=null,fout='';
 // De training die de coach nu begeleidt: `training` is de stand van de kaart, `kaartEl` de kaart zelf. De kaart
 // blijft dezelfde bij elke hertekening, zodat ingevulde velden en de plaats in de workout niet verspringen.
 let training=null,kaartEl=null;
 const stopTraining=()=>{training=null;kaartEl=null;};
 // Het figuurtje in de kop: één speler zolang het paneel open is. Elke hertekening zet hetzelfde element terug in
 // de kop, zodat een animatie die loopt niet afbreekt. `gebaarNa` speelt één keer bij de volgende hertekening.
 let botje=null,gebaarNa=null;
 const basisNu=()=>botjeBasis({bezig,laadt:!!klant&&!overzicht&&!overzichtFout,tekst:inhoud.querySelector('#cm-tekst,#cm-start-tekst')?.value});
 const volgBotje=()=>botje?.zetBasis(basisNu());
 function naTeken(){
  const plek=inhoud.querySelector('#cm-botje');if(!plek)return;
  botje??=mdktjeSpeler({grootte:44});plek.replaceWith(botje.element);
  if(gebaarNa){const naam=gebaarNa;gebaarNa=null;botje.speel(naam,{basis:basisNu()});}else volgBotje();
 }

 const kop=`<header class="cm-kop"><span id="cm-botje"></span><div class="cm-kop-tekst"><h2 id="coach-mdktje-titel">MDK’tje</h2><p class="cm-onder" id="cm-onder"></p></div><div class="cm-kop-knoppen" id="cm-kop-knoppen"></div><button type="button" class="cm-sluit" id="cm-sluit" aria-label="Sluiten">✕</button></header>`;

 // Het begin: een chat zonder klant. Terwijl de coach typt, staan de klanten die passen als knoppen boven het veld.
 const STARTGROET='Over welke klant wil je iets weten?';
 const keuzeHtml=lijst=>lijst.length?`<div class="cm-keuzes" role="group" aria-label="Klanten">${lijst.map(k=>`<button type="button" class="cm-keuze" data-klant="${e(k.id)}"><strong>${e(klantNaam(k))}</strong><small>${e(k.email||'')}</small></button>`).join('')}</div>`:'';
 function tekenKeuzes(invoer){
  const vak=inhoud.querySelector('#cm-keuzevak');if(!vak)return;
  const lijst=startKeuze||(String(invoer||'').trim()?zoekKlanten(klanten,invoer,6):[]);
  vak.innerHTML=keuzeHtml(lijst);
  vak.querySelectorAll('[data-klant]').forEach(b=>b.onclick=()=>{const k=klanten?.find(x=>x.id===b.dataset.klant);const zin=inhoud.querySelector('#cm-start-tekst')?.value||'';startBerichten=[];startKeuze=null;kiesKlant(k,{coachen:wilCoachen(zin)});});
 }
 function tekenStart({focus=true}={}){
  const groet={role:'assistant',content:STARTGROET};
  const status=klantenFout?`<p class="cm-melding" role="alert">${e(klantenFout)}</p><button type="button" class="knop knop--stil" id="cm-opnieuw">Opnieuw proberen</button>`:!klanten?'<p class="cm-stil" role="status">Klanten laden…</p>':'';
  inhoud.innerHTML=`${kop}<div class="cm-lijst" id="cm-lijst" aria-live="polite">${[groet,...startBerichten].map(berichtHtml).join('')}${status}</div><div id="cm-keuzevak"></div><form class="cm-form" id="cm-start-form"><label class="cm-verborgen" for="cm-start-tekst">Over welke klant?</label><textarea id="cm-start-tekst" rows="2" maxlength="${COACH_MDKTJE.vraagTekens}" placeholder="Naam, of: ik wil nu Anton coachen"${klanten?'':' disabled'}></textarea><button type="submit" class="knop" id="cm-start-verstuur"${klanten?'':' disabled'}>Verstuur</button></form>`;
  inhoud.querySelector('#cm-onder').textContent='Per klant: wat is er gelogd, en vragen daarover.';
  const veld=inhoud.querySelector('#cm-start-tekst'),form=inhoud.querySelector('#cm-start-form');
  tekenKeuzes('');
  veld.oninput=()=>{startKeuze=null;tekenKeuzes(veld.value);volgBotje();};
  veld.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();form.requestSubmit();}};
  form.onsubmit=ev=>{ev.preventDefault();startZin(veld.value);};
  const opnieuw=inhoud.querySelector('#cm-opnieuw');if(opnieuw)opnieuw.onclick=()=>haalKlanten();
  const lijst=inhoud.querySelector('#cm-lijst');lijst.scrollTop=lijst.scrollHeight;
  bindSluit();naTeken();
  if(focus&&klanten)veld.focus();
 }
 function startZin(ruw){
  const zin=String(ruw??'').trim();if(!zin||!klanten)return;
  const uit=leesStartzin(klanten,zin);
  if(uit.soort==='klant'){startBerichten=[];startKeuze=null;kiesKlant(uit.klant,{coachen:uit.coachen,vraag:uit.vraag});return;}
  startBerichten=[...startBerichten,{role:'user',content:zin},{role:'assistant',content:uit.soort==='kiezen'?'Welke klant bedoel je?':'Ik vind geen klant met die naam. Typ een voornaam of een e-mailadres.'}].slice(-8);
  startKeuze=uit.soort==='kiezen'?uit.kandidaten:null;gebaarNa=startGebaar(uit.soort);
  tekenStart();
  tekenKeuzes('');
 }

 // De kleine figuurtjes bij een antwoord wisselen af, zoals in de chat van de klant.
 const berichtHtml=(b,nr=0)=>`<div class="cm-bericht cm-bericht--${b.role==='user'?'coach':'mdktje'}${b.wacht?' cm-bericht--wacht':''}">${b.role==='assistant'?mdktjeHtml({grootte:28,stand:kleinStand(b.wacht?'wipt':'kalm',nr)}):''}<p>${e(b.content)}${b.afgekapt?`<small>${e(INGEKORT_NOTITIE)}</small>`:''}</p></div>`;
 function tekenGesprek({focus=false,tekst:blijft=''}={}){
  const magVragen=overzicht?.toestemming==='ja'&&overzicht?.beschikbaar!==false;
  const melding=overzichtFout||overzicht?.melding||(overzicht&&overzicht.beschikbaar===false?'Het MDK’tje is nog niet beschikbaar.':'');
  const gelogd=overzicht?`<dl>${overzicht.regels.map(r=>`<div><dt>${e(r.titel)}</dt><dd>${e(r.tekst)}</dd></div>`).join('')}</dl>`:overzichtFout?'':'<p class="cm-stil" role="status">Overzicht laden…</p>';
  const eerder=gesprekken?.length?`<details class="cm-eerder"><summary>Eerdere gesprekken (${gesprekken.length})</summary><ul>${gesprekken.map(g=>`<li><button type="button" class="cm-gesprek" data-gesprek="${e(g.id)}"${g.id===gesprekId?' aria-current="true"':''}><span>${e(g.titel)}</span><small>${e(gesprekDag(g.updated_at))}</small></button><button type="button" class="cm-wis" data-wis="${e(g.id)}" aria-label="Verwijder dit gesprek">✕</button></li>`).join('')}</ul></details>`:'';
  const start=!berichten.length&&magVragen?`<div class="cm-start">${STARTVRAGEN.map(v=>`<button type="button" class="cm-startvraag">${e(v)}</button>`).join('')}</div>`:'';
  const toon=bezig?[...berichten,{role:'assistant',content:'Even kijken…',wacht:true}]:berichten;
  const inKaart=kaartEl?.contains(document.activeElement)?document.activeElement:null;
  inhoud.innerHTML=`${kop}${training?'':`<section class="cm-overzicht" aria-label="Gelogd door deze klant"><p class="eyebrow">Gelogd</p>${gelogd}</section>`}${melding?`<p class="cm-melding" role="alert">${e(melding)}</p>`:''}${eerder}<div class="cm-lijst" id="cm-lijst" aria-live="polite">${toon.map(berichtHtml).join('')}${start}</div>${training?'<section class="cm-training" id="cm-training" aria-label="Training die je nu begeleidt"></section>':''}${fout?`<p class="cm-melding" role="alert">${e(fout)}</p>`:''}${opslagFout?'<p class="cm-stil">Dit gesprek is niet bewaard.</p>':''}<form class="cm-form" id="cm-form"><label class="cm-verborgen" for="cm-tekst">Je vraag over deze klant</label><textarea id="cm-tekst" rows="2" maxlength="${COACH_MDKTJE.vraagTekens}" placeholder="Vraag iets over ${e(klantNaam(klant))}"${magVragen?'':' disabled'}></textarea><button type="submit" class="knop" id="cm-verstuur"${magVragen&&!bezig?'':' disabled'}>Verstuur</button></form>`;
  inhoud.querySelector('#cm-onder').textContent=klantNaam(klant);
  inhoud.querySelector('#cm-kop-knoppen').innerHTML=`${training?'':'<button type="button" class="cm-kopknop" id="cm-coachen">Training coachen</button>'}${berichten.length?'<button type="button" class="cm-kopknop" id="cm-nieuw">Nieuw gesprek</button>':''}<button type="button" class="cm-kopknop" id="cm-andere">Andere klant</button>`;
  const lijst=inhoud.querySelector('#cm-lijst');lijst.scrollTop=lijst.scrollHeight;
  const tekst=inhoud.querySelector('#cm-tekst');if(blijft)tekst.value=blijft;
  tekst.oninput=volgBotje;
  inhoud.querySelector('#cm-form').onsubmit=gebeurtenis=>{gebeurtenis.preventDefault();stuur(tekst.value);};
  tekst.onkeydown=gebeurtenis=>{if(gebeurtenis.key==='Enter'&&!gebeurtenis.shiftKey&&!gebeurtenis.isComposing){gebeurtenis.preventDefault();stuur(tekst.value);}};
  inhoud.querySelectorAll('.cm-startvraag').forEach(b=>b.onclick=()=>stuur(b.textContent));
  if(training){
   kaartEl??=maakKaart(training,{gebruiker:klant.id,coach:{naam:klantNaam(klant)},bewaar:()=>naKaart(training),gebaar:naam=>botje?.speel(kaartGebaar(naam),{basis:basisNu()})});
   inhoud.querySelector('#cm-training').append(kaartEl);
   if(inKaart)inKaart.focus({preventScroll:true});
  }
  const coachen=inhoud.querySelector('#cm-coachen');if(coachen)coachen.onclick=()=>startTraining();
  inhoud.querySelector('#cm-andere').onclick=()=>{beurt++;klant=null;stopTraining();startBerichten=[];startKeuze=null;tekenStart();};
  const nieuw=inhoud.querySelector('#cm-nieuw');if(nieuw)nieuw.onclick=()=>{beurt++;berichten=[];gesprekId=null;bezig=false;fout='';opslagFout=false;stopTraining();tekenGesprek({focus:true});};
  inhoud.querySelectorAll('[data-gesprek]').forEach(b=>b.onclick=()=>openGesprek(b.dataset.gesprek));
  inhoud.querySelectorAll('[data-wis]').forEach(b=>b.onclick=()=>wisGesprek(b.dataset.wis,b));
  bindSluit();naTeken();
  if(focus&&magVragen&&!inKaart)tekst.focus();
 }

 // De training starten: de kaart komt boven het invoerveld te staan en blijft daar tot de coach afrondt of sluit.
 function startTraining(){
  if(!klant||training)return;
  training={stand:'kies'};kaartEl=null;fout='';
  tekenGesprek();
  inhoud.querySelector('#cm-training')?.scrollIntoView({block:'nearest'});
 }
 // De kaart meldt elke wijziging. Alleen het einde verandert het gesprek: afgerond geeft een regel in de chat en een
 // vers overzicht, gesloten haalt de kaart weg. Tussendoor wordt er niets hertekend.
 function naKaart(actie){
  if(actie!==training||!klant)return;
  if(actie.stand==='klaar'){
   const mijn=beurt,voor=klant;
   berichten=[...berichten,{role:'assistant',content:trainingRegel(klantNaam(voor),actie.resultaat,volumeTekst(actie.resultaat?.volume||0))}];
   stopTraining();tekenGesprek();
   bewaar(mijn,voor);
   getCoachOverzicht(voor.id).then(nieuw=>{if(mijn!==beurt)return;overzicht=nieuw;if(!inhoud.querySelector('#cm-tekst')?.value&&!bezig)tekenGesprek();}).catch(()=>{});
  }else if(actie.stand==='gesloten'){stopTraining();tekenGesprek({focus:true});}
 }
 function bindSluit(){inhoud.querySelector('#cm-sluit').onclick=()=>dialog.close();}

 async function haalKlanten(){
  klantenFout='';klanten=null;if(!klant)tekenStart({focus:false});
  try{klanten=await laadKlanten();}catch(error){klantenFout=error.message||'De klanten laden niet.';}
  if(!klant)tekenStart();
 }
 async function kiesKlant(gekozen,{coachen=false,vraag=null}={}){
  if(!gekozen)return;
  const mijn=++beurt;
  klant=gekozen;berichten=[];gesprekId=null;bezig=false;overzicht=null;overzichtFout='';gesprekken=null;opslagFout=false;fout='';stopTraining();
  if(coachen)training={stand:'kies'};
  tekenGesprek();
  const [stand,lijst]=await Promise.allSettled([getCoachOverzicht(gekozen.id),listCoachChats(gekozen.id)]);
  if(mijn!==beurt)return;
  if(stand.status==='fulfilled')overzicht=stand.value;else overzichtFout=stand.reason?.message||'Het overzicht laadt niet.';
  // Lukt de lijst niet (de tabel bestaat nog niet), dan blijft ze gewoon weg.
  gesprekken=lijst.status==='fulfilled'?lijst.value:null;
  // Typte de coach meteen een vraag over deze klant, dan gaat die nu weg; zonder toestemming blijft ze in het veld staan.
  const magNu=overzicht?.toestemming==='ja'&&overzicht?.beschikbaar!==false;
  gebaarNa=overzichtFout?'storing':'antwoord';
  tekenGesprek({focus:true,tekst:vraag&&!magNu?vraag:''});
  if(vraag&&magNu)stuur(vraag);
 }
 async function stuur(ruw){
  const vraag=String(ruw??'').replace(/\s+\n/g,'\n').trim();
  if(!vraag||bezig||!klant)return;
  // "Training starten" of "we gaan trainen" opent de kaart; dat gaat niet naar de AI-dienst.
  if(!training&&wilCoachen(vraag)){startTraining();return;}
  if(overzicht?.toestemming!=='ja')return;
  const mijn=beurt,voor=klant;
  berichten=[...berichten,{role:'user',content:vraag.slice(0,COACH_MDKTJE.vraagTekens)}];bezig=true;fout='';
  tekenGesprek();
  try{
   const uit=await askCoachQuestion(voor.id,knipGesprek(berichten));
   if(mijn!==beurt)return;
   berichten=[...berichten,{role:'assistant',content:uit.antwoord,...(uit.afgekapt?{afgekapt:true}:{})}];bezig=false;gebaarNa='antwoord';
   tekenGesprek({focus:true});
   bewaar(mijn,voor);
  }catch(error){
   if(mijn!==beurt)return;
   // De vraag gaat terug naar het veld, zodat de coach opnieuw kan versturen.
   berichten=berichten.slice(0,-1);bezig=false;fout=error.message;gebaarNa='storing';
   tekenGesprek({focus:true,tekst:vraag});
  }
 }
 async function bewaar(mijn,voor){
  const lijst=voorOpslag(berichten.map(({role,content})=>({role,content})));if(!lijst)return;
  try{
   const id=await saveCoachChat({id:gesprekId,klantId:voor.id,titel:gesprekTitel(lijst),berichten:lijst.slice(-40)});
   if(mijn!==beurt)return;
   gesprekId=id;opslagFout=false;
   gesprekken=await listCoachChats(voor.id).catch(()=>gesprekken);
   if(mijn!==beurt)return;
  }catch{if(mijn!==beurt)return;opslagFout=true;}
  // Alleen de lijst en de melding bijwerken als de coach niet aan het typen is.
  if(!inhoud.querySelector('#cm-tekst')?.value&&!bezig)tekenGesprek({focus:true});
 }
 async function openGesprek(id){
  const mijn=++beurt;
  try{
   const rij=await getCoachChat(id);if(mijn!==beurt)return;
   if(!rij)throw Error('Dit gesprek bestaat niet meer.');
   berichten=uitOpslag(rij.berichten).map(({role,content})=>({role,content}));gesprekId=rij.id;bezig=false;fout='';opslagFout=false;stopTraining();
  }catch(error){if(mijn!==beurt)return;fout=error.message;}
  tekenGesprek({focus:true});
 }
 async function wisGesprek(id,knopWis){
  // Verwijderen vraagt een tweede tik op dezelfde knop.
  if(knopWis.dataset.zeker!=='ja'){knopWis.dataset.zeker='ja';knopWis.textContent='Zeker?';knopWis.setAttribute('aria-label','Tik nog eens om dit gesprek te verwijderen');return;}
  knopWis.disabled=true;
  try{
   await deleteCoachChat(id);
   gesprekken=(gesprekken||[]).filter(g=>g.id!==id);
   if(id===gesprekId){beurt++;berichten=[];gesprekId=null;stopTraining();}
  }catch(error){fout=error.message;}
  tekenGesprek();
 }

 knop.onclick=()=>{
  // Bij elk openen zwaait hij.
  if(!dialog.open){dialog.showModal();gebaarNa='groet';}
  if(klant)tekenGesprek({focus:true});
  else{tekenStart();if(!klanten)haalKlanten();}
 };
 // Gesloten: de speler stopt, zodat er achter het paneel niets blijft lopen. Bij het volgende openen komt er een nieuwe.
 dialog.addEventListener('close',()=>{botje?.stop();botje=null;gebaarNa=null;});
 // Een tik naast het paneel sluit het.
 dialog.addEventListener('click',gebeurtenis=>{if(gebeurtenis.target===dialog)dialog.close();});
 return {open:()=>knop.click(),kiesKlant,startTraining};
}
