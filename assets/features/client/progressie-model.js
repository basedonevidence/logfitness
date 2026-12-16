// Gewicht, lichaamssamenstelling en trainingen per week voor de pagina Progressie (24/11/2026). Zuivere functies:
// geen databank, geen scherm, geen taal. Wie de cijfers toont, zet ze zelf in de taal van de klant.
//
// Niets wordt geschat of afgevlakt: elk punt is een waarde die de klant zelf bewaarde.
import {workoutVolume} from '../../services/training-rekenen.js';
import {somVan,itemsVan} from '../../services/voeding-rekenen.js';
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const getal=v=>{if(v==null||v===''||typeof v==='boolean')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
const rond1=v=>Math.round(v*10)/10;
const rond2=v=>Math.round(v*100)/100;
export const dagTerug=(datum,dagen)=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-dagen);return d.toISOString().slice(0,10);};
export const dagenTussen=(van,tot)=>Math.round((Date.parse(`${tot}T12:00:00Z`)-Date.parse(`${van}T12:00:00Z`))/86400000);

// Onder welke namen een waarde bewaard kan zijn (Loggen 1 en 2, het dagboek en de metingen), en wat een
// geloofwaardige waarde is. De eerste naam die een geldig getal draagt, telt.
export const VELDEN=Object.freeze({
 gewicht:Object.freeze({sleutels:['weight','weight_kg','gewicht_kg','gewicht','tanitaGewicht'],max:500}),
 vet:Object.freeze({sleutels:['fat_pct','tanitaVet'],max:90}),
 spier:Object.freeze({sleutels:['muscle','muscle_kg','tanitaSpier'],max:300}),
});
function lees(data,{sleutels,max}){
 for(const sleutel of sleutels){const n=getal(data?.[sleutel]);if(n!==null&&n>0&&n<=max)return n;}
 return null;
}

// Eén waarde per dag, oudste eerst. Een meting (body_metrics) wint van het dagboek van dezelfde dag; staan er
// twee rijen van dezelfde bron op één dag, dan telt de eerste. Dagen in de toekomst tellen niet mee.
export function reeksVan(veld,{metingen=[],dagboek=[]}={},vandaag=''){
 const regel=VELDEN[veld],perDag=new Map();
 if(!regel)return [];
 for(const [bron,rijen] of [['meting',metingen],['dagboek',dagboek]])for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??'');
  if(!DATUM.test(datum)||(vandaag&&datum>vandaag)||perDag.has(datum))continue;
  const waarde=lees(rij?.data,regel);
  if(waarde!==null)perDag.set(datum,{datum,waarde,bron});
 }
 return [...perDag.values()].sort((a,b)=>a.datum.localeCompare(b.datum));
}

// Het stuk van een reeks binnen de laatste `dagen` dagen (vandaag telt mee), met het verschil tussen de eerste en
// de laatste waarde van dat stuk. Eén punt is geen verloop: dan is het verschil null.
export function periodeVan(reeks,vandaag,dagen){
 const vanaf=dagTerug(vandaag,dagen-1),punten=(Array.isArray(reeks)?reeks:[]).filter(p=>p.datum>=vanaf&&p.datum<=vandaag);
 const eerste=punten[0]||null,laatste=punten.at(-1)||null,waarden=punten.map(p=>p.waarde);
 return {vanaf,punten,eerste,laatste,verschil:punten.length>1?rond1(laatste.waarde-eerste.waarde):null,
  laagste:waarden.length?Math.min(...waarden):null,hoogste:waarden.length?Math.max(...waarden):null};
}

// Waar elk punt staat in een vlak van 0 tot 100 (x: de dag tussen het eerste en het laatste punt, y: 0 is boven).
// De schaal krijgt wat lucht en is nooit smaller dan `minBereik`: een schommeling van 200 gram mag er niet uitzien
// als een bergketen. Minder dan twee punten: geen lijn.
// `doel` (11/12/2026): een doelwaarde die als stippellijn mee in het vlak moet staan. De schaal rekt dan mee tot
// het doel erin past; waar de lijn komt, staat in `doel.y`.
export function lijnVan(punten,{minBereik=2,doel=null}={}){
 if(!Array.isArray(punten)||punten.length<2)return null;
 const waarden=punten.map(p=>p.waarde),laag=Math.min(...waarden),hoog=Math.max(...waarden);
 const metDoel=typeof doel==='number'&&Number.isFinite(doel),onder=metDoel?Math.min(laag,doel):laag,top=metDoel?Math.max(hoog,doel):hoog;
 const bereik=Math.max(minBereik,(top-onder)*1.25),boven=(onder+top)/2+bereik/2;
 const dagen=Math.max(1,dagenTussen(punten[0].datum,punten.at(-1).datum));
 const plaats=waarde=>rond2(100*(boven-waarde)/bereik);
 return {laag,hoog,yLaag:plaats(laag),yHoog:plaats(hoog),doel:metDoel?{waarde:doel,y:plaats(doel)}:null,punten:punten.map(p=>({datum:p.datum,waarde:p.waarde,x:rond2(100*dagenTussen(punten[0].datum,p.datum)/dagen),y:plaats(p.waarde)}))};
}
// De lijn en het gevulde veld eronder als SVG-paden in dat vlak.
export function padenVan(lijn){
 const stappen=lijn.punten.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ');
 return {lijn:stappen,veld:`${stappen} L100,100 L0,100 Z`};
}

