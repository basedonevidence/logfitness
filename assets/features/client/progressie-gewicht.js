// Progressie, Gewicht (22/12/2026, werklijst nr. 16, bijgestuurd door Max op 23/12): je gemiddelde van zeven dagen als gele
// lijn, de losse wegingen als grijze punten en je doel als stippellijn. Een tik op de lijn toont het gemiddelde van die dag.
// Daaronder vetpercentage, spiermassa en taille, en alle metingen onder elkaar.
// Geen kleur voor goed of slecht: of een kilo erbij of eraf de bedoeling is, hangt af van wat je wil.
import {t,taal} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {doelenVan} from '../../services/doelen-rekenen.js';
import {reeksVan,periodeVan} from './progressie-model.js';
import {GEWICHT_PERIODES,adresVan,gewichtVan,gewichtVlak,metGemiddelde,metingenVan} from './progressie-detail-model.js';
import {groteLijn} from './progressie-grafiek.js';
import {cijfer,hoofdletter,kortDag,periodeNaam,verschilTekst,gewichtVerschil,keuzes,groot,leeg} from './progressie-tekst.js';

// "All time" (0) is alles: honderd jaar terug kijken volstaat voor iedereen.
let periode=90;
const dagen=()=>periode||36500,ver=()=>dagen()>90;
const nogNiets=()=>leeg(t('Vul je gewicht in, dan zie je hier je lijn.'),t('Meting toevoegen'),'/app/metingen.html');
// Alles wat de klant ooit mat. Het dagboek van langer dan 90 dagen geleden komt er pas bij als hij verder terug kijkt.
async function reeksen(bron,vandaag,heel){
 const [metingen,dagboek]=await Promise.all([bron.metingen(),heel?bron.heelDagboek():bron.dagboek()]);
 return Object.fromEntries(['gewicht','vet','spier','taille'].map(veld=>[veld,reeksVan(veld,{metingen,dagboek},vandaag)]));
}
function tegel(reeks,naam,eenheid,doel,vandaag){
 if(!reeks.length)return '';
 const zin=[verschilTekst(periodeVan(reeks,vandaag,dagen()).verschil),doel?t('doel {doel}',{doel:cijfer(doel)}):''].filter(Boolean).join(', ');
 return `<div class="prog-tegel"><span>${e(naam)}</span><strong>${e(cijfer(reeks.at(-1).waarde))}${eenheid==='%'&&taal()==='en'?'%':` ${eenheid}`}</strong>${zin?`<span>${e(zin)}</span>`:''}</div>`;
}

