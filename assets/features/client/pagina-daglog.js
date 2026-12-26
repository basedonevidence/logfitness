// Het script van app/daglog.html. Stond tot 27/11/2026 in de pagina zelf; verhuisd zodat de browser geen script
// uit een pagina meer hoeft toe te laten (beveiligingskop zonder 'unsafe-inline', doorlichting M2).
//
// Het Dagboek (22/12/2026, nummers 14, 15 en 24): één kaart per dag. Eén tik op hoe je je voelt en je bent klaar. Elke
// verandering gaat meteen op het toestel en vertrekt dan; er is geen knop Versturen, en zonder verbinding werkt alles
// hetzelfde. De regels staan in dagboek-kaart-model.js, de bladen in dagboek-blad.js, het bewaren in dagboek-wachtrij.js.
// Deze pagina tekent en luistert.
import {requireSession as vereisSessie,getDagboekKaart,leesVoorkeuren,bewaarVoorkeur,getKompasAccess,geenVerbinding,outbox} from '/assets/services/index.js';
import {mountShell} from '/assets/ui/shell.js';
import {mdktjeHtml} from '/assets/ui/mdktje.js';
import {t,vertaalPagina} from '/assets/ui/taal.js';
import {startSessie} from '/assets/features/client/start.js';
import {maakBladen} from '/assets/features/client/dagboek-blad.js';
import {maakDagboekbewaarder} from '/assets/features/client/dagboek-wachtrij.js';
import {COACH_VRAAG,STANDEN,VASTE_VRAGEN,dagErbij,dagInZin,dagVanToestel,extraRijen,isDatum,keuzesPerGroep,korteWeekdag,legeKaart,metWachtendeVelden,rijVan,standVan,toonDag,veldenUitConcept,vraagVan,vragenNaKeuze,wisselVraag} from '/assets/features/client/dagboek-kaart-model.js';

