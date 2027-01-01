// Progressie als één zin en vier kaarten (22/12/2026, versie 1.1, werklijst nr. 16).
//
// De pagina had tien onderdelen onder elkaar en nergens stond of het goed ging. Nu maakt de server één zin over de
// klant en per onderwerp één getal, één korte zin en een kleine lijn, altijd over 90 dagen. De zin komt van vaste
// regels, niet van een AI, en zegt nooit iets negatiefs: gaat er niets vooruit, dan houdt de klant zijn niveau vast.
//
// Zuiver: geen scherm, geen databank. De cijfers komen van de rekenregels die er al waren (training-rekenen.js,
// progressie-model.js, voeding-rekenen.js); nieuw is enkel het gemiddelde van zeven dagen bij het gewicht. Niets
// wordt geschat. De teksten staan hier in het Nederlands en het Engels, zodat elke app dezelfde zin toont.
import {dagTerug,dagenTussen,maandagVan,reeksVan,voedingDagenVan,wekenVan} from '../features/client/progressie-model.js';
import {VERLOOP,nieuweRecords,sessiesPerOefening,verloopVan} from './training-rekenen.js';
import {doelenVan} from './doelen-rekenen.js';
import {MACROS,doelenVan as voedingDoelenVan} from './voeding-rekenen.js';
import {voedingGemiddeld} from '../features/client/progressie-grafiek-model.js';
import {workoutsPerWeek} from './beginscherm-doelen.js';
import {datumTekst,getalTekst,isMeervoud,kap,oefenNaam,periodeTekst,zeg} from './kaart-tekst.js';

export const PROGRESSIE_DAGEN=90;
// Hoeveel punten een kleine lijn of staafgrafiek hoogstens telt: dertien weken.
const PUNTEN=13,WEKEN=13;
const rond1=n=>Math.round(n*10)/10,rond2=n=>Math.round(n*100)/100;
const lijst=rijen=>Array.isArray(rijen)?rijen:[];
const datumVan=rij=>String(rij?.log_date??rij?.data?.datum??'');
// De eerste dag die meetelt; de server leest de voeding en het bericht van de coach vanaf dan.
export const vanafDag=vandaag=>dagTerug(vandaag,PROGRESSIE_DAGEN-1);
const gemiddelde=waarden=>waarden.reduce((som,w)=>som+w,0)/waarden.length;
// Een lange reeks tot hoogstens `max` waarden, met de eerste en de laatste erbij.
const uitgedund=(waarden,max=PUNTEN)=>waarden.length<=max?waarden:Array.from({length:max},(_,i)=>waarden[Math.round(i*(waarden.length-1)/(max-1))]);

