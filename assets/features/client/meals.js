import {requireSession,outbox,today} from '../../services/index.js';
import {listPersonalMeals,savePersonalMeal,deletePersonalMeal} from '../../services/meals.js';
import {normalizeMeal,mealTotals,encodeMeal,decodeMeal,portionTotals} from '../../services/meal-model.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import QRCode from '../../vendor/qrcode.mjs';
import {bereidVoor,zoekVoeding} from './food-search.js';
// Taalkeuze (fase 2): alle tekst van deze pagina gaat door t(); in het Nederlands geeft die exact dezelfde tekst
// terug. De namen van de maaltijden en hun ingrediënten zijn van de klant en worden niet vertaald; de maaltijd
// wordt met haar Nederlandse sleutel (ontbijt, lunch, ...) bewaard.
import {t,vertaalPagina} from '../../ui/taal.js';
// Fase 4: een ingrediënt uit de voedingslijst staat in het Engels met zijn Engelse naam op het scherm en is er ook
// op te zoeken; wat bewaard en gedeeld wordt, blijft de Nederlandse naam.
import {laadEngelseLijst,metEngels,toonNaam,lijstNaam,maaltijdNaam,engelseNamen} from './voedingslijst-taal.js';
const lijstKlaar=laadEngelseLijst();
const root=document.getElementById('meal-library'),dialog=document.getElementById('meal-dialog');
// Een functie: het woordenboek is er pas als de schil gestart is, dus de namen worden bij het tekenen opgehaald.
const labels=()=>({ontbijt:t('Ontbijt'),lunch:t('Lunch'),diner:t('Diner'),snack:t('Snack')});
let session,rows=[];
const macroRegel=waarden=>t('{kcal} kcal · {eiwit} g eiwit · {kh} g KH · {vet} g vet',waarden);
const macros=meal=>{const totalen=mealTotals(meal);return macroRegel({kcal:totalen.kcal??'—',eiwit:totalen.eiwit??'—',kh:totalen.kh??'—',vet:totalen.vet??'—'});};
function close(){dialog.close();dialog.replaceChildren();}
function show(title,content){dialog.innerHTML=`<button class="meal-close" aria-label="${t('Sluiten')}" type="button">×</button><h2 id="meal-dialog-title">${e(title)}</h2>${content}`;dialog.querySelector('.meal-close').onclick=close;if(!dialog.open)dialog.showModal();}
function render(){const query=document.getElementById('meal-search').value.toLocaleLowerCase('nl-BE');const visible=rows.filter(row=>row.data.name.toLocaleLowerCase('nl-BE').includes(query)||row.data.items.some(x=>x.name.toLocaleLowerCase('nl-BE').includes(query))||engelseNamen(row.data.items.map(x=>x.name)).some(naam=>naam.toLowerCase().includes(query)));
 root.innerHTML=visible.length?visible.map(row=>`<article class="meal-library-card"><h2>${e(maaltijdNaam(row.data.name))}</h2><p class="stil">${e(macros(row.data))}</p><details class="meal-components"><summary>${t('Bestanddelen ({n})',{n:row.data.items.length})}</summary><p>${row.data.items.map(x=>`${e(lijstNaam(x.name))}${x.grams?` (${e(x.grams)}g)`:''}`).join(' · ')}</p></details><div class="meal-buttons"><button class="knop" data-use="${row.id}">${t('Toevoegen aan dag')}</button><button class="knop knop--stil" data-share="${row.id}">${t('Deel QR-code')}</button><button class="meal-remove" data-remove="${row.id}">${t('Uit bibliotheek verwijderen')}</button></div></article>`).join(''):`<p class="empty-state">${t('Nog geen passende maaltijden. Bij het loggen staat ‘Bewaar ook in Mijn maaltijden’ standaard aan.')}</p>`;
 root.querySelectorAll('[data-use]').forEach(b=>b.onclick=()=>use(rows.find(r=>r.id===b.dataset.use)));
 root.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>share(rows.find(r=>r.id===b.dataset.share)));
 root.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>remove(rows.find(r=>r.id===b.dataset.remove)));
}
async function load(){rows=await listPersonalMeals();await lijstKlaar;render();}
function use(row){
 const meal=normalizeMeal(row.data);show(maaltijdNaam(meal.name),`<p class="stil">${e(macros(meal))}</p><form id="reuse-meal"><label>${t('Datum')}<input name="date" type="date" required value="${today()}"></label><label>${t('Maaltijd')}<select name="meal">${Object.entries(labels()).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><details class="reuse-values"><summary>${t('Ingrediënten en voedingswaarden aanpassen')}</summary>${meal.items.map((item,i)=>`<fieldset><legend>${e(lijstNaam(item.name))}</legend><div class="reuse-fields">${Object.entries({grams:t('Gram'),kcal:t('Kcal'),eiwit:t('Eiwit'),vet:t('Vet'),kh:t('Koolhydraten'),vezels:t('Vezels')}).map(([k,label])=>`<label>${label}<input name="item-${i}-${k}" type="number" min="0" max="50000" step="any" required value="${e(item[k]??'')}"></label>`).join('')}</div></fieldset>`).join('')}</details><div class="portie-kiezer"><label for="portions-getal">${t('Aantal porties')}</label><div class="portie-regel"><input id="portions-schuif" type="range" min="0.25" max="4" step="0.25" value="1" aria-label="${t('Porties kiezen met de schuif')}"><input id="portions-getal" name="portions" type="number" min="0.1" max="20" step="0.1" value="1" required></div><p class="portie-uitkomst" id="portie-uitkomst" aria-live="polite"></p></div><button class="knop" type="submit">${t('Toevoegen aan dag')}</button><p role="status" id="reuse-status"></p></form>`);
 if(meal.items.some(x=>Object.values(x).some(v=>v===null)))document.querySelector('.reuse-values').open=true;
 koppelPortie(document.getElementById('reuse-meal'),meal);
 // De sleutel volgt de inhoud (13/11): een eerdere poging die nog wacht, houdt een andere dag of portie niet tegen.
 let operationKey=null,fixedPayload=null;
 document.getElementById('reuse-meal').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button');button.disabled=true;
 try{if(!fixedPayload){const fields=new FormData(form),portion=Number(fields.get('portions'));const items=meal.items.map((item,i)=>({...item,...Object.fromEntries(['grams','kcal','eiwit','vet','kh','vezels'].map(k=>[k,Math.round(Number(fields.get(`item-${i}-${k}`))*portion*10)/10])),source:'saved',confidence:'user',edited:portion!==1}));fixedPayload={user_id:session.user.id,log_date:fields.get('date'),data:{datum:fields.get('date'),maaltijd:fields.get('meal'),name:meal.name,items,remember:false}};operationKey=`personal-meal-${row.id}-${outbox.fingerprint(fixedPayload.data)}`;form.querySelectorAll('input,select').forEach(x=>x.disabled=true);}await outbox.submit('nutrition_logs',fixedPayload,operationKey);outbox.acknowledge(session.user.id,outbox.key(session.user.id,operationKey));close();toast(t('Maaltijd toegevoegd. Hij blijft ook in je bibliotheek.'));}
 catch(error){document.getElementById('reuse-status').textContent=error.message;button.textContent=t('Dezelfde registratie opnieuw bevestigen');button.disabled=false;}}
}
function koppelPortie(form,meal){
 const schuif=form.querySelector('#portions-schuif'),getal=form.querySelector('#portions-getal'),uitkomst=form.querySelector('#portie-uitkomst');
 const toon=()=>{
  const totalen=portionTotals(meal,new FormData(form),Number(getal.value));
  uitkomst.textContent=totalen?macroRegel({kcal:totalen.kcal,eiwit:totalen.eiwit,kh:totalen.kh,vet:totalen.vet}):t('Vul een aantal porties in dat groter is dan 0.');
 };
 schuif.addEventListener('input',()=>{getal.value=schuif.value;toon();});
 getal.addEventListener('input',()=>{
  const waarde=Number(getal.value);
  // Buiten het bereik van de schuif laten we het getal staan en zetten we de schuif op de rand.
  if(Number.isFinite(waarde))schuif.value=String(Math.min(Math.max(waarde,Number(schuif.min)),Number(schuif.max)));
  toon();
 });
 // Ook de ingrediëntvelden tellen mee, zodat de uitkomst klopt na een aanpassing.
 form.querySelectorAll('.reuse-values input').forEach(veld=>veld.addEventListener('input',toon));
 toon();
}
async function share(row){
 try{const meal=normalizeMeal(row.data);const url=`${location.origin}/app/maaltijden.html#meal=${encodeMeal(meal)}`;
 show(t('Deel je maaltijd'),`<p>${e(maaltijdNaam(meal.name))}</p><p class="stil">${t('Wie deze code scant krijgt een kopie van de maaltijdnaam, ingrediënten en voedingswaarden. Je account, dagboek en foto blijven privé.')}</p><canvas id="meal-qr" aria-label="${t('QR-code om deze maaltijd te delen')}"></canvas><button class="knop knop--stil" id="copy-meal">${t('Kopieer deellink')}</button><p role="status" id="share-status"></p>`);
 await QRCode.toCanvas(document.getElementById('meal-qr'),url,{width:600,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}});
 document.getElementById('copy-meal').onclick=async()=>{try{await navigator.clipboard.writeText(url);document.getElementById('share-status').textContent=t('Deellink gekopieerd.');}catch{document.getElementById('share-status').textContent=t('Kopiëren lukt niet. Laat de QR-code scannen.');}};
 }catch(error){toast(t(error.message),{error:true});}
}
function remove(row){show(t('Maaltijd verwijderen?'),`<p>${t('‘{naam}’ verdwijnt uit je bibliotheek. Eerdere registraties in je dagboek blijven bestaan.',{naam:e(maaltijdNaam(row.data.name))})}</p><button class="knop" id="confirm-remove">${t('Uit mijn bibliotheek verwijderen')}</button><p role="status" id="remove-status"></p>`);document.getElementById('confirm-remove').onclick=async event=>{event.currentTarget.disabled=true;try{await deletePersonalMeal(row.id);rows=rows.filter(r=>r.id!==row.id);close();render();}catch(error){document.getElementById('remove-status').textContent=error.message;event.currentTarget.disabled=false;}};}
function offerImport(encoded){
 const target=document.getElementById('meal-import');let meal;try{meal=decodeMeal(encoded);}catch(error){target.innerHTML=renderError(t(error.message));sessionStorage.removeItem('mdk2-shared-meal');return;}
 target.innerHTML=`<section class="shared-meal"><p class="eyebrow">${t('Met jou gedeeld')}</p><h2>${e(maaltijdNaam(meal.name))}</h2><p>${e(macros(meal))}</p><p class="stil">${meal.items.map(x=>e(lijstNaam(x.name))).join(' · ')}</p><p class="stil">${t('Controleer zelf de ingrediënten en voedingswaarden van deze gedeelde maaltijd.')}</p><button class="knop" id="import-meal">${t('Bewaar in mijn maaltijden')}</button><button class="knop knop--stil" id="dismiss-meal">${t('Niet bewaren')}</button><p role="status" id="import-status"></p></section>`;
 const dismiss=()=>{target.replaceChildren();sessionStorage.removeItem('mdk2-shared-meal');history.replaceState(null,'',location.pathname);};
 document.getElementById('dismiss-meal').onclick=dismiss;
 document.getElementById('import-meal').onclick=async event=>{event.currentTarget.disabled=true;try{await savePersonalMeal(meal);await load();dismiss();toast(t('De maaltijd is nu van jou en blijft in je bibliotheek.'));}catch(error){document.getElementById('import-status').textContent=error.message;event.currentTarget.disabled=false;}};
}
// Keep only the intentionally shared recipe while a recipient signs in.
const encoded=new URLSearchParams(location.hash.slice(1)).get('meal');
if(encoded){try{decodeMeal(encoded);sessionStorage.setItem('mdk2-shared-meal',encoded);}catch(error){document.getElementById('meal-import').innerHTML=renderError(t(error.message));}}
await mountShell({active:'voeding'});
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, kop, zoekveld) hier haar vertaling.
vertaalPagina(document);
try{session=await requireSession();if(session){await load();const pending=encoded||sessionStorage.getItem('mdk2-shared-meal');if(pending)offerImport(pending);}}catch(error){root.innerHTML=renderError(error.message)+`<button class="knop knop--stil" id="retry-meals">${t('Opnieuw laden')}</button>`;document.getElementById('retry-meals').onclick=()=>location.reload();}
document.getElementById('meal-search').oninput=render;
document.getElementById('meal-compose').onclick=()=>compose();

