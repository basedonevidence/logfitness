// Wat het MDK'tje op het beginscherm doet (18/11/2026). Zuivere functies: uit het uur en het overzicht van de
// klant (dagboek, voeding, trainingen, doelen, feedback) komt één basis (waar hij in blijft staan) en hoogstens één animatie die bij het laden
// één keer speelt. De standen zelf staan in assets/ui/mdktje-standen.js.
//
// Basis: 's ochtends (5 tot 10 uur) heeft hij een tas koffie bij, 's nachts (22 tot 5 uur) ligt hij te slapen,
// anders staat hij in zijn rust.
// Eenmalig, de hoogste eerst: een record, een workout, de feestdag van vandaag (sinds 25/11/2026: Kerstmis,
// Sinterklaas, Pasen ...; de lijst staat in mdktje-feestdagen.js), nieuwe feedback van de coach, terug na een week
// zonder log, een reeks check-ins, het eiwitdoel gehaald, de check-in van vandaag, een maaltijd gelogd, een rustdag, en
// 's avonds een geeuw. Een record en een workout spelen altijd (ze horen bij het moment zelf); de andere
// hoogstens één keer per dag, zodat hij niet bij elk bezoek hetzelfde doet. Nooit verwijtend: wie een tijd
// wegbleef, wordt blij onthaald.
import {feestdagOp} from '../../ui/mdktje-feestdagen.js';
export const DAG_MS=24*3600*1000;
export const dagdeel=uur=>uur>=5&&uur<10?'ochtend':uur>=22||uur<5?'laat':uur>=18?'avond':'overdag';
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const alsDag=tekst=>ISO.test(String(tekst||''))?Date.parse(`${tekst}T12:00:00Z`):NaN;
// Het aantal dagen tussen twee datums (JJJJ-MM-DD); NaN als een van beide geen datum is.
export const dagenTussen=(van,tot)=>Math.round((alsDag(tot)-alsDag(van))/DAG_MS);
const dagVoor=(dag,n=1)=>new Date(alsDag(dag)-n*DAG_MS).toISOString().slice(0,10);
const datums=rijen=>(Array.isArray(rijen)?rijen:[]).map(r=>r?.log_date).filter(d=>ISO.test(String(d||'')));

// Hoeveel dagen na elkaar er een check-in is, tot en met vandaag. Zonder check-in vandaag: 0.
export function reeksDagen(daily,vandaag){
 const dagen=new Set(datums(daily));let n=0;
 if(!ISO.test(String(vandaag||'')))return 0;
 while(dagen.has(dagVoor(vandaag,n)))n++;
 return n;
}
// Hoeveel dagen het geleden is dat er iets gelogd werd (dagboek, training of voeding). null als er nog nooit iets was.
export function dagenSindsLog(overzicht,vandaag){
 const alle=[...datums(overzicht?.daily),...datums(overzicht?.workouts),...datums(overzicht?.nutrition)].filter(d=>d<=vandaag).sort();
 if(!alle.length)return null;
 const n=dagenTussen(alle.at(-1),vandaag);
 return Number.isFinite(n)?n:null;
}
// Het eiwit van vandaag haalt het doel. Alleen eiwit: meer kcal dan het doel is geen reden om te vieren.
export function eiwitGehaald(overzicht,vandaag){
 const doel=Number(overzicht?.targets?.data?.target_eiwit_g??overzicht?.targets?.data?.target_eiwit);
 if(!Number.isFinite(doel)||doel<=0)return false;
 const gegeten=(Array.isArray(overzicht?.nutrition)?overzicht.nutrition:[]).filter(r=>r?.log_date===vandaag)
  .reduce((som,rij)=>som+(Array.isArray(rij?.data?.items)?rij.data.items:[]).reduce((s,item)=>s+(Number(item?.eiwit)||0),0),0);
 return gegeten>=doel;
}
// De recentste gedeelde feedback, als die hoogstens een week oud is.
export function nieuweFeedback(overzicht,vandaag){
 const rij=(Array.isArray(overzicht?.feedback)?overzicht.feedback:[]).find(r=>r?.status==='published');
 if(!rij)return null;
 const oud=dagenTussen(rij.log_date,vandaag);
 if(!Number.isFinite(oud)||oud<0||oud>7)return null;
 return String(rij.id??rij.log_date);
}

// Wat hij vandaag al deed, zoals het in deze browser bewaard staat. Een andere dag of iets onleesbaars telt als leeg.
export function leesGezien(tekst,vandaag){
 const leeg={dag:vandaag,namen:[],feedback:null};
 try{
  const g=typeof tekst==='string'?JSON.parse(tekst):tekst;
  if(!g||typeof g!=='object')return leeg;
  const feedback=typeof g.feedback==='string'?g.feedback.slice(0,80):null;
  if(g.dag!==vandaag)return {...leeg,feedback};
  return {dag:vandaag,namen:(Array.isArray(g.namen)?g.namen:[]).filter(n=>typeof n==='string').slice(0,20),feedback};
 }catch{return leeg;}
}

// De keuze. `records` is het aantal nieuwe records van de workout die net bewaard is. Geeft de basis, de eenmalige animatie (of null) en wat er daarna als gezien telt.
export function kiesScenario({uur,vandaag,overzicht,naWorkout=false,records=0,gezien=null}={}){
 const deel=dagdeel(Number(uur)),basis=deel==='ochtend'?'ochtend':deel==='laat'?'laat':'rust';
 const g=leesGezien(gezien,vandaag),nog=naam=>!g.namen.includes(naam);
 if(naWorkout)return {basis,eenmalig:records>0?'record':'workout',gezien:g};
 const feedback=nieuweFeedback(overzicht,vandaag),weg=dagenSindsLog(overzicht,vandaag);
 const gisteren=ISO.test(String(vandaag||''))?dagVoor(vandaag):null,opDag=rijen=>datums(rijen).includes(vandaag);
 const feest=feestdagOp(vandaag);
 const kandidaten=[
  ['feestdag',feest!==null],
  ['feedback',feedback!==null&&feedback!==g.feedback],
  ['terug',weg!==null&&weg>=7],
  ['reeks',reeksDagen(overzicht?.daily,vandaag)>=3],
  ['doel',eiwitGehaald(overzicht,vandaag)],
  ['checkin',opDag(overzicht?.daily)],
  ['voeding',opDag(overzicht?.nutrition)],
  ['rustdag',!opDag(overzicht?.workouts)&&gisteren!==null&&datums(overzicht?.workouts).includes(gisteren)],
  ['avond',deel==='avond'],
 ];
 const keuze=kandidaten.find(([naam,geldt])=>geldt&&(naam==='feedback'||nog(naam)))?.[0]||null;
 if(!keuze)return {basis,eenmalig:null,gezien:g};
 // Op een feestdag speelt de animatie van die dag; in `gezien` staat gewoon 'feestdag'.
 return {basis,eenmalig:keuze==='feestdag'?feest.stand:keuze,gezien:{dag:vandaag,namen:keuze==='feedback'?g.namen:[...g.namen,keuze],feedback:keuze==='feedback'?feedback:g.feedback}};
}
export const GEZIEN_SLEUTEL='mdk2-mdktje-gezien-';