// ---- gewicht -----------------------------------------------------------------------------------------------------
// Elke weging van de laatste 90 dagen, met het gemiddelde van de wegingen van die dag en de zes dagen ervoor.
function wegingenVan({metingen,dagboek},vandaag){
 const alle=reeksVan('gewicht',{metingen:lijst(metingen),dagboek:lijst(dagboek)},vandaag),vanaf=vanafDag(vandaag);
 const punten=alle.filter(p=>p.datum>=vanaf).map(p=>{
  const van=dagTerug(p.datum,6);
  return {datum:p.datum,kg:p.waarde,gemiddelde:rond2(gemiddelde(alle.filter(q=>q.datum>=van&&q.datum<=p.datum).map(q=>q.waarde)))};
 });
 return {alle,punten};
}
// De gemiddelden op dagen die even ver uit elkaar liggen (recht tussen twee wegingen), zodat een klein lijntje zonder
// datums toch klopt: wie drie weken niet woog, krijgt geen sprong.
function verdeeld(punten){
 if(punten.length<2)return punten.map(p=>rond1(p.gemiddelde));
 const begin=punten[0].datum,dagen=dagenTussen(begin,punten.at(-1).datum),aantal=Math.max(2,Math.min(PUNTEN,Math.round(dagen/7)+1));
 const plaats=punten.map(p=>dagenTussen(begin,p.datum));
 return Array.from({length:aantal},(_,i)=>{
  const dag=i*dagen/(aantal-1),na=Math.max(1,plaats.findIndex(x=>x>=dag)),voor=na-1,deel=(dag-plaats[voor])/(plaats[na]-plaats[voor]);
  return rond1(punten[voor].gemiddelde+deel*(punten[na].gemiddelde-punten[voor].gemiddelde));
 });
}
const kg=(waarde,taal,cijfers=1)=>`${getalTekst(waarde,taal,cijfers)} kg`;
// "1,6 kg minder", "gelijk gebleven": het verschil tussen de twee getallen zoals de klant ze ziet.
function beweging(punten,taal){
 const verschil=rond1(rond1(punten.at(-1).gemiddelde)-rond1(punten[0].gemiddelde));
 if(verschil===0)return zeg(taal,'gelijk gebleven','unchanged');
 return `${kg(Math.abs(verschil),taal)} ${verschil<0?zeg(taal,'minder','less'):zeg(taal,'meer','more')}`;
}
// Begint de reeks pas later in de periode, dan staat er sinds wanneer.
const sinds=(datum,vandaag,taal)=>dagenTussen(datum,vandaag)>=PROGRESSIE_DAGEN-15?zeg(taal,'in 90 dagen','in 90 days'):zeg(taal,`sinds ${datumTekst(datum,vandaag)}`,`since ${datumTekst(datum,vandaag,'en')}`);
function gewichtTekst({alle,punten},vandaag,taal){
 if(!alle.length)return {getal:null,zin:null,verschil:null};
 const laatste=alle.at(-1),op=datumTekst(laatste.datum,vandaag,taal);
 if(!punten.length)return {getal:kg(laatste.waarde,taal),zin:zeg(taal,`laatste weging op ${op}`,`last weighed on ${op}`),verschil:null};
 const getal=kg(punten.at(-1).gemiddelde,taal);
 if(punten.length===1)return {getal,zin:zeg(taal,`gewogen op ${op}`,`weighed on ${op}`),verschil:null};
 const verschil=beweging(punten,taal);
 return {getal,zin:`${verschil} ${sinds(punten[0].datum,vandaag,taal)}`,verschil};
}
function gewichtKaart(wegingen,doel,vandaag,taal){
 const {getal,zin,verschil}=gewichtTekst(wegingen,vandaag,taal);
 if(getal===null)return null;
 return {getal,zin:doel===null?zin:`${verschil??zin}, ${zeg(taal,'doel','goal')} ${getalTekst(doel,taal)}`,grafiek:{vorm:'lijn',punten:verdeeld(wegingen.punten),doel}};
}
/** De detailpagina Gewicht: alle wegingen van 90 dagen met hun gemiddelde. `aantal` telt elke weging ooit. */
export function progressieGewicht({metingen,dagboek,doelData}={},{vandaag,taal='nl'}={}){
 const wegingen=wegingenVan({metingen,dagboek},vandaag),{getal,zin}=gewichtTekst(wegingen,vandaag,taal);
 return {getal,zin,punten:wegingen.punten,doel:doelenVan(doelData).gewicht,aantal:wegingen.alle.length};
}

// ---- kracht --------------------------------------------------------------------------------------------------------
const GROEP={sterker:'vooruit',plateau:'gelijk',terugval:'minder'},GROEPEN=['vooruit','gelijk','minder'];
const GROEP_TEKST={vooruit:['Gaat vooruit','Improving'],gelijk:['Blijft gelijk','Holding steady'],minder:['Iets minder','Slightly down']};
// Wat telt als vooruitgang in de zin bovenaan: genoeg trainingen, genoeg dagen ertussen, en een verschil dat je
// voelt (een deel van je zwaarste set, of zoveel kg dichter bij je doelgewicht). Meer dan een verdrievoudiging is
// bijna altijd een tikfout in het logboek: daar maken we geen zin van.
export const GROEI=Object.freeze({trainingen:3,dagen:14,minstens:0.025,hoogstens:2,kg:0.5});

