#!/usr/bin/env node
// Zet de lijntekeningen van Workout Guide in de app en houdt de oefenlijst erbij in de pas.
//
//   node scripts/sync-oefenbeelden.mjs "<map met een kopie van github.com/bryllim/workout-guide>"
//
// Wat het doet:
//  1. Per gebruikte oefening van Workout Guide: begin- en eindpose (beeld 1 en 3) als compacte padgegevens in
//     data/exercise-art/<slug>.json, met een vierkant kader rond de tekening.
//  2. data/exercise-art/bronnen.json: per tekening de naam en, waar het eerste beeld van Everkinetic komt, de bron.
//  3. data/exercises.json: koppelt de bestaande oefeningen aan hun tekening (scripts/oefenbeelden-koppeling.json),
//     haalt de verwijzingen naar beelden van derden weg, en voegt de oefeningen van Workout Guide toe die er nog
//     niet zijn. Een tweede keer draaien verandert niets (de id's van toegevoegde oefeningen blijven staan).
//     Oefeningen uit een andere bron (source) blijven staan zoals ze zijn.
//  4. Per oefening de spieren voor de spierkaart: spieren (hoofdspieren) en hulpspieren, afgeleid van de oefening
//     van Workout Guide waarvan ze de tekening draagt.
//  5. Eigen bewerkingen (scripts/eigen-oefenbeelden.json, gemaakt door scripts/maak-eigen-oefenbeelden.mjs) blijven
//     staan zoals ze zijn en komen met hun basis in bronnen.json.
//  6. Eigen figuren (mdk-<naam>.json, gemaakt door scripts/maak-oefenfiguren.mjs) blijven ook staan; bronnen.json
//     noemt ze als eigen werk.
//
// Licentie van de tekeningen: CC BY-SA 4.0 (Bryl Lim, naar Everkinetic). Zie data/exercise-art/ATTRIBUTION.md.
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,rmSync,realpathSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {leesPad,schrijfPad,padGrenzen} from './svg-pad.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const ART_MAP=join(root,'data/exercise-art');
export const BEELDEN=[1,3];          // begin- en eindpose; beeld 2 is in een zwaardere lijn getekend en doet niet mee
export const VLAK=512;               // de tekeningen staan op een vlak van 512 bij 512
export const BRON='workout-guide';
export const LIJST_VERSIE='2.5+2026-11-27';
// Een tekening met een naam die zo begint, is een eigen figuur (scripts/maak-oefenfiguren.mjs): geen tekening van
// Workout Guide, en dus ook niet onder haar licentie.
export const FIGUUR_VOORVOEGSEL='mdk-';
export const isEigenFiguur=slug=>String(slug||'').startsWith(FIGUUR_VOORVOEGSEL);
// De nummers ex_904 tot en met ex_5400 zijn vergeven: in de eigen uitrol van MDK hangen er oefeningen aan die niet
// in de open oefenlijst staan (data-open/, zie docs/open-oefenlijst-2026-12-01.md), en logs en schema's van klanten
// verwijzen naar die nummers. Een nieuwe oefening krijgt daarom nooit een nummer in dat blok, ook niet in een lijst
// die het blok zelf niet bevat: na ex_903 volgt ex_5401.
export const GERESERVEERD=Object.freeze({van:904,tot:5400});
export const nummerVan=oefening=>Number(String(oefening?.id??oefening).replace(/^ex_/,''))||0;
export const inGereserveerdBlok=oefening=>{const n=nummerVan(oefening);return n>=GERESERVEERD.van&&n<=GERESERVEERD.tot;};
export const volgendNummer=hoogste=>hoogste+1>=GERESERVEERD.van&&hoogste+1<=GERESERVEERD.tot?GERESERVEERD.tot+1:hoogste+1;
// Vanaf ex_10001: de oefeningen van de open oefenlijst die alleen daar ontstaan zijn (de uitbreiding, zie
// scripts/maak-open-oefenlijst.mjs). Sinds 16/12/2026 staan ze ook achteraan in data/exercises.json, met hetzelfde
// nummer; alleen scripts/maak-open-oefenlijst.mjs schrijft dat deel. De scripts van de bronnen laten het ongemoeid:
// ze werken op de lijst zonder de uitbreiding (en tellen haar dus niet mee voor een nieuw nummer) en zetten haar er
// daarna ongewijzigd achter.
export const EERSTE_OPEN_NUMMER=10001;
export const inUitbreiding=oefening=>nummerVan(oefening)>=EERSTE_OPEN_NUMMER;
export const metUitbreidingErachter=(oefeningen,werkBij)=>[...werkBij(oefeningen.filter(o=>!inUitbreiding(o))),...oefeningen.filter(inUitbreiding)];
// Cardio (lopen, fietsen, roeien ...) wordt gelogd met minuten en kilometers in plaats van herhalingen en kilo's:
// de oefening krijgt cardio: true en de spiergroep "cardio". Workout Guide noemt het materiaal van al deze
// oefeningen "Cardio"; hier staat per oefening de naam zoals de klant ze leest en wat hij ervoor nodig heeft.
export const CARDIO_MATERIAAL='Cardio';
export const CARDIO=Object.freeze({
 running:['Lopen','bodyweight'],walking:['Wandelen','bodyweight'],hiking:['Hiking','bodyweight'],cycling:['Fietsen','fiets'],rowing:['Roeien','roeitoestel'],
 swimming:['Zwemmen','zwembad'],'jump-rope':['Touwspringen','springtouw'],'stair-climber':['Stair Climber','stair climber'],
 elliptical:['Crosstrainer','crosstrainer'],'assault-bike':['Assault Bike','assault bike'],skierg:['SkiErg','SkiErg'],
 'treadmill-incline-walk':['Wandelen op helling (loopband)','loopband'],'battle-ropes':['Battle Ropes','battle ropes'],
});
export const isCardio=item=>item.equipment===CARDIO_MATERIAAL;

