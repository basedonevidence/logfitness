// Progressie, Jouw doelen (22/12/2026, werklijst nr. 16): elk doel met waar je nu staat. Gewicht, vet, spiermassa, je
// oefening en je trainingen staan als stippellijn bij hun eigen grafiek; deze lijst is er voor het geheel, voor een
// doel zonder grafiek (stappen), en om doelen te zetten. Een Kompas-lid doet dat zelf, anders doet de coach het.
import {saveKompasDoelen} from '../../services/index.js';
import {t,taal} from '../../ui/taal.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {DOEL_SOORTEN,DOEL_OEFENING,ONDERHOUD_KCAL} from '../../services/doelen-rekenen.js';
import {oefenOverzicht} from './records-model.js';
import {doelenLijstHtml} from './doelen-kaart.js';
import {kaart,leeg} from './progressie-tekst.js';
import {vraagStoppen} from './stop-vraag.js';

export async function doelenScherm({bron,vandaag,venster,ververs}){
 const [doelen,rij,lid]=await Promise.all([bron.doelen(),bron.doelRij().catch(()=>null),bron.kompas().catch(()=>false)]);
 const lijst=doelenLijstHtml({doelen},vandaag);
 const knop=lid?`<button type="button" class="knop prog-knop" id="doelen-aanpassen">${lijst?t('Pas je doelen aan'):t('Stel je doelen in')}</button>`:'';
 const zonder=lid?`<p class="prog-stil">${t('Je hebt nog geen doel. Zet er een en volg hier hoe ver je staat.')}</p>`:leeg(t('Je coach stelt je doelen in.'),t('Naar je progressie'),'/app/progressie.html');
 return {
  html:`${lijst?kaart(lijst,'doelen'):zonder}${knop}${lijst&&!lid?`<p class="prog-uitleg">${t('Je coach stelt je doelen in.')}</p>`:''}`,
  klaar(root){root.querySelector('#doelen-aanpassen')?.addEventListener('click',event=>openDoelen({knop:event.currentTarget,data:rij?.data||{},bron,vandaag,venster,ververs}).catch(()=>{}));},
 };
}

// Het formulier van een Kompas-lid. Een leeg veld is geen doel. De oefening kiest de klant uit wat hij al logde, of
// typt ze zelf: het doel geldt voor de oefening met die naam.
const DOEL_VELD_LABEL={doel_gewicht_kg:'Doelgewicht (kg)',doel_vet_pct:'Vetpercentage (%)',doel_spiermassa_kg:'Spiermassa (kg)',doel_oefening_kg:'Doelgewicht op die oefening (kg)',doel_workouts_jaar:'Trainingen dit jaar',target_stappen:'Stappen per dag'};
async function openDoelen({knop,data,bron,vandaag,venster,ververs}){
 const oefeningen=oefenOverzicht(await bron.trainingen().catch(()=>[]),vandaag),waarde=sleutel=>data[sleutel]==null?'':String(data[sleutel]).replace('.',taal()==='nl'?',':'.');
 const getalVeld=d=>`<label>${e(t(DOEL_VELD_LABEL[d.sleutel]))}<input name="${d.sleutel}" type="text" inputmode="${d.stap===1?'numeric':'decimal'}" autocomplete="off" value="${e(waarde(d.sleutel))}"></label>`;
 const velden=DOEL_SOORTEN.map(d=>d.soort==='oefening'?`<label>${e(t('Oefening'))}<input name="${DOEL_OEFENING}" type="text" maxlength="80" list="doel-oefeningen" autocomplete="off" value="${e(String(data[DOEL_OEFENING]??''))}"></label><datalist id="doel-oefeningen">${oefeningen.filter(o=>o.gewogen).map(o=>`<option value="${e(o.naam)}"></option>`).join('')}</datalist>${getalVeld(d)}`:getalVeld(d)).join('');
 venster.open(`<h2 id="oefening-venster-titel">${t('Jouw doelen')}</h2>
  <form class="doelen-form" id="doelen-form" novalidate><p class="prog-uitleg">${t('Laat een veld leeg als je daar geen doel voor hebt.')}</p>${velden}<label>${e(t('Onderhoud (kcal per dag)'))}<input name="${ONDERHOUD_KCAL}" type="text" inputmode="numeric" autocomplete="off" value="${e(waarde(ONDERHOUD_KCAL))}"></label>
  <p class="doelen-status" id="doelen-status" role="status"></p><button type="submit" class="knop">${t('Doelen bewaren')}</button></form>`,knop);
 const form=document.getElementById('doelen-form'),status=document.getElementById('doelen-status'),dialoog=form.closest('dialog'),kruis=dialoog.querySelector('[data-sluit]');
 // Is een veld anders dan bij het openen, dan vraagt het kruisje eerst of de klant wil stoppen. Zolang dat zo is, staat
 // data-vraagt op het venster: een veeg naar rechts duwt het dan niet weg, maar drukt op het kruisje.
 const invoer=()=>JSON.stringify([...new FormData(form)]),begin=invoer(),gewijzigd=()=>dialoog.toggleAttribute('data-vraagt',invoer()!==begin);
 form.addEventListener('input',gewijzigd);
 kruis.onclick=async()=>{if(!gewijzigd()||await vraagStoppen())venster.sluit();};
 form.onsubmit=async event=>{
  event.preventDefault();
  const bewaar=form.querySelector('button[type=submit]');bewaar.disabled=kruis.disabled=true;status.dataset.error='false';status.textContent=t('Doelen bewaren…');
  try{await saveKompasDoelen(Object.fromEntries(new FormData(form)));}
  catch(error){status.dataset.error='true';status.textContent=error.message;bewaar.disabled=kruis.disabled=false;if(error.field)form.elements[error.field]?.focus();return;}
  // De doelen staan ook als lijn op de andere schermen: alles wat ervan afhangt, komt opnieuw van de server.
  venster.sluit();bron.vergeet('doelen','doelRij','overzicht','gewicht');await ververs();
  document.getElementById('doelen-aanpassen')?.focus({preventScroll:true});
 };
}