// Hoeveel de zwaarste set erbij kreeg: de eerste training van de periode tegenover de beste van de laatste twee.
function groeiVan(oefening,vanaf,vandaag){
 const sessies=oefening.sessies.filter(s=>s.datum>=vanaf&&s.top.kg>0);
 if(sessies.length<GROEI.trainingen)return null;
 const eerste=sessies[0],laatste=sessies.at(-1),dagen=dagenTussen(eerste.datum,laatste.datum);
 if(dagen<GROEI.dagen||dagenTussen(laatste.datum,vandaag)>VERLOOP.maxDagenStil)return null;
 const naar=Math.max(...sessies.slice(-2).map(s=>s.top.kg)),deel=(naar-eerste.top.kg)/eerste.top.kg;
 return deel>GROEI.hoogstens?null:{van:eerste.top.kg,naar,deel,dagen};
}
// Alle oefeningen, de recentst getrainde eerst, met hun groep (null = te weinig trainingen om iets te zeggen).
function oefeningenVan(trainingen,vandaag){
 const vanaf=vanafDag(vandaag);
 return sessiesPerOefening(trainingen).map(oefening=>({
  ...oefening,laatste:oefening.sessies.at(-1),recent:oefening.sessies.filter(s=>s.datum>=vanaf),
  groep:GROEP[verloopVan(oefening,vandaag)?.status]??null,groei:groeiVan(oefening,vanaf,vandaag),
 })).sort((a,b)=>b.laatste.datum.localeCompare(a.laatste.datum)||a.naam.localeCompare(b.naam));
}
const puntenVan=oefening=>uitgedund(oefening.recent.map(s=>oefening.gewogen?s.top.kg:s.reps));
// "87,5 kg × 7, op 17 december"; zonder gewicht "12 herhalingen, op 17 december".
function setTekst(oefening,vandaag,taal){
 const {top,datum}=oefening.laatste,op=`${zeg(taal,'op','on')} ${datumTekst(datum,vandaag,taal)}`;
 return `${top.kg>0?`${kg(top.kg,taal,2)} × ${top.reps}`:zeg(taal,`${top.reps} ${top.reps===1?'herhaling':'herhalingen'}`,`${top.reps} ${top.reps===1?'rep':'reps'}`)}, ${op}`;
}
const regelVan=(oefening,vandaag,taal)=>({id:oefening.sleutel,naam:oefening.naam,...(oefening.groep?{groep:oefening.groep}:{}),tekst:setTekst(oefening,vandaag,taal),punten:puntenVan(oefening)});

function krachtKaart(oefeningen,vandaag,taal){
 const recent=oefeningen.filter(o=>o.recent.length),totaal=recent.length;
 if(!totaal)return null;
 const groep=GROEPEN.find(g=>recent.some(o=>o.groep===g)),aantal=recent.filter(o=>o.groep===groep).length;
 // De lijn is die van de oefening die het meest vooruitging, anders die van de meest getrainde.
 const beste=grootsteGroei(oefeningen)??[...recent].sort((a,b)=>b.recent.length-a.recent.length)[0];
 const grafiek={vorm:'lijn',punten:puntenVan(beste),doel:null};
 if(!groep){
  // Geen uitspraak: nog te weinig trainingen, of de laatste is te lang geleden.
  const op=datumTekst(recent[0].laatste.datum,vandaag,taal),stil=recent.some(o=>o.sessies.length>=VERLOOP.minSessies);
  return {getal:zeg(taal,`${totaal} ${totaal===1?'oefening':'oefeningen'}`,`${totaal} ${totaal===1?'exercise':'exercises'}`),
   zin:stil?zeg(taal,`laatste training op ${op}`,`last workout on ${op}`):zeg(taal,'na 4 trainingen zie je het verloop','after 4 workouts you see the trend'),grafiek};
 }
 const zin=aantal===totaal?totaal===1?zeg(taal,'1 oefening','1 exercise'):zeg(taal,`al je ${totaal} oefeningen`,`all ${totaal} of your exercises`):zeg(taal,`${aantal} van je ${totaal} oefeningen`,`${aantal} of your ${totaal} exercises`);
 return {getal:zeg(taal,...GROEP_TEKST[groep]),zin,grafiek};
}
function grootsteGroei(oefeningen){
 const mee=oefeningen.filter(o=>o.groei&&o.groei.deel>=GROEI.minstens&&o.groep!=='minder');
 return mee.length?mee.reduce((a,b)=>b.groei.deel>a.groei.deel?b:a):null;
}
/**
 * De detailpagina Kracht. `oefeningen` staan per groep (vooruit, gelijk, minder), de recentst getrainde eerst. Een
 * oefening met te weinig trainingen om iets te zeggen staat in `te_weinig`. `records` telt de oefeningen met een nieuw
 * record in 90 dagen, `trainingen` en `aantal` (oefeningen) tellen alles ooit.
 */
