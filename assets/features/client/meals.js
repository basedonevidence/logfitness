// Mijn maaltijden: de eigen bibliotheek van de klant. Een maaltijd opnieuw toevoegen aan een dag, delen met een
// QR-code, verwijderen, of er een samenstellen uit de voedingslijst.
//
// Versie 1.1 (22/12/2026, nr. 27 van de werklijst): een kaart toont de naam, de kcal en één knop, "Toevoegen aan dag"
// (maaltijden-kaart.js). Het aantal porties kies je met dezelfde − en + als op Voeding, per halve, en na het toevoegen
// staat onderaan "Toegevoegd · Zet terug".
import {requireSession,outbox,today,deleteRecord,listAllRecords,geenVerbinding} from '../../services/index.js';
import {listPersonalMeals,savePersonalMeal,deletePersonalMeal} from '../../services/meals.js';
import {normalizeMeal,encodeMeal,decodeMeal} from '../../services/meal-model.js';
import {mountShell,escapeHtml as e,renderError} from '../../ui/shell.js';
import QRCode from '../../vendor/qrcode.mjs';
import {bereidVoor,zoekVoeding} from './food-search.js';
import {leesMaaltijden,zoekMaaltijden,maaltijdTotalen,maaltijdItems} from './mijn-maaltijden-model.js';
import {macroTekst,kcalTekst,decimaal} from './macro-tekst.js';
import {basisVanMaaltijd} from './voeding-portie-model.js';
import {gramTekst} from './voeding-maten.js';
import {maaltijdKaart,inhoudVan} from './maaltijden-kaart.js';
import {maakPortieKiezer} from './portie-blad.js';
import {haalWeg,plaatsInWachtrij} from './terugzetten.js';
import {maakTerugzetBalk} from './terugzet-balk.js';
import {vraagStoppen} from './stop-vraag.js';
import {naastBlad} from './blad-stap.js';
// Taalkeuze (fase 2): alle tekst van deze pagina gaat door t(); in het Nederlands geeft die exact dezelfde tekst
// terug. De namen van de maaltijden en hun ingrediënten zijn van de klant en worden niet vertaald; de maaltijd
// wordt met haar Nederlandse sleutel (ontbijt, lunch, ...) bewaard.
import {t,getal,vertaalPagina} from '../../ui/taal.js';
// Fase 4: een ingrediënt uit de voedingslijst staat in het Engels met zijn Engelse naam op het scherm en is er ook
// op te zoeken; wat bewaard en gedeeld wordt, blijft de Nederlandse naam.
import {laadEngelseLijst,metEngels,toonNaam,lijstNaam,maaltijdNaam,engelseNamen} from './voedingslijst-taal.js';
const lijstKlaar=laadEngelseLijst();
const $=id=>document.getElementById(id);
const root=$('meal-library'),dialog=$('meal-dialog');
// Pas vanaf zoveel maaltijden staat er een zoekveld: een korte lijst overzie je zo.
const ZOEK_VANAF=6,FOUT_MS=10000;
const VELDEN=['grams','kcal','eiwit','vet','kh','vezels'];
// Een functie: het woordenboek is er pas als de schil gestart is, dus de namen worden bij het tekenen opgehaald.
const labels=()=>({ontbijt:t('Ontbijt'),lunch:t('Lunch'),diner:t('Diner'),snack:t('Snack')});
const maaltijdVanNu=()=>{const uur=new Date().getHours();return uur<10?'ontbijt':uur<15?'lunch':uur<21?'diner':'snack';};
let session,lijst=[],voedingsDb=null;
const open=new Set();

