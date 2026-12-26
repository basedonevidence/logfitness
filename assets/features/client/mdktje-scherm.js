// Jouw MDK’tje: een schermafbeelding van een andere app overnemen (27/11/2026, wens van Maxime).
// Gedeeld door de serverroute, de chat in de app en de tests. Geen DOM en geen netwerk.
//
// Een klant stuurt een schermafbeelding van een voedingsapp, van Apple Gezondheid, Garmin, Fitbit, Strava of een
// weegschaalapp. Wie de foto bekijkt (vraag-foto.mjs) geeft dan niet alleen een beschrijving terug, maar ook de
// gegevens zelf, zoals ze op het scherm staan. De server kijkt ze hier na en maakt er voorstellen van; de app toont
// elk voorstel als kaart en pas de tik van de klant op Bewaren zet iets in zijn logboek, langs de gewone weg van de
// app. Wat op het scherm staat, wordt letterlijk overgenomen. Eén uitzondering sinds 27/11/2026 (wens van Maxime na
// zijn eerste proef): de voedingswaarden van een product die niet op het scherm staan (veel dagboeken tonen per
// product alleen kcal), worden geschat zoals bij een maaltijdfoto. Wat geschat is, staat in `geschat` van het
// product, wordt zo getoond op de kaart en gaat als schatting het logboek in. Al de rest blijft: niets schatten.
//
// Waar het naartoe gaat:
//  - voeding  -> het voedingslogboek (nutrition_logs), één maaltijd per soort maaltijd op het scherm;
//  - dag      -> de check-in van die dag (daily_logs): gewicht, stappen, slaap, slaap-score, rusthartslag, HRV.
//                Alleen deze velden worden gezet; de rest van een bestaande check-in blijft staan;
//  - meting   -> een meting (body_metrics) als het scherm ook een vetpercentage of spiermassa toont;
//  - training -> het trainingslogboek (workout_logs), zonder schema.
// Al de rest (verbrande calorieën, VO2max, ...) heeft in de app geen plaats: dat staat op de kaart onder
// "Ook op het scherm" en gaat alleen mee in het antwoord.
import {MEAL_TYPES} from './meal-review-model.js';

export const SCHERM_GRENZEN=Object.freeze({producten:30,metingen:14,oefeningen:20,sets:12,naamTekens:120,overig:8,dagenTerug:400,tekstTekens:1100,onleesbaarTekens:300});
export const SCHERM_DELEN=Object.freeze(['voeding','dag','meting','training']);
export const SCHERM_BRON='schermafbeelding';
// De bron van een product in het voedingslogboek (de voedingspagina toont er "Schermafbeelding" bij).
export const SCHERM_ITEM_BRON='scherm';
const METING_SOORTEN=['gewicht','vetpercentage','spiermassa','stappen','slaap','slaapscore','rusthartslag','hrv','anders'];

// Het deel van het antwoord van wie de foto bekijkt dat over een schermafbeelding gaat. Alles is tekst: een leeg
// veld is een lege tekst. Zo hoeft het model nooit een getal te verzinnen voor iets dat er niet staat.
const tekstVeld={type:'string'},lijst=items=>({type:'array',items});
const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
export const SCHERM_SCHEMA=Object.freeze(object({
 app:tekstVeld,datum:tekstVeld,datum_tekst:tekstVeld,
 voeding:lijst(object({naam:tekstVeld,hoeveelheid:tekstVeld,maaltijd:{type:'string',enum:['',...MEAL_TYPES]},kcal:tekstVeld,eiwit:tekstVeld,kh:tekstVeld,vet:tekstVeld,vezels:tekstVeld,schatting:object({kcal:tekstVeld,eiwit:tekstVeld,kh:tekstVeld,vet:tekstVeld,vezels:tekstVeld})})),
 metingen:lijst(object({soort:{type:'string',enum:METING_SOORTEN},naam:tekstVeld,waarde:tekstVeld,eenheid:tekstVeld})),
 training:object({naam:tekstVeld,duur_min:tekstVeld,afstand_km:tekstVeld,oefeningen:lijst(object({naam:tekstVeld,sets:lijst(object({herhalingen:tekstVeld,kg:tekstVeld}))}))}),
 onleesbaar:tekstVeld,
}));