export function progressieKracht({trainingen}={},{vandaag,taal='nl'}={}){
 const rijen=lijst(trainingen).filter(rij=>datumVan(rij)<=vandaag),oefeningen=oefeningenVan(rijen,vandaag);
 const regels=keuze=>oefeningen.filter(keuze).map(o=>regelVan(o,vandaag,taal));
 return {
  oefeningen:GROEPEN.flatMap(groep=>regels(o=>o.groep===groep)),te_weinig:regels(o=>o.groep===null),aantal:oefeningen.length,
  records:nieuweRecords(oefeningen,vandaag,{dagen:PROGRESSIE_DAGEN}).length,trainingen:rijen.length,
 };
}

// ---- training ------------------------------------------------------------------------------------------------------
// Hoeveel trainingen per week, op een halve afgerond, over de volle weken sinds de klant begon. De week waarin hij
// begon telt alleen mee als er nog geen andere volle week is, de lopende week nooit: die is nog niet om.
function trainingPerWeek(rijen,vandaag){
 const datums=rijen.map(datumVan).sort(),start=maandagVan(datums[0]);
 const weken=wekenVan(rijen,vandaag,{weken:WEKEN}).weken.filter(week=>week.start>=start),vol=weken.filter(week=>!week.huidig);
 const mee=vol.length>1&&vol[0].start===start?vol.slice(1):vol;
 return {weken,laatste:datums.at(-1),gemiddeld:mee.length?Math.round(2*gemiddelde(mee.map(week=>week.aantal)))/2:null};
}
const trainingenTekst=(n,taal)=>zeg(taal,`${n} ${n===1?'training':'trainingen'}`,`${n} ${n===1?'workout':'workouts'}`);
function trainingKaart(rijen,afspraak,vandaag,taal){
 if(!rijen.length)return null;
 const {weken,laatste,gemiddeld}=trainingPerWeek(rijen,vandaag),totaal=weken.reduce((som,week)=>som+week.aantal,0);
 const kaart=(getal,zin)=>({getal,zin,grafiek:{vorm:'staaf',punten:totaal?weken.map(week=>week.aantal):[],doel:afspraak}});
 if(!totaal){const op=datumTekst(laatste,vandaag,taal);return kaart(trainingenTekst(rijen.length,taal),zeg(taal,`laatste op ${op}`,`last one on ${op}`));}
 if(gemiddeld===null)return kaart(trainingenTekst(totaal,taal),zeg(taal,'deze week','this week'));
 const periode=zeg(taal,'in 90 dagen','in 90 days');
 if(gemiddeld===0)return kaart(trainingenTekst(totaal,taal),periode);
 const zin=afspraak===null?`${trainingenTekst(totaal,taal)} ${periode}`
  :gemiddeld===afspraak?zeg(taal,'zoals afgesproken','as agreed')
  :gemiddeld>afspraak?zeg(taal,'meer dan afgesproken','more than agreed')
  :zeg(taal,`afgesproken: ${afspraak} per week`,`agreed: ${afspraak} per week`);
 return kaart(`${getalTekst(gemiddeld,taal)} per week`,zin);
}

