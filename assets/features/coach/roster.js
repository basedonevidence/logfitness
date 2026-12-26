import {requireSession,listClients,listClientRecords,listKompasAccess,listClientProgramRates,today} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError} from '../../ui/shell.js';
import {loadRosterBulk,loadRosterLicht} from './roster-summary.js';
import {renderAandachtRij,renderRosterCard,renderRosterRij} from './roster-view.js';
import {leesLaatsteLog} from './laatste-log.js';
import {aandachtVolgorde} from './reden.js';
import {datumVoluit} from './datum-woorden.js';
import {addClient,MAIL_MELDING} from '../../services/coach-client.js';
import {mountCoachMdktje} from './coach-mdktje.js';
await mountShell({role:'coach',active:'klanten'});
// Het MDK’tje van de coach: de knop bovenaan opent een chat per klant (coach-mdktje.js).
mountCoachMdktje();
const root=document.getElementById('roster'),stats=document.getElementById('roster-stats'),refreshButton=document.getElementById('refresh-roster');
const aandachtVak=document.getElementById('roster-aandacht'),bijgewerkt=document.getElementById('roster-updated');
// Tot 820 px breed is dit een lijst met één regel per klant (22/12/2026, nr. 20). Tegels, filter en schuif horen bij de
// kaarten op een computer. De lijst heeft genoeg aan een lichte lading: vier verzoeken in plaats van dertien.
const smal=matchMedia('(max-width: 820px)');
const AANDACHT_GSM=6,AANDACHT_BREED=8;
let alleAandacht=false,opgehaald=0;
// Kaartgrootte van volle lijstweergave (150%) tot een overzicht waarin er tien op een rij passen (30%).
// De stappen 2 tot en met 6 houden exact de waarden van voordien, zodat een opgeslagen voorkeur blijft kloppen.
const DENSITY_STEPS=[1.5,1.35,1.2,1.1,1,0.9,0.8,0.7,0.6,0.5,0.45,0.4,0.35,0.3];
const LIST_DENSITY=0;
let entries=[],loading=false,view='grid',viewKey='mdk2-coach-roster-view',density=4,densityKey='mdk2-coach-roster-density',observedGrid=null;
const densityInput=document.getElementById('roster-density'),densityOutput=document.getElementById('roster-density-value');
const gridObserver=new ResizeObserver(()=>applyDensity());
function applyDensity(){
 const grid=document.getElementById('roster-grid');
 if(grid!==observedGrid){gridObserver.disconnect();observedGrid=grid;if(grid)gridObserver.observe(grid);}
 // A fixed design width keeps text wrapping and proportions identical at
 // every slider setting. Zoom changes layout size as well as painted size.
 const available=grid?.clientWidth||root.clientWidth,baseWidth=320;
 const scale=Math.min(DENSITY_STEPS[density]??1,Math.max(0.1,available/baseWidth));
 const width=baseWidth*scale,columns=Math.max(1,Math.floor((available+16)/(width+16)));
 if(grid){grid.style.setProperty('--roster-columns',columns);grid.style.setProperty('--roster-card-width',`${width}px`);grid.style.setProperty('--roster-card-scale',scale);grid.dataset.columns=String(view==='list'?1:columns);}
 const percent=Math.round((density===LIST_DENSITY?DENSITY_STEPS[LIST_DENSITY]:scale)*100);
 densityInput.value=String(density);
 densityOutput.textContent=density===LIST_DENSITY?'Lijst':view==='list'?`Kaarten: ${percent}%`:`${percent}%`;
 densityInput.setAttribute('aria-valuetext',density===LIST_DENSITY
  ?`Kaartgrootte ${percent} procent; volledige lijstweergave`
  :`Kaartgrootte ${percent} procent; tekst, balkjes en knoppen schalen mee`);
}

