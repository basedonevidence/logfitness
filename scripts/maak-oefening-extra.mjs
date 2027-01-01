#!/usr/bin/env node
// Maakt data/oefening-extra.json: wat de drie apps nog over een oefening moeten weten en wat niet in data/exercises.json
// staat (nrs. 1, 23 en 36 van de werklijst, beslist door Max op 22/12/2026).
//
//   node scripts/maak-oefening-extra.mjs [--toon <nummer> …]
//
//   namen             getypte naam uit een schema (genormaliseerd) → oefening. Enkel de vijf die zeker zijn
//   lichaamsgewicht   oefeningen zonder gewicht erbij; daar mag de app zeggen: "Enkel je eigen gewicht? Vul 0 in."
//   gelijk            per kiesbare oefening drie tot vijf andere die er echt op lijken ("Lijkt hierop")
//
// De groepen achter "gelijk" staan in scripts/oefening-families.mjs en zijn met de hand gemaakt. Dit script kiest er per
// oefening uit, in de volgorde van de groep en liefst telkens een ander toestel: zo is er een uitweg als het toestel bezet is.
// Met --toon schrijft het niets en zie je de keuze voor die oefeningen, om na te kijken.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {teKiezen,videoNaam} from '../assets/features/oefening-met-video.js';
import {FAMILIES,EIGEN} from './oefening-families.mjs';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
export const UIT_PAD=join(ROOT,'data','oefening-extra.json');
export const VERSIE=1,MIN=3,MAX=5;

// Per video welke video haar oefening tot dan leende (sinds 26/12/2026 krijgt elke oefening haar eigen video). Voor "Lijkt
// hierop" blijft dat dezelfde beweging: zo hoeft een nieuwe video niet met de hand in een groep.
export const LEENDE=JSON.parse(readFileSync(join(ROOT,'scripts','oefening-leende.json'),'utf8'));
const beweging=video=>Object.hasOwn(LEENDE,video??'')?LEENDE[video]:video;
const GELEEND=new Set(Object.values(LEENDE));

// Zoals in het contract: kleine letters, spaties aan de randen weg, dubbele spaties één.
export const normNaam=s=>String(s??'').toLowerCase().trim().replace(/\s+/g,' ');
export const volId=n=>`ex_${String(n).padStart(3,'0')}`;
const woorden=s=>String(s||'').split(/\s+/).filter(Boolean);

// De vijf zekere namen uit de schema's van klanten (tabel bij nr. 36). "Chest supported row" en "Bench Press Supine -
// Plateloaded" staan hier bewust niet: daar kiest Max nog.
export const NAMEN={
 'Chestpress machine':'ex_110',
 'Shrug (Dumbbell)':'ex_111',
 'Triceps Pushdown (Rope)':'ex_158',
 'Incline Dumbbell Press (Neutral Grip)':'ex_048',
 'Seated Leg Extension':'ex_029',
};

