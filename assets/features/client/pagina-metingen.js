// Het script van app/metingen.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
//
// Een meting (22/12/2026, nummer 21): eerst enkel je gewicht, met eronder wat het de vorige keer was. De rest van je
// weegschaal en je taille zitten elk achter een tik, en alles mag leeg blijven. De regels staan in metingen-model.js, de
// bladen in metingen-blad.js, de wachtrij voor zonder verbinding in metingen-offline-model.js. De lijst van al je metingen
// staat bij Progressie, op de pagina Gewicht.
import {requireSession as vereisSessie,listAllRecords,getDagboekKaart,leesVoorkeuren,geenVerbinding,outbox} from '/assets/services/index.js';
import {mountShell} from '/assets/ui/shell.js';
import {t,vertaalPagina} from '/assets/ui/taal.js';
import {startSessie} from '/assets/features/client/start.js';
import {verstuurWachtende,wachtenden} from '/assets/features/client/wachtrij.js';
import {isGeweigerd} from '/assets/features/client/dagboek-wachtrij.js';
import {wachtSleutelVoorMeting,metWachtende} from '/assets/features/client/metingen-offline-model.js';
import {pasMaat} from '/assets/features/client/dagboek-blad.js';
import {dagVanToestel,isDatum,toonDag,toonDatum,toonGetal} from '/assets/features/client/dagboek-kaart-model.js';
import {GEWICHT,TAILLE,WEEGSCHAAL,VELDEN,conceptTekst,inVak,laatsteVan,leesConcept,metingMet,toonWaarde,vorigeKeer,waardeVan,weegschaalZin} from '/assets/features/client/metingen-model.js';
import {maakMetingBlad} from '/assets/features/client/metingen-blad.js';

await mountShell({active:'progressie'});
// De vaste tekst draagt data-t, de tekst die dit script maakt gaat door t(). De meting zelf kent geen taal.
vertaalPagina(document);
// Lukt de aanmelding niet (geen verbinding), dan komt er een melding met een knop; het formulier gaat uit beeld.
const sessie = await startSessie(vereisSessie, document.getElementById('start-fout'), { verberg: [document.getElementById('formulier'), document.getElementById('rijen')] });
const $=id=>document.getElementById(id),userId=sessie.user.id;
const maak=(tag,klasse='',tekst='')=>{const el=document.createElement(tag);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};

// --- de stand van de pagina -------------------------------------------------------------------------------------
let vandaag=dagVanToestel();
const gevraagd=new URLSearchParams(location.search).get('datum');
let datum=isDatum(gevraagd)&&gevraagd<=vandaag?gevraagd:vandaag;
// De metingen: van de server, of zonder verbinding uit de kopie op het toestel; null zolang ze er niet zijn. Wat de server
// tijdens dit bezoek bevestigde, wint van de lijst: opende je de pagina zonder verbinding, dan komt de lijst tot het
// volgende bezoek uit de kopie, en die kent de net verstuurde meting nog niet. Wat nog wacht, ligt eroverheen.
let serverRijen=null,vorigGewicht=null,gewichtVerborgen=false,bezig=false;
const bevestigd=new Map();
const wachtend=()=>wachtenden(outbox,userId,{tabel:'body_metrics'});
const alleMetingen=()=>metWachtende([...bevestigd.values(),...(serverRijen||[])],wachtend());
const rijVan=dag=>alleMetingen().find(rij=>rij.log_date===dag)||null;
// Wat je typte en nog niet bewaarde, per veld. Typte je al iets voor dit script liep, dan telt dat mee.
let getypt=$('gewicht').value?{weight:$('gewicht').value}:{};
// Wat er onder de knop staat na een poging: {soort: wacht of fout, tekst}. Al de rest volgt uit de gegevens zelf.
let stand=null;

