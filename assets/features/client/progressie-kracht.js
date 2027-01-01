// Progressie, Kracht (22/12/2026, werklijst nr. 16): je oefeningen met "Gaat vooruit", "Blijft gelijk" of "Iets
// minder", en achter een tik je records, de spieren die je traint (progressie-spieren.js) en je vorige trainingen, elk met
// haar sets. Welke groep een oefening krijgt en de regel eronder rekent de server uit (actie progressie-kracht); de beste
// sets en de records rekent de pagina zelf met dezelfde regels als voorheen.
import {t} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e,toast} from '../../ui/shell.js';
import {doelenVan} from '../../services/doelen-rekenen.js';
import {oefenOverzicht,soortenVan,recordTekst,recordZin,setTekst,SOORT_LABEL,STATUS_LABEL} from './records-model.js';
import {setsTekst} from './spieren-model.js';
import {cardioTekst} from './training-helpers.js';
import {GROEPEN,adresVan,recordsMetVorige,oefeningLijn,trainingenPerMaand,trainingInhoud,trainingNaam} from './progressie-detail-model.js';
import {oefenHistoriek} from './progressie-kalender-model.js';
import {groteLijn,waardeVlak} from './progressie-grafiek.js';
import {cijfer,hoofdletter,keuzes,kortDag,maandTekst,rij,kaart,leeg,pijl} from './progressie-tekst.js';

const EERSTE=5;
// De groep van de server en de status van de rekenregels zeggen hetzelfde; de tekst staat op één plaats.
const GROEP_TEKST={vooruit:STATUS_LABEL.sterker,gelijk:STATUS_LABEL.plateau,minder:STATUS_LABEL.terugval};
const oefenRij=o=>rij({data:`data-oefening="${e(o.id)}"`,titel:o.naam,onder:o.tekst,rechts:GROEP_TEKST[o.groep]?t(GROEP_TEKST[o.groep]):'',toon:o.groep||''});
const geenTraining=()=>leeg(t('Na je eerste training zie je hier hoe je sterker wordt.'),t('Naar je training'),'/app/programma.html');

// Wat de server over de oefeningen zegt: eerst wat ze beoordeelt, dan waar nog te weinig over geweten is.
const lijsten=stand=>({beoordeeld:Array.isArray(stand.oefeningen)?stand.oefeningen:[],rest:Array.isArray(stand.te_weinig)?stand.te_weinig:[]});
export async function krachtScherm({bron,venster}){
 const stand=await bron.kracht(),{beoordeeld,rest}=lijsten(stand),alle=[...beoordeeld,...rest],aantal=stand.aantal??alle.length;
 if(!alle.length&&!stand.trainingen)return {html:geenTraining()};
 const eerste=alle.slice(0,EERSTE);
 return {
  html:`${eerste.length?kaart(eerste.map(oefenRij).join('')):''}${aantal>eerste.length?`<a class="prog-link prog-link--breed" href="${e(adresVan({deel:'kracht',toon:'oefeningen'}))}">${e(t('Alle {n} oefeningen',{n:cijfer(aantal,0)}))}</a>`:''}${kaart([
   rij({naar:{deel:'kracht',toon:'records'},titel:t('Records'),rechts:String(stand.records??0)}),
   rij({naar:{deel:'kracht',toon:'spieren'},titel:t('Welke spieren je traint'),rechts:t('7 dagen')}),
   rij({naar:{deel:'kracht',toon:'trainingen'},titel:t('Vorige trainingen'),rechts:String(stand.trainingen??0)}),
  ].join(''),'klein')}`,
  klaar:(root,signal)=>koppelOefeningen(root,bron,venster,signal),
 };
}