// Wat het model erbij krijgt over een schermafbeelding (deel van FOTO_OPDRACHT in mdktje-foto.js).
export const SCHERM_OPDRACHT=`Een schermafbeelding (soort "scherm"):
- Is de foto een schermafbeelding van een app of een website (je ziet knoppen, een menu, een statusbalk, lijsten of grafieken), of een foto van het scherm van een telefoon of smartwatch, kies dan altijd "scherm", ook als er eten, een training of een lichaam op te zien is. Een foto van het schermpje van een fitnesstoestel blijft "training".
- Vul bij "scherm" het veld scherm in met wat er op het scherm staat. Neem elk getal letterlijk over. Schat niets, reken niets om en vul niets aan dat er niet staat. Wat er niet staat of wat je niet zeker kan lezen, laat je leeg (""). De enige uitzondering is het veld schatting van een product (zie voeding).
- Schrijf een getal als cijfers met een punt als decimaalteken, zonder eenheid en zonder scheidingsteken voor duizendtallen: "8.532 stappen" wordt "8532", "82,4 kg" wordt "82.4".
- app: de naam van de app als die te zien of duidelijk herkenbaar is, anders "".
- datum: de dag waarover de gegevens gaan, als JJJJ-MM-DD, alleen als het scherm een datum toont of een woord als Vandaag of Gisteren (je krijgt de datum van vandaag mee). Staat er geen dag op het scherm, of toont het scherm meerdere dagen (een week, een grafiek), laat datum dan leeg. datum_tekst: de datum letterlijk zoals ze op het scherm staat.
- voeding: één regel per product of gerecht: naam, hoeveelheid zoals ze er staat (bijvoorbeeld "150 g" of "2 stuks"), de maaltijd waaronder het staat (ontbijt, lunch, diner of snack; anders ""), en kcal, eiwit, kh (koolhydraten), vet en vezels in gram zoals ze bij dat product staan. Dagtotalen en doelen zijn geen product: neem ze niet op.
- voeding, het veld schatting: vul dit bij elk product altijd volledig in met je beste schatting van kcal, eiwit, kh, vet en vezels (gram) voor dat product in die hoeveelheid, zoals je een maaltijd op een foto zou schatten uit de naam en de hoeveelheid. Staat er geen hoeveelheid, ga dan uit van één gewone portie. Staan de kcal van het product op het scherm, laat je schatting daar dan bij passen (eiwit en koolhydraten 4 kcal per gram, vet 9). De velden kcal, eiwit, kh, vet en vezels zelf blijven alleen wat er op het scherm staat: zet daar nooit een schatting in.
- metingen: één regel per cijfer over gezondheid of beweging. soort is gewicht (in kg), vetpercentage, spiermassa (in kg), stappen, slaap (de slaapduur als uren:minuten, bijvoorbeeld "7:32"), slaapscore, rusthartslag, hrv of anders. Bij "anders" geef je in naam wat het is (bijvoorbeeld "actieve calorieën"). eenheid: de eenheid zoals ze op het scherm staat.
- training: de naam van de training of de sport, de duur in minuten (duur_min), de afstand in kilometer (afstand_km) en per oefening de sets met herhalingen en kg zoals ze er staan. Staat er geen training op het scherm, laat dan alles leeg.
- onleesbaar: zeg in één korte zin wat er op het scherm staat maar wat je niet kan lezen (afgesneden, te klein, wazig). Kan je alles lezen, laat dit dan leeg.
- Is de foto geen schermafbeelding, laat dan alle velden van scherm leeg.`;

const tekst=(waarde,max=SCHERM_GRENZEN.naamTekens)=>String(waarde??'').replace(/[\[\]]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
// Een getal zoals het model het moet schrijven ("82.4", "8532"). Een komma als decimaalteken mag ook. Al de rest
// (een eenheid erbij, een bereik, een scheidingsteken voor duizendtallen) is geen getal: dan blijft het veld leeg.
// Hoogstens twee cijfers na de punt: "8.532" is op een Nederlands scherm achtduizend en geen acht komma vijf.
export function leesGetal(waarde,{min=0,max=Infinity,geheel=false}={}){
 const ruw=String(waarde??'').trim().replace(/^(\d+),(\d{1,2})$/,'$1.$2');
 if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(ruw))return null;
 const getal=Number(ruw);
 if(!Number.isFinite(getal)||getal<min||getal>max||(geheel&&!Number.isInteger(getal)))return null;
 return getal;
}
// De slaapduur "7:32" in minuten, of null.
export function leesDuur(waarde){
 const m=/^(\d{1,2}):([0-5]\d)$/.exec(String(waarde??'').trim());if(!m)return null;
 const minuten=Number(m[1])*60+Number(m[2]);
 return minuten>0&&minuten<=24*60?minuten:null;
}
export const duurTekst=minuten=>`${Math.floor(minuten/60)}u${String(minuten%60).padStart(2,'0')}`;
// Het aantal gram uit een hoeveelheid zoals ze op het scherm staat ("150 g", "1 portie (30 g)"). Staat er geen
// gram of milliliter bij, dan is er geen: de app toont dan de hoeveelheid zelf.
export function gramUit(hoeveelheid){
 const m=/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gram|ml)\b/i.exec(String(hoeveelheid??''));if(!m)return null;
 return leesGetal(m[1].replace(',','.'),{min:0.1,max:50000});
}
const isDatum=waarde=>/^\d{4}-\d{2}-\d{2}$/.test(String(waarde??''))&&!Number.isNaN(Date.parse(`${waarde}T12:00:00Z`))&&new Date(`${waarde}T12:00:00Z`).toISOString().slice(0,10)===waarde;
// De dag waar de gegevens bij horen: alleen een echte datum die niet in de toekomst ligt en niet te ver terug.
// Al de rest is "weet ik niet": dan vraagt de kaart het aan de klant.
export function schermDatum(datum,vandaag){
 if(!isDatum(datum)||!isDatum(vandaag)||datum>vandaag)return '';
 const dagen=Math.round((Date.parse(`${vandaag}T12:00:00Z`)-Date.parse(`${datum}T12:00:00Z`))/86400000);
 return dagen<=SCHERM_GRENZEN.dagenTerug?datum:'';
}

