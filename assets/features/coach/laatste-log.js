// De laatste dag waarop een klant iets logde, per soort, voor alle klanten tegelijk (22/12/2026, nr. 20).
//
// De klantenlijst leest maar 14 dagen terug. Wie langer stil is, stond daar als "nog niets gelogd", ook na jaren
// loggen. Dit is één verzoek per honderd klanten: de databank zoekt per klant de nieuwste rij op, via de indexen die
// er al zijn (user_id, log_date desc). Het loopt samen met de andere verzoeken, dus niemand wacht erop.
// Wie wat mag zien, regelt de databank zelf (private.can_manage), net als bij de andere lezers.
import {supabase} from '../../supabase.js';

// Dezelfde groepen als de bulklezer in core.js: langere lijsten passen niet in één adres.
const PER_KEER=100;
// Velden die een toestel nooit schrijft: staat er één van, dan vulde iemand die dag zelf iets in.
const MET_DE_HAND=['energie','stemming','stress','spierherstel','helderheid','ontbijt','lunch','diner','tussendoor','water','inslapen','doorslapen','wakker','slaapScore','honger','bristol','toiletFreq','morningWood','cyclus','notities','training','trainingDetails'];
const INGEVULD=['data->_gezondheid.is.null',...MET_DE_HAND.map(veld=>`data->>${veld}.neq.""`)].join(',');
const TABELLEN={workout_logs:'training',nutrition_logs:'voeding',daily_logs:'dagboek',body_metrics:'meting'};

// Geeft Map(klant-id -> {training, voeding, dagboek, meting}), elk een datum of null.
export async function leesLaatsteLog(ids,vandaag){
 const groepen=[];for(let i=0;i<ids.length;i+=PER_KEER)groepen.push(ids.slice(i,i+PER_KEER));
 const antwoorden=await Promise.all(groepen.map(async groep=>{
  let vraag=supabase.from('profiles').select(`id,${Object.keys(TABELLEN).map(tabel=>`${tabel}(log_date)`).join(',')}`).in('id',groep);
  for(const tabel of Object.keys(TABELLEN))vraag=vraag.lte(`${tabel}.log_date`,vandaag).order('log_date',{referencedTable:tabel,ascending:false}).limit(1,{referencedTable:tabel});
  const {data,error}=await vraag.or(INGEVULD,{referencedTable:'daily_logs'});
  if(error||!Array.isArray(data))throw Error('De laatste registraties konden niet worden geladen.');
  return data;
 }));
 return new Map(antwoorden.flat().map(rij=>[rij.id,Object.fromEntries(Object.entries(TABELLEN).map(([tabel,soort])=>[soort,rij[tabel]?.[0]?.log_date||null]))]));
}