// Workout Guide gebruikt eigen woorden voor spieren en materiaal; de oefenlijst van Loggen 2 heeft de hare.
export const SPIERGROEP={Core:'core',Glutes:'billen',Quads:'benen',Chest:'borst',Shoulders:'schouders',Back:'rug',Triceps:'armen',Hamstrings:'benen',Lats:'rug',Legs:'benen',Biceps:'armen','Upper Back':'rug',Calves:'kuiten',Forearms:'armen','Rear Delts':'schouders','Posterior Chain':'rug',Mobility:'mobiliteit','Lower Back':'rug',Adductors:'benen',Hips:'billen'};
export const SECUNDAIR={Core:'core',Shoulders:'schouders',Glutes:'billen',Hamstrings:'hamstrings',Triceps:'triceps',Biceps:'biceps',Quads:'quadriceps','Upper Back':'bovenrug',Chest:'borst',Forearms:'onderarmen','Rear Delts':'achterste delts',Calves:'kuiten','Lower Back':'onderrug',Legs:'benen',Grip:'grip',Lats:'lats',Back:'rug',Hips:'heupen',Adductors:'adductoren',Groin:'liezen'};
export const MATERIAAL={Bodyweight:'bodyweight',Dumbbell:'dumbbells',Machine:'machine',Barbell:'barbell',Cable:'cable machine','Resistance Band':'resistance band','Pull-up Bar':'pull-up bar',Wall:'muur',Towel:'handdoek',Plate:'plate',Kettlebell:'kettlebell',Doorway:'deurpost',Box:'box',Bench:'bench',Chair:'stoel','Stability Ball':'fitnessbal'};

