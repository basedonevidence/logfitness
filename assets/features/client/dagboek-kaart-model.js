// Het Dagboek als één kaart (22/12/2026, nummers 15, 14 en 24 van de analyse): je tikt hoe je je voelt en je bent
// klaar, de rest mag. Hier staan de regels, zonder pagina en zonder netwerk, zodat Node ze kan testen: welke stand bij
// welk cijfer hoort, welke vragen er bestaan, hoe een antwoord gelezen, bewaard en getoond wordt, en hoe de kaart eruitziet
// met wat op dit toestel nog wacht.
//
// Wat bewaard wordt, blijft wat het altijd was: tekst in dezelfde velden van `daily_logs.data`, met een punt in een
// getal ("81.3"), een duur als "7u10" en de vaste antwoorden in het Nederlands. De coach, het MDK'tje, Progressie en de
// oude apps lezen dus gewoon verder. Enkel wat de klant ziet, gaat door t() en krijgt komma's.
import {t,taal,getal,locale,meervoud} from '../../ui/taal.js';

const leeg=waarde=>waarde===undefined||waarde===null||String(waarde).trim()==='';

// --- hoe voel je je ---------------------------------------------------------------------------------------------
// Vijf standen in het veld `energie`, dat van 1 tot 10 loopt. figuur = de stand van het MDK'tje (mdktje-standen.js).
export const STANDEN=Object.freeze([
 {waarde:2,naam:'Uitgeput',figuur:'laat'},
 {waarde:4,naam:'Moe',figuur:'tussen-geeuw'},
 {waarde:6,naam:'Gaat wel',figuur:'kalm'},
 {waarde:8,naam:'Goed',figuur:'checkin-knik'},
 {waarde:10,naam:'Topfit',figuur:'record-dans'},
]);
// Een cijfer van vroeger valt tussen twee standen: het wordt naar boven afgerond (7 wordt Goed). Er verandert niets aan
// wat bewaard is, tot de klant zelf tikt.
export function standVan(energie){
 const n=leesGetal(energie);
 if(n===null)return null;
 const waarde=Math.min(10,Math.max(2,Math.ceil(n/2)*2));
 return STANDEN.find(stand=>stand.waarde===waarde);
}

// --- antwoorden lezen -------------------------------------------------------------------------------------------
// "81,3", "81.3" en 81.3 zijn hetzelfde getal. Al de rest is geen getal.
export function leesGetal(waarde){
 if(typeof waarde==='number')return Number.isFinite(waarde)?waarde:null;
 const tekst=String(waarde??'').trim().replace(',','.');
 return /^-?\d+(?:\.\d+)?$/.test(tekst)?Number(tekst):null;
}
// Een heel getal, met of zonder teken tussen de duizendtallen: "8500", "8.500", "8 500" en "8,500".
export function leesGeheel(waarde){
 const tekst=String(waarde??'').trim();
 if(/^\d{1,3}(?:[.,\s]\d{3})+$/.test(tekst))return Number(tekst.replace(/\D/g,''));
 const n=leesGetal(waarde);
 return Number.isInteger(n)?n:null;
}
// Een slaapduur in minuten: "7u10", "7 uur 10", "7u", "7,5" en "7h10". Vrije tekst van vroeger ("7u, 23u-06u") is geen
// duur en blijft staan zoals ze geschreven is.
export function leesSlaap(waarde){
 const deel=String(waarde??'').trim().toLowerCase().match(/^(\d{1,2})(?:[.,](\d+))?(?:(?:\s*(?:u(?:ur)?|h(?:ours?)?)\s*|\s+)(?:(\d{1,2})\s*(?:m(?:in(?:uten)?)?)?)?)?$/);
 if(!deel||(deel[2]&&deel[3]))return null;
 const minuten=Math.round((Number(`${deel[1]}.${deel[2]||0}`))*60)+Number(deel[3]||0);
 return Number(deel[3]||0)>59||minuten>24*60?null:minuten;
}
// Zoals het toestel en de schermafbeelding het ook bewaren: 430 wordt "7u10".
export const slaapTekst=minuten=>`${Math.floor(minuten/60)}u${String(minuten%60).padStart(2,'0')}`;