const balk=maakTerugzetBalk({plaats:()=>dialog.open?null:$('terugzet-pagina')});
// Elk venster is een nieuwe beurt: sloot de klant het en opende hij een ander terwijl er nog iets bewaard werd, dan raakt
// dat het nieuwe niet.
let beurt=0;
function close(){delete dialog.dataset.vraagt;dialog.close();dialog.replaceChildren();}
const sluitAls=dit=>{if(dit===beurt&&dialog.open)close();};
// Het kruisje, Escape en een tik naast het venster. Staat er iets wat nog niet bewaard is (data-vraagt), dan eerst de vraag.
async function weg(){
 const dit=beurt;
 if('vraagt' in dialog.dataset&&!await vraagStoppen('blad'))return;
 sluitAls(dit);
}
function show(title,content){
 beurt+=1;delete dialog.dataset.vraagt;
 // De titel krijgt de focus (autofocus): een schermlezer begint bij wat dit venster is, en er staat geen gele rand om het
 // kruisje zodra het venster opengaat.
 dialog.innerHTML=`<button class="meal-close" data-sluit aria-label="${t('Sluiten')}" type="button">×</button><h2 id="meal-dialog-title" tabindex="-1" autofocus>${e(title)}</h2>${content}`;
 dialog.querySelector('.meal-close').onclick=weg;
 if(!dialog.open)dialog.showModal();
 balk.verplaats();
}

// --- de bibliotheek ---
function render(){
 $('meal-zoek').hidden=lijst.length<ZOEK_VANAF;
 if($('meal-zoek').hidden)$('meal-search').value='';
 const zichtbaar=zoekMaaltijden(lijst,$('meal-search').value);
 root.innerHTML=zichtbaar.length?zichtbaar.map(meal=>maaltijdKaart(meal,{uit:open.has(meal.id)})).join(''):`<p class="empty-state" role="status">${lijst.length?t('Geen maaltijd gevonden.'):t('Nog geen maaltijden bewaard. Stel er een samen, of bewaar er een bij het loggen.')}</p>`;
}
function klap(knop){
 const id=knop.dataset.open,uit=!open.has(id);
 if(uit)open.add(id);else open.delete(id);
 knop.setAttribute('aria-expanded',String(uit));
 root.querySelectorAll('[data-achter]').forEach(deel=>{if(deel.dataset.achter===id)deel.hidden=!uit;});
}
root.addEventListener('click',event=>{
 const knop=event.target.closest('button');if(!knop||!root.contains(knop))return;
 const {use:gebruik,share:deel,remove:weg}=knop.dataset,meal=lijst.find(een=>een.id===(gebruik||deel||weg));
 if(knop.dataset.open)klap(knop);
 else if(!meal)return;
 else if(gebruik)use(meal);
 else if(deel)share(meal);
 else remove(meal);
});
async function load(){const rijen=await listPersonalMeals();await lijstKlaar;lijst=leesMaaltijden(rijen,engelseNamen);render();}

// --- toevoegen aan een dag, en "Zet terug" ---
// Lukt het versturen niet door de verbinding, dan staat de registratie veilig in de wachtrij: dat is geen fout. Een
// poging die wel mislukte, hergebruikt bij dezelfde inhoud haar plaats, zodat er geen dubbele rij komt.
const mislukt=new Set();
const inWachtrij=sleutel=>outbox.pending(session.user.id).find(entry=>entry.key===outbox.key(session.user.id,sleutel))||null;
const zonderVerbinding=async()=>{try{return session.offline===true||await geenVerbinding();}catch{return false;}};
const terugHulp=()=>({outbox,userId:session.user.id,
 verwijder:id=>deleteRecord('nutrition_logs',id,{userId:session.user.id}),
 zoekRij:async({dag,aanvraag})=>(await listAllRecords('nutrition_logs',{userId:session.user.id,from:dag,to:dag})).find(rij=>aanvraag&&rij.request_id===aanvraag)||null});