await mountShell({active:'vandaag'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (data-t) hier haar vertaling. Wat bewaard wordt, blijft in
// beide talen hetzelfde.
vertaalPagina(document);
const $=id=>document.getElementById(id);
const sessie=await startSessie(vereisSessie,$('start-fout'),{verberg:[$('dagboek')]});
const userId=sessie.user.id;

// --- de stand van de pagina -------------------------------------------------------------------------------------
let vandaag=dagVanToestel();
const gevraagd=new URLSearchParams(location.search).get('datum');
let datum=isDatum(gevraagd)&&gevraagd<=vandaag?gevraagd:vandaag;
// basis = de kaart zoals de server (of de kopie op het toestel) ze laatst gaf, met wat sindsdien bevestigd is. Wat nog
// in de wachtrij zit, komt er bij het tekenen bovenop.
let basis=legeKaart({datum,vandaag}),geladen=false,geladenOp=0,beurt=0;
let eigenVragen=null,gewichtVerborgen=false;
// Wat er onder de vijf standen staat als er iets te melden is: {soort: bewaard, toestel, wacht of fout, tekst}.
let stand=null;
// Wat de server op deze pagina bevestigde, en wanneer: [{op, perDag: {'2026-12-22': {energie: '8'}}}].
const bevestigd=[];

const maak=(tag,klasse='',tekst='')=>{const el=document.createElement(tag);if(klasse)el.className=klasse;if(tekst)el.textContent=tekst;return el;};
const zet=(el,tekst)=>{if(el.textContent!==tekst)el.textContent=tekst;};

// --- bewaren ----------------------------------------------------------------------------------------------------
const OPNIEUW_MS=20000;
let opnieuwTimer=null;
const bewaarder=maakDagboekbewaarder({queue:outbox,userId,geenVerbinding,bijStand({datum:dag,velden,soort,bericht}){
 if(soort==='bewaard'){const perDag={[dag]:velden};bevestigd.push({op:Date.now(),perDag});basis=metWachtendeVelden(basis,perDag);planVerversing();}
 // De server had een storing: we proberen het zelf nog eens zolang de pagina open is.
 if(soort==='wacht'){clearTimeout(opnieuwTimer);opnieuwTimer=setTimeout(()=>bewaarder.verstuurAlles(),OPNIEUW_MS);}
 if(dag===datum)stand=soort==='geweigerd'?{soort:'fout',tekst:bericht}:{soort};
 teken();
}});
function bewaar(velden){
 stand={soort:navigator.onLine===false?'toestel':'bewaard'};
 // De velden staan al op het toestel als bewaar() terugkomt; het versturen loopt verder zonder dat iemand wacht.
 let gelukt=true;
 try{bewaarder.bewaar(datum,velden);}
 catch(fout){gelukt=false;stand={soort:'fout',tekst:fout.message};}
 teken();
 return gelukt;
}
// De kaart op het toestel (voor zonder verbinding) loopt na een antwoord achter: even later halen we ze stil opnieuw op.
let verversTimer=null;
function planVerversing(ms=1500){clearTimeout(verversTimer);verversTimer=setTimeout(()=>laad({stil:true}),ms);}

// --- tekenen ----------------------------------------------------------------------------------------------------
const VINK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.6 12.4l3 3 5.8-6.2"/></svg>',TOESTEL='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/></svg>';
for(const {waarde,naam,figuur} of STANDEN){
 const el=maak('button');el.type='button';el.dataset.energie=waarde;el.setAttribute('aria-pressed','false');
 el.innerHTML=mdktjeHtml({stand:figuur,grootte:42});el.append(maak('span','',t(naam)));
 el.onclick=()=>{if(String(kaartNu().dag.energie)!==String(waarde))bewaar({energie:String(waarde)});};
 $('standen').append(el);
}
const weekKnoppen=Array.from({length:7},()=>{const el=maak('button');el.type='button';el.append(maak('span'),maak('i'));el.onclick=()=>naarDag(el.dataset.dag);$('week').append(el);return el;});

const kaartNu=()=>metWachtendeVelden(basis,bewaarder.wachtend());
function tekenKop(){
 const naam=toonDag(datum,vandaag),spatie=naam.indexOf(' ')+1;
 if($('dag-naam').textContent!==naam)$('dag-naam').replaceChildren(maak('span','dk-weekdag',naam.slice(0,spatie)),naam.slice(spatie));
 $('datum').max=vandaag;$('datum').value=datum;
 zet($('gevoel-vraag'),datum===vandaag?t('Hoe voel je je vandaag?'):t('Hoe voelde je je die dag?'));
}
function tekenWeek(kaart){
 weekKnoppen.forEach((el,i)=>{
  const dag=kaart.week[i]?.datum||dagErbij(vandaag,i-6),vol=kaart.week[i]?.ingevuld===true;
  el.dataset.dag=dag;zet(el.children[0],korteWeekdag(dag));zet(el.children[1],String(Number(dag.slice(8))));
  el.className=[vol&&'is-vol',dag===vandaag&&'is-nu',dag===datum&&'is-kies'].filter(Boolean).join(' ');
  el.setAttribute('aria-label',vol?t('{dag}, ingevuld',{dag:toonDag(dag,vandaag)}):t('{dag}, nog niet ingevuld',{dag:toonDag(dag,vandaag)}));
  if(dag===datum)el.setAttribute('aria-current','date');else el.removeAttribute('aria-current');
 });
}
function tekenGevoel(kaart){
 const gekozen=standVan(kaart.dag.energie);
 $('standen').classList.toggle('is-gekozen',!!gekozen);
 for(const el of $('standen').children)el.setAttribute('aria-pressed',String(Number(el.dataset.energie)===gekozen?.waarde));
 const el=$('stand'),wacht=!!bewaarder.wachtend()[datum],soort=stand?.soort==='fout'?'fout':wacht&&stand?.soort!=='bewaard'?stand?.soort||'toestel':stand||gekozen?'bewaard':'stil';
 const tekst={
  fout:()=>stand.tekst,
  toestel:()=>t('Bewaard op je toestel. Vertrekt vanzelf als je weer verbinding hebt.'),
  wacht:()=>t('Bewaard op je toestel. We proberen het zo opnieuw.'),
  bewaard:()=>gekozen?t('Bewaard. De rest mag, maar moet niet.'):t('Bewaard.'),
  stil:()=>t('Eén tik en je bent klaar. De rest mag.'),
 }[soort]();
 if(el.dataset.soort===soort&&el.textContent===tekst)return;
 el.dataset.soort=soort;el.className=`dk-stand${soort==='stil'?' is-stil':soort==='fout'?' is-fout':''}`;
 el.innerHTML=soort==='bewaard'?VINK:soort==='toestel'||soort==='wacht'?TOESTEL:'';
 el.append(maak('span','',tekst));
}
let rijenStand='';
function tekenRijen(kaart){
 const rijen=[...VASTE_VRAGEN,...extraRijen(kaart),COACH_VRAAG].map(vraag=>rijVan(vraag,kaart,{gewichtVerborgen}));
 // Niets veranderd: laat de knoppen staan, dan verspringt er niets en blijft de aandacht waar ze was.
 const nieuw=JSON.stringify([geladen,rijen]);
 if(nieuw===rijenStand)return;
 rijenStand=nieuw;
 const aandacht=document.activeElement?.closest?.('#rijen .dk-rij')?.dataset.vraag;
 $('rijen').replaceChildren(...rijen.map(({id,naam,onder,eigenTekst,waarde,vulIn})=>{
  const el=maak('button','dk-rij'),links=maak('span','dk-rij-naam'),pijl=maak('span','dk-pijl');
  el.type='button';el.dataset.vraag=id;el.disabled=!geladen;pijl.setAttribute('aria-hidden','true');
  links.append(maak('b','',naam));if(geladen&&onder)links.append(' ',maak('small',eigenTekst?'is-eigen':'',onder));
  el.append(links,' ',maak('span',`dk-rij-waarde${waarde?'':' is-leeg'}`,geladen?waarde||vulIn:''),' ',pijl);
  el.onclick=()=>open(id);
  return el;
 }));
 if(aandacht)$('rijen').querySelector(`[data-vraag="${aandacht}"]`)?.focus();
}
function teken(){const kaart=kaartNu();tekenKop();tekenWeek(kaart);tekenGevoel(kaart);tekenRijen(kaart);}

// Een melding boven de kaart. Zonder tekst gaat ze weg.
function meld(tekst='',knoppen=[],{dringend=false}={}){
 const el=$('melding');el.hidden=!tekst;el.replaceChildren();
 if(!tekst)return;
 el.className='dk-melding';el.setAttribute('role',dringend?'alert':'status');el.append(maak('p','',tekst));
 if(!knoppen.length)return;
 const rij=maak('div','dk-knoppen');
 rij.append(...knoppen.map(([naam,doe])=>{const knop=maak('button','dk-knop dk-knop--stil',naam);knop.type='button';knop.onclick=doe;return knop;}));
 el.append(rij);
}

// --- de kaart van een dag ophalen -------------------------------------------------------------------------------
// Wie de pagina zonder verbinding opende, krijgt ook kort na de verbinding nog de kopie van het toestel: de datalaag
// bekijkt de aanmelding om de dertig seconden opnieuw. Die kopie weet niets van wat de server ondertussen bevestigde.
const NA_AANMELDING_MS=31000;
async function laad({stil=false}={}){
 const mijn=++beurt;
 // Van wanneer de kaart is: van nu als ze van de server komt, anders van toen de kopie gemaakt werd.
 let vanaf=Date.now(),uitKopie=false;
 const hoorKopie=({detail})=>{uitKopie=true;vanaf=Math.min(vanaf,detail.op);};
 clearTimeout(verversTimer);
 if(!stil){
  // De bolletjes en de vragen blijven staan, zodat er niets verspringt; de antwoorden van de andere dag gaan weg.
  geladen=false;stand=null;meld();basis={...legeKaart({datum,vandaag}),week:basis.week,vragen:basis.vragen,geslacht:basis.geslacht};teken();
 }
 addEventListener('mdk-kopie',hoorKopie);
 try{
  const kaart=await getDagboekKaart(datum);
  if(mijn!==beurt)return;
  // Bevestigde de server daarna nog een antwoord, dan staat dat niet in deze kaart: leg het erbovenop.
  const nieuwer=bevestigd.filter(({op})=>op>=vanaf);
  basis=nieuwer.reduce((tot,{perDag})=>metWachtendeVelden(tot,perDag),keuzeHier?{...kaart,vragen:vragenNaKeuze({eigen:eigenVragen,vragen:kaart.vragen})}:kaart);
  geladen=true;geladenOp=uitKopie?0:Date.now();if(!stil)meld();
  if(uitKopie&&nieuwer.length)planVerversing(NA_AANMELDING_MS);
 }catch(fout){
  if(mijn!==beurt)return;
  if(stil&&geladen)return;
  // Invullen kan altijd: enkel wat je aantikt, wordt bewaard, en de rest van die dag blijft staan.
  geladen=true;
  if(fout?.code==='OFFLINE')meld(t('Geen verbinding. Je kunt gewoon invullen: alles vertrekt vanzelf als je weer verbinding hebt.'));
  else meld(`${t('Je dagboek laden lukt even niet.')} ${t('Wat je al invulde, zie je straks weer. Invullen kan wel.')}`,[[t('Opnieuw proberen'),()=>laad()]],{dringend:true});
 }finally{removeEventListener('mdk-kopie',hoorKopie);}
 teken();
}
function naarDag(nieuw){
 if(!isDatum(nieuw)||nieuw>vandaag||nieuw===datum){$('datum').value=datum;return;}
 datum=nieuw;
 // De dag staat in het adres: na het verversen of het wisselen van taal sta je nog op dezelfde dag.
 history.replaceState(history.state,'',datum===vandaag?location.pathname:`${location.pathname}?datum=${datum}`);
 return laad();
}
$('datum').addEventListener('change',()=>naarDag($('datum').value));
// Op een computer opent een tik op de datum anders niets; op een telefoon doet het toestel dat zelf.
$('datum').addEventListener('click',()=>{try{$('datum').showPicker?.();}catch{/* dan opent het toestel hem zelf */}});

// --- de bladen --------------------------------------------------------------------------------------------------
const bladen=maakBladen({bewaar,bijDicht:id=>(id==='toevoegen'?$('toevoegen'):$('rijen').querySelector(`[data-vraag="${id}"]`))?.focus()});
function open(id){
 const kaart=kaartNu();
 bladen.vraag(vraagVan(id),{dag:kaart.dag,vandaag,vorigGewicht:gewichtVerborgen?null:kaart.vorig_gewicht});
}
// "+ Iets toevoegen". Elke tik bewaart de volledige lijst bij het account; na elkaar, zodat de laatste tik wint.
let keuzeHier=false,keuzeRij=Promise.resolve(),bewaardeKeuze=null;
const coachVragen=()=>basis.vragen.filter(vraag=>vraag.door==='coach').map(vraag=>vraag.id);
function wissel(id){
 // De lijst van nu: wat op de kaart staat, en wat de klant zelf koos maar de coach ook vraagt.
 const coach=coachVragen(),lijst=[...basis.vragen.filter(vraag=>vraag.door!=='coach').map(vraag=>vraag.id),...(eigenVragen||[]).filter(v=>coach.includes(v))];
 if(!keuzeHier)bewaardeKeuze={eigen:eigenVragen,vragen:basis.vragen};
 keuzeHier=true;zetVragen(wisselVraag({eigen:lijst,vragen:basis.vragen,id}));
 const deze=eigenVragen;
 keuzeRij=keuzeRij.catch(()=>{}).then(async()=>{
  // Tikte de klant ondertussen verder, dan gaat enkel de laatste lijst naar het account.
  if(deze!==eigenVragen)return;
  try{await bewaarVoorkeur('dagboek_vragen',deze);bewaardeKeuze={eigen:deze,vragen:basis.vragen};}
  catch(fout){if(deze===eigenVragen){eigenVragen=bewaardeKeuze.eigen;basis={...basis,vragen:bewaardeKeuze.vragen};teken();}throw Error(t(fout.message));}
 });
 return keuzeRij;
}
function zetVragen(lijst){eigenVragen=lijst;basis={...basis,vragen:vragenNaKeuze({eigen:lijst,vragen:basis.vragen})};teken();}
$('toevoegen').onclick=()=>bladen.keuzes({
 groepen:keuzesPerGroep(basis.geslacht),
 stand:()=>({coach:new Set(coachVragen()),gekozen:new Set(basis.vragen.map(vraag=>vraag.id))}),
 tik:wissel,
});

// --- weggaan en terugkomen --------------------------------------------------------------------------------------
// "Klaar": geef een antwoord dat nog onderweg is even de tijd, dan klopt het beginscherm meteen. Lukt het niet, dan staat
// het in de wachtrij en neemt het beginscherm het mee.
$('klaar').addEventListener('click',async gebeurtenis=>{
 if(gebeurtenis.metaKey||gebeurtenis.ctrlKey||navigator.onLine===false||!Object.keys(bewaarder.wachtend()).length)return;
 gebeurtenis.preventDefault();
 await Promise.race([bewaarder.verstuurAlles(),new Promise(klaar=>setTimeout(klaar,900))]).catch(()=>{});
 location.href=$('klaar').href;
});
addEventListener('pagehide',()=>bladen.spoel());
addEventListener('online',()=>bewaarder.verstuurAlles().then(()=>laad({stil:true})));
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden'){bladen.spoel();return;}
 const nu=dagVanToestel();
 if(nu!==vandaag){
  // De app stond open en het is een andere dag geworden: wie op vandaag stond, staat op de nieuwe vandaag.
  const mee=datum===vandaag;vandaag=nu;basis={...basis,vandaag:nu,week:[]};
  if(mee){bladen.sluit();datum=nu;laad();}else laad({stil:true});
  return;
 }
 bewaarder.verstuurAlles();
 if(Date.now()-geladenOp>60000)laad({stil:true});
});

