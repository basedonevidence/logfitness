// Video en uitleg achter de knop "Uitleg" (wens Maxime, 14/12/2026). Voor de oefeningen in
// data/exercise-video/index.json (gemaakt door scripts/maak-oefenvideos.mjs): de gemonteerde uitlegvideo als die er
// is, anders de korte video van de beweging in een lus, met daaronder de tekst. Eigen werk van MDK (met Grok gemaakt
// en nagekeken): er hoort geen bronvermelding bij.
//
// De index wordt één keer per pagina opgehaald (oefening-met-video.js). Staat de oefening er niet in,
// of laadt de index niet, dan geeft toonOefenvideo false terug en blijft alles zoals het was (animatie of tekening).
import {t,taal} from '../../ui/taal.js';
import {INDEX_URL,geldigeIndex,laadIndex,vergeetIndex,videoNaam} from '../oefening-met-video.js';
export {INDEX_URL,geldigeIndex,laadIndex,vergeetIndex};

export const korteVideoUrl=video=>`/data/exercise-video/${video}.mp4`;
export const uitlegVideoUrl=video=>`/data/exercise-video/uitleg/${video}.mp4`;

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Welke video bij deze oefening hoort, of null.
export function videoVoor(d,oefeningId){
 const video=videoNaam(d,oefeningId);if(video===null)return null;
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

// De korte video in het vakje van het oefenblad (23/12/2026): ze speelt vanzelf, in een lus en zonder geluid. Tot ze
// geladen is, en zonder verbinding, staat het eerste beeld (`poster`) er stil. Vraagt het toestel om minder beweging, dan
// blijft dat beeld staan en wordt de video niet opgehaald.
export function kleineVideoHtml(video,{poster='',rustig=minderBeweging()}={}){
 const beeld=poster?` poster="${esc(poster)}"`:'';
 return `<video class="oefenvideo oefenvideo--klein" src="${korteVideoUrl(video)}"${beeld} muted loop playsinline disablepictureinpicture ${rustig?'preload="none"':'autoplay preload="auto"'} aria-hidden="true" tabindex="-1"></video>`;
}
// Zet die video in het element; geeft false als de oefening er geen heeft (dan volgt de tekening, oefenanimatie.js).
export async function toonKleineVideo(element,oefeningId,{poster='',fetchImpl,rustig}={}){
 if(typeof oefeningId!=='string'||!oefeningId)return false;
 const gevonden=videoVoor(await laadIndex(fetchImpl),oefeningId);
 if(!gevonden||!element?.isConnected)return false;
 element.innerHTML=kleineVideoHtml(gevonden.video,{poster,rustig});
 return true;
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
  ${cues.length?`<p class="lbl">${esc(t('Zo doe je het'))}</p><ol class="oefenuitleg-stappen">${cues.map(c=>`<li>${esc(c)}</li>`).join('')}</ol>`:''}
  ${fouten.length?`<p class="lbl">${esc(t('Let op'))}</p><ul class="oefenuitleg-fouten">${fouten.map(f=>`<li>${esc(f)}</li>`).join('')}</ul>`:''}
 </div>`;
}

// De Engelse tekst bij een video (22/12/2026, nr. 24 van de werklijst), in dezelfde vorm als de Nederlandse. Enkel wie
// Engels koos, haalt dat bestand op. Is het er niet of staat de video er niet in, dan blijft de Nederlandse tekst staan.
export const TEKST_EN_URL='/data/exercise-video/tekst-en.json';
let engels=null;
export const vergeetEngels=()=>{engels=null;};
async function engelseTekst(video,fetchImpl=(...args)=>fetch(...args)){
 engels??=(async()=>{try{const antwoord=await fetchImpl(TEKST_EN_URL);return antwoord.ok?(await antwoord.json())?.videos??null:null;}catch{return null;}})();
 const videos=await engels;
 if(!videos){engels=null;return null;}
 const tekst=Object.hasOwn(videos,video)?videos[video]:null;
 return tekst&&typeof tekst==='object'?tekst:null;
}

// Zet video en tekst in het element. Geeft 'uitlegvideo', 'video' of false (geen video voor deze oefening) terug.
export async function toonOefenvideo(element,oefeningId,{titel='',fetchImpl}={}){
 if(typeof oefeningId!=='string'||!oefeningId)return false;
 const gevonden=videoVoor(await laadIndex(fetchImpl),oefeningId);
 const tekst=gevonden?.tekst&&taal()==='en'?await engelseTekst(gevonden.video,fetchImpl)||gevonden.tekst:gevonden?.tekst;
 if(!gevonden||!element?.isConnected)return false;
 element.innerHTML=videoHtml(gevonden)+uitlegHtml(tekst,titel);
 return gevonden.uitleg?'uitlegvideo':'video';
}
