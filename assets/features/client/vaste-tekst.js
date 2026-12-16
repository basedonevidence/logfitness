// Vaste tekst van een pagina vertalen zonder dat de HTML er een merkteken voor draagt (taalkeuze fase 2, 18/11/2026).
//
// De gewone weg is data-t in de HTML en vertaalPagina() uit taal.js. app/voeding.html kan dat niet: de test van
// fase 1 eist dat ze geen data-t draagt, en andere tests lezen stukken van haar HTML letterlijk. Daarom loopt deze
// hulp bij Engels één keer door de vaste HTML, vóór de pagina er zelf iets in tekent. Elke tekst en elk
// aria-label, placeholder, title of alt dat letterlijk in het woordenboek staat, krijgt zijn vertaling; de rest
// blijft staan. In het Nederlands gebeurt er niets.
//
// Wat de pagina daarna tekent (namen van voedingsmiddelen, wat de klant typte) komt hier nooit langs: dat gaat in
// het script zelf door t(), of blijft wat het is. De balk en het menu vertaalt de schil zelf; geef dus alleen de
// delen van de pagina mee (main en de vensters).
import {taal,heeftVertaling,t} from '../../ui/taal.js';

export const VASTE_ATTRIBUTEN=Object.freeze(['aria-label','placeholder','title','alt']);
const OVERSLAAN=new Set(['SCRIPT','STYLE','TEMPLATE','TEXTAREA']);

function vertaalKnoop(knoop){
 for(const kind of knoop.childNodes||[]){
  if(kind.nodeType===3){
   // De witruimte rond de tekst blijft staan (een knop met een pictogram ervoor houdt zijn spatie).
   const nl=String(kind.nodeValue||'').trim();
   if(nl&&heeftVertaling(nl))kind.nodeValue=kind.nodeValue.replace(nl,()=>t(nl));
  }else if(kind.nodeType===1&&!OVERSLAAN.has(String(kind.nodeName).toUpperCase())){
   for(const naam of VASTE_ATTRIBUTEN){const nl=kind.getAttribute(naam);if(nl&&heeftVertaling(nl))kind.setAttribute(naam,t(nl));}
   vertaalKnoop(kind);
  }
 }
}

// doc: het document (voor de titel van het tabblad). delen: de elementen waarvan de vaste tekst vertaald wordt.
export function vertaalVasteTekst(doc,delen=[]){
 if(taal()==='nl')return false;
 if(doc&&typeof doc.title==='string'&&heeftVertaling(doc.title))doc.title=t(doc.title);
 for(const deel of delen)if(deel)vertaalKnoop(deel);
 // De pagina zegt zelf dat ze Engels is (voor een schermlezer), zoals vertaalPagina() dat doet.
 if(doc?.documentElement)doc.documentElement.lang=taal();
 return true;
}
