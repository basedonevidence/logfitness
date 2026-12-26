// De rekenregels van training (11/12/2026, API-laag fase 2): het volume, de sessies per oefening, de records,
// het verloop en het overzicht van één training of van de hele historiek. Eén bestand, zonder scherm, zonder
// databank en zonder taal: de web-app en de server (lib/server/log-handler.mjs, acties training en
// training-stand) rekenen hiermee, zodat elke app dezelfde getallen toont.
//
// De regels zelf zijn niet veranderd; ze stonden tot nu in assets/features/client/records-model.js en
// volume-model.js. Die twee bestanden geven ze door en houden alleen de tekst (labels, "80 kg × 8").
//
// Niets wordt geschat behalve de 1RM, en die volgt dezelfde regel als het coachscherm
// (assets/features/coach/client-progress-model.js, estimateOneRepMax): Epley, gewicht × (1 + reps / 30), alleen
// voor 2 tot 10 herhalingen; één herhaling telt zoals ze gelogd is. Een test bewaakt dat beide gelijk blijven.
export const getal=v=>{if(v==null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
const rond=v=>Math.round(v*100)/100;
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const dagenTussen=(van,tot)=>Math.round((Date.parse(`${tot}T12:00:00Z`)-Date.parse(`${van}T12:00:00Z`))/86400000);
export const dagTerug=(datum,dagen)=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-dagen);return d.toISOString().slice(0,10);};

export function geschatte1RM(kg,reps){
 const gewicht=getal(kg),aantal=getal(reps);
 if(gewicht===null||gewicht<=0||gewicht>1500||aantal===null||!Number.isInteger(aantal)||aantal<1||aantal>10)return null;
 return rond(aantal===1?gewicht:gewicht*(1+aantal/30));
}

// Hoe zwaar een set was, ook buiten het bereik van de 1RM-schatting. Dient alleen om sessies van dezelfde
// oefening met elkaar te vergelijken en wordt nergens als getal getoond.
const zwaarte=(kg,reps)=>kg*(1+reps/30);

// Dezelfde oefening herkennen: eerst op id, anders op naam.
export function oefenSleutel(set){
 const id=String(set?.exercise_id??'').trim(),naam=String(set?.exercise_name??'').trim();
 return id||(naam?`naam:${naam.normalize('NFKC').toLowerCase()}`:null);
}

// Alle sessies per oefening, oudste eerst. Een sessie is één dag: twee logs op dezelfde dag tellen samen.
// Een set telt mee zodra ze herhalingen heeft; zonder gewicht is ze een set op lichaamsgewicht.
export function sessiesPerOefening(rijen){
 const oefeningen=new Map();
 for(const rij of Array.isArray(rijen)?rijen:[]){
  const datum=String(rij?.log_date??rij?.data?.datum??'');
  if(!DATUM.test(datum))continue;
  for(const set of Array.isArray(rij?.data?.sets)?rij.data.sets:[]){
   const sleutel=oefenSleutel(set),reps=getal(set?.reps??set?.reps_done),kg=getal(set?.weight_kg??set?.kg)??0;
   if(!sleutel||reps===null||reps<=0||!Number.isInteger(reps)||reps>1000||kg<0||kg>1500)continue;
   let oefening=oefeningen.get(sleutel);
   if(!oefening){oefening={sleutel,naam:'',naamDatum:'',perDag:new Map()};oefeningen.set(sleutel,oefening);}
   const naam=String(set?.exercise_name??'').trim();
   // De naam van de recentste log wint: een oefening kan onderweg hernoemd zijn.
   if(naam&&datum>=oefening.naamDatum){oefening.naam=naam;oefening.naamDatum=datum;}
   if(!oefening.perDag.has(datum))oefening.perDag.set(datum,[]);
   oefening.perDag.get(datum).push({kg,reps});
  }
 }
 return [...oefeningen.values()].map(({sleutel,naam,perDag})=>{
  const dagen=[...perDag].sort(([a],[b])=>a.localeCompare(b));
  const gewogen=dagen.some(([,sets])=>sets.some(set=>set.kg>0));
  return {sleutel,naam:naam||sleutel.replace(/^naam:/,''),gewogen,sessies:dagen.map(([datum,sets])=>sessieCijfers(datum,sets,gewogen))};
 });
}
function sessieCijfers(datum,sets,gewogen){
 let top=null,e1rm=null,volume=0,reps=0,score=null;
 for(const set of sets){
  volume+=set.kg*set.reps;reps=Math.max(reps,set.reps);
  // Zwaarste set: het hoogste gewicht; bij gelijk gewicht de meeste herhalingen (regel bevestigd met Maxime).
  if(!top||set.kg>top.kg||(set.kg===top.kg&&set.reps>top.reps))top=set;
  const schatting=geschatte1RM(set.kg,set.reps);
  if(schatting!==null&&(!e1rm||schatting>e1rm.waarde))e1rm={waarde:schatting,kg:set.kg,reps:set.reps};
  // Voor het verloop tellen bij een gewogen oefening alleen de sets met gewicht, bij lichaamsgewicht de herhalingen.
  const s=gewogen?(set.kg>0?zwaarte(set.kg,set.reps):null):set.reps;
  if(s!==null&&(score===null||s>score))score=s;
 }
 return {datum,sets:sets.length,top:{kg:top.kg,reps:top.reps},e1rm,volume:rond(volume),reps,score};
}