// ---- alle oefeningen, per groep ----------------------------------------------------------------------------------
export async function oefeningenScherm({bron,venster}){
 const {beoordeeld,rest}=lijsten(await bron.kracht());
 // Wat nog niet te vergelijken valt (minder dan vier keer gedaan, of al vijf weken niet), staat onderaan.
 const groepen=[...GROEPEN.map(groep=>[t(GROEP_TEKST[groep]),beoordeeld.filter(o=>o.groep===groep)]),[t('Andere oefeningen'),[...beoordeeld.filter(o=>!GROEPEN.includes(o.groep)),...rest]]];
 // Onder een kop staat de groep niet nog eens bij elke rij.
 const html=groepen.filter(([,lijst])=>lijst.length).map(([kop,lijst])=>`<h2 class="prog-kopje">${e(kop)}</h2>${kaart(lijst.map(o=>oefenRij({...o,groep:''})).join(''))}`).join('');
 return {html:html||geenTraining(),klaar:(root,signal)=>koppelOefeningen(root,bron,venster,signal)};
}

// ---- het venster van één oefening --------------------------------------------------------------------------------
function koppelOefeningen(root,bron,venster,signal){
 root.addEventListener('click',event=>{
  const knop=event.target.closest('[data-oefening]');
  if(knop)openOefening(knop.dataset.oefening,knop,bron,venster).catch(error=>toast(error.message,{error:true}));
 },{signal});
}
// Boven de grafiek kies je je zwaarste set of je volume (schets van Max, 26/12/2026). Je beste sets en elke keer dat je de
// oefening deed, zitten achter de knop "Volledige historiek".
export async function openOefening(sleutel,knop,bron,venster){
 const vandaag=venster.vandaag(),[trainingen,rijDoelen]=await Promise.all([bron.trainingen(),bron.doelRij().catch(()=>null)]);
 const o=oefenOverzicht(trainingen,vandaag).find(item=>item.sleutel===sleutel);
 if(!o)return;
 const doelen=doelenVan(rijDoelen?.data),isDoel=doelen.oefening!==null&&o.gewogen&&gelijkeNaam(o.naam,doelen.oefeningNaam);
 const lijn=oefeningLijn(o),historiek=oefenHistoriek(trainingen,sleutel),datums=new Set(o.reeks.map(p=>p.datum)),volume=historiek.filter(p=>datums.has(p.datum)&&p.volume>0).reverse();
 const SOORTEN={
  gewicht:{punten:lijn,waarde:p=>p.waarde,doel:isDoel?doelen.oefening:null,zin:o.gewogen?t('Je zwaarste set, elke keer.'):t('Je beste set, elke keer.'),kort:p=>o.gewogen?`${cijfer(p.kg,2)} kg`:recordTekst('reps',{waarde:p.reps}),lees:setTekst},
  volume:{punten:volume,waarde:p=>p.volume,doel:null,zin:t('Alles wat je optilde, elke keer.'),kort:p=>`${cijfer(p.volume,0)} kg`,lees:p=>`${cijfer(p.volume,0)} kg`},
 };
 const beeldVan=soort=>{
  const {punten,waarde,doel,zin,kort,lees}=SOORTEN[soort],vlak=waardeVlak(punten.map(waarde),{doel}),eerste=punten[0],laatste=punten.at(-1);
  if(!vlak)return '';
  const label=t('{naam}: van {eerste} ({van}) naar {laatste} ({tot})',{naam:o.naam,eerste:lees(eerste),laatste:lees(laatste),van:dagTekst(eerste.datum,vandaag),tot:dagTekst(laatste.datum,vandaag)});
  return `<p class="prog-uitleg prog-uitleg--boven">${e(zin)}</p>${groteLijn(vlak,{label,doelTekst:vlak.doel?t('doel {doel}',{doel:cijfer(vlak.doel.waarde)}):'',links:dagTekst(eerste.datum,vandaag),rechts:dagTekst(laatste.datum,vandaag),waarden:[kort(eerste),kort(laatste)],lees:punten.map(p=>({lees:lees(p),bij:kortDag(p.datum,vandaag)}))})}`;
 };
 // Zonder kilo's is er geen volume: dan valt er niets te kiezen.
 const kiezen=volume.length>1&&lijn.length>1,beeld=beeldVan('gewicht');
 // Een geschat maximum is een schatting: één cijfer na de komma volstaat.
 const waardeTekst=(soort,record)=>soort==='e1rm'?`${cijfer(record.waarde)} kg`:recordTekst(soort,record);
 const cel=(soort,record)=>record?`<td><strong>${e(waardeTekst(soort,record)).replace(' kg','&nbsp;kg')}</strong><small>${e(dagTekst(record.datum,vandaag))}</small></td>`:`<td class="prog-geen">${t('nog niets')}</td>`;
 const rijen=soortenVan(o).filter(soort=>o.ooit[soort]).map(soort=>`<tr><th scope="row">${e(t(SOORT_LABEL[soort]))}</th>${cel(soort,o.ooit[soort])}${cel(soort,o.recent[soort])}</tr>`).join('');
 const v=o.verloop;
 venster.open(`<h2 id="oefening-venster-titel">${e(o.naam)}</h2>${v?`<p class="prog-verloop prog-verloop--${v.status}"><b>${e(t(STATUS_LABEL[v.status]))}</b><span>${e(v.status==='plateau'?t('Je beste set blijft {recent}.',{recent:setTekst(v.recent)}):t('Van {eerder} naar {recent}.',{eerder:setTekst(v.eerder),recent:setTekst(v.recent)}))}</span></p>`:''}${kiezen?keuzes('grafiek',t('Wat je wil zien'),[['gewicht',t('Gewicht')],['volume',t('Volume')]],'gewicht'):''}<div class="prog-oefenlijn">${beeld}</div>
  <button type="button" class="knop knop--stil prog-historiek-knop" aria-expanded="false" aria-controls="prog-historiek">${t('Volledige historiek')}</button><div class="prog-historiek" id="prog-historiek" hidden></div>`,knop);
 const vak=document.getElementById('oefening-venster'),knoppen=vak.querySelectorAll('[data-grafiek]');
 knoppen.forEach(keuze=>keuze.addEventListener('click',()=>{
  knoppen.forEach(ander=>ander.setAttribute('aria-pressed',String(ander===keuze)));
  vak.querySelector('.prog-oefenlijn').innerHTML=beeldVan(keuze.dataset.grafiek);
 }));
 vak.querySelector('.prog-historiek-knop').addEventListener('click',event=>{
  const lijst=vak.querySelector('.prog-historiek'),open=lijst.hidden;
  if(open&&!lijst.innerHTML)lijst.innerHTML=`<table class="prog-tabel prog-tabel--beste"><thead><tr><td></td><th scope="col">${t('Ooit')}</th><th scope="col">${t('30 dagen')}</th></tr></thead><tbody>${rijen}</tbody></table><ul class="prog-keren">${historiek.map(p=>`<li><b>${e(hoofdletter(dagTekst(p.datum,vandaag)))}</b><span>${e(p.sets.map(setTekst).join(', '))}</span></li>`).join('')}</ul>`;
  lijst.hidden=!open;event.currentTarget.setAttribute('aria-expanded',String(open));
  if(open)event.currentTarget.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 });
}
const gelijkeNaam=(a,b)=>String(a).normalize('NFKC').trim().toLowerCase()===String(b).normalize('NFKC').trim().toLowerCase();

