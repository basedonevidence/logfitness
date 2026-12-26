// Het Dagboek bewaart per tik en ook zonder verbinding (22/12/2026, nummer 14). Elke verandering gaat eerst op het
// toestel in de wachtrij (assets/services/outbox.js), per dag samengevoegd, en vertrekt dan meteen. Lukt dat niet, dan
// blijft ze daar staan: het beginscherm, Meer en deze pagina nemen ze mee zodra het kan, en uitloggen wist ze zoals de
// rest van de wachtrij.
//
// Zonder pagina en zonder netwerk: de wachtrij en de verbindingsproef komen van buiten, zodat Node dit kan testen.
import {wachtenden} from './wachtrij.js';

export const wachtSleutelVoorDagboek=datum=>`dagboek-${datum}`;
// Wat er nog wacht, per dag: {'2026-12-22': {energie: '8'}}.
export function wachtendePerDag(queue,userId){
 return Object.fromEntries(wachtenden(queue,userId,{tabel:'daily_logs'}).filter(entry=>entry.row?.log_date).map(entry=>[entry.row.log_date,entry.row.data||{}]));
}
// De server zei nee (een ongeldige waarde, geen toegang): opnieuw proberen helpt dan niet. Al de rest blijft wachten.
const GEWEIGERD=new Set(['VALIDATION','FORBIDDEN','42501','23514']);
export const isGeweigerd=fout=>GEWEIGERD.has(fout?.code);

// queue: de wachtrij. geenVerbinding: de proef uit de datalaag. bijStand({datum, velden, soort, bericht}) krijgt na elke
// poging wat er gebeurde:
//   bewaard    de server bevestigde deze velden
//   toestel    geen verbinding: ze staan op het toestel en vertrekken vanzelf
//   wacht      de server gaf een storing: ze blijven staan en gaan later mee
//   geweigerd  de server nam ze niet aan; ze zijn uit de wachtrij en er staat bij wat je kunt doen
export function maakDagboekbewaarder({queue,userId,geenVerbinding=async()=>false,bijStand=()=>{}}){
 const bezig=new Map();
 const entryVan=datum=>wachtenden(queue,userId,{tabel:'daily_logs'}).find(entry=>entry.row?.log_date===datum);
 async function rondes(datum){
  for(let entry=entryVan(datum);entry;entry=entryVan(datum)){
   const velden={...entry.row.data};
   try{
    const rij=await queue.retry(userId,entry.key);
    bijStand({datum,velden,soort:'bewaard',rij});
   }catch(fout){
    if(isGeweigerd(fout)){
     // Zegt de server welk veld niet klopt, dan gaat enkel dat eruit en probeert de rest opnieuw.
     const veld=fout.field??fout.veld,weg=veld&&veld in velden?{[veld]:velden[veld]}:velden;
     queue.laatVallen(userId,entry.key,weg);
     bijStand({datum,velden:weg,soort:'geweigerd',bericht:fout.message});
     continue;
    }
    const weg=await Promise.resolve(geenVerbinding()).catch(()=>true);
    bijStand({datum,velden,soort:weg?'toestel':'wacht',bericht:fout?.message||''});
    return false;
   }
  }
  return true;
 }
 // Verstuurt wat er van een dag wacht. Komt er tijdens het versturen iets bij, dan gaat dat in dezelfde beurt mee.
 function verstuur(datum){
  if(!bezig.has(datum))bezig.set(datum,rondes(datum).finally(()=>bezig.delete(datum)));
  return bezig.get(datum);
 }
 return {
  // Legt de velden op het toestel (meteen, zonder te wachten) en verstuurt ze. Gooit enkel als de browser niets mag
  // bewaren; de pagina toont dan die melding.
  bewaar(datum,velden){queue.voegSamen({user_id:userId,log_date:datum,data:velden},wachtSleutelVoorDagboek(datum));return verstuur(datum);},
  verstuur,
  async verstuurAlles(){let alles=true;for(const datum of Object.keys(wachtendePerDag(queue,userId)))if(!await verstuur(datum))alles=false;return alles;},
  wachtend:()=>wachtendePerDag(queue,userId),
 };
}