const NUTRIENTEN=[['kcal',15000],['eiwit',1000],['kh',2000],['vet',1000],['vezels',300]];
const DAG_VELDEN=Object.freeze({
 gewicht:{soort:'gewicht',min:20,max:400,label:'Gewicht',eenheid:'kg'},
 stappen:{soort:'stappen',min:0,max:200000,geheel:true,label:'Stappen',eenheid:''},
 slaap:{soort:'slaap',label:'Slaap',eenheid:''},
 slaapScore:{soort:'slaapscore',min:0,max:100,label:'Slaap-score',eenheid:''},
 rhr:{soort:'rusthartslag',min:25,max:150,label:'Rusthartslag',eenheid:'bpm'},
 hrv:{soort:'hrv',min:1,max:300,label:'HRV',eenheid:'ms'},
});
const METING_VELDEN=Object.freeze({
 weight:{soort:'gewicht',min:20,max:400,label:'Gewicht',eenheid:'kg'},
 fat_pct:{soort:'vetpercentage',min:3,max:60,label:'Vet %',eenheid:'%'},
 muscle:{soort:'spiermassa',min:20,max:100,label:'Spiermassa',eenheid:'kg'},
});
export const SCHERM_VELDEN=Object.freeze({dag:DAG_VELDEN,meting:METING_VELDEN});
const KG=/^(?:kg|kilo|kilogram)?$/i;
// De grenzen per soort meting: een waarde daarbuiten is geen voorstel en staat bij "ook op het scherm".
const GRENS=Object.fromEntries([...Object.values(DAG_VELDEN),...Object.values(METING_VELDEN)].filter(veld=>veld.soort!=='slaap').map(veld=>[veld.soort,{min:veld.min,max:veld.max,geheel:veld.geheel===true}]));