// De spieren van de spierkaart (assets/features/client/spieren-model.js) per spiernaam van Workout Guide.
// HOOFD: wat een oefening als hoofdspier traint. ERBIJ: wat die hoofdspier er als hulpspier bij krijgt.
// HULP: wat een hulpspier van Workout Guide betekent. Cardio en mobiliteit kleuren geen spier.
export const HOOFD={Chest:['borst'],Shoulders:['schouders'],'Rear Delts':['schouders'],Triceps:['triceps'],Biceps:['biceps'],Forearms:['onderarmen'],Core:['buik'],Quads:['quadriceps'],Hamstrings:['hamstrings'],Glutes:['billen'],Hips:['billen'],Calves:['kuiten'],Adductors:['adductoren'],Lats:['lats'],Back:['lats','bovenrug'],'Upper Back':['bovenrug'],'Lower Back':['onderrug'],'Posterior Chain':['hamstrings','billen'],Legs:['quadriceps'],Mobility:[]};
export const ERBIJ={'Upper Back':['trapezius'],'Posterior Chain':['onderrug'],Legs:['hamstrings','billen']};
export const HULP={Core:['buik'],Shoulders:['schouders'],Glutes:['billen'],Hamstrings:['hamstrings'],Triceps:['triceps'],Biceps:['biceps'],Quads:['quadriceps'],'Upper Back':['bovenrug'],Chest:['borst'],Forearms:['onderarmen'],'Rear Delts':['schouders'],Calves:['kuiten'],'Lower Back':['onderrug'],Legs:['quadriceps','hamstrings'],Grip:['onderarmen'],Lats:['lats'],Back:['lats','bovenrug'],Hips:['billen'],Adductors:['adductoren'],Groin:['adductoren'],Cardio:[],Mobility:[]};
// Twee verfijningen die de spiernamen van Workout Guide niet maken: een shrug traint de trapezius, en draaien,
// zijwaarts buigen en weerstaan aan draaiing trainen de schuine buikspieren.
const SCHUIN=/twist|side-plank|side-bend|woodchop|pallof|bicycle|heel-tap/;
export function spierenVan(item){
 if(item.isStretch||isCardio(item))return {spieren:[],hulpspieren:[]};
 let hoofd=HOOFD[item.primaryMuscle];
 if(!hoofd)throw new Error(`onbekende spier bij ${item.slug}: ${item.primaryMuscle}`);
 let erbij=ERBIJ[item.primaryMuscle]||[];
 if(/shrug/.test(item.slug)){hoofd=['trapezius'];erbij=['bovenrug'];}
 else if(item.primaryMuscle==='Core'&&SCHUIN.test(item.slug)){hoofd=['schuine-buik'];erbij=['buik'];}
 const hulp=[...erbij];
 for(const naam of item.secondaryMuscles||[]){if(!(naam in HULP))throw new Error(`onbekende hulpspier bij ${item.slug}: ${naam}`);hulp.push(...HULP[naam]);}
 return {spieren:[...hoofd],hulpspieren:[...new Set(hulp)].filter(spier=>!hoofd.includes(spier))};
}