// --- de vragen --------------------------------------------------------------------------------------------------
// id      de naam in het contract (`vragen`, `dagboek_vragen`)
// groep   de kop in "Wat wil je bijhouden?", naam = het woord op de knop daar
// rij     het woord op de kaart (als dat meer moet zeggen dan de knop)
// vraag   de titel van het blad, zo geschreven dat ze ook klopt voor een dag van vorige week; zonder vraag: het woord
// velden  wat er bewaard wordt. soort: schaal (1 tot 10), keuze, getal, geheel, slaap of tekst; fout = wat er staat als
//         het niet klopt: dat zegt wat je moet typen, niet wat er mis is.
export const VASTE_VRAGEN=Object.freeze([
 {id:'slaap',naam:'Slaap',vraag:'Hoe lang heb je geslapen?',velden:[{veld:'slaap',soort:'slaap',fout:'Typ je slaap in uren en minuten, bijvoorbeeld 7 en 10.'}]},
 {id:'stappen',naam:'Stappen',vraag:'Hoeveel stappen zette je?',velden:[{veld:'stappen',soort:'geheel',min:0,max:200000,label:'Stappen',voorbeeld:'bv. 8.500',fout:'Typ je stappen als een getal, bijvoorbeeld 8.500.'}]},
 {id:'gewicht',naam:'Gewicht',velden:[{veld:'gewicht',soort:'getal',min:20,max:400,label:'Gewicht',eenheid:'kg',voorbeeld:'bv. 76,5',fout:'Typ je gewicht in kg, bijvoorbeeld 81,3.'}]},
]);
export const COACH_VRAAG=Object.freeze({id:'notities',naam:'Iets voor je coach',velden:[{veld:'notities',soort:'tekst',lang:true,label:'Iets voor je coach'}]});
export const EXTRA_VRAGEN=Object.freeze([
 {id:'stemming',groep:'Hoofd',naam:'Stemming',velden:[{veld:'stemming',soort:'schaal',laag:'slecht',hoog:'top'}]},
 {id:'stress',groep:'Hoofd',naam:'Stress',velden:[{veld:'stress',soort:'schaal',laag:'geen',hoog:'heel veel'}]},
 {id:'inslapen',groep:'Slaap',naam:'Inslapen',vraag:'Hoe lang duurde inslapen?',velden:[{veld:'inslapen',soort:'keuze',keuzes:['Minder dan 15 minuten','15 tot 30 minuten','Meer dan 30 minuten','Uren wakker gelegen']}]},
 {id:'doorslapen',groep:'Slaap',naam:'Doorslapen',vraag:'Heb je doorgeslapen?',velden:[{veld:'doorslapen',soort:'keuze',keuzes:['Niet wakker geworden','1x kort wakker','Meermaals wakker','Lang wakker gelegen']}]},
 {id:'wakker',groep:'Slaap',naam:'Wakker worden',vraag:'Hoe werd je wakker?',velden:[{veld:'wakker',soort:'keuze',keuzes:['Energiek zonder alarm','Energiek met alarm','Suf','Meerdere alarms en koffie nodig']}]},
 {id:'slaapScore',groep:'Slaap',naam:'Slaapscore',uitleg:'Het cijfer van je ring, horloge of slaapapp.',velden:[{veld:'slaapScore',soort:'getal',min:0,max:100,label:'Slaapscore',voorbeeld:'bv. 82',fout:'Typ een cijfer van 0 tot 100, bijvoorbeeld 82.'}]},
 {id:'water',groep:'Lichaam',naam:'Water',vraag:'Hoeveel water dronk je?',velden:[{veld:'water',soort:'getal',min:0,max:20,label:'Water',eenheid:'liter',voorbeeld:'bv. 1,5',fout:'Typ je water in liter, bijvoorbeeld 1,5.'}]},
 {id:'honger',groep:'Lichaam',naam:'Honger',vraag:'Had je honger? Zo ja, wanneer?',velden:[{veld:'honger',soort:'tekst',label:'Honger',voorbeeld:"Vooral 's avonds"}]},
 {id:'spierherstel',groep:'Lichaam',naam:'Spierherstel',velden:[{veld:'spierherstel',soort:'schaal',laag:'veel pijn',hoog:'fris'}]},
 {id:'stoelgang',groep:'Lichaam',naam:'Stoelgang',velden:[
  {veld:'toiletFreq',soort:'geheel',min:0,max:50,kop:'Hoe vaak ging je naar het toilet?',label:'Hoe vaak ging je naar het toilet?',eenheid:'keer',voorbeeld:'bv. 1',fout:'Typ hoe vaak als een getal, bijvoorbeeld 1.'},
  {veld:'bristol',soort:'keuze',kop:'Hoe zag het eruit?',uitleg:'Type 3 en 4 zijn normaal.',keuzes:['Type 1 - harde keuteltjes','Type 2 - knobbelige worst','Type 3 - worst met barsten','Type 4 - gladde slang (ideaal)','Type 5 - zachte stukjes','Type 6 - pluizig','Type 7 - waterig']}]},
 {id:'morningWood',groep:'Lichaam',naam:'Ochtenderectie',vraag:'Had je een ochtenderectie?',nietVoor:'vrouw',velden:[{veld:'morningWood',soort:'keuze',keuzes:['Ja','Nee','Soms']}]},
 {id:'cyclus',groep:'Lichaam',naam:'Cyclus',nietVoor:'man',velden:[{veld:'cyclus',soort:'tekst',label:'Cyclus',voorbeeld:'Dag 14, ovulatie'}]},
 {id:'rhr',groep:'Hartslag',naam:'In rust',rij:'Hartslag in rust',uitleg:'Het cijfer van je horloge of ring.',velden:[{veld:'rhr',soort:'getal',min:20,max:250,label:'Hartslag in rust',eenheid:'per minuut',voorbeeld:'bv. 58',fout:'Typ je hartslag per minuut, bijvoorbeeld 58.'}]},
 {id:'hrv',groep:'Hartslag',naam:'Variatie (HRV)',rij:'Hartslagvariatie',uitleg:'Op je horloge of ring heet dat HRV.',velden:[{veld:'hrv',soort:'getal',min:0,max:400,label:'Hartslagvariatie',eenheid:'ms',voorbeeld:'bv. 48',fout:'Typ het cijfer van je horloge of ring, bijvoorbeeld 48.'}]},
 {id:'training',groep:'Training',naam:'Iets anders dan je schema',rij:'Training',vraag:'Heb je getraind?',velden:[
  {veld:'training',soort:'keuze',keuzes:['Ja, krachttraining','Ja, cardio','Ja, andere sport','Nee, rustdag','Nee, geen tijd of energie']},
  // Enkel na een "Ja". Wat er al staat, blijft bewaard als het antwoord een "Nee" wordt.
  {veld:'trainingDetails',soort:'tekst',lang:true,kop:'Wat heb je gedaan?',label:'Wat heb je gedaan?',als:{veld:'training',begint:'Ja'}}]},
]);
export const GROEPEN=Object.freeze(['Hoofd','Slaap','Lichaam','Hartslag','Training']);
const EXTRA_OP_ID=new Map(EXTRA_VRAGEN.map(vraag=>[vraag.id,vraag]));
export const vraagVan=id=>EXTRA_OP_ID.get(id)||VASTE_VRAGEN.find(vraag=>vraag.id===id)||(id===COACH_VRAAG.id?COACH_VRAAG:null);
export const rijNaam=vraag=>t(vraag.rij||vraag.naam);
export const bladTitel=vraag=>t(vraag.vraag||vraag.rij||vraag.naam);