// Maakt van wat het model op het scherm las de voorstellen voor de app. Geeft {acties,overig,onleesbaar}.
// Alles wat de controle niet doorstaat valt weg; valt er van een product of een set iets weg, dan staat dat in
// `onleesbaar`, zodat de klant weet dat hij het zelf moet nakijken.
export function schermVoorstellen(scherm,vandaag){
 const leeg={acties:[],overig:[],onleesbaar:''};
 if(!scherm||typeof scherm!=='object'||Array.isArray(scherm))return leeg;
 const app=tekst(scherm.app,60),datum=schermDatum(scherm.datum,vandaag),datumTekst=tekst(scherm.datum_tekst,60);
 const basis={soort:'overname',...(app?{app}:{}),datum,...(datumTekst?{datumTekst}:{}),stand:'open'};
 const acties=[],overig=[],gemist=[];

 // Voeding: een product telt als het een naam heeft en minstens zijn kcal of één macro leesbaar of geschat is.
 const items=[];
 for(const rij of (Array.isArray(scherm.voeding)?scherm.voeding:[]).slice(0,SCHERM_GRENZEN.producten)){
  const naam=tekst(rij?.naam);if(!naam)continue;
  const item={naam},hoeveelheid=tekst(rij.hoeveelheid,60),gram=gramUit(hoeveelheid);
  if(hoeveelheid)item.hoeveelheid=hoeveelheid;
  if(gram!==null)item.gram=gram;
  if(MEAL_TYPES.includes(rij.maaltijd))item.maaltijd=rij.maaltijd;
  for(const [veld,max] of NUTRIENTEN){const getal=leesGetal(rij[veld],{max});if(getal!==null)item[veld]=getal;}
  // Wat niet bij het product op het scherm staat, komt uit de schatting van het model en wordt zo gemerkt.
  const schatting=rij.schatting&&typeof rij.schatting==='object'?rij.schatting:{},geschat=[];
  for(const [veld,max] of NUTRIENTEN){if(item[veld]!==undefined)continue;const getal=leesGetal(schatting[veld],{max});if(getal!==null){item[veld]=getal;geschat.push(veld);}}
  if(geschat.length)item.geschat=geschat;
  if(NUTRIENTEN.some(([veld])=>item[veld]!==undefined))items.push(item);else gemist.push(naam);
 }
 if(items.length)acties.push({...basis,deel:'voeding',items});

 // Metingen: per soort telt de eerste leesbare waarde. Een gewicht in een andere eenheid dan kg wordt niet
 // omgerekend en staat bij "ook op het scherm".
 const gelezen={};
 for(const rij of (Array.isArray(scherm.metingen)?scherm.metingen:[]).slice(0,SCHERM_GRENZEN.metingen)){
  const soort=METING_SOORTEN.includes(rij?.soort)?rij.soort:'anders',waarde=tekst(rij?.waarde,30),eenheid=tekst(rij?.eenheid,20);
  if(!waarde)continue;
  const inKg=!['gewicht','spiermassa'].includes(soort)||KG.test(eenheid);
  if(soort!=='anders'&&inKg&&gelezen[soort]===undefined){
   if(soort==='slaap'){const minuten=leesDuur(waarde);if(minuten!==null){gelezen.slaap=minuten;continue;}}
   else{const grens=GRENS[soort],getal=leesGetal(waarde,grens);if(getal!==null){gelezen[soort]=getal;continue;}}
  }
  const naam=tekst(rij?.naam,60)||(soort==='anders'?'':soort);
  if(naam&&overig.length<SCHERM_GRENZEN.overig)overig.push(`${naam}: ${waarde}${eenheid?` ${eenheid}`:''}`);
 }
 const kies=velden=>Object.fromEntries(Object.entries(velden).filter(([,veld])=>gelezen[veld.soort]!==undefined).map(([sleutel,veld])=>[sleutel,gelezen[veld.soort]]));
 // Met een vetpercentage of spiermassa erbij is het een meting; het gewicht hoort er dan bij.
 const meting=kies(METING_VELDEN),isMeting=meting.fat_pct!==undefined||meting.muscle!==undefined;
 const dag=kies(DAG_VELDEN);if(isMeting)delete dag.gewicht;
 if(Object.keys(dag).length)acties.push({...basis,deel:'dag',waarden:dag});
 if(isMeting)acties.push({...basis,deel:'meting',waarden:meting});

 // Training: oefeningen met sets (herhalingen verplicht; staat er geen kg, dan is die null: ze ontbreekt), of een
 // duur (met of zonder afstand) voor een loop, een rit of een andere sport.
 const training=scherm.training&&typeof scherm.training==='object'?scherm.training:{};
 const oefeningen=[];
 for(const rij of (Array.isArray(training.oefeningen)?training.oefeningen:[]).slice(0,SCHERM_GRENZEN.oefeningen)){
  const naam=tekst(rij?.naam);if(!naam)continue;
  const sets=[];
  for(const set of (Array.isArray(rij.sets)?rij.sets:[]).slice(0,SCHERM_GRENZEN.sets)){
   const reps=leesGetal(set?.herhalingen,{min:1,max:1000,geheel:true}),kg=leesGetal(set?.kg,{max:1500});
   if(reps===null){gemist.push(naam);continue;}
   sets.push({reps,kg});
  }
  if(sets.length)oefeningen.push({naam,sets});else if(!gemist.includes(naam))gemist.push(naam);
 }
 const duur=leesGetal(training.duur_min,{min:0.1,max:1440}),afstand=leesGetal(training.afstand_km,{min:0.01,max:1000}),trainingNaam=tekst(training.naam);
 if(oefeningen.length||duur!==null)acties.push({...basis,deel:'training',...(trainingNaam?{naam:trainingNaam}:{}),...(duur!==null?{duur}:{}),...(duur!==null&&afstand!==null?{afstand}:{}),oefeningen});
 else if(afstand!==null&&overig.length<SCHERM_GRENZEN.overig)overig.push(`${trainingNaam||'afstand'}: ${afstand} km`);

 const eigen=tekst(scherm.onleesbaar,SCHERM_GRENZEN.onleesbaarTekens),uniek=[...new Set(gemist)].slice(0,6);
 const onleesbaar=[eigen,uniek.length?`${uniek.join(', ')} (cijfers niet volledig te lezen).`:''].filter(Boolean).join(' ').slice(0,SCHERM_GRENZEN.onleesbaarTekens);
 // Wat niet bewaard kan worden en wat niet leesbaar was, staat op de eerste kaart.
 if(acties.length)Object.assign(acties[0],{...(overig.length?{overig}:{}),...(onleesbaar?{onleesbaar}:{})});
 return {acties,overig,onleesbaar};
}

