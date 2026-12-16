// Animatie bij een oefening: een eigen figuur van MDK dat de beweging voordoet, uit data/exercise-anim/<art>.json
// (gemaakt door scripts/maak-oefenanimaties.mjs). Eigen werk van MDK: er hoort geen bronvermelding bij.
//
// Het bestand bevat de beelden van de begin- naar de eindhouding. De app zet ze onder elkaar als een filmstrook en
// laat de stijl ze heen en terug afspelen (stappen, geen overvloeien), met een korte rust op elk uiteinde. Bij
// minder beweging blijft het eerste beeld staan. Is er geen animatie, dan toont toonAnimatie de lijntekening.
import {toonTekening} from './oefenbeeld.js';

const geladen=new Map();
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Alleen padopdrachten en getallen: de tekst gaat rechtstreeks in een d-attribuut.
const PAD=/^M[\d\s.\-MlcqazZ]+$/;
export const MAX_BEELDEN=24;
// Hoe lang één beeld blijft staan, en hoeveel keer het eerste en het laatste beeld er staan (de rust).
export const BEELD_MS=110;
export const RUST=2;

export const animatieUrl=slug=>`/data/exercise-anim/${slug}.json`;

export function geldigeAnimatie(a){
 return Boolean(a)&&Array.isArray(a.vb)&&a.vb.length===3&&a.vb.every(v=>Number.isFinite(v)&&v>=0&&v<=512)&&a.vb[2]>0
  &&Array.isArray(a.f)&&a.f.length>=2&&a.f.length<=MAX_BEELDEN&&a.f.every(d=>typeof d==='string'&&d.length<200000&&PAD.test(d));
}

// Eén keer ophalen per animatie; een mislukte poging wordt niet onthouden, zodat een volgende keer opnieuw probeert.
export function laadAnimatie(slug,fetchImpl=(...args)=>fetch(...args)){
 if(!SLUG.test(String(slug||'')))return Promise.resolve(null);
 if(!geladen.has(slug)){
  geladen.set(slug,(async()=>{
   try{const antwoord=await fetchImpl(animatieUrl(slug));if(!antwoord.ok)return null;const a=await antwoord.json();return geldigeAnimatie(a)?a:null;}
   catch{return null;}
  })().then(a=>{if(!a)geladen.delete(slug);return a;}));
 }
 return geladen.get(slug);
}

// De volgorde van de vakjes in de filmstrook: het eerste en het laatste beeld staan er RUST keer.
export function vakjes(aantal,rust=RUST){
 const uit=[];for(let k=0;k<aantal;k++){const keer=k===0||k===aantal-1?rust:1;for(let r=0;r<keer;r++)uit.push(k);}
 return uit;
}

// De filmstrook: elk beeld één keer als pad, de rust als verwijzing naar hetzelfde pad.
let teller=0;
export function animatieSvg(a){
 const [x,y,zijde]=a.vb,id=`oa${++teller}`,volgorde=vakjes(a.f.length),n=volgorde.length;
 const gezet=new Set();
 const vakken=volgorde.map((k,plaats)=>{
  // Het pad staat op de plaats van zijn eerste vakje; een herhaling schuift het van daar verder.
  if(gezet.has(k))return `<use href="#${id}-${k}" transform="translate(0 ${(plaats-volgorde.indexOf(k))*zijde})"/>`;
  gezet.add(k);
  return `<path id="${id}-${k}" fill-rule="evenodd" transform="translate(0 ${plaats*zijde})" d="${a.f[k]}"/>`;
 }).join('');
 return `<span class="oefenanim" aria-hidden="true"><svg class="oefenanim-film" viewBox="${x} ${y} ${zijde} ${zijde*n}" focusable="false" style="--eind:${(-100*(n-1)/n).toFixed(4)}%;--vakjes:${n};animation-duration:${n*BEELD_MS}ms;animation-timing-function:steps(${n},jump-none)">${vakken}</svg></span>`;
}

// Zet de animatie in het element; lukt dat niet, de lijntekening. Geeft 'animatie', 'tekening' of false terug.
export async function toonAnimatie(element,slug,{fetchImpl}={}){
 const a=await laadAnimatie(slug,fetchImpl);
 if(!element?.isConnected)return false;
 if(a){element.innerHTML=animatieSvg(a);return 'animatie';}
 return await toonTekening(element,slug,{fetchImpl})?'tekening':false;
}
