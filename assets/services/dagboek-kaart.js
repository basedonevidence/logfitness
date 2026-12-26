// Het Dagboek als één kaart per dag (22/12/2026, versie 1.1, werklijst nrs. 14, 15 en 24).
//
// Twee dingen staan hier, zonder scherm en zonder databank, zodat elke app hetzelfde toont en de server hetzelfde
// bewaart (lib/server/log-handler.mjs, acties `dagboek-kaart` en `dagboek`):
//   1. wat er op de kaart staat: de antwoorden van die dag, wat van het toestel komt, de zeven bolletjes, en welke
//      extra vragen erbij horen;
//   2. hoe losse antwoorden in de check-in van die dag komen: enkel die velden, al de rest blijft staan.
//
// De rij in de databank verandert niet van vorm: dezelfde velden als tekst, een getal met een punt. Wie de check-in
// al las (de coach, het MDK'tje, Progressie, een app van voor versie 1.1), leest gewoon verder.
import {LogFout,controleerLog,DAGLOG_GETALLEN} from './log-regels.js';
import {GEZONDHEID_MERK} from './gezondheid-regels.js';
import {DAGBOEK_VELDEN,DAGBOEK_VRAGEN,coachVragenVan,dagboekVragenUit,vragenVoor} from './dagboek-vragen.js';

const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const leeg=waarde=>waarde===undefined||waarde===null||String(waarde).trim()==='';
const gewoonObject=waarde=>waarde!==null&&typeof waarde==='object'&&!Array.isArray(waarde);
export const dagErbij=(datum,dagen)=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+dagen);return d.toISOString().slice(0,10);};

// ---- wat van het toestel komt --------------------------------------------------------------------------------
// De server onthoudt bij de check-in wat een toestel laatst schreef (gezondheid-regels.js). Staat die waarde er nog,
// dan is ze van het toestel; paste de klant ze aan, dan is ze van hem.
const TOESTEL_VELDEN=['slaap','stappen','gewicht','rhr','hrv'],BRONNEN=['apple-gezondheid','health-connect'];
export function uitToestelVan(data){
 const merk=gewoonObject(data)&&gewoonObject(data[GEZONDHEID_MERK])?data[GEZONDHEID_MERK]:null;
 const velden=TOESTEL_VELDEN.filter(veld=>!leeg(data?.[veld])&&merk?.velden?.[veld]===String(data[veld]).trim());
 return {velden,bron:velden.length&&BRONNEN.includes(merk.bron)?merk.bron:null};
}
// Vulde de klant deze dag zelf iets in? Een dag met enkel cijfers van het toestel is niet ingevuld. Ook bruikbaar
// voor het beginscherm: een rij in de databank zegt sinds Apple Gezondheid niet meer dat er een check-in is.
export function dagIngevuld(data){
 const {velden}=uitToestelVan(data);
 return DAGBOEK_VELDEN.some(veld=>!leeg(data?.[veld])&&!velden.includes(veld));
}

// ---- de kaart --------------------------------------------------------------------------------------------------
// Zonder eigen keuze komt een vraag vanzelf op de kaart als de klant ze in 30 dagen op minstens 5 dagen zelf invulde.
export const GEBRUIK=Object.freeze({dagen:30,minstens:5});
const datumVan=rij=>String(rij?.log_date??'');
const vanafGebruik=vandaag=>dagErbij(vandaag,1-GEBRUIK.dagen);
// Vanaf welke dag de server de check-ins moet lezen voor deze kaart.
export const kaartVanaf=vandaag=>vanafGebruik(vandaag);

function gebruikteVragen(dagen,vandaag){
 const van=vanafGebruik(vandaag),perVraag=new Map(DAGBOEK_VRAGEN.map(vraag=>[vraag.id,new Set()]));
 for(const rij of dagen){
  const datum=datumVan(rij);
  if(!DATUM.test(datum)||datum<van||datum>vandaag)continue;
  const {velden}=uitToestelVan(rij.data);
  for(const vraag of DAGBOEK_VRAGEN)if(vraag.velden.some(veld=>!leeg(rij.data?.[veld])&&!velden.includes(veld)))perVraag.get(vraag.id).add(datum);
 }
 return DAGBOEK_VRAGEN.filter(vraag=>perVraag.get(vraag.id).size>=GEBRUIK.minstens).map(vraag=>vraag.id);
}