async function bewaarOpDag(sleutel,payload){
 const bewaren=outbox.submit('nutrition_logs',payload,sleutel);
 // De wachtrij schrijft de rij op voor ze verstuurt: het aanvraagnummer staat er dus al.
 const toevoeging={sleutel,aanvraag:inWachtrij(sleutel)?.row?.request_id||null,id:null,dag:payload.log_date};
 try{
  const rij=await bewaren;
  mislukt.delete(sleutel);outbox.acknowledge(session.user.id,outbox.key(session.user.id,sleutel));
  return {wacht:false,toevoeging:{...toevoeging,id:rij.id}};
 }catch(fout){
  const entry=inWachtrij(sleutel);
  if(entry&&!entry.invalid&&!entry.saved&&await zonderVerbinding()){mislukt.delete(sleutel);return {wacht:true,toevoeging};}
  mislukt.add(sleutel);throw fout;
 }
}
// De knop waarop de klant net drukte, verdwijnt mee: wie met het toetsenbord werkt, komt dan bovenaan de lijst uit.
const focusBoven=()=>$('meal-compose').focus({preventScroll:true});
async function zetTerug(toevoeging,metFocus){
 try{await haalWeg(toevoeging,terugHulp());balk.toon({tekst:t('Teruggezet.')});if(metFocus)focusBoven();}
 catch{balk.toon({tekst:await zonderVerbinding()?t('Geen verbinding. Terugzetten kan zodra je weer verbinding hebt.'):t('Terugzetten lukt niet. Probeer het opnieuw.'),knop:{label:t('Opnieuw proberen'),doe:focus=>zetTerug(toevoeging,focus)},ms:FOUT_MS});if(metFocus)focusBoven();}
}
function use(row){
 const meal=normalizeMeal({name:row.naam,items:row.items}),nu=maaltijdVanNu();
 const veldNaam={grams:t('Gram'),kcal:t('Kcal'),eiwit:t('Eiwit'),vet:t('Vet'),kh:t('Koolhydraten'),vezels:t('Vezels')};
 show(maaltijdNaam(meal.name),`<p class="meal-onder" id="reuse-kcal"></p><form id="reuse-meal">
  <div id="reuse-porties"></div><p class="portie-macro" id="portie-uitkomst"></p>
  <div class="reuse-wanneer"><label>${t('Datum')}<input name="date" type="date" required value="${today()}"></label><label>${t('Maaltijd')}<select name="meal">${Object.entries(labels()).map(([k,v])=>`<option value="${k}"${k===nu?' selected':''}>${v}</option>`).join('')}</select></label></div>
  <details class="reuse-values"><summary>${t('Ingrediënten en voedingswaarden aanpassen')}</summary>${meal.items.map((item,i)=>`<fieldset><legend>${e(lijstNaam(item.name))}</legend><div class="reuse-fields">${VELDEN.map(k=>`<label>${veldNaam[k]}<input name="item-${i}-${k}" type="number" inputmode="decimal" min="0" max="50000" step="any" value="${e(item[k]??'')}"></label>`).join('')}</div></fieldset>`).join('')}</details>
  <p class="meal-fout" role="alert" id="reuse-status"></p><button class="knop" type="submit">${t('Toevoegen aan dag')}</button></form>`);
 const form=$('reuse-meal'),knop=form.querySelector('[type=submit]');
 // De waarden zoals ze nu in het formulier staan, voor één portie. Een leeg vak is "niet bekend": een recept uit het
 // kookboek heeft geen gewicht, en krijgt het aantal porties dan in zijn naam.
 const ingevuld=()=>({naam:meal.name,items:meal.items.map((item,i)=>({...item,...Object.fromEntries(VELDEN.map(k=>{const rauw=form.elements[`item-${i}-${k}`].value.trim();return [k,rauw===''?null:Number(rauw)];}))}))});
 let porties=1;
 const toon=()=>{const som=maaltijdTotalen(ingevuld(),porties);$('reuse-kcal').textContent=kcalTekst(som.kcal);$('portie-uitkomst').textContent=macroTekst(som);};
 maakPortieKiezer({vak:$('reuse-porties'),basis:basisVanMaaltijd(meal.name,meal.items),hoeveel:1,id:'reuse-porties',opWijzig:n=>{porties=n;toon();}});
 form.querySelectorAll('.reuse-values input').forEach(veld=>veld.addEventListener('input',toon));
 // Een waarde die niet kan (onder nul), terwijl het deel weer dicht staat: open het, anders gebeurt er niets na een tik.
 form.addEventListener('invalid',()=>{form.querySelector('.reuse-values').open=true;},true);
 toon();
 // De sleutel volgt de inhoud (13/11): een eerdere poging die nog wacht, houdt een andere dag of portie niet tegen. Na een
 // poging die mislukte, blijft de inhoud vast: opnieuw versturen is dan dezelfde aanvraag.
 let operationKey=null,fixedPayload=null;const dit=beurt;
 form.onsubmit=async event=>{
  event.preventDefault();
  if(knop.disabled)return;
  knop.disabled=true;knop.textContent=t('Bezig…');$('reuse-status').textContent='';
  try{
   if(!fixedPayload){
    const fields=new FormData(form),items=maaltijdItems(ingevuld(),porties);
    fixedPayload={user_id:session.user.id,log_date:fields.get('date'),data:{datum:fields.get('date'),maaltijd:fields.get('meal'),name:meal.name,items,remember:false}};
    operationKey=`personal-meal-${row.id}-${outbox.fingerprint(fixedPayload.data)}`;
    // Wacht dezelfde maaltijd nog op verbinding, dan is dit een tweede keer.
    operationKey=plaatsInWachtrij(operationKey,{bezet:plaats=>Boolean(inWachtrij(plaats)),mislukt});
    form.querySelectorAll('input,select,.portie-knop').forEach(x=>x.disabled=true);
   }
   const {wacht,toevoeging}=await bewaarOpDag(operationKey,fixedPayload);
   sluitAls(dit);
   balk.toon({tekst:wacht?t('Toegevoegd, wacht op verbinding'):t('Toegevoegd'),knop:{label:t('Zet terug'),doe:metFocus=>zetTerug(toevoeging,metFocus)}});
  }catch(error){
   if(!form.isConnected){balk.toon({tekst:t('Toevoegen lukt niet: {fout}',{fout:error.message}),ms:FOUT_MS});return;}
   $('reuse-status').textContent=t('Toevoegen lukt niet: {fout}',{fout:error.message});
   knop.textContent=t('Opnieuw proberen');knop.disabled=false;
  }
 };
}

