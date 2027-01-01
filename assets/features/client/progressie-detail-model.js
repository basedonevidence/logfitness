// Progressie als één scherm met detailpagina's (22/12/2026, werklijst nrs. 16 en 26): welk adres bij welk scherm
// hoort, en de cijfers die een detailpagina zelf uitrekent uit wat de klant bewaarde. Zuivere functies: geen databank,
// geen scherm, geen taal. Wat de vier kaarten en de ene zin zeggen, rekent de server uit (actie progressie).
import {dagTerug,dagenTussen,maandagVan,volumeWekenVan} from './progressie-model.js';
import {sessiesPerOefening,besteVan,nieuweRecords,workoutVolume,getal} from '../../services/training-rekenen.js';
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const rond1=v=>Math.round(v*10)/10;
const isGetal=v=>typeof v==='number'&&Number.isFinite(v);
const lijst=v=>Array.isArray(v)?v:[];
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');

// ---- adressen ----------------------------------------------------------------------------------------------------
// Eén pagina: het deel staat in de vraag van het adres. Zo werkt de terugknop van de browser en kan een andere pagina
// rechtstreeks naar een deel verwijzen (progressie.html?deel=voeding).
export const PAGINA='/app/progressie.html';
export const DELEN=Object.freeze(['gewicht','kracht','training','voeding','dagboek','doelen','dag']);
// Wat er binnen een deel achter een tweede tik zit.
export const ONDERDELEN=Object.freeze({gewicht:Object.freeze(['metingen']),kracht:Object.freeze(['oefeningen','records','spieren','trainingen'])});
// Opent Training of Voeding een deel (?van=training), dan brengt de knop terug de klant weer daarheen en niet bij
// Progressie. De naam op die knop is de naam van het deel zelf ("Training", "Voeding").
export const VAN=Object.freeze({training:'/app/programma.html',voeding:'/app/voeding.html'});
export function plaatsVan(zoek='',hash=''){
 const vraag=new URLSearchParams(zoek),deel=vraag.get('deel')||'';
 // Het oude adres van de doelen (progressie.html#doelen) blijft werken.
 if(!DELEN.includes(deel))return {deel:hash==='#doelen'?'doelen':''};
 // De kalender opent op een dag (?deel=dag&dag=2026-12-25); zonder geldige dag op vandaag.
 if(deel==='dag'){const dag=vraag.get('dag')||'';return DATUM.test(dag)&&!Number.isNaN(Date.parse(`${dag}T12:00:00Z`))?{deel,dag}:{deel};}
 const training=deel==='kracht'?vraag.get('training')||'':'',toon=vraag.get('toon')||'',van=vraag.get('van')||'',mee=Object.hasOwn(VAN,van)?{van}:{};
 if(training)return {deel,toon:'trainingen',training,...mee};
 return ONDERDELEN[deel]?.includes(toon)?{deel,toon,...mee}:{deel,...mee};
}
export function adresVan({deel='',toon='',training='',van='',pagina='',dag=''}={}){
 if(pagina)return pagina;
 const vraag=new URLSearchParams();
 if(deel)vraag.set('deel',deel);
 if(training)vraag.set('training',training);else if(toon)vraag.set('toon',toon);
 if(deel==='dag'&&dag)vraag.set('dag',dag);
 if(deel&&van)vraag.set('van',van);
 const zoek=vraag.toString();
 return zoek?`${PAGINA}?${zoek}`:PAGINA;
}
// Waar de terugknop bovenaan heen gaat; het hoofdscherm heeft er geen. `pagina`: een andere pagina van de app.
export function ouderVan({deel='',toon='',training='',van=''}={}){
 const mee=van?{van}:{};
 if(training)return {deel,toon,...mee};
 if(toon)return {deel,...mee};
 if(!deel)return null;
 return van?{deel:van,pagina:VAN[van]}:{deel:''};
}