const getalTekst=n=>String(Math.round(n*100)/100).replace('.',',');
const VELD_NAAM={kcal:'kcal',eiwit:'eiwit',kh:'koolhydraten',vet:'vet',vezels:'vezels'};
const productTekst=i=>`${i.naam}${i.hoeveelheid?` (${i.hoeveelheid})`:''}: ${[i.kcal!==undefined?`${getalTekst(i.kcal)} kcal`:'',i.eiwit!==undefined?`eiwit ${getalTekst(i.eiwit)} g`:'',i.kh!==undefined?`koolhydraten ${getalTekst(i.kh)} g`:'',i.vet!==undefined?`vet ${getalTekst(i.vet)} g`:'',i.vezels!==undefined?`vezels ${getalTekst(i.vezels)} g`:''].filter(Boolean).join(', ')}${i.geschat?.length?` (geschat, stond niet op het scherm: ${i.geschat.map(veld=>VELD_NAAM[veld]).join(', ')})`:''}`;
const waardeTekst=(veld,waarde)=>`${veld.label.toLowerCase()} ${veld.soort==='slaap'?duurTekst(waarde):getalTekst(waarde)}${veld.eenheid?` ${veld.eenheid}`:''}`;
// Een set zonder kg op het scherm (22/12/2026, nr. 1 van de werklijst). Dat kan een oefening met het eigen gewicht zijn,
// maar ook een veld dat de klant in de andere app niet invulde: de app vult nooit zelf 0 in, ze vraagt het. Een voorstel
// van voor die dag, dat nog in een gesprek op het toestel staat, heeft helemaal geen veld kg.
const mistKg=set=>set.kg===undefined||set.kg===null;
// Wat de assistent over de schermafbeelding te lezen krijgt, in plaats van het beeld: de gegevens zelf, in woorden.
// Altijd Nederlands; de assistent kiest daarna de taal van zijn antwoord.
export function schermTekst(scherm,vandaag,beschrijving=''){
 const {acties,overig,onleesbaar}=schermVoorstellen(scherm,vandaag),app=tekst(scherm?.app,60),datum=schermDatum(scherm?.datum,vandaag),datumTekst=tekst(scherm?.datum_tekst,60);
 const delen=[`Schermafbeelding${app?` van ${app}`:' van een app'}.`,datum?`Dag van de gegevens: ${datum}${datumTekst?` (op het scherm: ${datumTekst})`:''}.`:'Op het scherm staat geen duidelijke dag.'];
 for(const a of acties){
  if(a.deel==='voeding')delen.push(`Voeding: ${a.items.map(productTekst).join('; ')}.`);
  else if(a.deel==='dag'||a.deel==='meting')delen.push(`${a.deel==='dag'?'Gezondheid':'Meting'}: ${Object.entries(a.waarden).map(([sleutel,waarde])=>waardeTekst(SCHERM_VELDEN[a.deel][sleutel],waarde)).join(', ')}.`);
  else delen.push(`Training${a.naam?` (${a.naam})`:''}: ${[a.duur!==undefined?`${getalTekst(a.duur)} min`:'',a.afstand!==undefined?`${getalTekst(a.afstand)} km`:'',...a.oefeningen.map(o=>`${o.naam} ${o.sets.map(s=>`${s.reps}x${mistKg(s)?' zonder kg op het scherm':`${getalTekst(s.kg)} kg`}`).join(', ')}`)].filter(Boolean).join('; ')}.`);
 }
 if(overig.length)delen.push(`Ook op het scherm: ${overig.join('; ')}.`);
 if(onleesbaar)delen.push(`Niet leesbaar: ${onleesbaar}`);
 if(!acties.length&&!overig.length&&beschrijving)delen.push(tekst(beschrijving,400));
 return delen.join(' ').slice(0,SCHERM_GRENZEN.tekstTekens);
}

