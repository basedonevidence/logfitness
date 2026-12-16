// Eigen catalogus (coach): voedingsmiddelen en oefeningen toevoegen bovenop de vaste
// lijsten in /data. Eén module voor beide tabbladen; de pagina kiest via data-soort.
// Validatie en samenvoegen staan DOM-vrij in ../catalog-items.js.
import {requireSession,listCustomFoods,listCustomExercises,saveCustomFood,saveCustomExercise,deleteCustomFood,deleteCustomExercise} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError,toast} from '../../ui/shell.js';
import {valideerVoeding,valideerOefening} from '../catalog-items.js';

const root=document.getElementById('catalogus-content');
const soort=root?.dataset.soort;
const CONFIG={
 voeding:{nav:'voedingsmiddelen',bron:'/data/voedingsmiddelen.json',pak:data=>data.items||[],naam:item=>item?.name||'',lijst:listCustomFoods,bewaar:saveCustomFood,schrap:deleteCustomFood,enkelvoud:'voedingsmiddel',meervoud:'voedingsmiddelen'},
 oefeningen:{nav:'oefeningen',bron:'/data/exercises.json',pak:data=>data.exercises||[],naam:item=>item?.name_nl||'',lijst:listCustomExercises,bewaar:saveCustomExercise,schrap:deleteCustomExercise,enkelvoud:'oefening',meervoud:'oefeningen'},
}[soort];

let vast=[],eigen=[],bewerkt=null,teVerwijderen=null,filter='',bezig=false;

