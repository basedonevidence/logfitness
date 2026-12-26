// Mijn maaltijden op de voedingspagina: de klant kiest een maaltijd die hij eerder bewaarde en voegt ze toe aan de dag.
// De knop staat bij de andere manieren om toe te voegen (achter de plus van een maaltijd). De pagina levert haar eigen
// venster en opslag aan, zodat dit venster zich gedraagt zoals Zoeken. Beheren (delen, verwijderen, samenstellen) blijft
// op de pagina Mijn maaltijden.
// Versie 1.1 (22/12/2026, nrs. 10 en 25): dezelfde rij als bij zoeken. De plus voegt meteen één portie toe, een tik op de
// naam opent het blad met het aantal porties, per halve.
import {listPersonalMeals} from '../../services/meals.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {leesMaaltijden,zoekMaaltijden,maaltijdTotalen,maaltijdItems} from './mijn-maaltijden-model.js';
import {decimaal,macroTekst} from './macro-tekst.js';
import {basisVanMaaltijd} from './voeding-portie-model.js';
import {kopVanNaam} from './voeding-maten.js';
import {etenRij} from './eten-blad.js';
import {maakPortieKiezer,bijJe,bladTitel} from './portie-blad.js';
import {zetTerugKnop} from './blad-stap.js';
import {vloeiWissel} from '../../ui/vloei.js';
// Taalkeuze (fase 2): alle tekst van dit venster gaat door t(); in het Nederlands geeft die exact dezelfde tekst
// terug. De namen van de maaltijden en hun ingrediënten zijn van de klant en blijven wat ze zijn; de naam van de
// maaltijd van de dag (Lunch) geeft de pagina al in de gekozen taal mee.
import {t,getal} from '../../ui/taal.js';
// Fase 4: een ingrediënt uit de voedingslijst (en een maaltijd die de app zelf naar zulke ingrediënten noemde) staat
// in het Engels met zijn Engelse naam op het scherm en is er ook op te zoeken. Bewaard wordt de Nederlandse naam.
import {laadEngelseLijst,lijstNaam,maaltijdNaam,engelseNamen} from './voedingslijst-taal.js';

// Pas vanaf zoveel maaltijden staat er een zoekveld: een korte lijst overzie je zo.
const ZOEK_VANAF=6;

