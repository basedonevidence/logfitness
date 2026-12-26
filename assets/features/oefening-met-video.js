// Welke oefeningen je kan kiezen (keuze van Maxime, 16/12/2026): die met een eigen video van MDK, dat is de lijst die
// MDK publiek deelt (data-open/), en voorlopig ook de 91 van Workout Guide zonder video, tot die er zijn. Geldt overal waar iemand een oefening uitkiest: wisselen en toevoegen in
// een workout, de bibliotheek van Kompas, de schemabouwer en het logpaneel van de coach, het voorstel van het MDK'tje.
// Wat al in een schema of een logboek staat, blijft gewoon staan en houdt zijn naam, ook zonder video.
// Zonder DOM en zonder taal: de server gebruikt dit ook.
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const INDEX_URL='/data/exercise-video/index.json';

export function geldigeIndex(d){
 return Boolean(d)&&typeof d.oefeningen==='object'&&d.oefeningen!==null&&typeof d.videos==='object'&&d.videos!==null;
}
// De naam van de video van een oefening, of null.
export function videoNaam(d,oefeningId){
 if(!geldigeIndex(d)||typeof oefeningId!=='string'||!Object.hasOwn(d.oefeningen,oefeningId))return null;
 const video=d.oefeningen[oefeningId];
 return typeof video==='string'&&SLUG.test(video)&&Object.hasOwn(d.videos,video)?video:null;
}
// Hier staan gewone oefeningen in (Burpee, Split Squat, Decline Bench Press) die nog geen video hebben.
const OOK_ZONDER_VIDEO='workout-guide';
// Zonder index weten we niet wat er te kiezen is: dan een lege lijst, en het scherm zegt dat laden niet lukte.
export const teKiezen=(lijst,index)=>geldigeIndex(index)&&Array.isArray(lijst)?lijst.filter(o=>o&&(videoNaam(index,o.id)!==null||o.source===OOK_ZONDER_VIDEO)):[];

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
