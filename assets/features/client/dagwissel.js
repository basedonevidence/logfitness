// Een telefoon laat de app gewoon openstaan, soms dagenlang. Een pagina die de dag van het openen onthoudt, stond 's ochtends
// dus nog op gisteren, en wat de klant dan logde, kwam bij gisteren terecht (27/12/2026).
//
//   volgDag(dagVanDePagina,nu=>{…})
//
// roept de functie op zodra de klant terugkomt en het een andere dag is dan de vorige keer. Wat er dan moet gebeuren, weet
// de pagina zelf: ze kan nog iets openstaan hebben dat bij gisteren hoort. Het Dagboek en Metingen hebben hun eigen versie.
import {today} from '../../services/core.js';

export function volgDag(laatst,bijNieuweDag,{dag=today,doc=document,venster=window}={}){
 const kijk=()=>{
  const nu=dag();
  if(doc.visibilityState==='hidden'||nu===laatst)return;
  laatst=nu;bijNieuweDag(nu);
 };
 doc.addEventListener('visibilitychange',kijk);
 // Terug naar een pagina die de browser in zijn geheugen hield: die laadt niet opnieuw.
 venster.addEventListener('pageshow',kijk);
}