// ---- voeding -------------------------------------------------------------------------------------------------------
// Het gemiddelde van de dagen waarop iets gelogd is. Vandaag telt niet mee, want de dag is nog niet om, tenzij het de
// enige dag is. Wie enkel calorieën logt, krijgt calorieën.
// Wat je gemiddeld per dag eet, per stof naast je doel (26/12/2026, schets van Max). Zonder doel is `doel` null.
function innameVan(rijen,doelen,vandaag){
 const {gemiddeld}=voedingGemiddeld(rijen,vandaag,PROGRESSIE_DAGEN);
 return MACROS.map(stof=>({stof,gemiddeld:gemiddeld[stof],doel:doelen[stof]===null?null:Math.round(doelen[stof])}));
}
export function voedingKaart(rijen,doelData,vandaag,taal){
 const gelogd=voedingDagenVan(rijen,vandaag,{dagen:PROGRESSIE_DAGEN}).dagen.filter(dag=>dag.gelogd),om=gelogd.filter(dag=>!dag.vandaag),dagen=om.length?om:gelogd;
 if(!dagen.length)return null;
 const doelen=voedingDoelenVan(doelData),soort=dagen.some(dag=>dag.eiwit>0)?'eiwit':'kcal',doel=doelen[soort]===null?null:Math.round(doelen[soort]);
 if(!dagen.some(dag=>dag[soort]>0))return null;
 const perWeek=new Map(wekenVan([],vandaag,{weken:WEKEN}).weken.map(week=>[week.start,[]]));
 for(const dag of dagen)perWeek.get(maandagVan(dag.datum))?.push(dag[soort]);
 let punten=[...perWeek.values()].map(waarden=>waarden.length?Math.round(gemiddelde(waarden)):0);
 // Weken voor de eerste log vallen weg, en de lopende week zolang er nog geen hele dag gelogd is.
 punten=punten.slice(punten.findIndex(p=>p>0));if(punten.at(-1)===0)punten=punten.slice(0,-1);
 const waarde=getalTekst(gemiddelde(dagen.map(dag=>dag[soort])),taal,0);
 return {getal:soort==='eiwit'?zeg(taal,`${waarde} g eiwit`,`${waarde} g protein`):`${waarde} kcal`,
  zin:zeg(taal,'gemiddeld per dag','average per day')+(doel===null?'':`, ${zeg(taal,'doel','goal')} ${getalTekst(doel,taal,0)}`),inname:innameVan(rijen,doelen,vandaag),grafiek:{vorm:'staaf',punten,doel}};
}

// ---- de zin over jou -------------------------------------------------------------------------------------------------
function zinVan({oefeningen,wegingen,training,afspraak,doelGewicht,gewichtVerborgen,langGenoeg},taal){
 const beste=grootsteGroei(oefeningen);
 if(beste){
  const {van,naar,dagen}=beste.groei,naam=oefenNaam(beste.naam);
  return {soort:'kracht',tekst:zeg(taal,
   `Je ${naam} ${isMeervoud(naam)?'gingen':'ging'} in ${periodeTekst(dagen)} van ${getalTekst(van,'nl',2)} naar ${getalTekst(naar,'nl',2)} kg.`,
   `Your ${naam} went from ${getalTekst(van,'en',2)} to ${getalTekst(naar,'en',2)} kg in ${periodeTekst(dagen,'en')}.`)};
 }
 const eerste=wegingen.punten[0],laatste=wegingen.punten.at(-1);
 let dichter=0;
 if(!gewichtVerborgen&&doelGewicht!==null&&eerste&&dagenTussen(eerste.datum,laatste.datum)>=GROEI.dagen){
  const van=rond1(eerste.gemiddelde),naar=rond1(laatste.gemiddelde),dagen=dagenTussen(eerste.datum,laatste.datum);
  dichter=rond1(Math.abs(van-doelGewicht)-Math.abs(naar-doelGewicht));
  if(dichter>=GROEI.kg){
   const gehaald=van>doelGewicht?naar<=doelGewicht:naar>=doelGewicht;
   return {soort:'gewicht',tekst:zeg(taal,
    `Je gewicht ging in ${periodeTekst(dagen)} van ${getalTekst(van)} naar ${getalTekst(naar)} kg, ${gehaald?'en je doel is gehaald':`dichter bij je doel van ${getalTekst(doelGewicht)}`}.`,
    `Your weight went from ${getalTekst(van,'en')} to ${getalTekst(naar,'en')} kg in ${periodeTekst(dagen,'en')}, ${gehaald?'and you reached your goal':`closer to your goal of ${getalTekst(doelGewicht,'en')}`}.`)};
  }
 }
 if(afspraak&&training?.gemiddeld>=afspraak){
  const n=getalTekst(training.gemiddeld,taal),gelijk=training.gemiddeld===afspraak;
  return {soort:'training',tekst:zeg(taal,`Je traint ${n} keer per week, ${gelijk?'zoals afgesproken':'meer dan afgesproken'}.`,
   `You train ${training.gemiddeld===1?'once':`${n} times`} a week, ${gelijk?'as agreed':'more than agreed'}.`)};
 }
 // Minder dan twee weken gelogd in deze 90 dagen, of het meeste ging de andere kant op: dan klopt deze zin niet, en
 // komt er geen. Na één maaltijd heeft niemand een niveau om vast te houden.
 const telt=groep=>oefeningen.filter(o=>o.groep===groep).length;
 if(!langGenoeg||telt('minder')+(dichter<=-GROEI.kg?1:0)>telt('vooruit')+telt('gelijk'))return null;
 return {soort:'niveau',tekst:zeg(taal,'Je houdt je niveau vast.','You are holding your level.')};
}