// Kaarten kleiner maken verandert de paginahoogte met een factor vier tot zeven. De
// browser houdt dan wel de scrollpositie in pixels aan, maar die wijst na afloop naar een
// heel andere klant: je keek naar nummer 40 en staat ineens bij nummer 12. Dat voelt alsof
// het dashboard opnieuw laadt. Daarom onthouden we welke kaart bovenaan stond en zetten we
// die na de verandering terug op dezelfde plek.
function bewaarAnker(){
 const grid=document.getElementById('roster-grid')||document.getElementById('roster-rijen');
 if(!grid)return null;
 for(const kaart of grid.children){
  const doos=kaart.getBoundingClientRect();
  if(doos.bottom>0)return {kaart,afstand:doos.top};
 }
 return null;
}
function herstelAnker(anker){
 if(!anker||!anker.kaart.isConnected)return;
 // Meteen corrigeren pakt het grootste deel, maar de browser verzet de scrollpositie zelf
 // pas nadat hij opnieuw heeft opgemaakt. Daarom nog een keer in het volgende frame.
 const zet=()=>{
  if(!anker.kaart.isConnected)return;
  const verschil=anker.kaart.getBoundingClientRect().top-anker.afstand;
  if(Math.abs(verschil)>1)window.scrollTo(0,Math.max(0,window.scrollY+verschil));
 };
 zet();
 requestAnimationFrame(()=>{zet();requestAnimationFrame(zet);});
}
function applyView(){
 applyDensity();
 const grid=document.getElementById('roster-grid');if(grid)grid.dataset.view=view;
 for(const button of document.querySelectorAll('[data-view-button]'))button.setAttribute('aria-pressed',String(button.dataset.view===view));
}
const anoniemSinds=op=>datumVoluit(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date(op)),today());
function anoniemeKlanten(lijst){
 if(!lijst.length)return '';
 return `<details class="roster-anoniem"><summary>Anonieme klanten <span class="roster-anoniem-aantal">${lijst.length}</span></summary><ul class="roster-anoniem-lijst">${lijst.map(x=>{const id=encodeURIComponent(x.client.id);return `<li data-client-id="${e(x.client.id)}"><a class="roster-anoniem-naam" href="/coach/klant.html?id=${id}"><strong>${e(x.client.voornaam||'Anonieme klant')}</strong><small>Anoniem sinds ${e(anoniemSinds(x.client.geanonimiseerd_op))}</small></a><a class="roster-anoniem-knop" href="/coach/doc.html?klant=${id}">Logboek</a></li>`;}).join('')}</ul></details>`;
}
const opNaam=(a,b)=>(a.client.voornaam||a.client.email||'').localeCompare(b.client.voornaam||b.client.email||'');
// Eerst wie je nodig heeft, met de reden in woorden. Wie pas stilviel staat bovenaan; de rest zit achter één knop.
function toonAandacht(actief,past,query){
 const lijst=actief.filter(x=>x.reden&&past(x)).sort(aandachtVolgorde),grens=smal.matches?AANDACHT_GSM:AANDACHT_BREED;
 const alles=alleAandacht||Boolean(query)||lijst.length<=grens+1;
 aandachtVak.hidden=!lijst.length;
 aandachtVak.innerHTML=lijst.length?`<h2>Vraagt aandacht</h2><div class="cg-rijen">${(alles?lijst:lijst.slice(0,grens)).map(renderAandachtRij).join('')}</div>${alles?'':`<button type="button" class="cg-toon" id="aandacht-alle">Toon alle ${lijst.length}</button>`}`:'';
 const knop=document.getElementById('aandacht-alle');
 if(knop)knop.onclick=()=>{alleAandacht=true;render();aandachtVak.querySelectorAll('.cg-rij')[grens]?.focus({preventScroll:true});};
}
function render(){
 // Werd het scherm breder na een lichte lading, dan ontbreekt wat de kaarten tonen: eerst alles ophalen.
 if(!smal.matches&&entries.some(x=>x.licht)){refresh();return;}
 const query=document.getElementById('zoek').value.trim().toLowerCase(),past=x=>`${x.client.voornaam||''} ${x.client.email||''}`.toLowerCase().includes(query);
 // Wie 2 jaar niet actief was, is anoniem gemaakt (bewaartermijn, DPIA M14). Het logboek blijft te zien, maar op een
 // aparte lijst: die klanten tellen niet mee in de statussen.
 const anoniem=entries.filter(x=>x.client.geanonimiseerd_op),actief=entries.filter(x=>!x.client.geanonimiseerd_op);
 toonAandacht(actief,past,query);
 if(smal.matches)toonRijen(actief,past);else toonKaarten(actief,past);
 root.insertAdjacentHTML('beforeend',anoniemeKlanten(anoniem.filter(past)));
 const wis=document.getElementById('roster-wis');if(wis)wis.onclick=()=>{document.getElementById('zoek').value='';document.getElementById('filter').value='all';render();document.getElementById('zoek').focus();};
 const eerste=document.getElementById('roster-eerste');if(eerste)eerste.onclick=()=>document.getElementById('new-client').click();
 applyView();
}
const leeg=actief=>actief.length?'<div class="roster-leeg"><p>Geen klant gevonden.</p><button type="button" class="knop knop--stil" id="roster-wis">Toon alle klanten</button></div>':'<div class="roster-leeg"><p>Je hebt nog geen klanten.</p><button type="button" class="knop" id="roster-eerste">Klant toevoegen</button></div>';
// Op een gsm: alle klanten op naam, ook wie hierboven al bij "Vraagt aandacht" staat. Zo vind je iedereen op zijn plek.
function toonRijen(actief,past){
 const rows=actief.filter(past).sort(opNaam);
 stats.innerHTML='';
 root.innerHTML=`<h2>Alle klanten</h2>${rows.length?`<div id="roster-rijen" class="cg-rijen">${rows.map(renderRosterRij).join('')}</div>`:leeg(actief)}`;
}
function toonKaarten(actief,past){
 const filter=document.getElementById('filter').value,priority={low:0,attention:1,unknown:2,good:3};
 const rows=actief.filter(x=>past(x)&&(filter==='all'||(filter==='recent'?x.daysSince===0:x.adherence?.state===filter))).sort((a,b)=>(priority[a.adherence?.state]??2)-(priority[b.adherence?.state]??2)||opNaam(a,b));
 const states=[['all','Alle klanten',actief.length],['good','Op koers',actief.filter(x=>x.adherence?.state==='good').length],['attention','Wisselend',actief.filter(x=>x.adherence?.state==='attention').length],['low','Bespreken',actief.filter(x=>x.adherence?.state==='low').length],['unknown','Nog geen score',actief.filter(x=>x.adherence?.score==null).length]];
 stats.innerHTML=states.map(([key,label,count])=>`<button type="button" class="roster-stat" data-status-filter="${key}" aria-pressed="${filter===key}"><span>${label}</span><strong>${count}</strong></button>`).join('');
 for(const button of stats.querySelectorAll('button'))button.onclick=()=>{document.getElementById('filter').value=button.dataset.statusFilter;render();};
 const errors=actief.filter(x=>x.unavailable).length;
 root.innerHTML=`${errors?`<p class="roster-data-warning" role="status">Bij ${errors} ${errors===1?'klant kon':'klanten kon'} niet alles geladen worden. Geen score betekent dus niet dat iemand achterloopt.</p>`:''}<div class="roster-section-heading"><h2>Alle klanten</h2><p class="roster-count">${rows.length} van ${actief.length} ${actief.length===1?'klant':'klanten'}</p></div>${rows.length?`<div id="roster-grid" class="roster-list" data-view="${view}">${rows.map(renderRosterCard).join('')}</div>`:leeg(actief)}`;
}
// Het overzicht blijft binnen dit tabblad bewaard, zodat terugkeren van een klantpagina
// niet opnieuw alle klanten ophaalt. Het staat in sessionStorage: alleen dit tabblad, weg
// zodra het sluit, en uitloggen wist het mee omdat de sleutel met mdk2- begint. Scores gaan
// over kalenderdagen, dus bij een nieuwe dag geldt het bewaarde overzicht niet meer.
let cacheSleutel=null;
const CACHE_VERSIE=2;
const tijdstip=op=>new Date(op).toLocaleTimeString('nl-BE',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Brussels'});
function leesOverzicht(){
 if(!cacheSleutel)return null;
 try{
  const bewaard=JSON.parse(sessionStorage.getItem(cacheSleutel)||'null');
  // Een overzicht van een vorige versie van de app mist de reden in woorden: dan halen we alles opnieuw op.
  if(!bewaard||bewaard.versie!==CACHE_VERSIE||bewaard.dag!==today()||!Array.isArray(bewaard.entries)||!bewaard.entries.length)return null;
  // De lichte lijst van een gsm heeft niet wat de kaarten tonen; andersom kan wel.
  return !smal.matches&&bewaard.entries.some(x=>x.licht)?null:bewaard;
 }catch{return null;}
}
function bewaarOverzicht(op=Date.now()){
 if(!cacheSleutel)return;
 // Past het niet in de opslag, dan werkt het dashboard gewoon door zonder bewaren.
 try{sessionStorage.setItem(cacheSleutel,JSON.stringify({versie:CACHE_VERSIE,op,dag:today(),entries}));}
 catch{try{sessionStorage.removeItem(cacheSleutel);}catch{/* opslag niet beschikbaar */}}
}
// Sloeg de coach bij een klant iets op dat in de score meetelt, dan zet de servicelaag die
// klant hier neer. Het overzicht blijft dan staan en alleen die ene klant wordt opnieuw
// gerekend. Feedback en notities komen hier niet in: het dashboard leest die tabellen niet.
const vuilSleutel=()=>cacheSleutel&&cacheSleutel.replace('-cache-','-vuil-');
function leesVuil(){
 try{const vuil=JSON.parse(sessionStorage.getItem(vuilSleutel())||'[]');return Array.isArray(vuil)?vuil.filter(id=>typeof id==='string'):[];}
 catch{return [];}
}
const wisVuil=()=>{try{sessionStorage.removeItem(vuilSleutel());}catch{/* opslag niet beschikbaar */}};
// Terugkeren van een klantpagina is een volledige app-start, dus de browser zet de
// scrollpositie terug op een pagina die op dat moment nog leeg is: je stond bij klant 40 en
// staat weer bovenaan. We onthouden daarom zelf waar hij stond en zetten dat terug zodra de
// kaarten er staan, en alleen als de browser het zelf niet al gedaan heeft.
const scrollSleutel=()=>cacheSleutel&&cacheSleutel.replace('-cache-','-scroll-');
// De browser zet de scrollpositie zelf terug op een pagina die dan nog leeg is, en springt
// daarmee naar boven. Wij weten wel wanneer de kaarten er staan, dus doen we het zelf.
try{history.scrollRestoration='manual';}catch{/* niet ondersteund */}
// De positie wordt tijdens het scrollen onthouden en pas bij het verlaten weggeschreven.
// Allebei nodig: WebKit zet de pagina soms al op nul voor het vertrek gemeld wordt, dus
// uitlezen bij vertrek geeft een nul; en wegschrijven in een frame haalt het niet altijd,
// want een navigatie kan eerder beginnen dan het volgende frame.
let laatsteScroll=null,scrollBewaren=false;
addEventListener('scroll',()=>{laatsteScroll=Math.round(window.scrollY);},{passive:true});
// Een klik gaat vrijwel altijd aan een vertrek vooraf, en op dat moment klopt de positie nog
// zeker. Het scrollevenement komt pas bij de volgende tekenbeurt en kan een snelle navigatie
// missen.
addEventListener('click',()=>{laatsteScroll=Math.round(window.scrollY);},{capture:true,passive:true});
const bewaarScroll=()=>{
 if(!scrollBewaren||laatsteScroll===null||!cacheSleutel)return;
 try{sessionStorage.setItem(scrollSleutel(),String(laatsteScroll));}catch{/* opslag niet beschikbaar */}
};
addEventListener('pagehide',bewaarScroll);
// Op iOS eindigt een app vaker met verbergen dan met een net vertrek.
addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')bewaarScroll();});
function herstelScroll(){
 if(!cacheSleutel)return;
 let y=0;try{y=Number(sessionStorage.getItem(scrollSleutel())||0);}catch{y=0;}
 scrollBewaren=true;
 if(!Number.isFinite(y)||y<=0)return;
 // De paginahoogte ligt pas vast na de opmaak van de kaarten, en die kan een paar frames
 // duren. Daarom sturen we kort bij, tot de positie klopt of de coach zelf scrolt.
 let frames=0,raak=0,eigen=false;
 const laatLos=()=>{eigen=true;};
 for(const gebaar of ['wheel','touchstart','keydown'])addEventListener(gebaar,laatLos,{once:true,passive:true});
 const zet=()=>{
  if(eigen||raak>1||frames++>40)return;
  if(Math.abs(window.scrollY-y)<=1)raak++;else{raak=0;window.scrollTo(0,y);}
  requestAnimationFrame(zet);
 };
 requestAnimationFrame(zet);
}
const laad=(klanten,licht)=>licht?loadRosterLicht(klanten,listClientRecords,today(),leesLaatsteLog):loadRosterBulk(klanten,listClientRecords,today(),listKompasAccess,listClientProgramRates,leesLaatsteLog);
async function refresh(){
 if(loading)return;loading=true;refreshButton.disabled=true;root.setAttribute('aria-busy','true');stats.setAttribute('aria-busy','true');
 for(const button of stats.querySelectorAll('button'))button.disabled=true;
 try{
  const clients=await listClients();
  // Staan er al kaarten, dan blijven die staan terwijl we bijwerken. Ze leegvegen voelde als
  // een herlaadbeurt en kostte bovendien de plek in de lijst.
  if(entries.length&&(smal.matches||!entries.some(x=>x.licht)))bijgewerkt.textContent='Bijwerken…';
  else root.innerHTML=`<p class="roster-loading" role="status">${clients.length} ${clients.length===1?'klant':'klanten'} laden…</p>`;
  const anker=bewaarAnker();
  entries=await laad(clients,smal.matches);opgehaald=Date.now();
  render();herstelAnker(anker);bewaarOverzicht();wisVuil();bijgewerkt.textContent=`Bijgewerkt ${tijdstip(opgehaald)}`;
 }catch(error){entries=[];stats.innerHTML='';aandachtVak.hidden=true;root.innerHTML=`${renderError(error.message)}<button id="retry-roster" class="knop knop--stil" type="button">Opnieuw proberen</button>`;document.getElementById('retry-roster').onclick=refresh;bijgewerkt.textContent='Bijwerken mislukt';}
 finally{loading=false;refreshButton.disabled=false;root.removeAttribute('aria-busy');stats.removeAttribute('aria-busy');}
 // Werd het scherm breder tijdens het laden, dan volgt meteen de volledige lading.
 if(!smal.matches&&entries.some(x=>x.licht))refresh();
}
// Alleen de klanten opnieuw rekenen waar de coach net iets bij opsloeg. Dezelfde bulklezer,
// met een kortere lijst: zes queries voor een handvol klanten in plaats van voor allemaal. De
// kaarten blijven ondertussen staan en het tijdstip blijft dat van de oudste cijfers, want
// de rest van het overzicht is niet opnieuw opgehaald.
async function ververs(ids,op){
 const klanten=entries.filter(x=>ids.includes(x.client.id)).map(x=>x.client);
 if(loading||!klanten.length){wisVuil();return;}
 loading=true;refreshButton.disabled=true;root.setAttribute('aria-busy','true');
 try{
  const verse=await laad(klanten,entries.some(x=>x.licht));
  const perId=new Map(verse.map(x=>[x.client.id,x]));
  entries=entries.map(x=>perId.get(x.client.id)||x);
  const anker=bewaarAnker();render();herstelAnker(anker);bewaarOverzicht(op);wisVuil();
 }catch{/* De bewaarde cijfers blijven staan en de klant blijft gemarkeerd, dus de volgende
  keer wordt het opnieuw geprobeerd. Vernieuwen haalt hoe dan ook alles op. */}
 finally{loading=false;refreshButton.disabled=false;root.removeAttribute('aria-busy');}
}
// Slepen aan de schuif levert tientallen input-events per seconde. Elke stap opnieuw
// 92 kaarten laten opmaken kost ongeveer 80 ms, en tussendoor wordt de pagina korter dan
// de scrollpositie: de browser kapt die af en de coach staat ineens weer bij zijn eerste
// klant. Daarom hoogstens een opmaak per frame, met het anker van voor de sleep.
let schuifFrame=null,schuifAnker=null,schuifRust=null;
const pasDichtheidToe=()=>{
 schuifFrame=null;
 applyView();
 herstelAnker(schuifAnker);
};
// Het anker geldt voor een hele sleepbeweging. Het loslaten gebeurt op pointerup, maar ook
// na een korte stilte: bij toetsenbordbediening of een afgebroken aanraking komt die
// pointerup er nooit, en een oud anker zou de coach naar een plek sturen waar hij niet was.
const laatAnkerLos=()=>{clearTimeout(schuifRust);schuifRust=null;schuifAnker=null;};
for(const eind of ['pointerup','pointercancel','blur'])densityInput.addEventListener(eind,laatAnkerLos);
densityInput.addEventListener('input',()=>{
 density=Number(densityInput.value);view=density===LIST_DENSITY?'list':'grid';
 try{localStorage.setItem(densityKey,String(density));localStorage.setItem(viewKey,view);}catch{}
 if(schuifAnker===null)schuifAnker=bewaarAnker();
 clearTimeout(schuifRust);schuifRust=setTimeout(laatAnkerLos,250);
 if(schuifFrame===null)schuifFrame=requestAnimationFrame(pasDichtheidToe);
});
refreshButton.onclick=refresh;
// Op een gsm staat Vernieuwen onderaan, want bovenaan telt wie je nodig heeft. Daarom ververst de lijst daar ook vanzelf
// als je naar de app terugkeert en ze ouder is dan vijf minuten.
const voet=document.getElementById('roster-voet'),acties=document.querySelector('.roster-heading-actions');
function zetVernieuwen(){if(smal.matches)voet.append(bijgewerkt,refreshButton);else{acties.prepend(bijgewerkt);acties.append(refreshButton);}}
zetVernieuwen();
smal.addEventListener('change',()=>{zetVernieuwen();if(!loading&&entries.length)render();});
addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&smal.matches&&entries.length&&Date.now()-opgehaald>300000)refresh();});
for(const id of ['zoek','filter'])document.getElementById(id).addEventListener(id==='zoek'?'input':'change',()=>{if(!loading)render();});
// Klant toevoegen: account aanmaken, meteen aan deze coach koppelen en de link tonen.
// Dezelfde module draait ook op pagina's zonder dit formulier; die slaan het over.
const dialog=document.getElementById('new-client-dialog'),newClientForm=document.getElementById('new-client-form');
const clientLink=()=>`${location.origin}/`;
function resetNewClient(){
 newClientForm.reset();
 document.getElementById('new-client-done').hidden=true;
 document.getElementById('new-client-status').textContent='';
 delete document.getElementById('new-client-status').dataset.error;
 document.getElementById('new-client-save').disabled=false;
 newClientForm.elements.voornaam.focus();
}
if(dialog&&newClientForm){
 document.getElementById('new-client').onclick=()=>{dialog.showModal();resetNewClient();};
document.getElementById('new-client-close').onclick=()=>dialog.close();
document.getElementById('new-client-again').onclick=()=>resetNewClient();
document.getElementById('new-client-copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(clientLink());document.getElementById('new-client-status').textContent='Link gekopieerd.';}
 catch{document.getElementById('new-client-status').textContent='Kopiëren lukt niet in deze browser. Selecteer de link hierboven.';}
};
newClientForm.onsubmit=async event=>{
 event.preventDefault();
 const save=document.getElementById('new-client-save'),status=document.getElementById('new-client-status');
 if(save.disabled)return;
 save.disabled=true;status.textContent='Klant toevoegen…';delete status.dataset.error;
 try{
  const result=await addClient({voornaam:newClientForm.elements.voornaam.value,email:newClientForm.elements.email.value,uitlegmail:newClientForm.elements.uitlegmail.checked});
  // Met de uitlegmail verstuurd is de link er alleen nog ter reserve; anders stuurt de coach hem zelf (26/11/2026).
  const naam=result.client.voornaam||(result.status==='bestond_al'?'Deze klant':'De klant');
  const kop=result.status==='bestond_al'?`${naam} stond al bij jou.`:`${naam} is toegevoegd.`;
  document.getElementById('new-client-done-text').textContent=result.mail==='verstuurd'?`${kop} De uitlegmail is verstuurd. De link:`
   :`${kop}${MAIL_MELDING[result.mail]?` ${MAIL_MELDING[result.mail]}`:''} Stuur de klant deze link:`;
  document.getElementById('new-client-link').textContent=clientLink();
  document.getElementById('new-client-done').hidden=false;
  status.textContent='';
  document.getElementById('new-client-copy').focus();
  await refresh();
 }catch(error){
  status.textContent=error.message;status.dataset.error='true';save.disabled=false;
 }
 };
}
for(const button of document.querySelectorAll('[data-view-button]'))button.onclick=()=>{const anker=bewaarAnker();view=button.dataset.view;
 // De schuif staat helemaal op lijst: terug naar kaarten betekent één stap kleiner.
 if(view==='grid'&&density===LIST_DENSITY)density=LIST_DENSITY+1;
 try{localStorage.setItem(viewKey,view);localStorage.setItem(densityKey,String(density));}catch{}applyView();herstelAnker(anker);};
