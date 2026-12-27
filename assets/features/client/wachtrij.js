// Registraties die nog niet bij de server zijn aangekomen (de verbinding viel weg tijdens het bewaren) opnieuw
// versturen. Elke registratie draagt haar eigen aanvraagnummer, dus twee keer versturen geeft geen dubbele rij.
// Analyse van 13/11, K1: vroeger bleef zo'n registratie liggen tot de klant ze op de pagina Meer herstelde, en
// hield ze intussen alles van die dag tegen. `queue` is de wachtrij uit assets/services (outbox).
import {t,meervoud} from '../../ui/taal.js';

// Wat er nog wacht: geen onleesbare concepten en geen registraties die al bevestigd zijn.
// tabel: alleen die soort. zonder: sleutels die niet meetellen (de training waar de klant nog aan werkt).
export function wachtenden(queue,userId,{tabel=null,zonder=[]}={}){
 if(!queue||!userId)return [];
 let lijst=[];
 try{lijst=queue.pending(userId);}catch{return [];}
 return lijst.filter(entry=>!entry.invalid&&!entry.saved&&(!tabel||entry.table===tabel)&&!zonder.includes(entry.key));
}
// Verstuurt wat wacht, één voor één. Geeft terug wat gelukt is (klaar) en wat nog wacht (open). Een bewaarde
// voedingsregistratie of meting gaat uit de wachtrij; van een workout blijft het bewijs staan, want de workoutpagina leest
// daaruit dat de training van die dag al bewaard is; na vier weken gaat het weg (training-opruimen.js). Een dag van het Dagboek (22/12/2026) ruimt de wachtrij zelf op,
// want er kan tijdens het versturen iets bijgekomen zijn.
export async function verstuurWachtende(queue,userId,opties={}){
 const klaar=[],open=[];
 for(const entry of wachtenden(queue,userId,opties)){
  try{
   const saved=await queue.retry(userId,entry.key);
   if(entry.table==='nutrition_logs'||entry.table==='body_metrics')try{queue.acknowledge(userId,entry.key);}catch{/* het bewijs van de server blijft leidend */}
   klaar.push({...entry,saved});
  }catch{open.push(entry);}
 }
 return {klaar,open};
}
export const wachtTekst=aantal=>meervoud(aantal,'1 registratie wacht op verbinding.','{n} registraties wachten op verbinding.');
// Zet de stand in een blok: verborgen als er niets wacht, anders de regel en een knop om opnieuw te versturen.
export function toonWachtrij(blok,aantal,opnieuw){
 if(!blok)return;
 blok.textContent='';
 blok.hidden=!aantal;
 if(!aantal)return;
 const doc=blok.ownerDocument,regel=doc.createElement('span'),knop=doc.createElement('button');
 regel.textContent=wachtTekst(aantal);
 knop.type='button';knop.className='knop knop--stil';knop.textContent=t('Opnieuw versturen');
 knop.onclick=async()=>{knop.disabled=true;try{await opnieuw();}finally{knop.disabled=false;}};
 blok.append(regel,knop);
}