// --- delen en verwijderen ---
async function share(gekozen){
 try{
  const meal=normalizeMeal({name:gekozen.naam,items:gekozen.items}),url=`${location.origin}/app/maaltijden.html#meal=${encodeMeal(meal)}`;
  show(t('Deel je maaltijd'),`<p class="meal-onder">${e(maaltijdNaam(meal.name))}</p><p class="meal-uitleg">${t('Wie deze code scant krijgt een kopie van de maaltijdnaam, ingrediënten en voedingswaarden. Je account, dagboek en foto blijven privé.')}</p><canvas id="meal-qr" role="img" aria-label="${t('QR-code om deze maaltijd te delen')}"></canvas><button type="button" class="knop knop--stil" id="copy-meal">${t('Kopieer deellink')}</button><p role="status" id="share-status"></p>`);
  await QRCode.toCanvas($('meal-qr'),url,{width:600,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}});
  $('copy-meal').onclick=async()=>{try{await navigator.clipboard.writeText(url);$('share-status').textContent=t('Deellink gekopieerd.');}catch{$('share-status').textContent=t('Kopiëren lukt niet. Laat de QR-code scannen.');}};
 }catch(error){
  const plek=dialog.open&&$('share-status');
  if(plek)plek.textContent=t(error.message);else balk.toon({tekst:t(error.message),ms:FOUT_MS});
 }
}
function remove(gekozen){
 const naam=maaltijdNaam(gekozen.naam);
 show(t('Maaltijd verwijderen?'),`<p class="meal-uitleg">${t('‘{naam}’ verdwijnt uit je bibliotheek. Eerdere registraties in je dagboek blijven bestaan.',{naam:e(naam)})}</p><p class="meal-fout" role="alert" id="remove-status"></p><button type="button" class="knop" id="confirm-remove">${t('Uit mijn bibliotheek verwijderen')}</button><button type="button" class="knop knop--stil" id="cancel-remove">${t('Annuleren')}</button>`);
 $('cancel-remove').onclick=close;
 const dit=beurt;
 $('confirm-remove').onclick=async event=>{
  const knop=event.currentTarget;knop.disabled=true;
  try{
   await deletePersonalMeal(gekozen.id);
   lijst=lijst.filter(een=>een.id!==gekozen.id);open.delete(gekozen.id);
   sluitAls(dit);render();if(!dialog.open)focusBoven();balk.toon({tekst:t('{naam} verwijderd',{naam})});
  }catch(error){if(knop.isConnected)$('remove-status').textContent=error.message;else balk.toon({tekst:error.message,ms:FOUT_MS});knop.disabled=false;}
 };
}