// Welke records een oefening kent. Gewogen: zwaarste set, geschatte 1RM en het meeste volume in één training.
// Op lichaamsgewicht: de meeste herhalingen in één set.
export const soortenVan=oefening=>oefening.gewogen?['gewicht','e1rm','volume']:['reps'];
function waarde(soort,sessie){
 if(soort==='gewicht')return sessie.top.kg>0?{waarde:sessie.top.kg,reps:sessie.top.reps,kg:sessie.top.kg}:null;
 if(soort==='e1rm')return sessie.e1rm?{waarde:sessie.e1rm.waarde,kg:sessie.e1rm.kg,reps:sessie.e1rm.reps}:null;
 if(soort==='volume')return sessie.volume>0?{waarde:sessie.volume}:null;
 return sessie.reps>0?{waarde:sessie.reps}:null;
}
// Beter = een hogere waarde; bij de zwaarste set breken de herhalingen een gelijk gewicht. Gelijk is niet beter:
// een record geldt vanaf de eerste keer dat het gehaald werd.
const beter=(soort,nieuw,oud)=>nieuw.waarde>oud.waarde||(soort==='gewicht'&&nieuw.waarde===oud.waarde&&nieuw.reps>oud.reps);

// Het beste per soort, over alle sessies of alleen vanaf een datum.
export function besteVan(oefening,{vanaf=''}={}){
 const beste={};
 for(const sessie of oefening.sessies){
  if(sessie.datum<vanaf)continue;
  for(const soort of soortenVan(oefening)){const w=waarde(soort,sessie);if(w&&(!beste[soort]||beter(soort,w,beste[soort])))beste[soort]={...w,datum:sessie.datum};}
 }
 return beste;
}

// Elke keer dat een record verbeterd werd, in de tijd. De eerste sessie van een oefening zet de lat en telt
// zelf niet als record.
export function recordVerloop(oefening){
 const beste={},verbeteringen=[];
 for(const sessie of oefening.sessies){
  for(const soort of soortenVan(oefening)){
   const w=waarde(soort,sessie);if(!w)continue;
   if(!beste[soort]){beste[soort]=w;continue;}
   if(beter(soort,w,beste[soort])){verbeteringen.push({sleutel:oefening.sleutel,naam:oefening.naam,soort,datum:sessie.datum,...w,vorige:beste[soort].waarde,...(soort==='gewicht'?{vorige_reps:beste[soort].reps}:{})});beste[soort]=w;}
  }
 }
 return verbeteringen;
}