// Geldt deze vraag voor deze klant? Een ochtenderectie vraag je niet aan een vrouw, een cyclus niet aan een man. Is het
// geslacht niet gekend, dan mag de klant zelf kiezen.
export const geldtVoor=(vraag,geslacht)=>!vraag.nietVoor||vraag.nietVoor!==geslacht;
// De keuzes in "Wat wil je bijhouden?", per groep.
export const keuzesPerGroep=geslacht=>GROEPEN.map(groep=>({groep,vragen:EXTRA_VRAGEN.filter(vraag=>vraag.groep===groep&&geldtVoor(vraag,geslacht))})).filter(deel=>deel.vragen.length);

// De extra rijen op de kaart, in de volgorde van de server (`vragen`: eerst die van de coach), zonder wat voor deze klant
// niet geldt en zonder de vraag naar een training als er al een training gelogd is. door = coach, eigen of gebruik.
export function extraRijen(kaart){
 return (Array.isArray(kaart?.vragen)?kaart.vragen:[]).filter(v=>v&&EXTRA_OP_ID.has(v.id)).map(v=>({...EXTRA_OP_ID.get(v.id),door:v.door}))
  .filter(vraag=>geldtVoor(vraag,kaart.geslacht)&&!(vraag.id==='training'&&kaart.training_gelogd));
}
const opVolgorde=ids=>EXTRA_VRAGEN.map(vraag=>vraag.id).filter(id=>ids.includes(id));
// De klant tikt een vraag aan of uit. eigen = de lijst die hij eerder zelf bewaarde (null: nog nooit een keuze). Zonder
// eigen lijst begint ze met wat er nu op de kaart staat, behalve wat de coach vraagt: dat is de keuze van de coach.
// Geeft de volledige nieuwe lijst terug, in de vaste volgorde.
export function wisselVraag({eigen,vragen,id}){
 const lijst=Array.isArray(eigen)?eigen:(vragen||[]).filter(v=>v.door!=='coach').map(v=>v.id);
 return opVolgorde(lijst.includes(id)?lijst.filter(v=>v!==id):[...lijst,id]);
}
// Wat er na die keuze op de kaart staat, zoals de server het zou geven: eerst alles van de coach, dan de eigen lijst.
export function vragenNaKeuze({eigen,vragen}){
 const coach=(vragen||[]).filter(v=>v.door==='coach').map(v=>v.id);
 return [...opVolgorde(coach).map(id=>({id,door:'coach'})),...opVolgorde(eigen).filter(id=>!coach.includes(id)).map(id=>({id,door:'eigen'}))];
}