// ---- gewicht -----------------------------------------------------------------------------------------------------
// De punten van de laatste 90 dagen komen van de server: per dag het gewicht en het gemiddelde van zeven dagen. De keuze 0
// is alles wat de klant ooit woog.
export const GEWICHT_PERIODES=Object.freeze([30,90,365,0]);
// Verder terug (de keuzes "1 jaar" en "All time") rekent de pagina zelf, met dezelfde regel als de server: het gemiddelde van de
// wegingen van die dag en de zes dagen ervoor. `reeks` komt uit reeksVan('gewicht').
export function metGemiddelde(reeks){
 const alle=lijst(reeks).filter(p=>p&&DATUM.test(String(p.datum))&&isGetal(p.waarde));
 return alle.map(p=>{
  const van=dagTerug(p.datum,6),mee=alle.filter(q=>q.datum>=van&&q.datum<=p.datum);
  return {datum:p.datum,kg:p.waarde,gemiddelde:Math.round(100*mee.reduce((som,q)=>som+q.waarde,0)/mee.length)/100};
 });
}
const geldigPunt=(p,vandaag)=>p&&DATUM.test(String(p.datum))&&(!vandaag||p.datum<=vandaag)&&isGetal(p.kg);
// Het stuk van de reeks in de gekozen periode, met het verschil tussen het eerste en het laatste gemiddelde. Eén
// punt is geen verloop: dan is het verschil null. `heel`: de reeks loopt over (bijna) de hele periode; anders zegt
// de tekst sinds wanneer (bij 90 dagen dezelfde grens als op de server: 75 dagen).
export function gewichtVan(punten,vandaag,dagen){
 const vanaf=dagTerug(vandaag,dagen-1);
 const stuk=lijst(punten).filter(p=>geldigPunt(p,vandaag)&&p.datum>=vanaf).map(p=>({datum:p.datum,kg:p.kg,gemiddelde:isGetal(p.gemiddelde)?p.gemiddelde:p.kg})).sort((a,b)=>a.datum.localeCompare(b.datum));
 const eerste=stuk[0]||null,laatste=stuk.at(-1)||null;
 return {vanaf,punten:stuk,eerste,laatste,heel:Boolean(eerste)&&dagenTussen(eerste.datum,vandaag)>=dagen*5/6,verschil:stuk.length>1?rond1(rond1(laatste.gemiddelde)-rond1(eerste.gemiddelde)):null};
}
// Waar alles staat in een vlak van 0 tot 100 (x: de dag, y: 0 is boven). De schaal krijgt wat lucht, is nooit smaller
// dan `minBereik` kg en rekt mee tot het doel erin past.
export function gewichtVlak(punten,{doel=null,minBereik=2}={}){
 if(lijst(punten).length<2)return null;
 const waarden=punten.flatMap(p=>[p.kg,p.gemiddelde]),metDoel=isGetal(doel)&&doel>0;
 if(metDoel)waarden.push(doel);
 const onder=Math.min(...waarden),top=Math.max(...waarden),bereik=Math.max(minBereik,(top-onder)*1.16),boven=(onder+top)/2+bereik/2;
 const dagen=Math.max(1,dagenTussen(punten[0].datum,punten.at(-1).datum));
 const y=v=>Math.round(10000*(boven-v)/bereik)/100,x=datum=>Math.round(10000*dagenTussen(punten[0].datum,datum)/dagen)/100;
 return {lijn:punten.map(p=>({x:x(p.datum),y:y(p.gemiddelde)})),punten:punten.map(p=>({x:x(p.datum),y:y(p.kg)})),doel:metDoel?{waarde:doel,y:y(doel)}:null};
}
// Alle metingen onder elkaar, nieuwste eerst: per dag het gewicht, het vetpercentage en de spiermassa die er zijn.
// `vet` en `spier` zijn reeksen uit progressie-model.js (reeksVan).
export function metingenVan({punten=[],vet=[],spier=[]}={}){
 const perDag=new Map(),zet=(datum,veld,waarde)=>{if(!DATUM.test(String(datum))||!isGetal(waarde))return;perDag.set(datum,{kg:null,vet:null,spier:null,...perDag.get(datum),[veld]:waarde});};
 for(const p of lijst(punten))zet(p?.datum,'kg',p?.kg);
 for(const p of lijst(vet))zet(p?.datum,'vet',p?.waarde);
 for(const p of lijst(spier))zet(p?.datum,'spier',p?.waarde);
 return [...perDag].map(([datum,rij])=>({datum,...rij})).sort((a,b)=>b.datum.localeCompare(a.datum));
}

// ---- kracht ------------------------------------------------------------------------------------------------------
export const GROEPEN=Object.freeze(['vooruit','gelijk','minder']);
// De regel over records blijft die van training-rekenen.js; hier komt erbij wat het vorige beste was, zodat de app
// een gewone zin kan tonen. Bij de zwaarste set is dat een set (kilo's en herhalingen), anders één getal. Altijd over
// 90 dagen, zoals het aantal dat de server geeft.
export function recordsMetVorige(rijen,vandaag,opties={dagen:90}){
 const oefeningen=sessiesPerOefening(rijen),perSleutel=new Map(oefeningen.map(o=>[o.sleutel,o]));
 return nieuweRecords(oefeningen,vandaag,opties).map(record=>{
  const oefening=perSleutel.get(record.sleutel),ervoor=besteVan({...oefening,sessies:oefening.sessies.filter(s=>s.datum<record.datum)})[record.soort];
  return {...record,ervoor:ervoor?{waarde:ervoor.waarde,...(ervoor.kg===undefined?{}:{kg:ervoor.kg}),...(ervoor.reps===undefined?{}:{reps:ervoor.reps})}:null};
 });
}
// De lijn in het venster van een oefening: de zwaarste set van elke keer, of op lichaamsgewicht de meeste herhalingen.
export function oefeningLijn(oefening){
 return lijst(oefening?.reeks).map(p=>({datum:p.datum,waarde:oefening.gewogen?p.kg:p.reps,kg:p.kg,reps:p.reps})).filter(p=>isGetal(p.waarde)&&p.waarde>0);
}

