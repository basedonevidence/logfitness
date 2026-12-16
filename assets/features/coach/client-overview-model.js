// Existing data formats: current measurement form uses weight, daily log uses gewicht.
// Older imports also contain the *_kg aliases or tanitaGewicht.
export function recordedWeight(data={}){
 for(const key of ['gewicht_kg','gewicht','weight_kg','weight','tanitaGewicht']){
  const value=data[key];if(!['number','string'].includes(typeof value)||String(value).trim()==='')continue;
  const number=Number(String(value).trim().replace(',','.'));if(Number.isFinite(number)&&number>0)return number;
 }
 return null;
}
export function latestOverviewWeight({daily=[],metrics=[]}={}){
 const readings=[];
 for(const [source,rows]of [['daily',daily],['metrics',metrics]])for(const row of rows){
  const weight=recordedWeight(row.data);if(weight===null||!/^\d{4}-\d{2}-\d{2}$/.test(row.log_date||''))continue;
  readings.push({weight,log_date:row.log_date,source});
 }
 // Newest measured day wins; a body measurement wins over a check-in on that day.
 readings.sort((a,b)=>b.log_date.localeCompare(a.log_date)||Number(b.source==='metrics')-Number(a.source==='metrics'));
 return readings[0]||null;
}