// --- tonen ------------------------------------------------------------------------------------------------------
export function toonSlaap(waarde){
 const minuten=leesSlaap(waarde);
 if(minuten===null)return String(waarde??'').trim();
 const u=Math.floor(minuten/60),m=minuten%60;
 return m?t('{u} u {m}',{u,m:String(m).padStart(2,'0')}):t('{u} u',{u});
}
// Een getal met de komma van de taal en hoogstens twee cijfers erna. Vrije tekst van vroeger blijft wat ze was.
export function toonGetal(waarde,eenheid=''){
 const n=leesGetal(waarde);
 const tekst=n===null?String(waarde??'').trim():getal(n,{maximumFractionDigits:2});
 return eenheid?`${tekst} ${t(eenheid)}`:tekst;
}
// Een vast antwoord zoals de klant het leest. Bewaard blijft het zoals het altijd was ("Type 4 - gladde slang (ideaal)").
export const toonKeuze=waarde=>t(String(waarde).trim()).replace(' - ',': ');
// Wat er rechts op een rij staat. Leeg = nog niets ingevuld.
export function toonVeld(veld,waarde){
 if(leeg(waarde))return '';
 if(veld.soort==='slaap')return toonSlaap(waarde);
 if(veld.soort==='schaal'){const n=leesGetal(waarde);return n===null?String(waarde).trim():t('{n} op 10',{n:getal(n,{maximumFractionDigits:1})});}
 if(veld.soort==='keuze')return toonKeuze(waarde);
 if(veld.soort==='getal'||veld.soort==='geheel'){
  if(veld.veld==='toiletFreq'){const n=leesGetal(waarde);return n===null?String(waarde).trim():meervoud(n,'1 keer','{n} keer');}
  return toonGetal(waarde,veld.eenheid);
 }
 return String(waarde).trim();
}
// Eender welk veld van een bewaarde dag, ook van voor de kaart: het eten en de helderheid vroeg het oude formulier.
const VELD_OP_NAAM=new Map([...VASTE_VRAGEN,...EXTRA_VRAGEN].flatMap(vraag=>vraag.velden).map(veld=>[veld.veld,veld]));
VELD_OP_NAAM.set('helderheid',{veld:'helderheid',soort:'schaal'});
export const toonOud=(naam,waarde)=>toonVeld(VELD_OP_NAAM.get(naam)||{veld:naam,soort:'tekst'},waarde);
// "Type 4 - gladde slang (ideaal)" is te lang voor een rij: daar staat enkel het type.
const kortType=waarde=>{const type=String(waarde).match(/^type\s*(\d)/i);return type?t('type {n}',{n:type[1]}):toonKeuze(waarde);};
const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);
export const isBeantwoord=(vraag,dag)=>vraag.velden.some(veld=>!leeg(dag?.[veld.veld]));
// Eén rij van de kaart: het woord, wat er klein onder staat, en rechts het antwoord of wat je kunt doen (vulIn).
//  - wat je zelf schreef, staat onder het woord: rechts is er geen plaats voor een zin;
//  - klein eronder staat waar een cijfer vandaan komt, of dat je coach het vraagt;
//  - bij een leeg gewicht staat het vorige, tenzij de klant zijn gewicht liever niet ziet (gewichtVerborgen).
export function rijVan(vraag,kaart,{gewichtVerborgen=false}={}){
 const dag=kaart?.dag||{},velden=vraag.velden,naam=rijNaam(vraag);
 const van=vraag.door==='coach'?t('Gevraagd door je coach'):'';
 if(velden[0].soort==='tekst'){
  const tekst=leeg(dag[velden[0].veld])?'':String(dag[velden[0].veld]).trim();
  return {id:vraag.id,naam,onder:tekst||van,eigenTekst:!!tekst,waarde:'',vulIn:tekst?'':vraag.id===COACH_VRAAG.id?t('Schrijf'):t('Vul in')};
 }
 const delen=velden.filter(veld=>veld.soort!=='tekst'&&!leeg(dag[veld.veld])).map(veld=>veld.veld==='bristol'?kortType(dag.bristol):toonVeld(veld,dag[veld.veld]));
 const waarde=vraag.id==='stoelgang'?hoofdletter(delen.join(', ')):delen.join(', ');
 const extra=velden.find(veld=>veld.soort==='tekst'&&!leeg(dag[veld.veld])&&geldtVeld(veld,dag));
 const vorig=vraag.id==='gewicht'&&!waarde&&!gewichtVerborgen&&kaart?.vorig_gewicht&&leesGetal(kaart.vorig_gewicht.kg)!==null?t('Vorige keer {kg} kg',{kg:toonGetal(kaart.vorig_gewicht.kg)}):'';
 return {id:vraag.id,naam,onder:extra?String(dag[extra.veld]).trim():bronTekst(kaart,velden.map(veld=>veld.veld))||van||vorig,eigenTekst:!!extra,waarde,vulIn:waarde?'':t('Vul in')};
}
// Een veld dat pas geldt na een bepaald antwoord ("Wat heb je gedaan?" na een Ja).
export const geldtVeld=(veld,dag)=>!veld.als||String(dag?.[veld.als.veld]??'').startsWith(veld.als.begint);