// --- tekenen ----------------------------------------------------------------------------------------------------
const VINK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.6 12.4l3 3 5.8-6.2"/></svg>',TOESTEL='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/></svg>';
const nuVan=(veld,data)=>getypt[veld.veld]??inVak(waardeVan(data,veld));
const isOnbewaard=velden=>velden.some(veld=>veld.veld in getypt);
const vorigeVan=veld=>{const uitLijst=vorigeKeer(alleMetingen(),veld,datum);return veld===GEWICHT?laatsteVan(uitLijst,vorigGewicht?.datum<datum?vorigGewicht:null):uitLijst;};
function zetFout(tekst=''){
 $('fout').textContent=tekst;$('fout').hidden=!tekst;$('gewicht').parentElement.classList.toggle('is-fout',!!tekst);
 if(tekst)$('gewicht').setAttribute('aria-invalid','true');else $('gewicht').removeAttribute('aria-invalid');
}
function tekenStand(rij){
 const wacht=wachtend().some(entry=>entry.row?.log_date===datum),soort=stand?.soort==='fout'?'fout':isOnbewaard(VELDEN)?'':wacht?stand?.soort||'toestel':rij?'bewaard':'';
 const tekst={fout:()=>stand.tekst,toestel:()=>t('Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.'),wacht:()=>t('Bewaard op je toestel. We proberen het zo opnieuw.'),bewaard:()=>t('Bewaard.')}[soort]?.()||'';
 const el=$('melding');
 if(el.dataset.soort===soort&&el.dataset.tekst===tekst)return;
 el.dataset.soort=soort;el.dataset.tekst=tekst;el.className=`dk-stand${soort==='fout'?' is-fout':''}`;
 el.innerHTML=soort==='bewaard'?VINK:soort==='toestel'||soort==='wacht'?TOESTEL:'';
 if(tekst)el.append(maak('span','',tekst));
}
function tekenRij(id,velden,{onder,waarde=''}){
 const el=$(id),klein=el.querySelector('small'),getal=el.querySelector('.dk-rij-waarde');
 klein.textContent=isOnbewaard(velden)?t('Nog niet bewaard'):onder;klein.hidden=!klein.textContent;
 getal.textContent=isOnbewaard(velden)?'':waarde;getal.hidden=!getal.textContent;
}
function teken(){
 const rij=rijVan(datum),data=rij?.data,vak=$('gewicht'),tekst=nuVan(GEWICHT,data);
 const naam=toonDag(datum,vandaag);
 if($('dag-naam').textContent!==naam)$('dag-naam').textContent=naam;
 $('datum').max=vandaag;$('datum').value=datum;
 if(vak.value!==tekst)vak.value=tekst;
 pasMaat(vak);
 const vorige=gewichtVerborgen?null:vorigeVan(GEWICHT);
 $('vorige').hidden=!vorige;$('vorige').textContent=vorige?t('Vorige keer, {datum}: {kg} kg',{datum:toonDatum(vorige.datum,vandaag),kg:toonGetal(vorige.waarde)}):'';
 tekenRij('rij-weegschaal',WEEGSCHAAL,{onder:weegschaalZin(data)||t('Vetpercentage, spiermassa, water')});
 const taille=waardeVan(data,TAILLE);
 tekenRij('rij-taille',[TAILLE],{onder:taille===null?t('Meten zonder weegschaal'):'',waarde:taille===null?'':toonWaarde(taille,TAILLE)});
 $('alle').hidden=alleMetingen().length<2||gewichtVerborgen;
 tekenStand(rij);
}
// Een melding boven de kaart, met een knop om het opnieuw te proberen. Zonder tekst gaat ze weg.
function meld(tekst='',opnieuw=null){
 const el=$('boodschap');el.hidden=!tekst;el.replaceChildren();
 if(!tekst)return;
 el.setAttribute('role',opnieuw?'alert':'status');el.append(maak('p','',tekst));
 if(!opnieuw)return;
 const rij=maak('div','dk-knoppen'),knop=maak('button','dk-knop dk-knop--stil',t('Opnieuw proberen'));
 knop.type='button';knop.onclick=opnieuw;rij.append(knop);el.append(rij);
}

// --- wat je typt, blijft staan ----------------------------------------------------------------------------------
// Per dag op dit toestel: wie even naar de app van de weegschaal gaat, begint niet opnieuw.
const conceptKey=dag=>`mdk2:metingen:concept:${userId}:${dag}`;
function bewaarConcept(){
 try{if(Object.keys(getypt).length)localStorage.setItem(conceptKey(datum),conceptTekst(getypt,Date.now()));else localStorage.removeItem(conceptKey(datum));}
 catch{/* de browser bewaart niets: dan blijft het enkel op dit scherm staan */}
}
function haalConcept(){try{return leesConcept(localStorage.getItem(conceptKey(datum)),rijVan(datum)?.updated_at||null);}catch{return {};}}
function typ(veld,tekst){
 // Staat er weer wat er al bewaard was, dan is er niets te bewaren.
 if(tekst.trim()===inVak(waardeVan(rijVan(datum)?.data,VELDEN.find(v=>v.veld===veld))))delete getypt[veld];else getypt[veld]=tekst;
 stand=null;bewaarConcept();
}