/**
 * Alles wat de app nodig heeft om de kaart van `datum` te tekenen.
 *   dagen          rijen van daily_logs: de laatste 30 dagen en de gevraagde dag
 *   doelData       de doelenrij die vandaag geldt (de vragen van de coach)
 *   eigenVragen    de lijst bij het account van de klant, of iets anders als hij nooit koos
 *   geslacht       uit "Over jou"; enkel 'man' en 'vrouw' laten een vraag weg
 *   vorigGewicht   {datum, kg} van de laatste weging voor deze dag, of null
 */
export function dagboekKaart({datum,vandaag,dagen=[],doelData=null,eigenVragen=null,geslacht=null,vorigGewicht=null,trainingGelogd=false}){
 const rijen=Array.isArray(dagen)?dagen:[],perDag=new Map(rijen.map(rij=>[datumVan(rij),rij.data]));
 const data=perDag.get(datum),toestel=uitToestelVan(data);
 const soort=['man','vrouw'].includes(geslacht)?geslacht:null,mag=new Set(vragenVoor(soort).map(vraag=>vraag.id));
 const coach=coachVragenVan(doelData).filter(id=>mag.has(id)),eigen=dagboekVragenUit(eigenVragen);
 const rest=(eigen??gebruikteVragen(rijen,vandaag)).filter(id=>mag.has(id)&&!coach.includes(id));
 return {
  datum,vandaag,
  dag:Object.fromEntries(DAGBOEK_VELDEN.filter(veld=>!leeg(data?.[veld])).map(veld=>[veld,data[veld]])),
  uit_toestel:toestel.velden,bron_toestel:toestel.bron,
  week:Array.from({length:7},(_,i)=>{const dag=dagErbij(vandaag,i-6);return {datum:dag,ingevuld:dagIngevuld(perDag.get(dag))};}),
  vorig_gewicht:vorigGewicht?{datum:vorigGewicht.datum,kg:vorigGewicht.kg}:null,
  training_gelogd:Boolean(trainingGelogd),
  vragen:[...coach.map(id=>({id,door:'coach'})),...rest.map(id=>({id,door:eigen?'eigen':'gebruik'}))],
  geslacht:soort,
 };
}

// Een kaart voor een dag die nog niet op het toestel staat, uit een kaart van een andere dag: zonder verbinding
// opent het Dagboek dan toch op vandaag, met dezelfde vragen. Wat we van die dag niet weten, is leeg; `afgeleid`
// zegt dat, want een bolletje kan dan vol zijn terwijl de antwoorden niet op dit toestel staan.
export function kaartVoorDag(kaart,datum,vandaag){
 if(kaart.datum===datum&&kaart.vandaag===vandaag)return kaart;
 const ingevuld=new Map((kaart.week||[]).map(dag=>[dag.datum,dag.ingevuld])),zelfde=kaart.datum===datum;
 const gewicht=!leeg(kaart.dag?.gewicht)?{datum:kaart.datum,kg:Number(String(kaart.dag.gewicht).replace(',','.'))}:null;
 const vorig=[gewicht,kaart.vorig_gewicht].find(weging=>weging&&Number.isFinite(weging.kg)&&weging.datum<datum)??null;
 return {
  ...kaart,datum,vandaag,
  ...(zelfde?{}:{dag:{},uit_toestel:[],bron_toestel:null,training_gelogd:false,vorig_gewicht:vorig,afgeleid:true}),
  week:Array.from({length:7},(_,i)=>{const dag=dagErbij(vandaag,i-6);return {datum:dag,ingevuld:ingevuld.get(dag)??false};}),
 };
}