// Het begin van het laatste bericht van de coach: hele zinnen, zolang ze op een regel of twee passen.
const COACH_REGEL=140;
export function coachRegel(tekst){
 const zinnen=kap((typeof tekst==='string'?tekst:'').replace(/[*#]+/g,' '),100_000).replace(/([.!?])\s+/g,'$1\n').split('\n');
 let regel=zinnen[0];
 for(const zin of zinnen.slice(1)){if(regel.length+1+zin.length>COACH_REGEL)break;regel=`${regel} ${zin}`;}
 return kap(regel,COACH_REGEL);
}

/**
 * De hele pagina. `bronnen`:
 *   trainingen, metingen, dagboek (rijen met een gewicht)   alles van de klant
 *   voeding                                                 de laatste 90 dagen; `ooitGegeten`: is er ooit iets gelogd
 *   doelData, programmas                                    de doelenrij van vandaag en de programma's (nieuwste eerst)
 *   feedback                                                het laatste gepubliceerde bericht van de coach, of null
 * `nieuw`: nog geen training, minder dan twee wegingen en geen eten. Dan toont de app enkel het lege scherm.
 */
export function progressieStand(bronnen={},{vandaag,taal='nl',gewichtVerborgen=false}={}){
 const trainingen=lijst(bronnen.trainingen).filter(rij=>datumVan(rij)<=vandaag),voeding=lijst(bronnen.voeding);
 const wegingen=wegingenVan(bronnen,vandaag),{doelData=null,feedback=null}=bronnen;
 const regel=feedback?coachRegel(feedback.data?.text||feedback.data?.algemeen):'';
 const uit={vandaag,nieuw:!trainingen.length&&wegingen.alle.length<2&&!voeding.length&&!bronnen.ooitGegeten,
  coach:regel?{id:feedback.id,datum:feedback.log_date,regel}:null,zin:null,kaarten:{gewicht:null,kracht:null,training:null,voeding:null},gewicht_verborgen:Boolean(gewichtVerborgen)};
 if(uit.nieuw)return uit;
 const doelGewicht=doelenVan(doelData).gewicht,afspraak=workoutsPerWeek(doelData,bronnen.programmas),oefeningen=oefeningenVan(trainingen,vandaag);
 uit.kaarten={gewicht:gewichtKaart(wegingen,doelGewicht,vandaag,taal),kracht:krachtKaart(oefeningen,vandaag,taal),training:trainingKaart(trainingen,afspraak,vandaag,taal),voeding:voedingKaart(voeding,doelData,vandaag,taal)};
 const vanaf=vanafDag(vandaag),gelogd=[...trainingen.map(datumVan),...wegingen.punten.map(p=>p.datum),...voeding.map(datumVan)].filter(datum=>datum>=vanaf).sort(),eersteLog=gelogd[0]??null;
 const training=trainingen.length?trainingPerWeek(trainingen,vandaag):null;
 uit.zin=zinVan({oefeningen,wegingen,training,afspraak,doelGewicht,gewichtVerborgen,
  langGenoeg:eersteLog!==null&&dagenTussen(eersteLog,vandaag)>=GROEI.dagen},taal);
 return uit;
}
