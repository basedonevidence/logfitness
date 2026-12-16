// Lijntekening bij een oefening: de begin- en eindpose uit data/exercise-art/<art>.json, die elkaar afwisselen.
// De tekeningen komen uit Workout Guide (Bryl Lim, naar Everkinetic) onder CC BY-SA 4.0. Die licentie vraagt een
// zichtbare vermelding van maker, bron en licentie: bronvermeldingHtml() hoort te staan waar een tekening groot
// getoond wordt. Zie data/exercise-art/ATTRIBUTION.md.
// Een tekening met een naam die met mdk- begint, is een eigen figuur van MDK (scripts/maak-oefenfiguren.mjs): geen
// werk van Workout Guide, en dus zonder die vermelding.
import {t,taal} from '../../ui/taal.js';
const geladen=new Map();
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Alleen padopdrachten en getallen: de tekst gaat rechtstreeks in een d-attribuut.
const PAD=/^M[\d\s.\-MlcqazZ]+$/;

export const tekeningUrl=slug=>`/data/exercise-art/${slug}.json`;

export function geldigeTekening(t){
 return Boolean(t)&&Array.isArray(t.vb)&&t.vb.length===3&&t.vb.every(v=>Number.isFinite(v)&&v>=0&&v<=512)&&t.vb[2]>0
  &&Array.isArray(t.f)&&t.f.length>=1&&t.f.length<=3&&t.f.every(d=>typeof d==='string'&&d.length<400000&&PAD.test(d));
}

// Eén keer ophalen per tekening; een mislukte poging wordt niet onthouden, zodat een volgende keer opnieuw probeert.
export function laadTekening(slug,fetchImpl=(...args)=>fetch(...args)){
 if(!SLUG.test(String(slug||'')))return Promise.resolve(null);
 if(!geladen.has(slug)){
  geladen.set(slug,(async()=>{
   try{const antwoord=await fetchImpl(tekeningUrl(slug));if(!antwoord.ok)return null;const t=await antwoord.json();return geldigeTekening(t)?t:null;}
   catch{return null;}
  })().then(t=>{if(!t)geladen.delete(slug);return t;}));
 }
 return geladen.get(slug);
}

// Twee poses over elkaar; de stijl van de pagina laat ze afwisselen (en toont alleen de eerste bij minder beweging).
export function tekeningSvg(t){
 const [x,y,zijde]=t.vb;
 return `<svg class="oefenbeeld-svg" viewBox="${x} ${y} ${zijde} ${zijde}" aria-hidden="true" focusable="false">${t.f.slice(0,2).map((d,i)=>`<path class="oefenbeeld-pose oefenbeeld-pose--${i+1}" fill-rule="evenodd" d="${d}"/>`).join('')}</svg>`;
}

// Zet de tekening in het element. Geeft false terug als er geen geldige tekening is of het element intussen weg is.
export async function toonTekening(element,slug,{fetchImpl}={}){
 const t=await laadTekening(slug,fetchImpl);
 if(!t||!element?.isConnected)return false;
 element.innerHTML=tekeningSvg(t);
 return true;
}

export const TEKENING_BRON=Object.freeze({maker:'Bryl Lim',werk:'Workout Guide',werkUrl:'https://github.com/bryllim/workout-guide',naar:'Everkinetic',naarUrl:'https://github.com/everkinetic/data',licentie:'CC BY-SA 4.0',licentieUrl:'https://creativecommons.org/licenses/by-sa/4.0/deed.nl'});
export const isEigenFiguur=slug=>/^mdk-/.test(String(slug||''));
// De vermelding bij een tekening; leeg bij een eigen figuur. De zin gaat door t() (taalkeuze, fase 2): in het
// Nederlands blijft ze letter voor letter wat ze was. Wie Engels koos, krijgt ook de Engelse pagina van de licentie.
const koppeling=(adres,tekst)=>`<a href="${adres}" target="_blank" rel="noopener">${tekst}</a>`;
export const bronvermeldingHtml=slug=>isEigenFiguur(slug)?'':t('Illustratie: {maker} ({werk}), naar {naar}. Aangepast voor deze app. {licentie}',{maker:TEKENING_BRON.maker,werk:koppeling(TEKENING_BRON.werkUrl,TEKENING_BRON.werk),naar:koppeling(TEKENING_BRON.naarUrl,TEKENING_BRON.naar),licentie:koppeling(taal()==='nl'?TEKENING_BRON.licentieUrl:TEKENING_BRON.licentieUrl.replace(/\.nl$/,'.en'),TEKENING_BRON.licentie)});