// maaltijd(): de maaltijd van de dag waar ze bij komt, zoals ze op het scherm heet. meteen(maaltijd): één portie, met een
// tik op de plus; het venster blijft open. maakVoegToe(): voor elke maaltijd die de klant aantikt een functie die ze met het
// gekozen aantal porties toevoegt; lukt het, dan sluit de pagina het venster, anders gooit ze een fout. Zolang ze bezig is,
// houdt de pagina het venster vast. naamVan(item): de naam van een ingrediënt op het scherm. beheren: de link naar de
// pagina Mijn maaltijden; ze staat onder de lijst, en enkel als er iets te beheren is.
// Het aantal porties kiezen is een stap binnen dit venster: stapTerug() brengt de klant weer bij zijn maaltijden.
export function createMijnMaaltijdenFlow({trigger,inhoud,maaltijd,open=()=>{},meteen,maakVoegToe,naamVan=item=>lijstNaam(item.name),eigenMaaltijd=null,beheren=null,laad=listPersonalMeals}){
 let lijst=null,fout='',tekst='',gekozen=null,ronde=0,plek=0;
 const $=id=>inhoud.querySelector(`#${id}`);
 const zetTerug=(naam,onder)=>zetTerugKnop(inhoud.closest('.modal')?.querySelector('.blad-terug'),naam,onder);
 const alsRegistratie=(gekozen,porties)=>({naam:gekozen.naam,items:maaltijdItems(gekozen,porties)});

 // Bij elke opening opnieuw gelezen: de klant kan net een maaltijd bewaard hebben. Wat er al stond blijft
 // intussen in beeld, en het venster tekent alleen opnieuw als de lijst echt veranderde.
 async function laadLijst(){
  const dit=++ronde,voor=JSON.stringify(lijst);
  try{const [rijen]=await Promise.all([laad(),laadEngelseLijst()]);if(dit!==ronde)return;lijst=leesMaaltijden(rijen,engelseNamen);fout='';}
  catch(err){if(dit!==ronde)return;if(lijst)return;fout=err?.message||t('Je maaltijden konden niet laden. Probeer opnieuw.');}
  if(gekozen||!$('maaltijden-resultaten'))return;
  if(JSON.stringify(lijst)!==voor){
   // Wie al aan het zoeken was, houdt het zoekveld.
   const zocht=document.activeElement?.id==='maaltijden-invoer';
   tekenLijst();
   if(zocht)$('maaltijden-invoer')?.focus();
  }else if(fout)tekenResultaten();
 }

 function tekenResultaten(){
  const vak=$('maaltijden-resultaten');if(!vak)return;
  if(!lijst){
   vak.innerHTML=fout?`<p class="zoek-leeg" role="alert">${e(fout)}</p><button type="button" class="knop-merk" id="maaltijden-opnieuw">${t('Opnieuw proberen')}</button>`:`<p class="zoek-leeg" role="status">${t('Je maaltijden laden…')}</p>`;
   $('maaltijden-opnieuw')?.addEventListener('click',()=>{fout='';tekenResultaten();laadLijst();});
   return;
  }
  const zichtbaar=zoekMaaltijden(lijst,tekst);
  if(!zichtbaar.length){vak.innerHTML=`<p class="zoek-leeg">${lijst.length?t('Geen maaltijd gevonden.'):t('Nog geen maaltijden bewaard.')}</p>`;return;}
  vak.replaceChildren(...zichtbaar.map(m=>{
   const totalen=maaltijdTotalen(m);
   return etenRij({naam:maaltijdNaam(m.naam),onder:t('{kcal} kcal, {eiwit} g eiwit',{kcal:getal(totalen.kcal),eiwit:decimaal(totalen.eiwit)}),opPlus:()=>meteen(alsRegistratie(m,1)),opNaam:()=>{plek=scroller()?.scrollTop||0;gekozen=m;tekenPortie();vloeiWissel(inhoud,1);}});
  }));
 }
 // Met een zoekveld is het venster een zoekvenster (.zoek-blad in stijl.css): het veld staat vast bovenaan en de
 // lijst scrolt eronder, ook boven het toetsenbord. Zonder zoekveld en bij het kiezen van de porties niet.
 function zoekVenster(aan){
  inhoud.classList.toggle('zoek-blad-kolom',aan);
  inhoud.closest('.modal')?.classList.toggle('zoek-blad',aan);
 }
 // Wat er scrolt: met een zoekveld de lijst, anders het venster zelf.
 const scroller=()=>inhoud.classList.contains('zoek-blad-kolom')?inhoud.querySelector('.zoek-blad-lijst'):inhoud.closest('.modal');
 function tekenLijst(){
  gekozen=null;zetTerug(maaltijd(),'modal-zoek');
  const metZoek=(lijst?.length||0)>=ZOEK_VANAF;
  if(!metZoek)tekst='';
  zoekVenster(metZoek);
  inhoud.innerHTML=`<h2 class="blad-titel">${t('Mijn maaltijden')}</h2>
   ${metZoek?`<label for="maaltijden-invoer" class="alleen-lezer">${t('Zoek in je maaltijden')}</label>
   <input type="search" id="maaltijden-invoer" placeholder="${t('Zoek in je maaltijden')}" autocomplete="off" enterkeyhint="search" value="${e(tekst)}">`:''}
   <div class="zoek-blad-lijst"><div id="maaltijden-resultaten"></div>
   ${eigenMaaltijd?`<button type="button" class="tekst-knop" id="maaltijden-eigen">${t('Zelf een maaltijd invoeren')}</button>`:''}</div>`;
  if(beheren){beheren.hidden=!lijst?.length;$('maaltijden-resultaten').after(beheren);}
  tekenResultaten();
  const invoer=$('maaltijden-invoer');
  // Een andere zoekterm geeft een andere lijst: die begint bovenaan.
  invoer?.addEventListener('input',()=>{tekst=invoer.value;tekenResultaten();inhoud.querySelector('.zoek-blad-lijst').scrollTop=0;});
  invoer?.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('maaltijden-resultaten').querySelector('.eten-naam')?.click();}});
  $('maaltijden-eigen')?.addEventListener('click',()=>eigenMaaltijd());
 }

 function tekenPortie(){
  zoekVenster(false);zetTerug(t('Mijn maaltijden'));
  const basis=basisVanMaaltijd(gekozen.naam,gekozen.items),dit=gekozen,voegToe=maakVoegToe();
  inhoud.innerHTML=`${bladTitel(maaltijdNaam(gekozen.naam))}
   <p class="blad-uitleg" id="maaltijden-kcal"></p>
   ${gekozen.items.length>1?`<p class="blad-uitleg" id="maaltijden-delen">${e(gekozen.items.map(item=>kopVanNaam(naamVan(item))).join(', '))}</p>`:''}
   <div id="maaltijden-kiezer"></div>
   <p class="portie-macro" id="maaltijden-meta"></p>
   <p class="melding melding--fout" id="maaltijden-melding" role="alert"></p>
   <button type="button" class="knop" id="maaltijden-opslaan">${t('Toevoegen aan dag')}</button>`;
  const knop=$('maaltijden-opslaan');
  const toon=porties=>{
   const totalen=maaltijdTotalen(dit,porties);
   $('maaltijden-kcal').textContent=bijJe(maaltijd(),totalen.kcal);$('maaltijden-meta').textContent=macroTekst(totalen);
  };
  const kiezer=maakPortieKiezer({vak:$('maaltijden-kiezer'),basis,hoeveel:1,id:'maaltijden',opWijzig:toon,opEnter:()=>knop.click()});
  toon(1);
  let bezig=false;
  knop.addEventListener('click',async()=>{
   if(bezig)return;
   bezig=true;knop.disabled=true;knop.textContent=t('Bezig…');$('maaltijden-melding').textContent='';
   try{await voegToe(alsRegistratie(dit,kiezer.hoeveel));}
   catch(err){if(knop.isConnected)$('maaltijden-melding').textContent=t('Toevoegen lukt niet: {fout}',{fout:err.message});}
   finally{bezig=false;knop.disabled=false;knop.textContent=t('Toevoegen aan dag');}
  });
  inhoud.closest('.modal')?.scrollTo?.(0,0);
  // De rij waarop getikt werd, is er niet meer: een schermlezer gaat verder bij de titel van deze stap.
  const titel=inhoud.querySelector('.blad-titel');titel.tabIndex=-1;titel.focus({preventScroll:true});
 }

 // Van de porties terug naar de maaltijden, op de plaats waar de klant was. Geeft false als hij daar al is: dan gaat de
 // pagina zelf een stap terug.
 function stapTerug(){
  if(!gekozen)return false;
  tekenLijst();vloeiWissel(inhoud,-1);
  const vak=scroller();if(vak)vak.scrollTop=plek;
  return true;
 }

 function start(){
  tekst='';
  tekenLijst();open();
  laadLijst();
 }
 trigger.addEventListener('click',start);
 return {open:start,stapTerug,ververs:laadLijst};
}