// --- De kaart in de app --------------------------------------------------------------------------------------------
const STANDEN=['open','bewaard','gesloten'];
const eindig=(n,max=Infinity)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
const kort=(waarde,max)=>typeof waarde==='string'&&waarde.length<=max;
// Een voorstel uit het antwoord van de server of uit de opslag: alleen aanvaarden als de vorm klopt.
export function geldigeOvername(a){
 if(!a||typeof a!=='object'||Array.isArray(a)||a.soort!=='overname'||!SCHERM_DELEN.includes(a.deel)||!STANDEN.includes(a.stand))return false;
 if(a.datum!==''&&!isDatum(a.datum))return false;
 for(const veld of ['app','datumTekst','onleesbaar'])if(a[veld]!==undefined&&!kort(a[veld],SCHERM_GRENZEN.onleesbaarTekens))return false;
 if(a.overig!==undefined&&!(Array.isArray(a.overig)&&a.overig.length<=SCHERM_GRENZEN.overig&&a.overig.every(regel=>kort(regel,140))))return false;
 if(a.maaltijd!==undefined&&!MEAL_TYPES.includes(a.maaltijd))return false;
 if(a.ids!==undefined&&!(Array.isArray(a.ids)&&a.ids.length<=8&&a.ids.every(id=>kort(id,40))))return false;
 if(a.stand==='bewaard'&&!(a.resultaat&&isDatum(a.resultaat.datum)&&eindig(a.resultaat.aantal)))return false;
 if(a.deel==='voeding')return Array.isArray(a.items)&&a.items.length>=1&&a.items.length<=SCHERM_GRENZEN.producten&&a.items.every(i=>i&&kort(i.naam,SCHERM_GRENZEN.naamTekens)&&i.naam&&(i.hoeveelheid===undefined||kort(i.hoeveelheid,60))&&(i.gram===undefined||eindig(i.gram,50000))&&(i.maaltijd===undefined||MEAL_TYPES.includes(i.maaltijd))&&NUTRIENTEN.every(([veld,max])=>i[veld]===undefined||eindig(i[veld],max))&&NUTRIENTEN.some(([veld])=>i[veld]!==undefined)&&(i.geschat===undefined||(Array.isArray(i.geschat)&&i.geschat.length>=1&&i.geschat.length<=NUTRIENTEN.length&&new Set(i.geschat).size===i.geschat.length&&i.geschat.every(veld=>NUTRIENTEN.some(([naam])=>naam===veld)&&i[veld]!==undefined))));
 if(a.deel==='dag'||a.deel==='meting'){
  const velden=SCHERM_VELDEN[a.deel],paren=a.waarden&&typeof a.waarden==='object'&&!Array.isArray(a.waarden)?Object.entries(a.waarden):[];
  return paren.length>=1&&paren.every(([sleutel,waarde])=>velden[sleutel]&&eindig(waarde,velden[sleutel].soort==='slaap'?1440:velden[sleutel].max));
 }
 if(a.naam!==undefined&&!kort(a.naam,SCHERM_GRENZEN.naamTekens))return false;
 if(a.duur!==undefined&&!eindig(a.duur,1440))return false;
 if(a.afstand!==undefined&&!eindig(a.afstand,1000))return false;
 if(!Array.isArray(a.oefeningen)||a.oefeningen.length>SCHERM_GRENZEN.oefeningen)return false;
 if(!a.oefeningen.every(o=>o&&kort(o.naam,SCHERM_GRENZEN.naamTekens)&&o.naam&&Array.isArray(o.sets)&&o.sets.length>=1&&o.sets.length<=SCHERM_GRENZEN.sets&&o.sets.every(s=>s&&Number.isInteger(s.reps)&&s.reps>=1&&s.reps<=1000&&(mistKg(s)||eindig(s.kg,1500)))))return false;
 return a.oefeningen.length>0||a.duur!==undefined;
}
const DEEL_NAAM={voeding:'voeding',dag:'gezondheidsgegevens',meting:'een meting',training:'een training'};
// Eén regel over een voorstel uit een schermafbeelding, voor het vervolg van het gesprek (zoals actieRegel).
export function overnameRegel(a){
 const wat=`${DEEL_NAAM[a.deel]}${a.deel==='voeding'?` (${a.items.length} ${a.items.length===1?'product':'producten'})`:''}`;
 if(a.stand==='bewaard')return `[Uit de schermafbeelding door de klant bewaard: ${wat}, bij ${a.resultaat.datum}]`;
 return `[Uit de schermafbeelding klaargezet in de app: ${wat}; ${a.stand==='gesloten'?'door de klant niet bewaard':'nog niet bewaard'}]`;
}

