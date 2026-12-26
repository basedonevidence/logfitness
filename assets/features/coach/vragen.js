// Het scherm "Vragen voor Sam" (22/12/2026, nr. 24, schets kolom 3): schakelaars, geen bewaarknop. Een tik geldt meteen
// en wordt een nieuwe doelenversie. Tikken die tijdens het bewaren komen, gaan samen in de volgende. De namen staan in
// vragen-model.js, de regels van de doelenrij in assets/services/dagboek-vragen.js.
import {saveRecord,today} from '../../services/index.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {coachVragenVan,metCoachVragen} from '../../services/dagboek-vragen.js';
import {VAST,VRAGEN,isAan,zetVraag,zelfdeVragen} from './vragen-model.js';

// `nieuwste`: haalt vlak voor het bewaren de laatste doelenversie op, zodat niets wat intussen elders bewaard is wegvalt.
export function createVragen({userId,nieuwste,onSaved,onDirty}){
 let keuze=null,basis=[],bezig=false,fout='',klaar=false; // keuze: gekozen en nog niet bewaard
 function stand(){
  const el=document.getElementById('vragen-status');if(!el)return;
  el.textContent=fout||(keuze?'Bewaren…':klaar?'Bewaard.':'');el.dataset.error=String(Boolean(fout));
  document.getElementById('vragen-opnieuw').hidden=!fout;
 }
 async function bewaar(){
  if(!keuze||bezig)return;
  bezig=true;fout='';const nu=keuze;stand();
  try{
   const vorige=await nieuwste();
   const rij=zelfdeVragen(nu,coachVragenVan(vorige?.data))?vorige:await saveRecord('targets',{user_id:userId,valid_from:today(),data:metCoachVragen(vorige?.data,nu)});
   basis=nu;klaar=true;if(keuze===nu)keuze=null;
   onSaved(rij);
  }catch(error){fout=`Niet bewaard. ${error.message}`;}
  bezig=false;onDirty(keuze!==null);stand();
  if(keuze&&!fout)bewaar();
 }
 return {
  isDirty:()=>keuze!==null,
  render(row,error){
   if(error)return `<p class="coach-load-error" role="alert">${e(error)}</p>`;
   if(!keuze)basis=coachVragenVan(row?.data);
   const nu=keuze||basis;
   return `<div class="cg-kaart cg-vast"><p class="cg-dim">Staat er altijd</p><p>${e(VAST)}</p></div>`
    +`<fieldset class="cg-kaart cg-schakels" id="vragen-lijst"><legend>Extra vragen in het dagboek</legend>${VRAGEN.map(vraag=>`<label class="cg-schakelrij"><span>${e(vraag.naam)}${vraag.onder?` <small>${e(vraag.onder)}</small>`:''}</span><input type="checkbox" role="switch" class="cg-schak" value="${vraag.sleutel}"${isAan(nu,vraag)?' checked':''}></label>`).join('')}</fieldset>`
    +'<p class="cg-status" id="vragen-status" role="status"></p><button type="button" class="cg-toon" id="vragen-opnieuw" hidden>Opnieuw proberen</button>';
  },
  wire(){
   const lijst=document.getElementById('vragen-lijst');if(!lijst)return;
   stand();
   lijst.onchange=event=>{
    const vak=event.target.closest('.cg-schak');if(!vak)return;
    keuze=zetVraag(keuze||basis,vak.value,vak.checked);klaar=false;onDirty(true);
    // Mislukte een vorige keer, dan probeert een nieuwe tik het opnieuw, met alles wat nog openstaat.
    if(bezig)stand();else bewaar();
   };
   document.getElementById('vragen-opnieuw').onclick=bewaar;
  },
 };
}