// --- laden ------------------------------------------------------------------------------------------------------
// Geeft waar als de metingen er zijn. OFFLINE = geen verbinding en ook geen kopie: dan vul je gewoon in.
let laadCode='';
async function laadMetingen(){
 try{serverRijen=await listAllRecords('body_metrics', { userId: sessie.user.id });laadCode='';return true;}
 catch(fout){laadCode=fout?.code||'SERVICE_ERROR';if(laadCode!=='OFFLINE')console.error('[metingen] laden mislukt',fout);return false;}
}
async function laad(){
 meld();
 const gelukt=await laadMetingen();
 if(!gelukt&&serverRijen===null)meld(laadCode==='OFFLINE'?t('Geen verbinding. Je kunt gewoon invullen: alles vertrekt vanzelf als je weer verbinding hebt.'):t('Je metingen laden lukt even niet.'),laadCode==='OFFLINE'?null:laad);
 // Wat je ondertussen al typte, gaat voor op wat er nog van vroeger stond.
 getypt={...haalConcept(),...getypt};
 teken();
}
// Je vorige gewicht kan ook uit het Dagboek komen; de server zoekt dat uit. Lukt het niet, dan telt de lijst.
let beurt=0;
async function laadVorige(){
 const mijn=++beurt;vorigGewicht=null;
 const kaart=await getDagboekKaart(datum).catch(()=>null);
 if(mijn!==beurt||!kaart?.vorig_gewicht)return;
 vorigGewicht={datum:kaart.vorig_gewicht.datum,waarde:kaart.vorig_gewicht.kg};teken();
}
function naarDag(nieuw){
 if(bezig||!isDatum(nieuw)||nieuw>vandaag||nieuw===datum){$('datum').value=datum;return;}
 datum=nieuw;stand=null;zetFout();getypt=haalConcept();
 // De dag staat in het adres: na het verversen of het wisselen van taal sta je nog op dezelfde dag.
 history.replaceState(history.state,'',datum===vandaag?location.pathname:`${location.pathname}?datum=${datum}`);
 teken();laadVorige();
}

// --- bewaren ----------------------------------------------------------------------------------------------------
const OPNIEUW_MS=20000;
let wachtrijBezig=null,opnieuwTimer=null;
const zonderVerbinding=async()=>sessie.offline===true||await geenVerbinding().catch(()=>true);
// Zegt waarom een meting nog wacht: geen verbinding, of een storing bij de server. Dan proberen we het zelf opnieuw.
async function zegWacht(){
 const weg=await zonderVerbinding();
 stand={soort:weg?'toestel':'wacht'};
 if(!weg){clearTimeout(opnieuwTimer);opnieuwTimer=setTimeout(werkWachtrijBij,OPNIEUW_MS);}
}
function werkWachtrijBij(){
 wachtrijBezig||=(async()=>{
  try{
   const {klaar,open}=await verstuurWachtende(outbox,userId,{tabel:'body_metrics'});
   for(const entry of klaar)if(entry.saved?.log_date)bevestigd.set(entry.saved.log_date,entry.saved);
   if(klaar.length)await laadMetingen();
   if(open.length)await zegWacht();
  }finally{wachtrijBezig=null;teken();}
 })();
 return wachtrijBezig;
}
// Bewaart alles wat voor deze dag getypt is als één meting. velden = die van het formulier waar de knop staat: enkel hun
// fouten houden het bewaren tegen. Geeft {} (gelukt, of veilig op het toestel), {fouten} of {fout}.
async function bewaar(velden){
 await eersteLading;await wachtrijBezig;
 // Zonder de metingen van de server weten we niet wat er voor deze dag al staat. Zonder verbinding kan het niet anders.
 if(serverRijen===null&&!await laadMetingen()&&laadCode!=='OFFLINE'&&!await zonderVerbinding())return {fout:t('Bewaren lukt even niet. Probeer het zo opnieuw.')};
 const dag=datum,bestaand=rijVan(dag)?.data||null,sleutel=wachtSleutelVoorMeting(dag),plaats=outbox.key(userId,sleutel);
 let mee={...getypt},uit=metingMet(bestaand,mee,dag);
 if(uit.fouten){
  const hier=Object.fromEntries(velden.filter(({veld})=>uit.fouten[veld]).map(({veld})=>[veld,uit.fouten[veld]]));
  if(Object.keys(hier).length)return {fouten:hier};
  mee=Object.fromEntries(Object.entries(mee).filter(([veld])=>!uit.fouten[veld]));uit=metingMet(bestaand,mee,dag);
 }
 if(uit.leeg)return {fouten:{[velden[0].veld]:t(velden[0].fout)}};
 if(!Object.keys(mee).length)return {};
 const rij={user_id:userId,log_date:dag,data:uit.data,updated_at:new Date().toISOString()};
 stand=null;
 // Via de wachtrij: valt de verbinding weg, dan blijft de meting op het toestel staan en gaat ze later mee. Elke dag heeft
 // één plaats; een nieuwe meting van dezelfde dag vervangt de vorige die nog wacht.
 try{
  if(wachtend().some(entry=>entry.key===plaats))outbox.acknowledge(userId,plaats);
  const bewaard=await outbox.submit('body_metrics', rij, sleutel);
  outbox.acknowledge(userId,plaats);
  if(bewaard?.log_date)bevestigd.set(bewaard.log_date,bewaard);
 }catch(fout){
  const blijft=wachtend().some(entry=>entry.key===plaats);
  // Geen wachtende kopie laten liggen van een meting die de server weigerde: opnieuw versturen helpt dan niet.
  if(isGeweigerd(fout)||!blijft){
   console.error('[metingen] bewaren mislukt',fout);
   if(blijft)try{outbox.acknowledge(userId,plaats);}catch{/* dan ziet de klant ze nog als wachtend */}
   return velden.some(({veld})=>veld===fout.field)?{fouten:{[fout.field]:fout.message}}:{fout:fout.message};
  }
  await zegWacht();
 }
 for(const [veld,tekst] of Object.entries(mee))if(getypt[veld]===tekst)delete getypt[veld];
 bewaarConcept();
 if(!stand)laadMetingen().then(teken);
 return {};
}
async function metKnop(velden){
 if(bezig)return {};
 bezig=true;$('datum').disabled=true;
 try{return await bewaar(velden);}finally{bezig=false;$('datum').disabled=false;teken();}
}
$('formulier').addEventListener('submit',async gebeurtenis=>{
 gebeurtenis.preventDefault();
 if(bezig)return;
 const knop=$('knop-opslaan');
 zetFout();knop.disabled=true;knop.textContent=t('Bezig…');
 const uit=await metKnop([GEWICHT]).catch(fout=>({fout:fout.message}));
 knop.disabled=false;knop.textContent=t('Bewaren');
 if(uit.fouten){zetFout(uit.fouten.weight);$('gewicht').focus();return;}
 if(uit.fout){stand={soort:'fout',tekst:uit.fout};teken();return;}
 // Op een iPhone blijft het toetsenbord anders open staan, over het antwoord heen.
 $('gewicht').blur();
});