// ---- records -----------------------------------------------------------------------------------------------------
export async function recordsScherm({bron,vandaag,venster}){
 const records=recordsMetVorige(await bron.trainingen(),vandaag);
 return {
  html:records.length?kaart(records.map(r=>`<button type="button" class="prog-rij prog-rij--record" data-oefening="${e(r.sleutel)}"><span class="prog-rij-tekst"><b>${e(r.naam)}</b><span class="prog-record-zin">${e(recordZin(r))}</span><span>${e(hoofdletter(dagTekst(r.datum,vandaag)))}</span></span>${pijl}</button>`).join('')):leeg(t('Doe je het beter dan ooit, dan staat het hier 90 dagen lang.'),t('Naar je training'),'/app/programma.html'),
  klaar:(root,signal)=>koppelOefeningen(root,bron,venster,signal),
 };
}

// ---- vorige trainingen -------------------------------------------------------------------------------------------
const volumeTekst=kg=>kg>0?`, ${cijfer(kg,0)} kg`:'';
export async function trainingenScherm({bron,vandaag}){
 const maanden=trainingenPerMaand(await bron.trainingen());
 return {
  html:maanden.length?maanden.map(({maand,trainingen})=>`<h2 class="prog-kopje">${e(hoofdletter(maandTekst(maand,vandaag)))}</h2>${kaart(trainingen.map(r=>rij({naar:{deel:'kracht',training:r.id},titel:r.naam||t('Training'),onder:`${hoofdletter(dagTekst(r.datum,vandaag))}${r.sets?`, ${setsTekst(r.sets)}`:''}${volumeTekst(r.volume)}`})).join(''))}`).join(''):geenTraining(),
 };
}