const naamVan=rij=>CONFIG.naam(rij?.data);
const alleNamen=behalveId=>new Set([...vast.map(CONFIG.naam),...eigen.filter(rij=>rij.id!==behalveId).map(naamVan)].map(naam=>naam.toLowerCase()).filter(Boolean));
const uniek=waarden=>[...new Set(waarden.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
const getalVeld=(naam,label,waarde,{verplicht=true}={})=>`<label>${label}<input name="${naam}" type="text" inputmode="decimal" ${verplicht?'required':''} maxlength="10" value="${waarde==null?'':e(String(waarde))}"></label>`;

function voedingVorm(data){
 const categorieen=uniek(vast.map(item=>item.category));
 return `<div class="catalogus-velden">
  <label class="vol">Naam<input name="naam" required maxlength="120" autocomplete="off" value="${e(data?.name||'')}"></label>
  <p class="catalogus-hint vol" id="naam-hint" role="status"></p>
  <label>Categorie<input name="categorie" maxlength="80" list="categorie-lijst" value="${e(data?.category||'')}"><datalist id="categorie-lijst">${categorieen.map(c=>`<option>${e(c)}</option>`).join('')}</datalist></label>
  <label>Aliassen, gescheiden met komma&#39;s<input name="aliassen" maxlength="400" placeholder="bv. reep, eiwitreep" value="${e((data?.aliases||[]).join(', '))}"></label>
  <label>Portie in gram<input name="portieGram" type="text" inputmode="decimal" required maxlength="10" value="${data?.portie?.grams==null?'':e(String(data.portie.grams))}"></label>
  <label>Eenheid<select name="eenheid">${['g','ml','stuk'].map(u=>`<option ${data?.portie?.unit===u?'selected':''}>${u}</option>`).join('')}</select></label>
  <label class="vol">Portieweergave (optioneel)<input name="portieWeergave" maxlength="60" placeholder="bv. 30g of 1 stuk (60g)" value="${e(data?.portie?.display||'')}"></label>
 </div>
 <p class="catalogus-subkop">Per portie</p>
 <div class="catalogus-macros">
  ${getalVeld('kcal','Kcal',data?.macros?.kcal)}
  ${getalVeld('eiwit','Eiwit (g)',data?.macros?.eiwit)}
  ${getalVeld('vet','Vet (g)',data?.macros?.vet)}
  ${getalVeld('kh','Koolhydraten (g)',data?.macros?.kh)}
  ${getalVeld('vezels','Vezels (g)',data?.macros?.vezels,{verplicht:false})}
 </div>`;
}

function oefeningVorm(data){
 const spiergroepen=uniek(vast.map(item=>item.spiergroep)),materialen=uniek(vast.map(item=>item.equipment));
 return `<div class="catalogus-velden">
  <label class="vol">Naam<input name="naam" required maxlength="120" autocomplete="off" value="${e(data?.name_nl||'')}"></label>
  <p class="catalogus-hint vol" id="naam-hint" role="status"></p>
  <label>Spiergroep<input name="spiergroep" required maxlength="80" list="spiergroep-lijst" value="${e(data?.spiergroep||'')}"><datalist id="spiergroep-lijst">${spiergroepen.map(s=>`<option>${e(s)}</option>`).join('')}</datalist></label>
  <label>Materiaal<input name="materiaal" maxlength="120" list="materiaal-lijst" placeholder="bv. machine, dumbbell" value="${e(data?.equipment||'')}"><datalist id="materiaal-lijst">${materialen.map(m=>`<option>${e(m)}</option>`).join('')}</datalist></label>
  <label class="vol">Secundaire spieren, gescheiden met komma&#39;s<input name="secundair" maxlength="200" placeholder="bv. glutes, hamstrings" value="${e((data?.secundair||[]).join(', '))}"></label>
  <label class="vol">Demolink (optioneel)<input name="demoUrl" type="url" maxlength="300" placeholder="https://..." value="${e(data?.demo_url||'')}"></label>
 </div>`;
}

const voedingMeta=data=>`${data.portie?.display||''} · ${data.macros?.kcal??'?'} kcal · E ${data.macros?.eiwit??'?'} · V ${data.macros?.vet??'?'} · K ${data.macros?.kh??'?'}`;
const oefeningMeta=data=>[data.spiergroep,data.equipment,data.demo_url?'met demolink':''].filter(Boolean).join(' · ');

function rijKaart(rij){
 const naam=naamVan(rij),meta=soort==='voeding'?voedingMeta(rij.data):oefeningMeta(rij.data);
 const acties=teVerwijderen===rij.id
  ?`<span class="catalogus-zeker">Zeker verwijderen?</span><button type="button" class="builder-danger" data-schrap-zeker="${e(rij.id)}">Ja, verwijder</button><button type="button" class="knop knop--stil" data-schrap-stop>Behouden</button>`
  :`<button type="button" class="knop knop--stil" data-bewerk="${e(rij.id)}">Bewerken</button><button type="button" class="builder-danger" data-schrap="${e(rij.id)}">Verwijderen</button>`;
 return `<article class="catalogus-item"><div class="catalogus-item-info"><strong>${e(naam)}</strong><span>${e(meta)}</span></div><div class="catalogus-item-acties">${acties}</div></article>`;
}

function render(){
 const term=filter.trim().toLowerCase();
 const zichtbaar=eigen.filter(rij=>!term||naamVan(rij).toLowerCase().includes(term));
 const leeg=eigen.length
  ?'<p class="empty-state">Geen eigen items die aan je zoekterm voldoen.</p>'
  :`<p class="empty-state">Nog geen eigen ${CONFIG.meervoud}. Alles wat je hier toevoegt, staat meteen in de app.</p>`;
 root.innerHTML=`
  <p class="catalogus-stand">Vaste lijst: ${vast.length} · Eigen toevoegingen: ${eigen.length}</p>
  <form id="catalogus-form" novalidate>
   <h2>${bewerkt?`${CONFIG.enkelvoud[0].toUpperCase()+CONFIG.enkelvoud.slice(1)} bewerken`:`Nieuw ${CONFIG.enkelvoud}`}</h2>
   ${soort==='voeding'?voedingVorm(bewerkt?.data):oefeningVorm(bewerkt?.data)}
   <p class="melding melding--fout" id="catalogus-fouten" role="alert"></p>
   <div class="catalogus-acties"><button class="knop" type="submit">${bewerkt?'Wijzigingen bewaren':'Toevoegen'}</button>${bewerkt?'<button type="button" class="knop knop--stil" id="bewerk-stop">Annuleren</button>':''}</div>
  </form>
  <section>
   <div class="section-heading"><h2>Eigen ${CONFIG.meervoud}</h2></div>
   ${soort==='oefeningen'&&eigen.length?'<p class="stil catalogus-noot">Verwijder je een oefening die al in een schema staat, dan blijft die schemaregel gewoon staan met de naam.</p>':''}
   ${eigen.length>6?`<label class="catalogus-zoek">Zoek in je eigen ${CONFIG.meervoud}<input id="catalogus-filter" type="search" autocomplete="off" value="${e(filter)}"></label>`:''}
   <div class="catalogus-lijst">${zichtbaar.map(rijKaart).join('')||leeg}</div>
  </section>`;
 koppel();
}

function toonFouten(fouten){const el=document.getElementById('catalogus-fouten');el.textContent=fouten.join(' ');}

function naamHint(){
 const invoer=root.querySelector('input[name="naam"]'),hint=document.getElementById('naam-hint');
 if(!invoer||!hint)return;
 const term=invoer.value.trim().toLowerCase();
 if(term.length<3){hint.textContent='';return;}
 const namen=[...vast.map(CONFIG.naam),...eigen.filter(rij=>rij.id!==bewerkt?.id).map(naamVan)];
 const exact=namen.find(naam=>naam.toLowerCase()===term);
 const lijkt=namen.filter(naam=>naam.toLowerCase().includes(term)).slice(0,3);
 hint.textContent=exact?`"${exact}" staat al in de lijst.`:lijkt.length?`Al in de lijst: ${lijkt.join(', ')}`:'';
}

async function bewaar(event){
 event.preventDefault();
 if(bezig)return;
 const invoer=Object.fromEntries(new FormData(event.currentTarget));
 const {fouten,item}=(soort==='voeding'?valideerVoeding:valideerOefening)(invoer,alleNamen(bewerkt?.id));
 if(fouten.length){toonFouten(fouten);return;}
 bezig=true;toonFouten([]);
 try{
  const bewaard=await CONFIG.bewaar(item,bewerkt?.id);
  if(bewerkt)eigen=eigen.map(rij=>rij.id===bewaard.id?bewaard:rij);
  else eigen=[...eigen,bewaard];
  eigen.sort((a,b)=>naamVan(a).localeCompare(naamVan(b)));
  toast(bewerkt?'Wijzigingen bewaard.':`${CONFIG.enkelvoud[0].toUpperCase()+CONFIG.enkelvoud.slice(1)} toegevoegd. Klanten zien dit meteen.`);
  bewerkt=null;render();
 }catch(error){toonFouten([error.message]);}
 finally{bezig=false;}
}

async function schrap(id){
 if(bezig)return;
 bezig=true;
 try{
  await CONFIG.schrap(id);
  eigen=eigen.filter(rij=>rij.id!==id);
  if(bewerkt?.id===id)bewerkt=null;
  teVerwijderen=null;
  toast('Verwijderd.');render();
 }catch(error){teVerwijderen=null;render();toonFouten([error.message]);}
 finally{bezig=false;}
}

function koppel(){
 document.getElementById('catalogus-form').addEventListener('submit',bewaar);
 root.querySelector('input[name="naam"]')?.addEventListener('input',naamHint);
 document.getElementById('bewerk-stop')?.addEventListener('click',()=>{bewerkt=null;render();});
 const filterVeld=document.getElementById('catalogus-filter');
 filterVeld?.addEventListener('input',()=>{filter=filterVeld.value;render();const veld=document.getElementById('catalogus-filter');veld?.focus();veld?.setSelectionRange(veld.value.length,veld.value.length);});
 for(const knop of root.querySelectorAll('[data-bewerk]'))knop.addEventListener('click',()=>{bewerkt=eigen.find(rij=>rij.id===knop.dataset.bewerk)||null;teVerwijderen=null;render();root.querySelector('input[name="naam"]')?.focus();});
 for(const knop of root.querySelectorAll('[data-schrap]'))knop.addEventListener('click',()=>{teVerwijderen=knop.dataset.schrap;render();});
 for(const knop of root.querySelectorAll('[data-schrap-zeker]'))knop.addEventListener('click',()=>schrap(knop.dataset.schrapZeker));
 for(const knop of root.querySelectorAll('[data-schrap-stop]'))knop.addEventListener('click',()=>{teVerwijderen=null;render();});
}

await mountShell({role:'coach',active:CONFIG?.nav||'beheer'});
try{
 if(!CONFIG)throw new Error('Deze cataloguspagina is verkeerd geconfigureerd.');
 const session=await requireSession({coach:true});
 if(session){
  const [antwoord,rijen]=await Promise.all([fetch(CONFIG.bron),CONFIG.lijst()]);
  if(!antwoord.ok)throw new Error('De vaste lijst kon niet geladen worden. Herlaad de pagina.');
  vast=CONFIG.pak(await antwoord.json());
  eigen=[...rijen].sort((a,b)=>naamVan(a).localeCompare(naamVan(b)));
  render();
 }
}catch(error){
 const uitleg=['PGRST205','42P01'].includes(error?.code)?'De databanktabellen voor de eigen catalogus bestaan in deze omgeving nog niet. Voer eerst de SQL-batch uit en herlaad daarna.':error.message;
 root.innerHTML=renderError(uitleg);
}