// --- een maaltijd die iemand deelde ---
function offerImport(encoded){
 const target=$('meal-import'),samenstellen=$('meal-compose');let meal;
 try{meal=decodeMeal(encoded);}catch(error){target.innerHTML=renderError(t(error.message));sessionStorage.removeItem('mdk2-shared-meal');return;}
 target.innerHTML=`<section class="shared-meal"><p class="eyebrow">${t('Met jou gedeeld')}</p><h2><span class="meal-naam">${e(maaltijdNaam(meal.name))}</span> <span class="meal-kcal">${kcalTekst(maaltijdTotalen(meal).kcal)}</span></h2><div class="meal-components">${inhoudVan(meal)}</div><p class="meal-uitleg">${t('Controleer zelf de ingrediënten en voedingswaarden van deze gedeelde maaltijd.')}</p><p class="meal-fout" role="alert" id="import-status"></p><button type="button" class="knop" id="import-meal">${t('Bewaar in mijn maaltijden')}</button><button type="button" class="knop knop--stil" id="dismiss-meal">${t('Niet bewaren')}</button></section>`;
 // Zolang de vraag openstaat, is "Bewaar in mijn maaltijden" de gele knop van de pagina.
 samenstellen.classList.add('knop--stil');
 const dismiss=()=>{target.replaceChildren();samenstellen.classList.remove('knop--stil');sessionStorage.removeItem('mdk2-shared-meal');history.replaceState(null,'',location.pathname);};
 $('dismiss-meal').onclick=dismiss;
 $('import-meal').onclick=async event=>{
  const knop=event.currentTarget;knop.disabled=true;
  try{await savePersonalMeal(meal);await load();dismiss();balk.toon({tekst:t('De maaltijd is nu van jou en blijft in je bibliotheek.'),ms:4000});}
  catch(error){if($('import-status'))$('import-status').textContent=error.message;knop.disabled=false;}
 };
}
// Keep only the intentionally shared recipe while a recipient signs in.
const encoded=new URLSearchParams(location.hash.slice(1)).get('meal');
if(encoded){try{decodeMeal(encoded);sessionStorage.setItem('mdk2-shared-meal',encoded);}catch(error){$('meal-import').innerHTML=renderError(t(error.message));}}
await mountShell({active:'voeding'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, kop, zoekveld) hier haar vertaling.
vertaalPagina(document);
async function start(){
 try{
  session=await requireSession();if(!session)return;
  await load();
  const pending=encoded||sessionStorage.getItem('mdk2-shared-meal');if(pending)offerImport(pending);
 }catch(error){
  root.innerHTML=`${renderError(error.message)}<button type="button" class="knop knop--stil" id="retry-meals">${t('Opnieuw proberen')}</button>`;
  $('retry-meals').onclick=()=>{root.innerHTML=`<p class="empty-state" role="status">${t('Je maaltijden laden…')}</p>`;start();};
 }
}
$('meal-search').oninput=()=>render();
$('meal-compose').onclick=()=>compose();

// --- Maaltijd samenstellen (wens Max okt '26): bundel ingrediënten uit de
// voedingsdatabank tot één bewaarde maaltijd. Zelfde item-vorm als de rest van
// de app; schalen gebeurt zoals in de portie-editor (basisportie -> gram).
async function laadVoedingsDb(){
 if(voedingsDb)return voedingsDb;
 const res=await fetch('/data/voedingsmiddelen.json');
 if(!res.ok)throw Error(t('De voedingsdatabank kon niet laden. Probeer opnieuw.'));
 // De databank is {items:[...]}; bereidVoor verwacht de lijst zelf.
 // Engels: de Engelse namen en zoekwoorden erbij (metEngels doet niets in het Nederlands).
 const items=(await res.json()).items||[];await lijstKlaar;
 voedingsDb=bereidVoor(metEngels(items));
 return voedingsDb;
}
function schaalDbItem(it,grams){
 const r1=x=>Math.round(x*10)/10,basis=Number(it.portie?.grams)||100,f=grams/basis,m=it.macros;
 return {name:it.name,grams,kcal:Math.round(m.kcal*f),eiwit:r1(m.eiwit*f),vet:r1(m.vet*f),kh:r1(m.kh*f),vezels:r1((m.vezels||0)*f),source:'mdk',confidence:'high',edited:false};
}
// Raakte een samengestelde maaltijd niet bewaard nadat de klant het venster al sloot, dan staat ze er de volgende keer nog.
let nietBewaard=null;
function compose(){
 const {naam:begin='',gekozen=[]}=nietBewaard||{};nietBewaard=null;
 show(t('Maaltijd samenstellen'),`<label>${t('Naam van de maaltijd')}<input id="compose-name" type="text" maxlength="80" value="${e(begin)}" placeholder="${t('Bv. havermout met kwark')}"></label>
  <label>${t('Ingrediënt zoeken')}<input id="compose-search" type="search" placeholder="${t('Bv. kipfilet')}" autocomplete="off"></label>
  <div id="compose-results"></div>
  <div id="compose-items"></div>
  <p id="compose-total"></p>
  <p class="meal-fout" role="alert" id="compose-status"></p>
  <button class="knop" id="compose-save" type="button" disabled>${t('Bewaar in mijn maaltijden')}</button>`);
 const status=tekst=>{$('compose-status').textContent=tekst;},dit=beurt;
 // Zodra er een naam staat of iets gekozen is, gaat het venster niet zomaar dicht.
 const vraagt=(aan=gekozen.length>0||$('compose-name').value.trim()!=='')=>dialog.toggleAttribute('data-vraagt',aan);
 $('compose-name').addEventListener('input',()=>vraagt());
 function totaalTekst(){
  const som=gekozen.reduce((acc,x)=>({kcal:acc.kcal+x.kcal,eiwit:acc.eiwit+x.eiwit}),{kcal:0,eiwit:0});
  $('compose-total').textContent=gekozen.length?t('Totaal: {kcal} kcal, {eiwit} g eiwit',{kcal:getal(Math.round(som.kcal)),eiwit:decimaal(som.eiwit)}):'';
 }
 function tekenItems(){
  // Per ingredient dezelfde portie-editor als op de Vandaag-pagina: slider + gram,
  // alle macro's rekenen live mee (wens Max, 31/10).
  $('compose-items').innerHTML=gekozen.map((item,i)=>{const naam=e(lijstNaam(item.name));return `<div class="compose-item" data-item="${i}"><div class="compose-item-kop"><span class="compose-item-naam">${naam}</span><span class="compose-item-kcal">${kcalTekst(item.kcal)}</span><button type="button" data-weg="${i}" aria-label="${t('Verwijder {naam}',{naam})}">×</button></div><p class="compose-item-macros">${macroTekst(item)}</p><div class="compose-portie"><input type="range" min="10" max="500" step="5" value="${Math.min(500,Math.max(10,item.grams))}" data-slider aria-label="${t('Portie {naam} in gram (schuif)',{naam})}"><input type="number" inputmode="numeric" min="1" max="5000" step="1" value="${item.grams}" data-gram aria-label="${t('Gram {naam}',{naam})}"><span class="compose-portie-eenheid">g</span></div></div>`;}).join('');
  totaalTekst();vraagt();
  $('compose-save').disabled=!gekozen.length;
  gekozen.forEach((_,i)=>{
   const rij=$('compose-items').querySelector(`[data-item="${i}"]`);
   const slider=rij.querySelector('[data-slider]'),gram=rij.querySelector('[data-gram]');
   const pasToe=(g,bron)=>{
    const db=gekozen[i]._db;
    if(!Number.isFinite(g)||g<1||!db)return;
    g=Math.min(5000,Math.round(g));
    const v=schaalDbItem(db,g);v._db=db;gekozen[i]=v;
    if(bron!=='slider')slider.value=Math.min(500,Math.max(10,g));
    if(bron!=='gram')gram.value=g;
    rij.querySelector('.compose-item-kcal').textContent=kcalTekst(v.kcal);
    rij.querySelector('.compose-item-macros').textContent=macroTekst(v);
    totaalTekst();
   };
   slider.addEventListener('input',()=>pasToe(Number(slider.value),'slider'));
   gram.addEventListener('input',()=>{if(gram.value!=='')pasToe(Number(gram.value),'gram');});
  });
  $('compose-items').querySelectorAll('[data-weg]').forEach(b=>b.onclick=()=>{gekozen.splice(Number(b.dataset.weg),1);tekenItems();});
 }
 $('compose-search').oninput=async()=>{
  const q=$('compose-search').value;
  if(q.trim().length<2){$('compose-results').innerHTML='';return;}
  let db;try{db=await laadVoedingsDb();}catch(err){if($('compose-status'))status(err.message);return;}
  // Intussen verder getypt, of het venster ging dicht: dan is dit antwoord niet meer nodig.
  if($('compose-search')?.value!==q)return;
  const res=zoekVoeding(db,q,8);
  $('compose-results').innerHTML=res.map((it,i)=>`<button type="button" class="compose-result" data-kies="${i}"><span>${e(toonNaam(it))}</span><small>${e(gramTekst(Number(it.portie?.grams)||100))}, ${kcalTekst(Math.round(it.macros.kcal))}</small></button>`).join('')||`<p class="meal-uitleg">${t('Niets gevonden.')}</p>`;
  $('compose-results').querySelectorAll('[data-kies]').forEach(b=>b.onclick=()=>{
   const it=res[Number(b.dataset.kies)];
   const item=schaalDbItem(it,Number(it.portie?.grams)||100);
   item._db=it;
   gekozen.push(item);
   $('compose-results').innerHTML='';$('compose-search').value='';
   tekenItems();
  });
 };
 $('compose-save').onclick=async()=>{
  const naam=$('compose-name').value.trim();
  if(!naam){status(t('Geef je maaltijd eerst een naam.'));$('compose-name').focus();return;}
  // Terwijl het bewaard wordt, valt er niets te verliezen: het kruisje sluit dan gewoon. Lukt het niet, dan staat de
  // maaltijd er nog, hier of de volgende keer.
  $('compose-save').disabled=true;status('');vraagt(false);
  try{
   const items=gekozen.map(({_db,...item})=>item);
   await savePersonalMeal({name:naam,items});
   await load();sluitAls(dit);balk.toon({tekst:t('Maaltijd bewaard in je bibliotheek.')});
  }catch(err){
   if(dit!==beurt||!dialog.open){nietBewaard={naam,gekozen};balk.toon({tekst:err.message,ms:FOUT_MS});return;}
   status(err.message);$('compose-save').disabled=false;vraagt();
  }
 };
 if(gekozen.length||begin)tekenItems();
}
dialog.addEventListener('click',event=>{if(naastBlad(dialog,event))weg();});
dialog.addEventListener('cancel',event=>{if(event.target===dialog){event.preventDefault();weg();}});
// Een browser kan een venster ook zelf sluiten (twee keer na elkaar Escape, of de terugknop van een telefoon). Staat er dan
// nog iets wat niet bewaard is, dan komt het terug, met de vraag.
dialog.addEventListener('close',()=>{if('vraagt' in dialog.dataset){dialog.showModal();weg();}else balk.verplaats();});
await start();