// De nieuwe records van de voorbije dagen: per oefening één regel, de recentste verbetering; vallen er op die dag
// meerdere, dan de zwaarste set voor de geschatte 1RM voor het volume. Nieuwste eerst.
const VOORRANG=['gewicht','e1rm','volume','reps'];
export function nieuweRecords(oefeningen,vandaag,{dagen=30,op=null}={}){
 const vanaf=dagTerug(vandaag,dagen-1),uit=[];
 for(const oefening of oefeningen){
  const recent=recordVerloop(oefening).filter(v=>op?v.datum===op:(v.datum>=vanaf&&v.datum<=vandaag));
  if(!recent.length)continue;
  const laatste=recent.reduce((a,b)=>b.datum>a.datum?b:a).datum;
  uit.push(recent.filter(v=>v.datum===laatste).sort((a,b)=>VOORRANG.indexOf(a.soort)-VOORRANG.indexOf(b.soort))[0]);
 }
 return uit.sort((a,b)=>b.datum.localeCompare(a.datum)||a.naam.localeCompare(b.naam));
}

// Verloop van een oefening: wordt de klant sterker, staat hij stil of valt hij terug?
// Vergelijkt de beste van de laatste twee sessies met de beste van de sessies daarvoor, binnen de laatste zes.
// Minstens vier sessies nodig, en de laatste mag niet te lang geleden zijn; anders is er geen uitspraak.
export const VERLOOP=Object.freeze({minSessies:4,venster:6,terugval:-0.05,maxDagenStil:35});
export function verloopVan(oefening,vandaag){
 const sessies=oefening.sessies.filter(sessie=>sessie.score!==null&&sessie.datum<=vandaag);
 if(sessies.length<VERLOOP.minSessies||dagenTussen(sessies.at(-1).datum,vandaag)>VERLOOP.maxDagenStil)return null;
 const venster=sessies.slice(-VERLOOP.venster),beste=lijst=>lijst.reduce((a,b)=>b.score>a.score?b:a);
 const recent=beste(venster.slice(-2)),eerder=beste(venster.slice(0,-2)),verschil=(recent.score-eerder.score)/eerder.score;
 // Elke echte verbetering telt als sterker, ook een kleine; gelijk blijven is een plateau.
 const status=verschil>0.0005?'sterker':verschil<=VERLOOP.terugval?'terugval':'plateau';
 return {status,sessies:venster.length,eerder:{datum:eerder.datum,...eerder.top},recent:{datum:recent.datum,...recent.top}};
}

// Het overzicht voor de Progressie-pagina: elke oefening met haar beste waarden, haar verloop en haar laatste
// sessies, de recentst getrainde eerst.
export function oefenOverzicht(rijen,vandaag,{dagen=30}={}){
 const vanaf=dagTerug(vandaag,dagen-1);
 return sessiesPerOefening(rijen).filter(oefening=>oefening.sessies.length).map(oefening=>({
  sleutel:oefening.sleutel,naam:oefening.naam,gewogen:oefening.gewogen,aantal:oefening.sessies.length,laatste:oefening.sessies.at(-1).datum,
  ooit:besteVan(oefening),recent:besteVan(oefening,{vanaf}),verloop:verloopVan(oefening,vandaag),
  reeks:oefening.sessies.slice(-10).map(sessie=>({datum:sessie.datum,score:sessie.score,kg:sessie.top.kg,reps:sessie.top.reps})),
 })).sort((a,b)=>b.laatste.localeCompare(a.laatste)||a.naam.localeCompare(b.naam));
}

// ---- volume ---------------------------------------------------------------
// Het totale volume van een training: per set gewicht maal herhalingen, opgeteld, in kg (24/11/2026, wens van
// Maxime: het totale volume overal tonen). Een set zonder gewicht (lichaamsgewicht) of een cardio-set telt niet mee.
// Het volume van één set, niet afgerond. De herhalingen mogen ook onder de oude veldnaam reps_done staan, zoals
// bij de records.
export function setVolume(set){
 const kg=getal(set?.weight_kg??set?.kg),reps=getal(set?.reps??set?.reps_done);
 return kg!==null&&reps!==null&&kg>0&&reps>0?kg*reps:0;
}
export function volumeVan(sets){
 let som=0;
 for(const set of Array.isArray(sets)?sets:[])som+=setVolume(set);
 return Math.round(som);
}
export const workoutVolume=rij=>volumeVan(rij?.data?.sets);
// Alle trainingen samen.
export const totaalVolume=rijen=>(Array.isArray(rijen)?rijen:[]).reduce((som,rij)=>som+workoutVolume(rij),0);

