// Het hoofdscherm van Progressie (22/12/2026, werklijst nr. 16, variant A): de laatste regel van je coach, een kalender
// (26/12/2026, schets van Max: progressie-kalender.js) en vier kaarten met elk één getal en een kleine lijn, altijd over
// 90 dagen. Een tik op een kaart opent de rest. Alles tot daar rekent de server uit (actie progressie); dit bestand toont
// het. Onder de kaarten komen sinds 23/12/2026 je lijn van begin tot nu, je spieren en je deelkaarten (progressie-onder.js).
import {t} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {adresVan} from './progressie-detail-model.js';
import {kleineGrafiek} from './progressie-grafiek.js';
import {cijfer,pijl} from './progressie-tekst.js';
import {onderKaarten} from './progressie-onder.js';
import {kalenderBlok} from './progressie-kalender.js';

const coachHtml=(coach,vandaag)=>coach?.regel?`<a class="prog-coach" href="/app/feedback.html"><span class="prog-coach-tekst"><span class="prog-coach-kop">${t('Van je coach')}${coach.datum?`, ${e(dagTekst(coach.datum,vandaag))}`:''}</span><span class="prog-coach-regel">${e(coach.regel)}</span></span>${pijl}</a>`:'';
// Een kaart zonder gegevens komt niet: een leeg vak zegt niets.
const kaartHtml=(deel,naam,kaart)=>kaart?`<a class="prog-kaart" href="${e(adresVan({deel}))}" data-kaart="${deel}"><span class="prog-kaart-tekst"><span class="prog-kaart-naam">${e(naam)}</span>${innameHtml(kaart.inname)||`<strong>${e(kaart.getal)}</strong><span class="prog-kaart-zin">${e(kaart.zin||'')}</span>`}</span>${kleineGrafiek(kaart.grafiek)}${pijl}</a>`:'';
// Bij Voeding staat wat je gemiddeld per dag eet naast je doel, per stof: "1.300 / 2.000".
const STOF={kcal:()=>t('Kcal'),eiwit:()=>t('Eiwitten'),kh:()=>t('Koolhydraten'),vet:()=>t('Vet'),vezels:()=>t('Vezels')};
const innameHtml=inname=>Array.isArray(inname)&&inname.length?`<span class="prog-kaart-kop">${t('Gem. inname per dag')}</span><span class="prog-inname">${inname.filter(rij=>STOF[rij.stof]).map(rij=>`<span><span>${STOF[rij.stof]()}</span><b>${e(cijfer(rij.gemiddeld,0))}${rij.doel===null?'':`<i> / ${e(cijfer(rij.doel,0))}</i>`}</b></span>`).join('')}</span>`:'';
// De kleine rijen onder de kaarten: wat maar enkelen nodig hebben, blijft zo één tik ver.
const kleineRij=(adres,tekst)=>`<a class="prog-klein-rij" href="${e(adres)}">${e(tekst)}${pijl}</a>`;

// Het figuurtje en zijn stijl wegen samen meer dan de rest van deze pagina. Enkel een nieuwe klant ziet het, dus pas
// dan worden ze opgehaald. Lukt dat niet, dan staat de kaart er zonder.
const STIJL='/assets/ui/mdktje.css';
async function figuur(){
 try{
  const stijl=document.querySelector(`link[href="${STIJL}"]`)?null:Object.assign(document.createElement('link'),{rel:'stylesheet',href:STIJL});
  const klaar=stijl&&new Promise(verder=>{stijl.onload=stijl.onerror=verder;setTimeout(verder,1500);});
  if(stijl)document.head.append(stijl);
  const [{mdktjeHtml}]=await Promise.all([import('../../ui/mdktje.js'),klaar]);
  return mdktjeHtml({grootte:120,stand:'checkin-ster'});
 }catch{return '';}
}
// Een nieuwe klant ziet één kaart die zegt wat er komt, met een knop naar de eerste training.
const nieuwHtml=(lid,beeld)=>`<section class="prog-nieuw">${beeld}<h2>${t('Hier zie je straks hoe je vooruitgaat')}</h2><p>${t('Na je eerste training staat hier je eerste cijfer. Na drie weken teken ik er een lijn van.')}</p><a class="knop" href="/app/programma.html">${t('Naar je training')}</a><a class="prog-link" href="/app/metingen.html">${t('Of vul je gewicht in')}</a></section>${lid?`<nav class="prog-klein" aria-label="${t('Meer van jou')}">${kleineRij(adresVan({deel:'doelen'}),t('Jouw doelen'))}</nav>`:''}`;

export async function hoofdScherm({bron,vandaag,venster,acties}){
 // Of iemand Kompas heeft en of er doelen staan, bepaalt enkel de kleine rijen. Lukt dat niet, dan staan de kaarten er.
 const [stand,lid,doelen]=await Promise.all([bron.overzicht(),bron.kompas().catch(()=>false),bron.doelRij().catch(()=>null)]);
 if(stand.nieuw)return {html:nieuwHtml(lid,await figuur()),delen:false};
 const {gewicht,kracht,training,voeding}=stand.kaarten||{},verborgen=stand.gewicht_verborgen===true;
 const kaarten=[verborgen?'':kaartHtml('gewicht',t('Gewicht'),gewicht),kaartHtml('kracht',t('Kracht'),kracht),kaartHtml('training',t('Training'),training),kaartHtml('voeding',t('Voeding'),voeding)].join('');
 const klein=[
  !gewicht&&!verborgen?kleineRij('/app/metingen.html',t('Vul je gewicht in')):'',
  lid||heeftDoelen(doelen?.data)?kleineRij(adresVan({deel:'doelen'}),t('Jouw doelen')):'',
  lid?kleineRij(adresVan({deel:'dagboek'}),t('Mijn dagboek-data')):'',
  // Wie de kaart Gewicht verbergt, moet nog altijd iets kunnen invullen, bijvoorbeeld zijn taille.
  verborgen?kleineRij('/app/metingen.html',t('Metingen')):'',
  verborgen?`<button type="button" class="prog-klein-rij" id="gewicht-terug">${t('Kaart Gewicht terugzetten')}</button>`:'',
 ].join('');
 const kalender=kalenderBlok({bron,vandaag});
 // De kaarten staan er eerst; wat eronder komt, wacht niemand op.
 const onder=await onderKaarten({bron,vandaag,venster,acties,verborgen});
 return {
  delen:true,
  html:`${coachHtml(stand.coach,vandaag)}${kalender.html}<div class="prog-kaarten">${kaarten}</div>${onder.html}${klein?`<nav class="prog-klein" aria-label="${t('Meer van jou')}">${klein}</nav>`:''}`,
  klaar(root,signal){
   kalender.klaar(root,signal);onder.klaar(root,signal);
   root.querySelector('#gewicht-terug')?.addEventListener('click',event=>acties.gewichtVerbergen(false,event.currentTarget));
  },
 };
}
// Staat er in de doelenrij een doel dat op de pagina Jouw doelen getoond wordt (doelen-rekenen.js)?
const DOELVELDEN=['doel_gewicht_kg','doel_vet_pct','doel_spiermassa_kg','doel_oefening_kg','doel_workouts_jaar','target_stappen'];
export const heeftDoelen=data=>DOELVELDEN.some(veld=>data?.[veld]!==null&&data?.[veld]!==undefined&&data?.[veld]!=='');