// --- Maaltijd samenstellen (wens Max okt '26): bundel ingrediënten uit de
// voedingsdatabank tot één bewaarde maaltijd. Zelfde item-vorm als de rest van
// de app; schalen gebeurt zoals in de portie-editor (basisportie -> gram).
let voedingsDb=null;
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
const r1=x=>Math.round(x*10)/10;
function schaalDbItem(it,grams){
 const basis=Number(it.portie?.grams)||100,f=grams/basis,m=it.macros;
 return {name:it.name,grams,kcal:Math.round(m.kcal*f),eiwit:r1(m.eiwit*f),vet:r1(m.vet*f),kh:r1(m.kh*f),vezels:r1((m.vezels||0)*f),source:'mdk',confidence:'high',edited:false};
}
function compose(){
 const gekozen=[];
 show(t('Maaltijd samenstellen'),`<label>${t('Naam van de maaltijd')}<input id="compose-name" type="text" maxlength="80" placeholder="${t('Bv. havermout met kwark')}"></label>
  <label>${t('Ingrediënt zoeken')}<input id="compose-search" type="search" placeholder="${t('Bv. kipfilet')}" autocomplete="off"></label>
  <div id="compose-results"></div>
  <div id="compose-items"></div>
  <p class="stil" id="compose-total"></p>
  <button class="knop" id="compose-save" type="button" disabled>${t('Bewaar in mijn maaltijden')}</button>
  <p role="status" id="compose-status"></p>`);
 const $id=x=>document.getElementById(x);
 const status=tekst=>{$id('compose-status').textContent=tekst;};
 const macroTekst=item=>t('{eiwit}g eiwit · {kh}g KH · {vet}g vet · {vezels}g vezels',{eiwit:r1(item.eiwit),kh:r1(item.kh),vet:r1(item.vet),vezels:r1(item.vezels||0)});
 function totaalTekst(){
  const som=gekozen.reduce((acc,x)=>({kcal:acc.kcal+x.kcal,eiwit:acc.eiwit+x.eiwit}),{kcal:0,eiwit:0});
  $id('compose-total').textContent=gekozen.length?t('Totaal: {kcal} kcal · {eiwit} g eiwit',{kcal:Math.round(som.kcal),eiwit:r1(som.eiwit)}):'';
 }
 function tekenItems(){
  // Per ingredient dezelfde portie-editor als op de Vandaag-pagina: slider + gram,
  // alle macro's rekenen live mee (wens Max, 31/10).
  $id('compose-items').innerHTML=gekozen.map((item,i)=>`<div class="compose-item" data-item="${i}"><div class="compose-item-kop"><span class="compose-item-naam">${e(lijstNaam(item.name))}</span><span class="compose-item-kcal">${item.kcal} kcal</span><button type="button" data-weg="${i}" aria-label="${t('Verwijder {naam}',{naam:e(lijstNaam(item.name))})}">×</button></div><p class="compose-item-macros">${macroTekst(item)}</p><div class="compose-portie"><input type="range" min="10" max="500" step="5" value="${Math.min(500,Math.max(10,item.grams))}" data-slider aria-label="${t('Portie {naam} in gram (schuif)',{naam:e(lijstNaam(item.name))})}"><input type="number" inputmode="numeric" min="1" max="5000" step="1" value="${item.grams}" data-gram aria-label="${t('Gram {naam}',{naam:e(lijstNaam(item.name))})}"><span class="compose-portie-eenheid">g</span></div></div>`).join('');
  totaalTekst();
  $id('compose-save').disabled=!gekozen.length;
  gekozen.forEach((_,i)=>{
   const rij=$id('compose-items').querySelector(`[data-item="${i}"]`);
   const slider=rij.querySelector('[data-slider]'),getal=rij.querySelector('[data-gram]');
   const pasToe=(g,bron)=>{
    const db=gekozen[i]._db;
    if(!Number.isFinite(g)||g<1||!db)return;
    g=Math.min(5000,Math.round(g));
    const v=schaalDbItem(db,g);v._db=db;gekozen[i]=v;
    if(bron!=='slider')slider.value=Math.min(500,Math.max(10,g));
    if(bron!=='getal')getal.value=g;
    rij.querySelector('.compose-item-kcal').textContent=`${v.kcal} kcal`;
    rij.querySelector('.compose-item-macros').textContent=macroTekst(v);
    totaalTekst();
   };
   slider.addEventListener('input',()=>pasToe(Number(slider.value),'slider'));
   getal.addEventListener('input',()=>{if(getal.value!=='')pasToe(Number(getal.value),'getal');});
  });
  $id('compose-items').querySelectorAll('[data-weg]').forEach(b=>b.onclick=()=>{gekozen.splice(Number(b.dataset.weg),1);tekenItems();});
 }
 $id('compose-search').oninput=async()=>{
  const q=$id('compose-search').value;
  if(q.trim().length<2){$id('compose-results').innerHTML='';return;}
  let db;try{db=await laadVoedingsDb();}catch(err){status(err.message);return;}
  const res=zoekVoeding(db,q,8);
  $id('compose-results').innerHTML=res.map((it,i)=>`<button type="button" class="compose-result" data-kies="${i}"><span>${e(toonNaam(it))}</span><small>${e(it.portie?.display||`${it.portie?.grams||100}g`)} · ${Math.round(it.macros.kcal)} kcal</small></button>`).join('')||`<p class="stil">${t('Niets gevonden.')}</p>`;
  $id('compose-results').querySelectorAll('[data-kies]').forEach(b=>b.onclick=()=>{
   const it=res[Number(b.dataset.kies)];
   const item=schaalDbItem(it,Number(it.portie?.grams)||100);
   item._db=it;
   gekozen.push(item);
   $id('compose-results').innerHTML='';$id('compose-search').value='';
   tekenItems();
  });
 };
 $id('compose-save').onclick=async()=>{
  const naam=$id('compose-name').value.trim();
  if(!naam){status(t('Geef je maaltijd eerst een naam.'));$id('compose-name').focus();return;}
  $id('compose-save').disabled=true;
  try{
   const items=gekozen.map(({_db,...item})=>item);
   await savePersonalMeal({name:naam,items});
   await load();close();toast(t('Maaltijd bewaard in je bibliotheek.'));
  }catch(err){status(err.message);$id('compose-save').disabled=false;}
 };
}
dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
