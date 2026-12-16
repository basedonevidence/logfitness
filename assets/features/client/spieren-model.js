// De spierkaart: hoeveel sets elke spier kreeg in een periode, berekend uit de eigen workoutlogs van de klant en
// de spieren per oefening uit data/exercises.json. Zuivere functies: geen databank, geen scherm.
//
// Taalkeuze (fase 2, 18/11/2026): SPIEREN en de labels die spierSets teruggeeft blijven Nederlands; wie ze toont,
// haalt ze door t(). Alleen wat hier zelf tekst maakt (de titels in kaartSvg, setsTekst) volgt de taal van de klant.
// Op de coach-kant en op de server is die taal altijd Nederlands.
import {t,taal,getal as inTaal} from '../../ui/taal.js';
export const SPIEREN=Object.freeze({borst:'Borst',schouders:'Schouders',biceps:'Biceps',triceps:'Triceps',onderarmen:'Onderarmen',buik:'Buik','schuine-buik':'Schuine buikspieren',lats:'Lats',bovenrug:'Bovenrug',trapezius:'Trapezius',onderrug:'Onderrug',billen:'Billen',quadriceps:'Quadriceps',hamstrings:'Hamstrings',adductoren:'Adductoren',kuiten:'Kuiten'});
// Een set telt één keer voor elke hoofdspier en een halve keer voor elke hulpspier.
export const HULP_GEWICHT=0.5;
// Een eigen oefening van de coach kent alleen een spiergroep; dit is wat die groep op de kaart kleurt.
const GROEP=Object.freeze({borst:[['borst',1]],rug:[['lats',0.5],['bovenrug',0.5]],benen:[['quadriceps',0.5],['hamstrings',0.5]],armen:[['biceps',0.5],['triceps',0.5]],core:[['buik',1]],schouders:[['schouders',1]],billen:[['billen',1]],kuiten:[['kuiten',1]]});
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const getal=v=>{if(v==null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
const rond=v=>Math.round(v*10)/10;
export const dagTerug=(datum,dagen)=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-dagen);return d.toISOString().slice(0,10);};

// Welke spieren een oefening traint, met hun gewicht. null als de oefening niets over spieren zegt.
export function spierProfiel(oefening){
 if(!oefening)return null;
 if(Array.isArray(oefening.spieren)){
  const hoofd=oefening.spieren.filter(spier=>spier in SPIEREN),hulp=(Array.isArray(oefening.hulpspieren)?oefening.hulpspieren:[]).filter(spier=>spier in SPIEREN&&!hoofd.includes(spier));
  return [...hoofd.map(spier=>[spier,1]),...hulp.map(spier=>[spier,HULP_GEWICHT])];
 }
 return GROEP[String(oefening.spiergroep||'').toLowerCase()]||null;
}

// Sets per spier tussen twee datums (grenzen inbegrepen). Geeft elke spier terug, de meest getrainde eerst, met
// de oefeningen die eraan bijdroegen; en het aantal sets van oefeningen die de lijst niet kent.
export function spierSets(rijen,oefeningen,{vanaf,tot}){
 const opId=new Map((Array.isArray(oefeningen)?oefeningen:[]).filter(o=>o?.id!=null).map(o=>[String(o.id),o]));
 const telling=new Map(Object.keys(SPIEREN).map(spier=>[spier,{sets:0,oefeningen:new Map()}]));
 let onbekend=0,sets=0;
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum)||datum<vanaf||datum>tot)continue;
  for(const set of Array.isArray(rij?.data?.sets)?rij.data.sets:[]){
   const reps=getal(set?.reps??set?.reps_done);
   if(reps===null||reps<=0)continue;
   sets++;
   const oefening=opId.get(String(set?.exercise_id??'')),profiel=spierProfiel(oefening);
   if(!profiel){onbekend++;continue;}
   const naam=String(oefening.name_nl||set.exercise_name||oefening.id);
   for(const [spier,gewicht] of profiel){const t=telling.get(spier);t.sets+=gewicht;t.oefeningen.set(naam,(t.oefeningen.get(naam)||0)+gewicht);}
  }
 }
 const spieren=[...telling].map(([spier,t])=>({spier,label:SPIEREN[spier],sets:rond(t.sets),oefeningen:[...t.oefeningen].map(([naam,aantal])=>({naam,sets:rond(aantal)})).sort((a,b)=>b.sets-a.sets||a.naam.localeCompare(b.naam))}))
  .sort((a,b)=>b.sets-a.sets||a.label.localeCompare(b.label));
 return {spieren,sets,onbekend};
}

// Hoe sterk een spier kleurt: 0 niet getraind, 1 licht, 2 gemiddeld, 3 veel. De grenzen gelden per week; een
// langere periode wordt eerst naar een week teruggerekend.
export const NIVEAU_GRENZEN=Object.freeze([4,10]);
export function niveau(sets,dagen=7){
 if(!(sets>0))return 0;
 const perWeek=sets*7/dagen;
 return perWeek<NIVEAU_GRENZEN[0]?1:perWeek<NIVEAU_GRENZEN[1]?2:3;
}

// Voor één workout (het blad na het afronden): hoe sterk een spier kleurt tegenover de meest getrainde spier van
// die workout. De grenzen per week zouden na één training bijna alles licht kleuren.
export function niveauBinnen(sets,meeste){
 if(!(sets>0)||!(meeste>0))return 0;
 const deel=sets/meeste;
 return deel>=2/3?3:deel>=1/3?2:1;
}

// De kaart als SVG: de omtrek, en per spier één pad met haar niveau. kant = {vb, omtrek, spieren}.
const PAD=/^[\d\s.\-MlcqazZ]+$/;
export function geldigeKaart(kaart){
 const kant=k=>Boolean(k)&&Array.isArray(k.vb)&&k.vb.length===4&&k.vb.every(Number.isFinite)&&typeof k.omtrek==='string'&&PAD.test(k.omtrek)&&Boolean(k.spieren)&&typeof k.spieren==='object'&&Object.entries(k.spieren).every(([spier,d])=>spier in SPIEREN&&typeof d==='string'&&PAD.test(d));
 return Boolean(kaart)&&kant(kaart.kanten?.voor)&&kant(kaart.kanten?.achter);
}
export function kaartSvg(kant,niveaus,label){
 return `<svg class="spierkaart-svg" viewBox="${kant.vb.join(' ')}" role="img" aria-label="${label}"><path class="spier-omtrek" d="${kant.omtrek}"/>${Object.entries(kant.spieren).map(([spier,d])=>`<path class="spier spier--${niveaus[spier]||0}" data-spier="${spier}" d="${d}"><title>${t(SPIEREN[spier])}</title></path>`).join('')}</svg>`;
}

// Getallen zoals de klant ze leest: 12, of 7,5 (in het Engels 7.5). "set" en "sets" zijn in beide talen hetzelfde.
export const setsGetal=sets=>taal()==='nl'?String(sets).replace('.',','):inTaal(sets);
export const setsTekst=sets=>`${setsGetal(sets)} ${sets===1?'set':'sets'}`;
