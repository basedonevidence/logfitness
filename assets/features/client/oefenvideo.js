// Video en uitleg achter de knop "Uitvoering" (wens Maxime, 14/12/2026). Voor de oefeningen in
// data/exercise-video/index.json (gemaakt door scripts/maak-oefenvideos.mjs): de gemonteerde uitlegvideo als die er
// is, anders de korte video van de beweging in een lus, met daaronder de tekst. Eigen werk van MDK (met Grok gemaakt
// en nagekeken): er hoort geen bronvermelding bij.
//
// De index wordt pas opgehaald als de klant "Uitvoering" opent, en één keer per pagina. Staat de oefening er niet in,
// of laadt de index niet, dan geeft toonOefenvideo false terug en blijft alles zoals het was (animatie of tekening).
import {t} from '../../ui/taal.js';

const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const INDEX_URL='/data/exercise-video/index.json';
export const korteVideoUrl=video=>`/data/exercise-video/${video}.mp4`;
export const uitlegVideoUrl=video=>`/data/exercise-video/uitleg/${video}.mp4`;

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function geldigeIndex(d){
 return Boolean(d)&&typeof d.oefeningen==='object'&&d.oefeningen!==null&&typeof d.videos==='object'&&d.videos!==null;
}

let index=null;
// Eén keer ophalen; een mislukte poging wordt niet onthouden, zodat een volgende keer opnieuw probeert.
export function laadIndex(fetchImpl=(...args)=>fetch(...args)){
 index??=(async()=>{
  try{const antwoord=await fetchImpl(INDEX_URL);if(!antwoord.ok)return null;const d=await antwoord.json();return geldigeIndex(d)?d:null;}
  catch{return null;}
 })().then(d=>{if(!d)index=null;return d;});
 return index;
}
export const vergeetIndex=()=>{index=null;};

// Welke video bij deze oefening hoort, of null.
export function videoVoor(d,oefeningId){
 if(!geldigeIndex(d)||typeof oefeningId!=='string'||!Object.hasOwn(d.oefeningen,oefeningId))return null;
 const video=d.oefeningen[oefeningId];
 if(typeof video!=='string'||!SLUG.test(video)||!Object.hasOwn(d.videos,video))return null;
 const v=d.videos[video]||{};
 return {video,uitleg:v.uitleg===true,tekst:v.tekst&&typeof v.tekst==='object'?v.tekst:null};
}

const tekstLijst=v=>(Array.isArray(v)?v:[]).filter(x=>typeof x==='string'&&x.trim());

const minderBeweging=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;

// De video: de uitlegvideo met bediening (niet in een lus), of de korte video in een lus, zonder geluid. Vraagt
// het toestel om minder beweging, dan start de korte video niet vanzelf maar met de bediening.
export function videoHtml({video,uitleg},{rustig=minderBeweging()}={}){
 return uitleg
  ?`<video class="oefenvideo oefenvideo--uitleg" src="${uitlegVideoUrl(video)}" controls playsinline preload="metadata"></video>`
  :`<span class="oefenbeeld-groot oefenvideo-kader"><video class="oefenvideo" src="${korteVideoUrl(video)}" muted loop playsinline ${rustig?'controls preload="metadata"':'autoplay preload="auto" aria-hidden="true"'}></video></span>`;
}

// De tekst onder de video: intro, spieren, helpen mee, materiaal, de uitvoering in stappen en waar je op let.
// De naam alleen als die anders is dan de titel die er al boven staat.
export function uitlegHtml(tekst,titel=''){
 if(!tekst)return '';
 const naam=typeof tekst.naam==='string'&&tekst.naam.trim()&&tekst.naam.trim().toLowerCase()!==String(titel).trim().toLowerCase()?tekst.naam.trim():'';
 const spieren=tekstLijst(tekst.spieren),hulp=tekstLijst(tekst.hulpspieren),cues=tekstLijst(tekst.cues),fouten=tekstLijst(tekst.fouten);
 const feiten=[[t('Spieren'),spieren.join(', ')],[t('Helpen mee'),hulp.join(', ')],[t('Materiaal'),typeof tekst.materiaal==='string'?tekst.materiaal:'']]
  .filter(([,waarde])=>waarde);
 return `<div class="oefenuitleg">
  ${naam?`<h3 class="oefenuitleg-naam">${esc(naam)}</h3>`:''}
  ${typeof tekst.intro==='string'&&tekst.intro?`<p class="oefenuitleg-intro">${esc(tekst.intro)}</p>`:''}
  ${feiten.length?`<dl class="oefenuitleg-feiten">${feiten.map(([lbl,waarde])=>`<div><dt class="lbl">${esc(lbl)}</dt><dd>${esc(waarde)}</dd></div>`).join('')}</dl>`:''}
  ${cues.length?`<p class="lbl">${esc(t('Uitvoering'))}</p><ol class="oefenuitleg-stappen">${cues.map(c=>`<li>${esc(c)}</li>`).join('')}</ol>`:''}
  ${fouten.length?`<p class="lbl">${esc(t('Let op'))}</p><ul class="oefenuitleg-fouten">${fouten.map(f=>`<li>${esc(f)}</li>`).join('')}</ul>`:''}
 </div>`;
}

// Zet video en tekst in het element. Geeft 'uitlegvideo', 'video' of false (geen video voor deze oefening) terug.
export async function toonOefenvideo(element,oefeningId,{titel='',fetchImpl}={}){
 if(typeof oefeningId!=='string'||!oefeningId)return false;
 const gevonden=videoVoor(await laadIndex(fetchImpl),oefeningId);
 if(!gevonden||!element?.isConnected)return false;
 element.innerHTML=videoHtml(gevonden)+uitlegHtml(gevonden.tekst,titel);
 return gevonden.uitleg?'uitlegvideo':'video';
}

// Het kleine beeld op het oefenblad (wens Maxime 16/12/2026): heeft de oefening een eigen video, dan de korte video
// in een lus, zonder geluid, in plaats van de oude animatie. Bij minder beweging blijft het eerste beeld staan.
// Geeft true terug als de video er staat, anders false (dan toont de pagina de animatie zoals vroeger).
export async function toonKleineVideo(element,oefeningId,{fetchImpl,rustig=minderBeweging()}={}){
 if(typeof oefeningId!=='string'||!oefeningId)return false;
 const gevonden=videoVoor(await laadIndex(fetchImpl),oefeningId);
 if(!gevonden||!element?.isConnected)return false;
 element.innerHTML=`<video class="oefenvideo oefenvideo--klein" src="${korteVideoUrl(gevonden.video)}#t=0.1" muted loop playsinline ${rustig?'preload="metadata"':'autoplay preload="auto"'} aria-hidden="true" tabindex="-1"></video>`;
 element.classList.add('oefenbeeld--video');
 return true;
}
