// Klantenpagina van het beheer (27/11/2026, vraag van Maxime): klanten aanvinken en in één keer een zaak, een eigen
// coach en extra coaches geven. De server (/api/v2/beheer) kijkt zelf na wat deze beheerder mag: een
// platformbeheerder alle zaken, een zaakbeheerder alleen zijn eigen zaak.
import {requireSession} from '../../services/index.js';
import {mountShell,escapeHtml as e,renderError,renderEmpty,toast} from '../../ui/shell.js';
import {laadOverzicht,laadKlanten,wijsKlantenToe} from '../../services/beheer.js';
import {filterKlanten,zaakVanSelectie,coachOpties,bouwToewijzing,heeftWijziging,beschrijfToewijzing} from './klanten-model.js';

const $=id=>document.getElementById(id);
const MAX_SELECTIE=200;
let beheer=null,klanten=[],gekozen=new Set(),bezig=false;
const zaakNaam=id=>beheer?.zaken.find(z=>z.id===id)?.naam||'';
const coachVan=id=>beheer?.coaches.find(c=>c.id===id);
const coachNaam=id=>{const c=coachVan(id);return c?(c.voornaam||c.email):'';};
const filter=()=>({zoek:$('klanten-zoek').value,zaakId:$('klanten-zaak').value,coach:$('klanten-coach').value});
const zichtbaar=()=>filterKlanten(klanten,filter());
const selectie=()=>klanten.filter(k=>gekozen.has(k.id));
const status=(tekst,fout=false)=>{$('toewijs-status').textContent=tekst;if(fout)$('toewijs-status').dataset.error='true';else delete $('toewijs-status').dataset.error;};

function toonLijst(){
 const lijst=zichtbaar(),platform=beheer.jij.platform;
 $('klanten-lijst').innerHTML=lijst.length?lijst.map(k=>{
  const extra=k.extraCoachIds.map(coachNaam).filter(Boolean);
  return `<label class="klant-rij" data-gekozen="${gekozen.has(k.id)}"><span class="klant-vak"><input type="checkbox" data-klant="${e(k.id)}" ${gekozen.has(k.id)?'checked':''} aria-label="${e(k.voornaam||k.email)} aanvinken"></span>`
   +`<div><p>${e(k.voornaam||k.email)}</p><small>${e(k.email)}</small></div>`
   +`<div>${platform?`<small>Zaak</small><p>${e(zaakNaam(k.zaakId)||'Onbekend')}</p>`:''}</div>`
   +`<div><small>Eigen coach</small><p>${e(coachNaam(k.coachId)||'Geen coach')}</p>${extra.length?`<small>Ook bij ${e(extra.join(', '))}</small>`:''}</div></label>`;
 }).join(''):renderEmpty('Geen klanten gevonden.','Pas het filter aan.');
 $('klanten-lijst').setAttribute('aria-busy','false');
 toonTelling();
}
function toonTelling(){
 const lijst=zichtbaar(),n=gekozen.size;
 $('klanten-telling').textContent=`${lijst.length} ${lijst.length===1?'klant':'klanten'}${n?` · ${n} aangevinkt`:''}`;
 $('klanten-toewijzen').disabled=!n||bezig;
 $('klanten-alles').checked=lijst.length>0&&lijst.every(k=>gekozen.has(k.id));
 $('klanten-alles').disabled=!lijst.length;
}
function vulFilters(){
 const zaak=$('klanten-zaak').value,coach=$('klanten-coach').value;
 $('klanten-zaak').innerHTML='<option value="">Alle zaken</option>'+beheer.zaken.map(z=>`<option value="${e(z.id)}">${e(z.naam)}</option>`).join('');
 $('klanten-zaak').value=beheer.zaken.some(z=>z.id===zaak)?zaak:'';
 $('klanten-zaak-label').hidden=!beheer.jij.platform||beheer.zaken.length<2;
 const coaches=beheer.coaches.filter(c=>c.role==='coach'&&(!$('klanten-zaak').value||c.zaakId===$('klanten-zaak').value));
 $('klanten-coach').innerHTML='<option value="">Alle coaches</option><option value="geen">Zonder eigen coach</option>'+coaches.map(c=>`<option value="${e(c.id)}">${e(c.voornaam||c.email)}</option>`).join('');
 $('klanten-coach').value=coach==='geen'||coaches.some(c=>c.id===coach)?coach:'';
}
async function laad(){
 [beheer,{klanten}]=await Promise.all([laadOverzicht(),laadKlanten()]);
 gekozen=new Set([...gekozen].filter(id=>klanten.some(k=>k.id===id)));
 vulFilters();toonLijst();
}