// ---- losse antwoorden bewaren ------------------------------------------------------------------------------------
// Wat er staat als een antwoord niet klopt: niet wat er mis is, wel wat je moet typen.
const FOUTEN={
 gewicht:['Typ je gewicht in kg, bijvoorbeeld 81,3.','Enter your weight in kg, for example 81.3.'],
 stappen:['Typ je stappen als een getal, bijvoorbeeld 8.500.','Enter your steps as a number, for example 8,500.'],
 slaapScore:['Typ een cijfer van 0 tot 100, bijvoorbeeld 82.','Enter a number from 0 to 100, for example 82.'],
 water:['Typ je water in liter, bijvoorbeeld 1,5.','Enter your water in litres, for example 1.5.'],
 rhr:['Typ je hartslag per minuut, bijvoorbeeld 58.','Enter your heart rate per minute, for example 58.'],
 hrv:['Typ het cijfer van je horloge of ring, bijvoorbeeld 48.','Enter the number from your watch or ring, for example 48.'],
 toiletFreq:['Typ hoe vaak als een getal, bijvoorbeeld 1.','Enter how often as a number, for example 1.'],
};
const SCHAAL=['Kies een cijfer van 1 tot 10.','Choose a number from 1 to 10.'],TEKST=['Je tekst is te lang. Hou het onder 2.000 tekens.','Your text is too long. Keep it under 2,000 characters.'];
const zeg=(taal,[nl,en])=>taal==='en'?en:nl;
const foutVan=(veld,taal)=>zeg(taal,FOUTEN[veld]??(Object.hasOwn(DAGLOG_GETALLEN,veld)?SCHAAL:TEKST));

// Wat je telt, is een heel getal.
const HEEL=['stappen','toiletFreq'];
// Een antwoord zoals de check-in het altijd bewaarde: tekst, een getal met een punt. "8.500" stappen is achtduizend
// vijfhonderd, geen acht en een half.
function alsTekst(veld,waarde){
 if(!Object.hasOwn(DAGLOG_GETALLEN,veld))return String(waarde);
 const tekst=String(waarde).trim();
 if(veld==='stappen'&&/^\d{1,3}(?:[.,\s]\d{3})+$/.test(tekst))return tekst.replace(/\D/g,'');
 return tekst.replace(',','.');
}

/**
 * Kijkt losse antwoorden na. `velden`: {energie: 8, slaap: '7u10', stappen: null}. Leeg of null wist het antwoord.
 * Geeft {veld: tekst of null}, of gooit een LogFout met `veld` en een zin die zegt wat je moet typen.
 */
export function controleerDagboek(velden,{taal='nl'}={}){
 if(!gewoonObject(velden)||!Object.keys(velden).length)throw new LogFout(zeg(taal,['Er is niets om te bewaren.','There is nothing to save.']),'velden');
 const uit={};
 for(const [veld,waarde] of Object.entries(velden)){
  // Ook `_gezondheid` valt hieronder: wat een toestel schreef, houdt de server zelf bij.
  if(!DAGBOEK_VELDEN.includes(veld))throw new LogFout(zeg(taal,[`Onbekend veld: ${veld.slice(0,40)}.`,`Unknown field: ${veld.slice(0,40)}.`]),veld.slice(0,40));
  if(waarde===null||waarde===undefined||(typeof waarde==='string'&&waarde.trim()==='')){uit[veld]=null;continue;}
  if(typeof waarde!=='string'&&!Number.isFinite(waarde))throw new LogFout(foutVan(veld,taal),veld);
  const tekst=alsTekst(veld,waarde);
  if(HEEL.includes(veld)&&!/^\d+$/.test(tekst))throw new LogFout(foutVan(veld,taal),veld);
  try{controleerLog('daily_logs',{[veld]:tekst});}
  catch(fout){if(fout instanceof LogFout)throw new LogFout(foutVan(veld,taal),veld);throw fout;}
  uit[veld]=tekst;
 }
 return uit;
}

/**
 * Zet nagekeken antwoorden in de check-in van een dag. `bestaand` is wat er al staat (of null). Al de rest blijft
 * staan, ook wat een toestel schreef en het merkteken daarvan. Geeft {data, gewijzigd}; `data` is null als er niets
 * verandert, want dan hoeft er ook niets geschreven te worden.
 */
export function voegDagboekIn(bestaand,velden,{datum}){
 const data={...(gewoonObject(bestaand)?bestaand:{type:'daglog',datum})},gewijzigd=[];
 for(const [veld,nieuw] of Object.entries(velden)){
  if(nieuw===null?leeg(data[veld]):String(data[veld]??'')===nieuw)continue;
  if(nieuw===null)delete data[veld];else data[veld]=nieuw;
  gewijzigd.push(veld);
 }
 return {data:gewijzigd.length?data:null,gewijzigd};
}