// De maaltijden van een voorstel met voeding: de producten per maaltijd zoals ze op het scherm staan; wat geen
// maaltijd heeft, krijgt de maaltijd die de klant koos. Geeft null als er nog een keuze ontbreekt.
export function maaltijdGroepen(actie){
 const groepen=new Map();
 for(const item of actie.items){
  const maaltijd=item.maaltijd||actie.maaltijd;if(!MEAL_TYPES.includes(maaltijd))return null;
  if(!groepen.has(maaltijd))groepen.set(maaltijd,[]);groepen.get(maaltijd).push(item);
 }
 return groepen;
}
// Staat er in dit voorstel iets dat niet op het scherm stond en dus geschat is?
export const heeftSchatting=actie=>actie?.deel==='voeding'&&actie.items.some(i=>i.geschat?.length>0);
export const kiestMaaltijd=actie=>actie.deel==='voeding'&&actie.items.some(i=>!i.maaltijd);
// De sets van een oefening waar op het scherm geen gewicht bij stond (hun plaats in de rij). De app vult nooit zelf 0 in:
// de kaart vraagt het gewicht, en leeg laten mag. Zodra de klant typt, onthoudt `zonderKg` welke sets het waren, zodat
// hij zijn getal nog kan aanpassen. Zelfde regel als op de iPhone (ChatOvername.swift) en Android (ChatOvername.kt).
export function setsZonderKg(oefening){
 const onthouden=(Array.isArray(oefening?.zonderKg)?oefening.zonderKg:[]).filter(i=>Number.isInteger(i)&&oefening.sets?.[i]);
 return onthouden.length?onthouden:(oefening?.sets||[]).flatMap((set,i)=>mistKg(set)?[i]:[]);
}
// Het gewicht bij die sets zetten; null maakt ze weer "niet gekend" (dan bewaart overnameRijen weight_kg null, geen 0).
export function zetKg(oefening,kg){
 const welke=setsZonderKg(oefening);oefening.zonderKg=welke;
 for(const i of welke){if(kg===null)delete oefening.sets[i].kg;else oefening.sets[i].kg=kg;}
 return oefening;
}
// Hoeveel rijen een voorstel naar het logboek stuurt (elk met zijn eigen code, zodat een tweede tik niets dubbel zet).
export const aantalRijen=actie=>actie.deel==='voeding'?MEAL_TYPES.length:1;