// Het venster. De keuzes voor coaches hangen af van de doelzaak: de gekozen zaak, anders de zaak van de selectie.
function doelzaak(){return $('toewijs-zaak').value||zaakVanSelectie(selectie());}
function keuze(){
 const extra={};for(const veld of $('toewijs-extra-lijst').querySelectorAll('select'))extra[veld.dataset.coach]=veld.value;
 return bouwToewijzing(selectie(),{zaak:$('toewijs-zaak').value,hoofdcoach:$('toewijs-hoofdcoach').value,extra});
}
function toonCoachkeuzes(){
 const sel=selectie(),opties=coachOpties(beheer.coaches,doelzaak()),vorige=$('toewijs-hoofdcoach').value;
 const verhuist=Boolean($('toewijs-zaak').value)&&sel.some(k=>k.zaakId!==$('toewijs-zaak').value);
 // Verhuist een klant naar een andere zaak, dan blijft zijn vorige coach niet: je kiest een coach of uitdrukkelijk geen.
 $('toewijs-hoofdcoach').innerHTML=(verhuist?'':'<option value="laten">Laten zoals het is</option>')+'<option value="geen">Geen eigen coach</option>'+opties.map(c=>`<option value="${e(c.id)}">${e(c.voornaam||c.email)}</option>`).join('');
 $('toewijs-hoofdcoach').value=[...$('toewijs-hoofdcoach').options].some(o=>o.value===vorige)?vorige:(verhuist?'geen':'laten');
 const enige=sel.length===1?sel[0]:null;
 $('toewijs-extra').hidden=!opties.length;
 $('toewijs-extra-lijst').innerHTML=opties.map(c=>{
  const allen=sel.every(k=>k.extraCoachIds.includes(c.id)),sommigen=sel.some(k=>k.extraCoachIds.includes(c.id));
  const nu=allen?'Is nu extra coach':sommigen?'Bij een deel van de selectie':enige&&enige.coachId===c.id?'Is de eigen coach':'';
  return `<label class="toewijs-extra-rij"><span>${e(c.voornaam||c.email)}${nu?`<small class="coach-help"> · ${e(nu)}</small>`:''}</span><select data-coach="${e(c.id)}" aria-label="${e(c.voornaam||c.email)} als extra coach"><option value="laten">Laten zoals het is</option><option value="erbij">Erbij als extra coach</option><option value="eraf">Niet meer als extra coach</option></select></label>`;
 }).join('');
 $('toewijs-hulp').textContent=doelzaak()?'':'Je selectie bevat klanten van meerdere zaken. Kies een zaak, of vink klanten van één zaak aan om coaches te kiezen.';
 toonBeschrijving();
}
function toonBeschrijving(){
 const verzoek=keuze();
 $('toewijs-beschrijving').textContent=heeftWijziging(verzoek)?beschrijfToewijzing(selectie(),verzoek,{zaakNaam,coachNaam}):'';
 $('toewijs-bewaar').disabled=bezig||!heeftWijziging(verzoek);
}
function openVenster(){
 const sel=selectie();if(!sel.length)return;
 if(sel.length>MAX_SELECTIE){toast(`Wijs hoogstens ${MAX_SELECTIE} klanten tegelijk toe.`,{error:true});return;}
 $('toewijs-wie').textContent=sel.length===1?`${sel[0].voornaam||sel[0].email} · ${sel[0].email}`:`${sel.length} klanten aangevinkt`;
 $('toewijs-zaak').innerHTML='<option value="">Laten zoals het is</option>'+beheer.zaken.map(z=>`<option value="${e(z.id)}">${e(z.naam)}</option>`).join('');
 $('toewijs-zaak').value='';
 $('toewijs-zaak-label').hidden=!beheer.jij.platform||beheer.zaken.length<2;
 $('toewijs-hoofdcoach').innerHTML='';status('');
 toonCoachkeuzes();
 $('toewijs-venster').showModal();
}

$('klanten-filter').addEventListener('submit',event=>event.preventDefault());
$('klanten-zoek').addEventListener('input',toonLijst);
$('klanten-zaak').addEventListener('change',()=>{vulFilters();toonLijst();});
$('klanten-coach').addEventListener('change',toonLijst);
$('klanten-lijst').addEventListener('change',event=>{
 const vak=event.target.closest('[data-klant]');if(!vak)return;
 if(vak.checked)gekozen.add(vak.dataset.klant);else gekozen.delete(vak.dataset.klant);
 vak.closest('.klant-rij').dataset.gekozen=String(vak.checked);toonTelling();
});
$('klanten-alles').addEventListener('change',()=>{
 for(const k of zichtbaar()){if($('klanten-alles').checked)gekozen.add(k.id);else gekozen.delete(k.id);}
 toonLijst();
});
$('klanten-toewijzen').addEventListener('click',openVenster);
$('toewijs-zaak').addEventListener('change',toonCoachkeuzes);
$('toewijs-hoofdcoach').addEventListener('change',toonBeschrijving);
$('toewijs-extra-lijst').addEventListener('change',toonBeschrijving);
$('toewijs-annuleer').addEventListener('click',()=>{if(!bezig)$('toewijs-venster').close();});
$('toewijs-venster').addEventListener('cancel',event=>{if(bezig)event.preventDefault();});
$('toewijs-form').addEventListener('submit',async event=>{
 event.preventDefault();if(bezig)return;
 const verzoek=keuze();if(!heeftWijziging(verzoek))return;
 bezig=true;$('toewijs-bewaar').disabled=true;status('Toewijzing bewaren…');
 try{
  const uit=await wijsKlantenToe(verzoek);
  $('toewijs-venster').close();gekozen=new Set();
  toast(`${uit.gewijzigd} ${uit.gewijzigd===1?'klant':'klanten'} toegewezen.`);
  bezig=false;await laad();
 }catch(error){status(error.message,true);}
 finally{bezig=false;toonTelling();if($('toewijs-venster').open)toonBeschrijving();}
});

await mountShell({role:'coach',omgeving:'beheer',active:'klanten'});
try{
 const sessie=await requireSession({coach:true});
 if(sessie){
  try{await laad();$('klanten-toegang').textContent='';$('klanten-werkblad').hidden=false;}
  catch(error){
   if(error.status===403&&error.code==='FORBIDDEN')$('klanten-toegang').innerHTML=renderError('Alleen een beheerder kan klanten toewijzen.');
   else throw error;
  }
 }
}catch(error){$('klanten-toegang').innerHTML=renderError(error.message);}