try{const session=await requireSession({coach:true});if(session){viewKey+='-'+session.user.id;densityKey+='-'+session.user.id;try{// Let op: een ontbrekende sleutel is null, en Number(null) is 0 — net de lijststand.
 const rawDensity=localStorage.getItem(densityKey),savedDensity=rawDensity===null?NaN:Number(rawDensity);if(Number.isInteger(savedDensity)&&savedDensity>=0&&savedDensity<DENSITY_STEPS.length)density=savedDensity;const saved=localStorage.getItem(viewKey);if(['grid','list'].includes(saved))view=saved;if(density===LIST_DENSITY)view='list';}catch{}cacheSleutel=`mdk2-coach-roster-cache-${session.user.id}`;applyView();
 // Staat het overzicht van vandaag nog in dit tabblad, dan tonen we dat meteen; wie verse
 // cijfers wil, drukt op Vernieuwen. Zo kost terugkeren geen enkele nieuwe ophaling.
 const bewaard=leesOverzicht();
 if(bewaard){
  entries=bewaard.entries;opgehaald=bewaard.op;render();herstelScroll();
  bijgewerkt.textContent=`Bijgewerkt ${tijdstip(bewaard.op)}`;
  const vuil=leesVuil().filter(id=>entries.some(x=>x.client.id===id));
  if(vuil.length)await ververs(vuil,bewaard.op);else wisVuil();
 }
 else {await refresh();scrollBewaren=true;}}}catch(error){root.innerHTML=renderError(error.message);}