// ---- één training ---------------------------------------------------------
const setsVan=rij=>Array.isArray(rij?.data?.sets)?rij.data.sets:[];
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');
// Hoeveel verschillende oefeningen er in deze training zitten (ook cardio).
export const oefeningenVanTraining=rij=>new Set(setsVan(rij).map(oefenSleutel).filter(Boolean)).size;

// De records van deze ene training (18/11/2026, wens van Maxime). Per oefening van deze training: het zwaarste
// gewicht en het meeste volume in één training; op lichaamsgewicht de meeste herhalingen. Een record telt alleen
// als het ook nu nog het beste ooit is: wie een oude training nalogt, viert geen record dat intussen verbeterd is.
// De eerste keer dat een oefening gelogd wordt, zet de lat en is zelf geen record. `eerder` zijn de andere
// trainingen van dezelfde klant; de volgorde is die van de oefeningen in de training. Alleen cijfers: de tekst
// ("80 kg × 8") maakt wie ze toont.
export const BLAD_SOORTEN=Object.freeze(['gewicht','volume','reps']);
export function recordsVanTraining(eerder,rij){
 const datum=datumVan(rij);
 const volgorde=[...new Set(setsVan(rij).map(oefenSleutel).filter(Boolean))];
 if(!datum||!volgorde.length)return [];
 const andere=(Array.isArray(eerder)?eerder:[]).filter(r=>r&&(rij.id==null||String(r.id)!==String(rij.id)));
 const perSleutel=new Map(sessiesPerOefening([...andere,rij]).map(oefening=>[oefening.sleutel,oefening]));
 const uit=[];
 for(const sleutel of volgorde){
  const oefening=perSleutel.get(sleutel);if(!oefening)continue;
  const beste=besteVan(oefening);
  const regels=recordVerloop(oefening).filter(v=>v.datum===datum&&BLAD_SOORTEN.includes(v.soort)&&beste[v.soort]?.datum===datum)
   .sort((a,b)=>BLAD_SOORTEN.indexOf(a.soort)-BLAD_SOORTEN.indexOf(b.soort))
   .map(({soort,waarde,kg,reps,vorige,vorige_reps})=>({soort,waarde,...(kg===undefined?{}:{kg}),...(reps===undefined?{}:{reps}),vorige,...(vorige_reps===undefined?{}:{vorige_reps})}));
  if(regels.length)uit.push({sleutel,naam:oefening.naam,regels});
 }
 return uit;
}

// Eén training in cijfers, zoals het blad na een workout ze toont: sets, oefeningen, volume en nieuwe records.
export function trainingOverzicht(rij,eerder=[]){
 return {datum:datumVan(rij),naam:String(rij?.data?.workout_name||rij?.data?.workout_id||''),sets:setsVan(rij).length,oefeningen:oefeningenVanTraining(rij),volume:workoutVolume(rij),records:recordsVanTraining(eerder,rij)};
}

// ---- de hele historiek ----------------------------------------------------
// De stand voor Progressie: de trainingen en het volume van de laatste dagen, de nieuwe records van die dagen en
// elke oefening met haar beste waarden en haar verloop. Zelfde vensters als de pagina (30 dagen, vandaag inbegrepen).
export function trainingStand(rijen,vandaag,{dagen=30}={}){
 const lijst=Array.isArray(rijen)?rijen:[],vanaf=dagTerug(vandaag,dagen-1);
 const recent=lijst.filter(rij=>{const d=datumVan(rij);return d>=vanaf&&d<=vandaag;});
 return {
  vandaag,vanaf,dagen,
  trainingen:recent.length,volume:totaalVolume(recent),
  totaal:{trainingen:lijst.length,volume:totaalVolume(lijst)},
  records:nieuweRecords(sessiesPerOefening(lijst),vandaag,{dagen}),
  oefeningen:oefenOverzicht(lijst,vandaag,{dagen}),
 };
}