export async function gewichtScherm({bron,vandaag,acties}){
 // De twee tegels zijn extra: lukt dat lezen niet, dan staat de lijn er gewoon.
 const [stand,overzicht,rij,gelezen]=await Promise.all([bron.gewicht(),bron.overzicht().catch(()=>null),bron.doelRij().catch(()=>null),reeksen(bron,vandaag,ver()).catch(()=>null)]);
 let lichaam=gelezen||{gewicht:[],vet:[],spier:[],taille:[]};
 const doelen=doelenVan(rij?.data),verborgen=overzicht?.gewicht_verborgen===true;
 const tegels=()=>tegel(lichaam.vet,t('Vetpercentage'),'%',doelen.vet,vandaag)+tegel(lichaam.spier,t('Spiermassa'),'kg',doelen.spier,vandaag)+tegel(lichaam.taille,t('Taille'),'cm',null,vandaag);
 const voet=aantal=>`<div class="prog-voet">${aantal?`<a class="prog-link" href="${e(adresVan({deel:'gewicht',toon:'metingen'}))}">${e(aantal>1?t('Alle {n} metingen',{n:cijfer(aantal,0)}):t('Alle metingen'))}</a>`:'<span></span>'}<button type="button" class="prog-link prog-link--stil" id="gewicht-verbergen">${verborgen?t('Kaart terugzetten'):t('Kaart verbergen')}</button></div>`;
 const verberg=root=>root.querySelector('#gewicht-verbergen')?.addEventListener('click',event=>acties.gewichtVerbergen(!verborgen,event.currentTarget));
 if(!stand.getal)return {html:`${nogNiets()}${tegels()?`<div class="prog-tegels">${tegels()}</div>`:''}${voet(0)}`,klaar:verberg};

 // De server geeft de wegingen van 90 dagen met hun gemiddelde; verder terug rekent de pagina zelf, met dezelfde regel.
 const punten=()=>ver()?metGemiddelde(lichaam.gewicht):stand.punten;
 function verloop(){
  const stuk=gewichtVan(punten(),vandaag,dagen()),vlak=gewichtVlak(stuk.punten,{doel:stand.doel});
  const kop=groot(stand.getal,periode===90?stand.zin:gewichtVerschil(stuk,periode,vandaag));
  if(!vlak)return {kop,beeld:`<p class="prog-stil">${stuk.punten.length?t('Nog één meting erbij en je ziet hier je lijn.'):t('Geen metingen in deze periode.')}</p>`};
  const {eerste,laatste}=stuk,doel=vlak.doel?t('doel {doel}',{doel:cijfer(vlak.doel.waarde)}):'';
  const label=t('Gewicht van {van} tot {tot}: gemiddeld van {eerste} naar {laatste} kg',{van:dagTekst(eerste.datum,vandaag),tot:dagTekst(laatste.datum,vandaag),eerste:cijfer(eerste.gemiddelde),laatste:cijfer(laatste.gemiddelde)});
  const beeld=groteLijn(vlak,{label:doel?`${label}, ${doel}`:label,doelTekst:doel,links:dagTekst(eerste.datum,vandaag),rechts:dagTekst(laatste.datum,vandaag),lees:stuk.punten.map(p=>({lees:`${cijfer(p.gemiddelde)} kg`,bij:kortDag(p.datum,vandaag)}))});
  return {kop,beeld:`${beeld}<p class="prog-uitleg">${t('De gele lijn is je gemiddelde van zeven dagen. De grijze punten zijn losse wegingen: die mogen schommelen.')}</p>`};
 }
 const nu=verloop();
 return {
  html:`<div id="gewicht-kop">${nu.kop}</div>${keuzes('periode',t('Periode'),GEWICHT_PERIODES.map(aantal=>[aantal,periodeNaam(aantal)]),periode)}<div id="gewicht-beeld">${nu.beeld}</div><div class="prog-tegels" id="gewicht-tegels">${tegels()}</div><a class="knop prog-knop" href="/app/metingen.html">${t('Meting toevoegen')}</a>${voet(stand.aantal)}`,
  klaar(root){
   verberg(root);
   const deel=id=>root.querySelector(`#gewicht-${id}`),knoppen=root.querySelectorAll('[data-periode]');
   const teken=()=>{const {kop,beeld}=verloop();deel('kop').innerHTML=kop;deel('beeld').innerHTML=beeld;deel('tegels').innerHTML=tegels();vloeiWissel(deel('beeld'),0);};
   knoppen.forEach(knop=>knop.addEventListener('click',async()=>{
    const gekozen=Number(knop.dataset.periode);
    periode=gekozen;
    knoppen.forEach(ander=>ander.setAttribute('aria-pressed',String(ander===knop)));
    if(ver()){
     const verder=await reeksen(bron,vandaag,true).catch(()=>null);
     if(periode!==gekozen||!knop.isConnected)return;
     if(verder)lichaam=verder;
    }
    teken();
   }));
  },
 };
}

// Alle metingen onder elkaar, nieuwste eerst.
export async function metingenScherm({bron,vandaag}){
 const {gewicht,vet,spier}=await reeksen(bron,vandaag,true);
 const lijst=metingenVan({punten:gewicht.map(p=>({datum:p.datum,kg:p.waarde})),vet,spier}),metVet=vet.length>0,metSpier=spier.length>0;
 const cel=(waarde,eenheid)=>`<td>${waarde===null?'':`${e(cijfer(waarde))} ${eenheid}`}</td>`;
 return {
  html:lijst.length?`<table class="prog-tabel"><thead><tr><th scope="col">${t('Datum')}</th><th scope="col">${t('Gewicht')}</th>${metVet?`<th scope="col">${t('Vet')}</th>`:''}${metSpier?`<th scope="col">${t('Spieren')}</th>`:''}</tr></thead><tbody>${lijst.map(r=>`<tr><th scope="row">${e(hoofdletter(dagTekst(r.datum,vandaag)))}</th>${cel(r.kg,'kg')}${metVet?cel(r.vet,'%'):''}${metSpier?cel(r.spier,'kg'):''}</tr>`).join('')}</tbody></table>`:nogNiets(),
 };
}