// De maandag van de week waarin een dag valt.
export function maandagVan(datum){
 const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
}
// Hoeveel trainingen de klant per week logde, de laatste `weken` weken, oudste eerst; de lopende week is de
// laatste. Een training is één gelogde workout, zoals in het cijfer bovenaan de pagina.
export function wekenVan(rijen,vandaag,{weken=8}={}){
 const dezeWeek=maandagVan(vandaag),telling=new Map(Array.from({length:weken},(_,i)=>[dagTerug(dezeWeek,7*(weken-1-i)),0]));
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum)||datum>vandaag)continue;
  const week=maandagVan(datum);
  if(telling.has(week))telling.set(week,telling.get(week)+1);
 }
 const lijst=[...telling].map(([start,aantal])=>({start,aantal,huidig:start===dezeWeek}));
 return {weken:lijst,hoogste:Math.max(0,...lijst.map(w=>w.aantal)),totaal:lijst.reduce((som,w)=>som+w.aantal,0)};
}

// ---- grafieken met doellijnen (11/12/2026, vraag van Maxime) ---------------------------------------------------
// Trainingen per week met hun totale volume: dezelfde weken als wekenVan, met per week ook de som van het volume
// (gewicht maal herhalingen, regel van training-rekenen.js).
export function volumeWekenVan(rijen,vandaag,{weken=8}={}){
 const dezeWeek=maandagVan(vandaag),telling=new Map(Array.from({length:weken},(_,i)=>[dagTerug(dezeWeek,7*(weken-1-i)),{aantal:0,volume:0}]));
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum)||datum>vandaag)continue;
  const week=telling.get(maandagVan(datum));
  if(week){week.aantal++;week.volume+=workoutVolume(rij);}
 }
 const lijst=[...telling].map(([start,w])=>({start,aantal:w.aantal,volume:w.volume,huidig:start===dezeWeek}));
 return {weken:lijst,hoogste:Math.max(0,...lijst.map(w=>w.aantal)),hoogsteVolume:Math.max(0,...lijst.map(w=>w.volume)),totaal:lijst.reduce((som,w)=>som+w.aantal,0),totaalVolume:lijst.reduce((som,w)=>som+w.volume,0)};
}
// De gelogde voeding per dag, de laatste `dagen` dagen (vandaag telt mee), oudste eerst. Een dag zonder log heeft
// `gelogd:false` en telt niet mee in het gemiddelde: een lege dag is geen dag van nul kcal.
export function voedingDagenVan(rijen,vandaag,{dagen=14}={}){
 const perDag=new Map(Array.from({length:dagen},(_,i)=>[dagTerug(vandaag,dagen-1-i),{kcal:0,eiwit:0,items:0}]));
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const dag=perDag.get(String(rij?.log_date??rij?.data?.datum??''));
  if(!dag)continue;
  const items=itemsVan(rij),som=somVan(items);
  dag.kcal+=som.kcal;dag.eiwit+=som.eiwit;dag.items+=items.length;
 }
 const lijst=[...perDag].map(([datum,d])=>({datum,kcal:Math.round(d.kcal),eiwit:rond1(d.eiwit),gelogd:d.items>0,vandaag:datum===vandaag}));
 const gelogd=lijst.filter(d=>d.gelogd),gemiddeld=sleutel=>gelogd.length?gelogd.reduce((som,d)=>som+d[sleutel],0)/gelogd.length:null;
 return {dagen:lijst,gelogd:gelogd.length,gemiddeldKcal:gelogd.length?Math.round(gemiddeld('kcal')):null,gemiddeldEiwit:gelogd.length?rond1(gemiddeld('eiwit')):null};
}
// De schaal van een staafgrafiek waar ook lijnen (een doel, het onderhoud) in moeten passen: de top ligt iets boven
// de hoogste waarde. Geeft per lijn waar ze komt, in procent van onder naar boven.
export function staafSchaal(waarden,lijnen=[]){
 const geldig=lijnen.filter(l=>typeof l?.waarde==='number'&&l.waarde>0);
 const top=Math.max(0,...waarden,...geldig.map(l=>l.waarde))*1.08;
 return {top,hoogte:waarde=>top>0?Math.round(1000*Math.max(0,waarde)/top)/10:0,lijnen:geldig.map(l=>({...l,hoogte:top>0?Math.round(1000*l.waarde/top)/10:0}))};
}