// --- de vakken en de bladen -------------------------------------------------------------------------------------
$('gewicht').addEventListener('input',()=>{zetFout();typ('weight',$('gewicht').value);teken();});
const bladen=Object.fromEntries([['rij-weegschaal',t('Meer van je weegschaal'),WEEGSCHAAL],['rij-taille',t('Taille'),[TAILLE]]].map(([id,titel,velden])=>{
 const blad=maakMetingBlad({id:`blad-${id.slice(4)}`,titel,velden,bijTyp:typ,bewaar:()=>metKnop(velden),bijDicht:()=>{teken();$(id).focus();}});
 $(id).addEventListener('click',()=>{
  const data=rijVan(datum)?.data,vorige=velden.length===1?vorigeVan(velden[0]):null;
  blad.open(Object.fromEntries(velden.map(veld=>[veld.veld,nuVan(veld,data)])),vorige?{[velden[0].veld]:t('Vorige keer, {datum}: {waarde}',{datum:toonDatum(vorige.datum,vandaag),waarde:toonWaarde(vorige.waarde,velden[0])})}:{});
 });
 return [id,blad];
}));
$('datum').addEventListener('change',()=>naarDag($('datum').value));
// Op een computer opent een tik op de datum anders niets; op een telefoon doet het toestel dat zelf.
$('datum').addEventListener('click',()=>{try{$('datum').showPicker?.();}catch{/* dan opent het toestel hem zelf */}});

// --- terugkomen -------------------------------------------------------------------------------------------------
document.addEventListener('visibilitychange',()=>{
 const nu=dagVanToestel();
 if(document.visibilityState==='hidden'||nu===vandaag)return;
 // De app stond open en het is een andere dag geworden: wie op vandaag stond en niets typte, staat op de nieuwe vandaag.
 const mee=datum===vandaag&&!Object.keys(getypt).length&&!Object.values(bladen).some(blad=>blad.isOpen());
 vandaag=nu;if(mee)naarDag(nu);else teken();
});
addEventListener('online', () => { if (wachtend().length) werkWachtrijBij(); });
addEventListener('online',()=>{if(serverRijen===null)laad();});

// --- start ------------------------------------------------------------------------------------------------------
teken();
leesVoorkeuren().then(voorkeuren=>{gewichtVerborgen=voorkeuren.gewicht_verborgen===true;teken();}).catch(()=>{});
const eersteLading=laad();
laadVorige();
await eersteLading;
// Wat nog wacht, gaat nu mee; komt de verbinding later terug, dan opnieuw.
if(wachtend().length)werkWachtrijBij();