// De video die bij de naam hoort. De Workout Guide-oefeningen hebben nog geen eigen video; voor "is dit dezelfde oefening?"
// telt de video met dezelfde naam.
const slug=s=>String(s||'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const film=(o,index)=>beweging(videoNaam(index,o.id))??`mdk-wg-${slug(o.name_en||o.name_nl)}`;

// Het soort toestel, grof genoeg om te zeggen "dit is iets anders dan wat bezet is". Elke machine is haar eigen toestel.
export function toestel(o,index){
 const t=String(o.equipment||'').toLowerCase();
 if(t.includes('smith')&&!t.includes('shrug'))return 'smith';
 if(t.includes('cable'))return 'kabel';
 if(t.includes('t-bar')||/machine|bank$|ghd|cross|bike|skierg|climber/.test(t))return `machine ${film(o,index)}`;
 if(t.includes('landmine'))return 'landmine';
 if(t.includes('trap bar'))return 'trap bar';
 if(t.includes('dumbbell'))return 'dumbbell';
 if(t.includes('kettlebell'))return 'kettlebell';
 if(t.includes('barbell')||t.includes('ez-bar'))return 'stang';
 if(t.includes('band'))return 'band';
 if(/bodyweight|pull-up|parallel|bench|ab-mat|box|muur|stoel|deurpost/.test(t))return 'lichaam';
 return t==='overig'?`overig ${film(o,index)}`:t;
}

// Elke kiesbare oefening bij precies één groep. Geeft ook wat niet klopt terug, zodat het script en de test het kunnen zeggen.
// De groepen zijn gemaakt voor een grotere lijst dan de open oefenlijst van deze repo. Wat een groep noemt en hier niet
// bestaat, en wat hier bestaat en bij geen groep hoort, komt in `ontbreekt`: die oefeningen krijgen geen "Lijkt hierop".
export function verdeelGroepen(lijst,index,families=FAMILIES){
 const kiesbaar=teKiezen(lijst,index),opId=new Map(lijst.map(o=>[o.id,o])),los=new Map(),opVideo=new Map(),fouten=[],ontbreekt=[];
 for(const f of families){
  for(const n of woorden(`${f.kies} ${f.dan||''}`)){
   const o=opId.get(volId(n));
   if(!o)ontbreekt.push(`${f.naam}: ${volId(n)} bestaat niet`);
   else if(!videoNaam(index,o.id))fouten.push(`${f.naam}: ${o.id} ${o.name_en} heeft geen video`);
  }
  for(const n of woorden(f.ook)){
   const id=volId(n);
   if(!opId.has(id))ontbreekt.push(`${f.naam}: ${id} bestaat niet`);
   if(los.has(id))fouten.push(`${id} staat in "${los.get(id).naam}" en in "${f.naam}"`);
   los.set(id,f);
  }
  for(const v of woorden(f.video)){
   const naam=`mdk-${v}`;
   if(!Object.hasOwn(index.videos,naam)&&!GELEEND.has(naam))fouten.push(`${f.naam}: video ${naam} bestaat niet`);
   if(opVideo.has(naam))fouten.push(`video ${naam} staat in "${opVideo.get(naam).naam}" en in "${f.naam}"`);
   opVideo.set(naam,f);
  }
 }
 const groep=new Map();
 for(const o of kiesbaar){
  const f=los.get(o.id)??opVideo.get(beweging(videoNaam(index,o.id)));
  if(f)groep.set(o.id,f);else ontbreekt.push(`${o.id} ${o.name_en} (${videoNaam(index,o.id)??'geen video'}) hoort nog nergens bij`);
 }
 return {kiesbaar,opId,groep,fouten,ontbreekt};
}

// Wat in bijna elke zaal staat, mag de lijst tot vijf aanvullen; elastiek, kettlebell, TRX en de rest tot vier.
const GEWOON=/^(stang|dumbbell|kabel|smith|lichaam|machine)/;
export function gelijkVoor(o,{groep,opId,index,eigen=EIGEN}){
 const t=k=>toestel(k,index),f=k=>film(k,index),g=groep.get(o.id),vast=eigen[Number(o.id.slice(3))]??(g.gedeeld?g.kies:null);
 const oefeningen=nummers=>woorden(nummers).map(n=>opId.get(volId(n))).filter(k=>k&&k.id!==o.id&&normNaam(k.name_en)!==normNaam(o.name_en));
 if(vast)return oefeningen(vast).slice(0,MAX).map(k=>k.id);
 const uit=[],alle=()=>[o,...uit];
 const nieuwToestel=k=>!alle().some(u=>t(u)===t(k)),keer=k=>alle().filter(u=>f(u)===f(k)).length;
 // Van streng naar soepel. Dezelfde video twee keer onder elkaar lijkt een dubbel, dus een andere video gaat voor.
 const rondes=[
  [k=>nieuwToestel(k)&&keer(k)===0,()=>MAX],
  [k=>nieuwToestel(k)&&keer(k)===1,k=>GEWOON.test(t(k))?MAX:MAX-1],
  [k=>keer(k)===0,()=>MAX],
  [k=>nieuwToestel(k),k=>GEWOON.test(t(k))?MAX-1:MIN],
  // Hetzelfde toestel met dezelfde video is dezelfde oefening onder een andere naam: nooit.
  [k=>!alle().some(u=>t(u)===t(k)&&f(u)===f(k)),()=>MIN],
 ];
 const kies=oefeningen(g.kies),dan=oefeningen(g.dan);
 for(const [lijst,hoogstens] of [[kies,MAX],[dan,MAX-1]])for(const [mag,tot] of rondes)for(const k of lijst)if(!uit.includes(k)&&uit.length<Math.min(hoogstens,tot(k))&&mag(k))uit.push(k);
 // Eerst wat met een ander toestel kan, telkens in de volgorde van de groep.
 const orde=[...kies,...dan];
 return uit.sort((a,b)=>(t(a)===t(o))-(t(b)===t(o))||orde.indexOf(a)-orde.indexOf(b)).map(k=>k.id);
}

// Oefeningen met enkel je eigen gewicht. Het veld "equipment" zegt het bijna altijd juist; wat er toch bij hoort (ringen,
// een box, een rek zonder gewicht) of er net niet bij hoort (Weighted …) staat eronder. Elastieken staan er niet in: daar is
// er geen kg in te vullen, maar "enkel je eigen gewicht" klopt er evenmin. Conditie ook niet: die set heeft minuten, geen kg.
const ZONDER_GEWICHT=/^(bodyweight( \+ pad\/partner| \/ sissy squat bench)?|pull-up bar|parallel bars|bench|box|muur|stoel|deurpost|handdoek|ab-mat|decline bench|ab wheel|TRX|fitnessbal|hyperextension bank|GHD|foam roller|massagebal)$/;
const WEL_LICHAAMSGEWICHT=[
 '146 225 413 10389 10661 10704',                                       // rek, EZ-bar als wieltjes, toestellen zonder gewicht
 '654 599 736 741 626 10178 10187 10308 10347 10439',                   // ringen en touw
 '373 3725 3383 10566',                                                 // elastiek dat je helpt
 '414 544 651 682 739 770 868 870 600 867 869',                         // optrekken, knieën heffen, ophangbanden
 '701 10536 10531 10562 10586 10636 10678 10681 10685 10710',           // schuivers
 '372 400 419 420 492 500 537 538 554 558 566 612 613 624 717 766 771 775 776 777 778 780 783 861 10886 10887', // springen, lopen, evenwicht
 '1571 1673 1674 1779 10033 10035 10047 10050 10054 10060 10073 10082 10093 10094 10096 10753', // rekken met een hulpstuk
].join(' ');
const GEEN_LICHAAMSGEWICHT='166 171 177 185 882 883 10512 10565 10629 10645 10660 10667 10669';
export function eigenGewicht(kiesbaar){
 const wel=new Set(woorden(WEL_LICHAAMSGEWICHT).map(volId)),niet=new Set(woorden(GEEN_LICHAAMSGEWICHT).map(volId));
 // Een naam die met het gewicht begint, hoort er nooit bij (de open oefenlijst heeft er die de nummers hierboven niet kennen).
 return kiesbaar.filter(o=>!o.cardio&&!niet.has(o.id)&&!/^(Weighted|Barbell|Dumbbell|Kettlebell|Cable|Smith|Machine)\b/.test(o.name_en)&&(wel.has(o.id)||ZONDER_GEWICHT.test(o.equipment))).map(o=>o.id);
}

export function maakExtra(lijst,index){
 const v=verdeelGroepen(lijst,index);
 if(v.fouten.length)throw new Error(`Eerst dit rechtzetten:\n  ${v.fouten.join('\n  ')}`);
 const gelijk={};
 for(const o of v.kiesbaar){
  if(!v.groep.has(o.id))continue;
  // Conditie en kracht nooit door elkaar: valt een groep in de open lijst anders uit, dan vervalt wat niet past.
  const ids=gelijkVoor(o,{...v,index}).filter(id=>Boolean(v.opId.get(id).cardio)===Boolean(o.cardio));
  if(ids.length<MIN){v.ontbreekt.push(`${o.id} ${o.name_en} (${v.groep.get(o.id).naam}): maar ${ids.length} die erop lijken`);continue;}
  gelijk[o.id]=ids;
 }
 if(v.fouten.length)throw new Error(`Eerst dit rechtzetten:\n  ${v.fouten.join('\n  ')}`);
 const namen=Object.fromEntries(Object.entries(NAMEN).map(([naam,id])=>{
  return videoNaam(index,id)?[normNaam(naam),id]:null;
 }).filter(Boolean));
 return {versie:VERSIE,namen,lichaamsgewicht:eigenGewicht(v.kiesbaar),gelijk};
}
// Eén oefening per regel: leesbaar in een verschil, en toch klein.
export function alsTekst(extra){
 const regels=o=>Object.entries(o).map(([k,w])=>`  ${JSON.stringify(k)}:${JSON.stringify(w)}`).join(',\n');
 return `{\n "versie":${extra.versie},\n "namen":{\n${regels(extra.namen)}\n },\n "lichaamsgewicht":${JSON.stringify(extra.lichaamsgewicht)},\n "gelijk":{\n${regels(extra.gelijk)}\n }\n}\n`;
}

async function main(){
 const lees=pad=>JSON.parse(readFileSync(join(ROOT,'data',pad),'utf8'));
 const lijst=lees('exercises.json').exercises,index=lees(join('exercise-video','index.json')),argv=process.argv.slice(2);
 if(argv[0]==='--toon'){
  const v=verdeelGroepen(lijst,index);
  for(const f of v.fouten)console.log(`FOUT ${f}`);
  for(const n of argv.slice(1)){
   const o=v.opId.get(volId(n));
   if(!v.groep.has(volId(n))){console.log(`${volId(n)} is niet te kiezen`);continue;}
   console.log(`${o.id} ${o.name_en} [${toestel(o,index)}] · ${v.groep.get(o.id).naam}\n   ${gelijkVoor(o,{...v,index}).map(id=>`${v.opId.get(id).name_en} (${Number(id.slice(3))})`).join(' | ')}`);
  }
  return;
 }
 const extra=maakExtra(lijst,index);
 writeFileSync(UIT_PAD,alsTekst(extra));
 console.log(`${Object.keys(extra.gelijk).length} oefeningen met "lijkt hierop", ${extra.lichaamsgewicht.length} met eigen gewicht, ${Object.keys(extra.namen).length} namen.`);
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await main();
