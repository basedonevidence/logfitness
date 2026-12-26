// Welke spieren je traint (22/12/2026, werklijst nr. 16): de voor- en achterkant van je lichaam, hoe geler hoe meer sets, met
// de spieren eronder, de meest getrainde eerst. Een tik op een spier toont met welke oefeningen. Op het hoofdscherm van
// Progressie staan de eerste vier (gevraagd door Max op 23/12/2026); de pagina achter "Alle spieren" toont ze allemaal en
// laat de klant man of vrouw kiezen.
import {t} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {spierSets,niveau,kaartSvg,setsTekst} from './spieren-model.js';
import {bewaarLichaam} from './lichaam.js';
import {dagTerug} from './progressie-model.js';
import {adresVan} from './progressie-detail-model.js';
import {keuzes,kaart,periodeNaam} from './progressie-tekst.js';

// De gekozen periode geldt op het hoofdscherm en op de eigen pagina. Koos de klant nog niets, dan is het deze week, of 30
// dagen als hij deze week nog niet trainde: een grijze figuur zegt niets.
let gekozenPeriode=0;
const periodeVan=(trainingen,vandaag)=>gekozenPeriode||(trainingen.some(r=>String(r.log_date)>=dagTerug(vandaag,6))?7:30);
const periodeKeuze=periode=>keuzes('periode',t('Periode'),[7,30].map(dagen=>[dagen,periodeNaam(dagen)]),periode);

// De figuur met haar rijen. `hoogstens`: enkel de eerste zoveel spieren.
function maakFiguur({trainingen,catalogus,vandaag,venster},hoogstens){
 let periode=periodeVan(trainingen,vandaag),stand=null;
 return {
  get periode(){return periode;},
  zet(dagen){periode=gekozenPeriode=dagen;},
  html(tekening){
   stand=spierSets(trainingen,catalogus,{vanaf:dagTerug(vandaag,periode-1),tot:vandaag});
   const niveaus=Object.fromEntries(stand.spieren.map(s=>[s.spier,niveau(s.sets,periode)])),getraind=stand.spieren.filter(s=>s.sets>0),meeste=getraind[0]?.sets;
   const rijen=getraind.slice(0,hoogstens).map(s=>`<button type="button" class="prog-rij spier-rij" data-spier="${s.spier}"><span class="prog-rij-tekst"><b>${e(t(s.label))}</b></span><span class="spier-balk" aria-hidden="true"><i style="width:${Math.max(4,Math.round(100*s.sets/meeste))}%"></i></span><span class="spier-sets">${e(setsTekst(s.sets))}</span></button>`).join('');
   return `<div class="spierkaart">${kaartSvg(tekening.kanten.voor,niveaus,t('Voorkant van het lichaam'))}${kaartSvg(tekening.kanten.achter,niveaus,t('Achterkant van het lichaam'))}</div>${rijen?kaart(rijen):`<p class="prog-stil">${stand.sets>0?t('Van je oefeningen in deze periode weten we nog niet welke spieren ze trainen.'):t('Geen training in deze periode.')}</p>`}`;
  },
  // Het blad van één spier: hoeveel sets ze kreeg, en van welke oefeningen.
  open(spier,knop){
   const s=stand.spieren.find(item=>item.spier===spier);
   if(!(s?.sets>0))return;
   venster.open(`<h2 id="oefening-venster-titel">${e(t(s.label))}</h2><p class="prog-uitleg prog-uitleg--boven">${e(t('{sets} in {periode}',{sets:setsTekst(s.sets),periode:periodeNaam(periode)}))}</p><table class="prog-tabel"><tbody>${s.oefeningen.map(o=>`<tr><th scope="row">${e(o.naam)}</th><td>${e(setsTekst(o.sets))}</td></tr>`).join('')}</tbody></table>`,knop);
  },
 };
}
const lichaamVan=gekozen=>gekozen==='vrouw'?'vrouw':'man';
const duidAan=(vak,soort,knop)=>vak.querySelectorAll(`[data-${soort}]`).forEach(ander=>ander.setAttribute('aria-pressed',String(ander===knop)));

// ---- op het hoofdscherm ------------------------------------------------------------------------------------------
export async function spierBlok({bron,vandaag,venster}){
 const trainingen=await bron.trainingen();
 if(!trainingen.length)return null;
 const [catalogus,tekening]=await Promise.all([bron.catalogus(),bron.lichaam().then(bron.spierkaart)]),figuur=maakFiguur({trainingen,catalogus,vandaag,venster},4);
 return {
  html:`<h2 class="prog-kopje">${t('Spieren')}</h2>${periodeKeuze(figuur.periode)}<div class="prog-figuur">${figuur.html(tekening)}</div><a class="prog-link prog-link--breed" href="${e(adresVan({deel:'kracht',toon:'spieren'}))}">${t('Alle spieren')}</a>`,
  klaar(vak){
   const beeld=vak.querySelector('.prog-figuur');
   vak.addEventListener('click',event=>{
    const knop=event.target.closest('[data-periode]'),spier=event.target.closest('[data-spier]');
    if(knop){figuur.zet(Number(knop.dataset.periode));duidAan(vak,'periode',knop);beeld.innerHTML=figuur.html(tekening);vloeiWissel(beeld,0);}
    else if(spier)figuur.open(spier.dataset.spier,spier.closest('button'));
   });
  },
 };
}

// ---- de eigen pagina ---------------------------------------------------------------------------------------------
export async function spierenScherm({bron,vandaag,venster}){
 const [trainingen,catalogus,gekozen]=await Promise.all([bron.trainingen(),bron.catalogus(),bron.lichaam()]);
 let lichaam=lichaamVan(gekozen),tekening=await bron.spierkaart(lichaam);
 const figuur=maakFiguur({trainingen,catalogus,vandaag,venster});
 return {
  html:`${periodeKeuze(figuur.periode)}<div class="prog-figuur" id="spieren">${figuur.html(tekening)}</div>${keuzes('lichaam',t('Lichaam'),[['man',t('Man')],['vrouw',t('Vrouw')]],lichaam).replace('prog-keuzes','prog-keuzes prog-keuzes--midden')}`,
  klaar(root,signal){
   const vak=root.querySelector('#spieren'),wissel=()=>{vak.innerHTML=figuur.html(tekening);vloeiWissel(vak,0);};
   root.addEventListener('click',async event=>{
    const knop=event.target.closest('[data-periode],[data-lichaam]');
    if(knop?.dataset.periode){figuur.zet(Number(knop.dataset.periode));duidAan(root,'periode',knop);wissel();return;}
    if(knop){
     // De keuze gaat naar het account (en blijft op dit toestel staan als dat niet lukt): ze geldt ook op het blad
     // na een training en op de deelkaart.
     const keuze=lichaamVan(knop.dataset.lichaam),nieuw=await bron.spierkaart(keuze).catch(()=>null);
     if(!nieuw||!root.contains(knop))return;
     lichaam=keuze;tekening=nieuw;bron.zet('lichaam',keuze);bewaarLichaam(keuze);bron.vergeet('deelkaartjes');duidAan(root,'lichaam',knop);wissel();return;
    }
    const spier=event.target.closest('[data-spier]');
    if(spier)figuur.open(spier.dataset.spier,spier.closest('button'));
   },{signal});
  },
 };
}
