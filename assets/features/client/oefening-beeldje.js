// Een klein beeld naast elke oefening (22/12/2026, nr. 35 van de werklijst): een beeld uit de eigen oefenvideo in plaats
// van een emoji per spiergroep. Heeft de oefening geen video of laadt het beeld niet, dan staat er een halter in lijnen.
// De beelden worden gemaakt door scripts/maak-oefening-beeld.mjs; de stijl staat in training.css.
import {videoNaam} from '../oefening-met-video.js';

const HALTER='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="M7.5 12h9M3 10v4M21 10v4"/><rect x="4.6" y="7" width="3" height="10" rx="1.2"/><rect x="16.4" y="7" width="3" height="10" rx="1.2"/></svg>';
// Het adres van het beeld, of null zonder video. `index` is de inhoud van data/exercise-video/index.json.
export function beeldAdres(index,oefeningId){const naam=videoNaam(index,oefeningId);return naam?`/data/oefening-beeld/${naam}.jpg`:null;}
// Versiering: de naam van de oefening staat er altijd naast, dus een schermlezer slaat het beeld over.
export function beeldjeHtml(index,oefeningId){
 const adres=beeldAdres(index,oefeningId);
 return `<span class="oefening-beeldje" aria-hidden="true">${HALTER}${adres?`<img src="${adres}" alt="" width="160" height="160" loading="lazy" decoding="async">`:''}</span>`;
}
// Een beeld dat niet laadt, gaat weg; de halter eronder blijft over. 'error' borrelt niet, dus luisteren in de vangfase
// (een handler in de opmaak zelf mag niet van de beveiligingskop).
export function volgBeeldjes(doc=document){
 doc.addEventListener('error',event=>{const beeld=event.target;if(beeld?.tagName==='IMG'&&beeld.closest('.oefening-beeldje'))beeld.remove();},true);
}