// --- een concept van het oude formulier -------------------------------------------------------------------------
// Tot vandaag bewaarde de pagina elke toets als concept, tot je op Versturen tikte. Bleef er zo iets liggen, dan vragen we
// één keer of het bewaard mag worden: de klant verstuurde het nooit zelf.
const CONCEPT=`mdk2-daglog-concept-${userId}-`;
async function toonConcept(){
 let dagen=[];
 try{dagen=Object.keys(localStorage).filter(sleutel=>sleutel.startsWith(CONCEPT)).map(sleutel=>sleutel.slice(CONCEPT.length)).sort().reverse();}catch{return;}
 for(const dag of dagen){
  const weg=()=>{try{localStorage.removeItem(CONCEPT+dag);}catch{/* dan vragen we het een volgende keer opnieuw */}};
  if(!isDatum(dag)||dag>vandaag||dag<dagErbij(vandaag,-30)){weg();continue;}
  let velden={};
  try{const payload=JSON.parse(localStorage.getItem(CONCEPT+dag))?.payload;velden=veldenUitConcept(payload,(dag===datum?kaartNu():await getDagboekKaart(dag)).dag);}
  catch(fout){if(!(fout instanceof SyntaxError))return;}
  if(!Object.keys(velden).length){weg();continue;}
  if(!$('melding').hidden)return;
  meld(t('Op {dag} vulde je iets in dat nooit verstuurd is. Wil je het bewaren?',{dag:dagInZin(dag,vandaag)}),[
   // Het concept gaat pas weg als zijn antwoorden in de wachtrij staan.
   [t('Bewaren'),()=>{meld();if(dag!==datum)naarDag(dag);if(bewaar(velden))weg();}],
   [t('Weggooien'),()=>{weg();meld();toonConcept();}],
  ]);
  return;
 }
}

// --- start ------------------------------------------------------------------------------------------------------
const voorkeuren=await leesVoorkeuren().catch(()=>({}));
eigenVragen=Array.isArray(voorkeuren.dagboek_vragen)?voorkeuren.dagboek_vragen:null;
gewichtVerborgen=voorkeuren.gewicht_verborgen===true;
const kompas=getKompasAccess(userId).catch(()=>null);
await laad();
bewaarder.verstuurAlles();
if(!basis.afgeleid&&$('melding').hidden)await toonConcept();
if((await kompas)?.enabled)(await import('/assets/features/client/dagboek-advies.js')).toonDagboekAdvies({plaats:$('advies'),userId});