// ---- trainingen per week -----------------------------------------------------------------------------------------
// Dertien weken, zoals op de kaart, en nooit van voor de klant begon: een rij nullen vooraan zegt niets.
export const WEKEN=13;
export function trainingWeken(rijen,vandaag){
 const datums=lijst(rijen).map(datumVan).filter(d=>DATUM.test(d)&&d<=vandaag).sort();
 if(!datums.length)return [];
 const start=maandagVan(datums[0]);
 return volumeWekenVan(rijen,vandaag,{weken:WEKEN}).weken.filter(week=>week.start>=start);
}

// ---- vorige trainingen -------------------------------------------------------------------------------------------
const setsVan=rij=>lijst(rij?.data?.sets);
const nieuwsteEerst=(a,b)=>datumVan(b).localeCompare(datumVan(a))||String(b?.created_at||'').localeCompare(String(a?.created_at||''));
export const trainingNaam=rij=>String(rij?.data?.workout_name||rij?.data?.training||'').trim();
// Alle trainingen, nieuwste eerst, per maand (JJJJ-MM).
export function trainingenPerMaand(rijen){
 const maanden=new Map();
 for(const rij of lijst(rijen).filter(r=>DATUM.test(datumVan(r))).sort(nieuwsteEerst)){
  const maand=datumVan(rij).slice(0,7);
  if(!maanden.has(maand))maanden.set(maand,[]);
  maanden.get(maand).push({id:String(rij.id??''),datum:datumVan(rij),naam:trainingNaam(rij),sets:setsVan(rij).length,volume:workoutVolume(rij)});
 }
 return [...maanden].map(([maand,trainingen])=>({maand,trainingen}));
}
// Wat de app zelf voor een notitie zet als de klant een oefening wisselde of toevoegde (mdktje-actie.js).
const GEWISSELD=/^\[Gewisseld van: ([^\]]*)\]\s*/,EXTRA=/^\[Extra oefening\]\s*/;
export function notitieVan(tekst){
 let rest=String(tekst??'').trim(),van='',extra=false;
 const wissel=rest.match(GEWISSELD);
 if(wissel){van=wissel[1].trim();rest=rest.slice(wissel[0].length);}
 if(EXTRA.test(rest)){extra=true;rest=rest.replace(EXTRA,'');}
 return {tekst:rest.trim(),van:van==='onbekend'?'':van,extra};
}
// Eén training, oefening per oefening in de volgorde waarin ze gedaan is, met elke set. Dezelfde oefening die twee
// keer in het schema staat, blijft samen. Een notitie staat bij elke set van een oefening; ze komt er één keer uit.
export function trainingInhoud(rij){
 const oefeningen=new Map();
 for(const set of setsVan(rij)){
  const id=String(set?.exercise_id??'').trim(),naam=String(set?.exercise_name||id).trim(),sleutel=id||`naam:${naam.toLowerCase()}`;
  if(!oefeningen.has(sleutel))oefeningen.set(sleutel,{sleutel,naam,cardio:false,van:'',extra:false,notities:[],sets:[]});
  const oefening=oefeningen.get(sleutel),notitie=notitieVan(set?.notes),minuten=getal(set?.duration_min);
  if(minuten!==null&&minuten>0)oefening.cardio=true;
  oefening.van=oefening.van||notitie.van||String(set?.original_exercise_name||'').trim();
  oefening.extra=oefening.extra||notitie.extra;
  if(notitie.tekst&&!oefening.notities.includes(notitie.tekst))oefening.notities.push(notitie.tekst);
  oefening.sets.push({nummer:oefening.sets.length+1,reps:getal(set?.reps??set?.reps_done),kg:getal(set?.weight_kg??set?.kg),zwaar:getal(set?.rpe),minuten,km:getal(set?.distance_km)});
 }
 return [...oefeningen.values()].map(o=>({...o,van:o.van===o.naam?'':o.van}));
}