// Eén tekening: de padgegevens van de gekozen beelden, en een vierkant kader dat beide poses omsluit.
export function maakTekening(paden){
 const segmenten=paden.map(leesPad);
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const seg of segmenten){const g=padGrenzen(seg);minX=Math.min(minX,g.minX);minY=Math.min(minY,g.minY);maxX=Math.max(maxX,g.maxX);maxY=Math.max(maxY,g.maxY);}
 // Binnen het tekenvlak blijven, met wat lucht; vierkant, gecentreerd op de tekening.
 minX=Math.max(0,minX);minY=Math.max(0,minY);maxX=Math.min(VLAK,maxX);maxY=Math.min(VLAK,maxY);
 const zijde=Math.min(VLAK,Math.ceil(Math.max(maxX-minX,maxY-minY)*1.06+8));
 const x=Math.round(Math.min(Math.max(0,(minX+maxX)/2-zijde/2),VLAK-zijde)),y=Math.round(Math.min(Math.max(0,(minY+maxY)/2-zijde/2),VLAK-zijde));
 return {vb:[x,y,zijde],f:segmenten.map(seg=>schrijfPad(seg,1))};
}
export function leesPadUitSvg(svg){
 const paden=[...String(svg).matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(m=>m[1]);
 if(paden.length!==1)throw new Error(`precies één pad verwacht, gevonden: ${paden.length}`);
 return paden[0];
}

// De oefening zoals ze in data/exercises.json komt te staan.
export function nieuweOefening(item,id,spiergroepVoor={}){
 const secundair=[...new Set((item.secondaryMuscles||[]).map(naam=>SECUNDAIR[naam]).filter(Boolean))];
 if(isCardio(item)){
  const eigen=CARDIO[item.slug];if(!eigen)throw new Error(`cardio-oefening zonder naam en materiaal: ${item.slug}`);
  return {id,name_nl:eigen[0],name_en:item.name,spiergroep:'cardio',secundair,equipment:eigen[1],art:item.slug,...spierenVan(item),cardio:true,source:BRON};
 }
 const spiergroep=item.isStretch?'mobiliteit':(spiergroepVoor[item.primaryMuscle]||SPIERGROEP[item.primaryMuscle]);
 if(!spiergroep)throw new Error(`onbekende spier bij ${item.slug}: ${item.primaryMuscle}`);
 const equipment=MATERIAAL[item.equipment];if(!equipment)throw new Error(`onbekend materiaal bij ${item.slug}: ${item.equipment}`);
 return {id,name_nl:item.name,name_en:item.name,spiergroep,secundair,equipment,art:item.slug,...spierenVan(item),source:BRON};
}

// De eigen oefeningen van Loggen 2 dragen geen source; elke andere bron zet er haar naam in.
export const isEigen=oefening=>!oefening.source;

// Past de koppeling toe op de bestaande oefeningen en voegt de ontbrekende toe. Geeft de nieuwe lijst terug:
// eerst de eigen oefeningen, dan die van Workout Guide op nummer, dan die uit andere bronnen (ongewijzigd).
// tekening: een eigen oefening draagt de tekening van een oefening van Workout Guide die dezelfde beweging toont,
// terwijl de oefening waar die tekening vandaan komt zelf in de lijst blijft staan. eigen: ze draagt een eigen bewerking (eigenTekeningen, uit
// scripts/eigen-oefenbeelden.json). In beide gevallen staan haar spieren met de hand in de koppeling.
export function werkOefenlijstBij(oefeningen,manifest,koppeling,eigenTekeningen={}){
 const perSlug=new Map(manifest.map(item=>[item.slug,item]));
 const zelfde=koppeling.zelfde||{},variant=koppeling.variant||{},geen=new Set(koppeling.geen||[]),tekening=koppeling.tekening||{},bewerkt=koppeling.eigen||{};
 const eigen=oefeningen.filter(isEigen),overige=oefeningen.filter(o=>!isEigen(o)&&o.source!==BRON);
 const gekoppeld=[...Object.keys(zelfde),...Object.keys(variant),...geen,...Object.keys(tekening),...Object.keys(bewerkt)];
 for(const o of eigen)if(!gekoppeld.includes(o.id))throw new Error(`geen koppeling voor ${o.id} (${o.name_nl})`);
 for(const id of gekoppeld)if(!eigen.some(o=>o.id===id))throw new Error(`koppeling voor een oefening die niet bestaat: ${id}`);
 if(new Set(gekoppeld).size!==gekoppeld.length)throw new Error(`een oefening staat twee keer in de koppeling: ${gekoppeld.find((id,i)=>gekoppeld.indexOf(id)!==i)}`);
 for(const [id,slug] of Object.entries(tekening))if(!perSlug.has(slug))throw new Error(`${id}: tekening ${slug} bestaat niet in Workout Guide`);
 for(const [id,slug] of Object.entries(bewerkt))if(!(slug in eigenTekeningen))throw new Error(`${id}: eigen tekening ${slug} bestaat niet`);
 const uit=eigen.map(oud=>{
  // Beelden van derden verdwijnen uit de lijst: de herkomst en de licentie ervan staan niet vast. Sinds 2/12/2026 ook
  // de links naar video's elders (MuscleWiki, wger): elke oefening heeft een eigen animatie (data/exercise-anim/).
  const {image_url,image_source,image_note,needs_media,art,spieren,hulpspieren,demo_url,demo_url_alt,musclewiki_slug,wger_id,...o}=oud;
  const slug=zelfde[o.id]||variant[o.id]?.[0];
  if(!slug){
   // Zonder eigen tegenhanger in Workout Guide staan de spieren met de hand in de koppeling.
   const [hoofd,hulp]=koppeling.spieren?.[o.id]||[];
   if(!Array.isArray(hoofd)||!Array.isArray(hulp))throw new Error(`geen spieren voor ${o.id} (${o.name_nl})`);
   const geleend=tekening[o.id]||bewerkt[o.id];
   if(geleend)return {...o,art:geleend,spieren:hoofd,hulpspieren:hulp};
   // Zonder tekening blijft de oefening onafgewerkt, en verborgen in de keuzelijsten van de klant.
   return {...o,spieren:hoofd,hulpspieren:hulp,...(needs_media?{needs_media:true}:{})};
  }
  if(!perSlug.has(slug))throw new Error(`${o.id}: tekening ${slug} bestaat niet in Workout Guide`);
  return {...o,art:slug,...spierenVan(perSlug.get(slug)),...(variant[o.id]?{image_note:variant[o.id][1]}:{})};
 });
 // Welke oefeningen van Workout Guide zijn al gedekt: door dezelfde oefening in Loggen 2, of uitdrukkelijk.
 const gedekt=new Set([...Object.values(zelfde),...(koppeling.gedekt||[])]);
 // Oefeningen van Workout Guide waarvan de tekening iets anders toont dan de oefening (koppeling.eigen_figuur):
 // ze blijven in de lijst, met een eigen figuur in plaats van de tekening, en eventueel een notitie.
 const vervangen=koppeling.eigen_figuur||{};
 const bestaand=new Map(oefeningen.filter(o=>o.source===BRON).map(o=>[o.bron_slug||o.art,o]));
 let hoogste=Math.max(...oefeningen.map(o=>Number(String(o.id).replace(/^ex_/,''))||0));
 const spiergroepVoor={'Posterior Chain':eigen.find(o=>o.id==='ex_020')?.spiergroep};
 const erbij=[];
 for(const item of manifest){
  if(gedekt.has(item.slug))continue;
  const id=bestaand.get(item.slug)?.id||`ex_${String(hoogste=volgendNummer(hoogste)).padStart(3,'0')}`;
  const nieuw=nieuweOefening(item,id,spiergroepVoor);
  if(Object.hasOwn(vervangen,item.slug)){const [figuur,notitie]=vervangen[item.slug];erbij.push({...nieuw,art:figuur,...(notitie?{image_note:notitie}:{}),bron_slug:item.slug});}
  else erbij.push(nieuw);
 }
 // Op nummer: wat er later bijkomt, staat achteraan en niet ergens tussenin.
 const nummer=o=>Number(String(o.id).replace(/^ex_/,''));
 return [...uit,...erbij.sort((a,b)=>nummer(a)-nummer(b)),...overige];
}

// De toelichting bovenaan data/exercises.json. Elk script dat de lijst schrijft, gebruikt deze.
export function lijstNotitie(alle){
 const oefeningen=alle.filter(o=>!inUitbreiding(o)),uitbreiding=alle.filter(inUitbreiding);
 const eigen=oefeningen.filter(isEigen).length,perBron=new Map();
 for(const o of oefeningen)if(!isEigen(o))perBron.set(o.source,(perBron.get(o.source)||0)+1);
 const uitOpen=new Map();
 for(const o of uitbreiding)uitOpen.set(o.source,(uitOpen.get(o.source)||0)+1);
 const open=uitbreiding.length?` Vanaf ex_${EERSTE_OPEN_NUMMER}: ${uitbreiding.length} oefeningen uit de open oefenlijst (data-open/exercises.json, ${[...uitOpen].map(([bron,aantal])=>`${aantal} uit ${bron==='mdk'?'de eigen regels van MDK (source "mdk")':bron}`).join(', ')}) die deze lijst nog niet had, met hetzelfde nummer; overgenomen door scripts/maak-open-oefenlijst.mjs, en wat deze lijst al onder een ander nummer had, staat in scripts/open-oefenlijst-in-app.json.`:'';
 const bronnen=[...perBron].map(([bron,aantal])=>`${aantal} uit ${bron==='workout-guide'?'Workout Guide':bron==='opengym'?'openGym':bron}`).join(', ');
 return `Oefenlijst van Loggen 2. ${eigen} eigen oefeningen (ex_001 tot ex_164, zonder source)${bronnen?` en, met de bron in source en Engelse namen, ${bronnen}`:''}. art = lijntekening in data/exercise-art/<art>.json en animatie in data/exercise-anim/<art>.json (tekening: Workout Guide, CC BY-SA 4.0, zie ATTRIBUTION.md daar; een naam die met mdk- begint is een eigen figuur); image_note = wat de tekening anders toont dan de oefening. cardio: true = gelogd met minuten en kilometers in plaats van herhalingen en kilo's. needs_media: true = nog geen tekening, verborgen in de keuzelijsten van de klant. demo_url is een externe video. bron_id = het id van de oefening in haar bron. Een oefening uit openGym (AGPL-3.0, zie data/OEFENLIJST-BRONNEN.md) draagt de tekening van haar basisbeweging met een notitie, of geen. Bijgewerkt door scripts/sync-oefenbeelden.mjs (Workout Guide), scripts/sync-oefeningen-fed.mjs (free-exercise-db) en scripts/sync-oefeningen-opengym.mjs (openGym).${open}`;
}

// De lijst op schijf: de kop leesbaar, daarna één oefening per regel. Met ruim 5.600 oefeningen is het bestand zo
// 1,5 MB in plaats van 2,3 MB, en toont een wijziging in Git één regel per oefening.
export const lijstTekst=oefeningen=>`{\n  "version": ${JSON.stringify(LIJST_VERSIE)},\n  "note": ${JSON.stringify(lijstNotitie(oefeningen))},\n  "exercises": [\n${oefeningen.map(o=>`    ${JSON.stringify(o)}`).join(',\n')}\n  ]\n}\n`;

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const bron=process.argv[2];
 if(!bron){console.error('Gebruik: node scripts/sync-oefenbeelden.mjs "<map met een kopie van github.com/bryllim/workout-guide>"');process.exit(1);}
 const pakket=join(resolve(bron),'packages/workout-guide');
 const manifest=JSON.parse(readFileSync(join(pakket,'manifest.json'),'utf8'));
 const koppeling=JSON.parse(readFileSync(join(root,'scripts/oefenbeelden-koppeling.json'),'utf8'));
 const eigenTekeningen=JSON.parse(readFileSync(join(root,'scripts/eigen-oefenbeelden.json'),'utf8')).tekeningen;
 const lijstPad=join(root,'data/exercises.json'),lijst=JSON.parse(readFileSync(lijstPad,'utf8'));
 const oefeningen=metUitbreidingErachter(lijst.exercises,eigenLijst=>werkOefenlijstBij(eigenLijst,manifest,koppeling,eigenTekeningen));
 const gebruikt=[...new Set(oefeningen.map(o=>o.art).filter(Boolean))].sort();
 mkdirSync(ART_MAP,{recursive:true});
 // Tekeningen die niet meer gebruikt worden, gaan weg; alleen bestanden die dit script zelf schrijft.
 for(const naam of readdirSync(ART_MAP))if(naam.endsWith('.json')&&naam!=='bronnen.json'&&!gebruikt.includes(naam.slice(0,-5))&&!(naam.slice(0,-5) in eigenTekeningen)&&!isEigenFiguur(naam))rmSync(join(ART_MAP,naam));
 const perSlug=new Map(manifest.map(item=>[item.slug,item])),bronnen={};let tekens=0;
 for(const slug of gebruikt){
  // Een eigen bewerking wordt hier niet opnieuw gemaakt: dat doet scripts/maak-eigen-oefenbeelden.mjs.
  if(slug in eigenTekeningen){
   const eigen=eigenTekeningen[slug],pad=join(ART_MAP,`${slug}.json`);
   if(!existsSync(pad))throw new Error(`eigen tekening ${slug} ontbreekt: draai eerst node scripts/maak-eigen-oefenbeelden.mjs ${slug}`);
   tekens+=readFileSync(pad,'utf8').length;
   bronnen[slug]={naam:eigen.naam,bewerking:{naar:eigen.basis,wijziging:eigen.wijziging}};
   continue;
  }
  // Een eigen figuur ook niet: dat doet scripts/maak-oefenfiguren.mjs.
  if(isEigenFiguur(slug)){
   const pad=join(ART_MAP,`${slug}.json`);
   if(!existsSync(pad))throw new Error(`eigen figuur ${slug} ontbreekt: draai eerst node scripts/maak-oefenfiguren.mjs`);
   tekens+=readFileSync(pad,'utf8').length;
   // Een basisfiguur (mdk-basis-<familie>) hoort bij een bewegingsfamilie, niet bij één oefening.
   bronnen[slug]={naam:slug.startsWith('mdk-basis-')?`Basisfiguur: ${slug.slice(10).replace(/-/g,' ')}`:oefeningen.find(o=>o.art===slug).name_en,eigen:true};
   continue;
  }
  const item=perSlug.get(slug);
  const tekening=maakTekening(BEELDEN.map(n=>leesPadUitSvg(readFileSync(join(pakket,'assets',slug,`frame-${n}.svg`),'utf8'))));
  const tekst=JSON.stringify(tekening);tekens+=tekst.length;
  writeFileSync(join(ART_MAP,`${slug}.json`),tekst);
  const eerste=item.frames.find(f=>f.index===BEELDEN[0])?.attribution?.source;
  bronnen[slug]={naam:item.name,...(eerste?{everkinetic:eerste.url}:{})};
 }
 writeFileSync(join(ART_MAP,'bronnen.json'),`${JSON.stringify({licentie:'CC BY-SA 4.0',licentie_url:'https://creativecommons.org/licenses/by-sa/4.0/',maker:'Bryl Lim',bron:'https://github.com/bryllim/workout-guide',naar:'Everkinetic, https://github.com/everkinetic/data',eigen_figuren:'Tekeningen met eigen: true (de naam begint met mdk-) zijn eigen werk van MDK Personal Coaching, gemaakt door scripts/maak-oefenfiguren.mjs. Ze zijn niet afgeleid van Workout Guide en vallen niet onder de licentie hierboven.',tekeningen:bronnen},null,1)}\n`);
 writeFileSync(lijstPad,lijstTekst(oefeningen));
 console.log(`${oefeningen.length} oefeningen in de lijst: ${oefeningen.filter(isEigen).length} eigen (${oefeningen.filter(o=>isEigen(o)&&o.art).length} met tekening), ${oefeningen.filter(o=>o.source===BRON).length} uit Workout Guide (${oefeningen.filter(o=>o.cardio).length} cardio).`);
 console.log(`${gebruikt.length} tekeningen in data/exercise-art (${gebruikt.filter(slug=>slug in eigenTekeningen).length} eigen bewerkingen, ${gebruikt.filter(isEigenFiguur).length} eigen figuren), samen ${(tekens/1e6).toFixed(1)} MB.`);
}