const alsDatum=iso=>new Date(`${iso}T12:00:00Z`);
// "dinsdag 22 december", voor in een zin; het jaar staat er enkel bij als het niet dat van vandaag is.
export function dagInZin(iso,vandaag=iso){
 return new Intl.DateTimeFormat(locale(),{weekday:'long',day:'numeric',month:'long',...(String(iso).slice(0,4)===String(vandaag).slice(0,4)?{}:{year:'numeric'}),timeZone:'UTC'}).format(alsDatum(iso));
}
// "Dinsdag 22 december", als titel.
export const toonDag=(iso,vandaag=iso)=>hoofdletter(dagInZin(iso,vandaag));
// "15 december", voor in een zin.
export function toonDatum(iso,vandaag=iso){
 return new Intl.DateTimeFormat(locale(),{day:'numeric',month:'long',...(String(iso).slice(0,4)===String(vandaag).slice(0,4)?{}:{year:'numeric'}),timeZone:'UTC'}).format(alsDatum(iso));
}
// "di" boven een bolletje.
export const korteWeekdag=iso=>new Intl.DateTimeFormat(locale(),{weekday:'short',timeZone:'UTC'}).format(alsDatum(iso)).replace('.','').slice(0,taal()==='nl'?2:3).toLowerCase();

// --- bewaren ----------------------------------------------------------------------------------------------------
// Maakt van wat er getypt is de tekst die bewaard wordt. {waarde} klopt (null wist het veld), {fout} zegt wat je moet doen.
export function waardeUitInvoer(veld,invoer){
 if(veld.soort==='slaap'){
  const uur=String(invoer?.uur??'').trim(),min=String(invoer?.min??'').trim();
  if(!uur&&!min)return {waarde:null};
  // "7,5" of "7u10" in het vak van de uren is ook duidelijk.
  if(uur&&!min&&!/^\d+$/.test(uur)){const minuten=leesSlaap(uur);return minuten===null?{fout:veld.fout}:{waarde:slaapTekst(minuten)};}
  const u=uur?Number(uur):0,m=min?Number(min):0;
  if(!/^\d*$/.test(uur)||!/^\d*$/.test(min)||m>59||u*60+m>24*60||u*60+m===0)return {fout:veld.fout};
  return {waarde:slaapTekst(u*60+m)};
 }
 if(leeg(invoer))return {waarde:null};
 if(veld.soort==='getal'||veld.soort==='geheel'){
  const n=veld.soort==='geheel'?leesGeheel(invoer):leesGetal(invoer);
  return n===null||n<veld.min||n>veld.max?{fout:veld.fout}:{waarde:String(n)};
 }
 return {waarde:String(invoer).trim().slice(0,2000)};
}