const norm=waarde=>String(waarde??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
// Een oefening uit de schermafbeelding krijgt het id uit de oefenlijst alleen als de naam exact overeenkomt (in het
// Nederlands of het Engels). Anders blijft het id leeg en staat de naam er zoals op het scherm.
export function zoekOefening(naam,catalogus){
 const doel=norm(naam);if(!doel)return null;
 return (Array.isArray(catalogus)?catalogus:[]).find(o=>norm(o?.name_nl)===doel||norm(o?.name_en)===doel)||null;
}

// De rijen voor het logboek, in de vorm die de rest van de app verwacht. `bestaand` is de rij die er voor die dag
// al staat (check-in of meting): alleen de velden van het voorstel worden gezet, de rest blijft.
// Geeft [{tabel,rij}] of gooit een fout met een melding voor de klant.
export function overnameRijen(actie,{gebruiker,bestaand=null,catalogus=[]}={}){
 if(!geldigeOvername(actie))throw Error('Dit voorstel is niet meer geldig. Stuur de schermafbeelding opnieuw.');
 const datum=actie.datum;
 if(!isDatum(datum))throw Error('Kies eerst de dag waar deze gegevens bij horen.');
 const ids=Array.isArray(actie.ids)?actie.ids:[];
 if(actie.deel==='voeding'){
  const groepen=maaltijdGroepen(actie);
  if(!groepen)throw Error('Kies eerst bij welke maaltijd dit hoort.');
  return [...groepen].map(([maaltijd,items])=>({tabel:'nutrition_logs',rij:{user_id:gebruiker,log_date:datum,request_id:ids[MEAL_TYPES.indexOf(maaltijd)],data:{
   datum,maaltijd,name:items.length===1?items[0].naam:`${items[0].naam} en ${items.length-1} meer`.slice(0,200),photoUrl:null,remember:false,bron:SCHERM_BRON,...(actie.app?{bron_app:actie.app}:{}),
   items:items.map(i=>({name:i.naam,...(i.gram!==undefined?{grams:i.gram}:{}),...(i.hoeveelheid?{portie:i.hoeveelheid}:{}),...Object.fromEntries(NUTRIENTEN.filter(([veld])=>i[veld]!==undefined).map(([veld])=>[veld,i[veld]])),source:SCHERM_ITEM_BRON,confidence:i.geschat?.length?'medium':'high',...(i.geschat?.length?{geschat:[...i.geschat]}:{}),edited:false})),
  }}}));
 }
 if(actie.deel==='dag'){
  const data={...(bestaand&&typeof bestaand==='object'?bestaand:{}),type:'daglog',datum};
  // De check-in bewaart zijn velden als tekst, zoals het formulier ze doorgeeft.
  for(const [sleutel,waarde] of Object.entries(actie.waarden))data[sleutel]=sleutel==='slaap'?duurTekst(waarde):String(waarde);
  return [{tabel:'daily_logs',rij:{user_id:gebruiker,log_date:datum,data}}];
 }
 if(actie.deel==='meting')return [{tabel:'body_metrics',rij:{user_id:gebruiker,log_date:datum,data:{...(bestaand&&typeof bestaand==='object'?bestaand:{}),type:'tanita',datum,...actie.waarden}}}];
 const sets=[];
 for(const oefening of actie.oefeningen){
  const gevonden=zoekOefening(oefening.naam,catalogus);
  oefening.sets.forEach((set,i)=>sets.push({exercise_id:gevonden?String(gevonden.id):'',exercise_name:gevonden?String(gevonden.name_nl||oefening.naam):oefening.naam,set_num:i+1,reps:set.reps,weight_kg:set.kg??null,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''}));
 }
 if(!sets.length)sets.push({exercise_id:'',exercise_name:actie.naam||'Training',set_num:1,duration_min:actie.duur,distance_km:actie.afstand??null,rpe:null,notes:'',original_exercise_id:'',original_exercise_name:''});
 return [{tabel:'workout_logs',rij:{user_id:gebruiker,log_date:datum,request_id:ids[0],data:{datum,program_id:'',workout_id:'',workout_name:actie.naam||'Training',bron:SCHERM_BRON,...(actie.app?{bron_app:actie.app}:{}),...(actie.duur!==undefined?{duration_min:actie.duur}:{}),sets}}}];
}
// Wat een voorstel in de check-in of de meting van die dag zou overschrijven: [{sleutel,was}] voor de kaart.
export function overschrijft(actie,bestaand){
 if(!['dag','meting'].includes(actie?.deel)||!bestaand||typeof bestaand!=='object')return [];
 return Object.entries(actie.waarden).filter(([sleutel,waarde])=>{const was=bestaand[sleutel];if(was===undefined||was===null||String(was).trim()==='')return false;return sleutel==='slaap'?String(was)!==duurTekst(waarde):Number(String(was).replace(',','.'))!==waarde;}).map(([sleutel])=>({sleutel,was:String(bestaand[sleutel])}));
}

// Wat van een voorstel al in het logboek van die dag staat (27/11/2026, wens van Maxime: dezelfde schermafbeelding
// twee keer bewaren zette alles dubbel). `rijen` zijn de `data` van de rijen die er voor die dag al staan. Voeding:
// een product met dezelfde naam en dezelfde kcal (zonder kcal: dezelfde naam en hoeveelheid). Training: dezelfde
// naam met dezelfde duur of evenveel sets. Geeft de namen terug; de kaart vraagt dan of het er nog eens bij moet.
export function staatAl(actie,rijen){
 const lijst=(Array.isArray(rijen)?rijen:[]).filter(r=>r&&typeof r==='object');
 if(actie?.deel==='voeding'){
  const sleutel=(naam,kcal,portie)=>`${norm(naam)}|${Number.isFinite(Number(kcal))&&kcal!==undefined&&kcal!==null&&kcal!==''?Number(kcal):`p:${norm(portie)}`}`;
  const bekend=new Set(lijst.flatMap(r=>Array.isArray(r.items)?r.items:[]).filter(i=>i&&i.name).map(i=>sleutel(i.name,i.kcal,i.portie)));
  return [...new Set(actie.items.filter(i=>bekend.has(sleutel(i.naam,i.kcal,i.hoeveelheid))).map(i=>i.naam))];
 }
 if(actie?.deel==='training'){
  const naam=actie.naam||'Training',sets=actie.oefeningen.reduce((n,o)=>n+o.sets.length,0)||1;
  return lijst.some(r=>norm(r.workout_name)===norm(naam)&&(actie.duur!==undefined?Number(r.duration_min)===actie.duur:(Array.isArray(r.sets)?r.sets.length:0)===sets))?[naam]:[];
 }
 return [];
}