// Eén training met al haar sets. Een kolom die nergens ingevuld is (kilo's bij lichaamsgewicht), staat er niet.
export async function trainingScherm({plaats,bron,vandaag}){
 const training=(await bron.trainingen()).find(r=>String(r.id)===plaats.training);
 if(!training)return {html:leeg(t('Deze training staat niet meer in je lijst.'),t('Vorige trainingen'),adresVan({deel:'kracht',toon:'trainingen'}))};
 const datum=String(training.log_date),oefeningen=trainingInhoud(training),aantal=oefeningen.reduce((som,o)=>som+o.sets.length,0);
 const volume=trainingenPerMaand([training])[0]?.trainingen[0]?.volume??0;
 return {
  titel:trainingNaam(training)||t('Training'),
  html:`<p class="prog-uitleg prog-uitleg--boven">${e(hoofdletter(dagTekst(datum,vandaag)))}${aantal?`, ${e(setsTekst(aantal))}${e(volumeTekst(volume))}`:''}</p>${oefeningen.map(oefeningHtml).join('')}${oefeningen.length?'':`<p class="prog-stil">${t('Van deze training staan er geen sets.')}</p>`}`,
 };
}
function oefeningHtml(o){
 const metKg=o.sets.some(s=>s.kg!==null&&s.kg>0),metZwaar=o.sets.some(s=>s.zwaar!==null);
 const getalOf=(waarde,decimalen=2)=>waarde===null?'':e(cijfer(waarde,decimalen));
 const bij=[o.van?t('In plaats van {oefening}',{oefening:o.van}):'',o.extra?t('Zelf toegevoegd'):''].filter(Boolean);
 const tabel=o.cardio
  ?`<table class="prog-tabel prog-tabel--sets"><tbody>${o.sets.map(s=>`<tr><th scope="row">${s.nummer}</th><td>${e(cardioTekst({duration_min:s.minuten,distance_km:s.km}))}</td>${metZwaar?`<td>${s.zwaar===null?'':e(t('Hoe zwaar: {n}',{n:cijfer(s.zwaar)}))}</td>`:''}</tr>`).join('')}</tbody></table>`
  :`<table class="prog-tabel prog-tabel--sets"><thead><tr><th scope="col">${t('Set')}</th><th scope="col">${t('Herhalingen')}</th>${metKg?`<th scope="col">${t('Kg')}</th>`:''}${metZwaar?`<th scope="col">${t('Hoe zwaar')}</th>`:''}</tr></thead><tbody>${o.sets.map(s=>`<tr><th scope="row">${s.nummer}</th><td>${getalOf(s.reps)}</td>${metKg?`<td>${getalOf(s.kg)}</td>`:''}${metZwaar?`<td>${getalOf(s.zwaar)}</td>`:''}</tr>`).join('')}</tbody></table>`;
 return `<section class="prog-vak prog-vak--oefening"><h2>${e(o.naam||t('Oefening'))}</h2>${bij.map(tekst=>`<p>${e(tekst)}</p>`).join('')}${tabel}${o.notities.map(tekst=>`<p class="prog-notitie">${e(tekst)}</p>`).join('')}</section>`;
}