// --- de kaart van een dag ---------------------------------------------------------------------------------------
// De kalenderdag van het toestel, niet die van een server in een andere tijdzone.
export const dagVanToestel=(nu=new Date())=>`${nu.getFullYear()}-${String(nu.getMonth()+1).padStart(2,'0')}-${String(nu.getDate()).padStart(2,'0')}`;
export const isDatum=waarde=>typeof waarde==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(waarde)&&!Number.isNaN(+alsDatum(waarde))&&alsDatum(waarde).toISOString().slice(0,10)===waarde;
export function dagErbij(iso,n){const d=alsDatum(iso);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export const zevenDagen=vandaag=>Array.from({length:7},(_,i)=>dagErbij(vandaag,i-6));

// De kaart als er niets van de server is en ook geen kopie op het toestel: leeg, maar je kunt ze gewoon invullen.
export const legeKaart=({datum,vandaag})=>({datum,vandaag,dag:{},uit_toestel:[],bron_toestel:null,week:zevenDagen(vandaag).map(dag=>({datum:dag,ingevuld:false})),vorig_gewicht:null,training_gelogd:false,vragen:[],geslacht:null});
// Een dag telt als ingevuld zodra er iets staat dat niet van het toestel komt (contract C1).
export const isIngevuld=(dag,uitToestel=[])=>Object.entries(dag||{}).some(([veld,waarde])=>!veld.startsWith('_')&&veld!=='type'&&veld!=='datum'&&!uitToestel.includes(veld)&&!leeg(waarde));

// Legt wat op dit toestel nog wacht over de kaart van de server. perDag: {datum: {veld: waarde}}, waarbij null het veld
// wist. Een veld dat je zelf aanpaste, is niet meer "uit Apple Gezondheid".
export function metWachtendeVelden(kaart,perDag={}){
 const eigen=perDag[kaart.datum]||{},dag={...(kaart.dag||{})};
 for(const [veld,waarde] of Object.entries(eigen)){if(leeg(waarde))delete dag[veld];else dag[veld]=waarde;}
 const uitToestel=(kaart.uit_toestel||[]).filter(veld=>!(veld in eigen));
 const week=(kaart.week||[]).map(cel=>{
  if(cel.datum===kaart.datum&&Object.keys(eigen).length)return {...cel,ingevuld:isIngevuld(dag,uitToestel)};
  return !cel.ingevuld&&isIngevuld(perDag[cel.datum]||{})?{...cel,ingevuld:true}:cel;
 });
 return {...kaart,dag,uit_toestel:uitToestel,week};
}
// Waar een cijfer van het toestel vandaan komt.
export function bronTekst(kaart,velden){
 if(!velden.some(veld=>(kaart?.uit_toestel||[]).includes(veld)))return '';
 return kaart.bron_toestel==='health-connect'?t('Uit Health Connect'):kaart.bron_toestel==='apple-gezondheid'?t('Uit Apple Gezondheid'):t('Van je toestel');
}

// --- een concept van het oude formulier ---------------------------------------------------------------------------
// Tot 22/12/2026 bewaarde de pagina elke toets als concept in de browser, tot je op Versturen tikte. Wat zo is blijven
// liggen, komt in de wachtrij. Alleen velden waar voor die dag nog niets staat: een later antwoord wordt nooit overschreven.
const OUDE_VELDEN=Object.freeze(['gewicht','slaap','slaapScore','stappen','training','trainingDetails','energie','stemming','stress','ontbijt','lunch','diner','tussendoor','water','spierherstel','hrv','rhr','inslapen','doorslapen','wakker','helderheid','honger','bristol','toiletFreq','morningWood','cyclus','notities']);
export function veldenUitConcept(payload,dag){
 const bron=payload&&typeof payload==='object'&&!Array.isArray(payload)?payload:{};
 return Object.fromEntries(OUDE_VELDEN.filter(veld=>(typeof bron[veld]==='string'||typeof bron[veld]==='number')&&!leeg(bron[veld])&&leeg(dag?.[veld])).map(veld=>[veld,String(bron[veld]).trim().slice(0,2000)]));
}
