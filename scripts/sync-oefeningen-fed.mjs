#!/usr/bin/env node
// Vult de oefenlijst aan met de oefeningen van free-exercise-db die Loggen 2 nog niet heeft.
//
//   node scripts/sync-oefeningen-fed.mjs "<map met een kopie van github.com/yuhonas/free-exercise-db, of het bestand dist/exercises.json>"
//
// free-exercise-db is een lijst van ruim 800 oefeningen in het Engels, vrijgegeven in het publieke domein (The
// Unlicense). Alleen de tekst wordt gebruikt: naam, spieren en materiaal. De foto's van die bron NIET (de herkomst
// ervan staat niet vast). Elke oefening krijgt wel een tekening: een van Workout Guide die dezelfde beweging toont,
// of een eigen figuur (scripts/maak-oefenfiguren.mjs). Welke, staat in scripts/oefeningen-fed-tekeningen.json.
//
// Wat het doet:
//  1. Rekoefeningen en cardio blijven buiten beschouwing (cardio staat er al, met tekening, uit Workout Guide).
//  2. scripts/oefeningen-fed-koppeling.json zegt welke oefeningen Loggen 2 al heeft ('zelfde'), welke twee keer in
//     de bron staan ('dubbel') en welke om een andere reden wegblijven ('niet'). Al de rest komt erbij, met
//     source: "free-exercise-db" en het id van de bron in bron_id.
//  3. Een tweede keer draaien verandert niets: een oefening houdt haar id (teruggevonden via bron_id), en een
//     nieuwe oefening krijgt een nummer boven het hoogste van de hele lijst, en nooit een nummer uit het vergeven
//     blok (GERESERVEERD in scripts/sync-oefenbeelden.mjs).
//  4. Twee oefeningen met dezelfde naam komen er niet in: het script stopt en zegt welke.
//  5. scripts/oefeningen-fed-tekeningen.json zegt per oefening welke tekening ze draagt: 'tekening' (de tekening
//     van Workout Guide toont deze oefening), 'variant' (ze toont de basisbeweging; de notitie zegt wat anders is)
//     of 'figuur' (een eigen figuur, met de naam mdk-<id>). Een oefening zonder tekening komt er niet in: het
//     script stopt en zegt welke.
import {readFileSync,writeFileSync,existsSync,statSync,realpathSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {lijstTekst,volgendNummer,metUitbreidingErachter,inUitbreiding} from './sync-oefenbeelden.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const BRON='free-exercise-db';
export const NIET_CATEGORIE=Object.freeze(['stretching','cardio']);

// De woorden van free-exercise-db in die van de oefenlijst van Loggen 2.
// SPIER: de spier op de spierkaart (assets/features/client/spieren-model.js); de nek staat niet op die kaart.
export const SPIER=Object.freeze({abdominals:'buik',abductors:'billen',adductors:'adductoren',biceps:'biceps',calves:'kuiten',chest:'borst',forearms:'onderarmen',glutes:'billen',hamstrings:'hamstrings',lats:'lats','lower back':'onderrug','middle back':'bovenrug',neck:null,quadriceps:'quadriceps',shoulders:'schouders',traps:'trapezius',triceps:'triceps'});
export const SPIERGROEP=Object.freeze({abdominals:'core',abductors:'billen',adductors:'benen',biceps:'armen',calves:'kuiten',chest:'borst',forearms:'armen',glutes:'billen',hamstrings:'benen',lats:'rug','lower back':'rug','middle back':'rug',neck:'nek',quadriceps:'benen',shoulders:'schouders',traps:'rug',triceps:'armen'});
export const SECUNDAIR=Object.freeze({abdominals:'core',abductors:'abductoren',adductors:'adductoren',biceps:'biceps',calves:'kuiten',chest:'borst',forearms:'onderarmen',glutes:'billen',hamstrings:'hamstrings',lats:'lats','lower back':'onderrug','middle back':'bovenrug',neck:'nek',quadriceps:'quadriceps',shoulders:'schouders',traps:'trapezius',triceps:'triceps'});
// Zonder materiaal in de bron is het een oefening op lichaamsgewicht; "other" is van alles (slee, touw, ketting, band).
export const MATERIAAL=Object.freeze({barbell:'barbell',dumbbell:'dumbbells',cable:'cable machine',machine:'machine',kettlebells:'kettlebell',bands:'resistance band','body only':'bodyweight','medicine ball':'medicine ball','exercise ball':'fitnessbal','e-z curl bar':'EZ-bar',other:'overig',null:'bodyweight'});
// De bron kent één buikspier. Draaien, zijwaarts buigen en weerstaan aan draaiing trainen de schuine buikspieren.
const SCHUIN=/twist|oblique|side[_-]bend|side[_-]jackknife|windmill|pallof|judo|landmine_180|cable_lift|spell_caster|cross-body_crunch/i;

export function spierenVan(item){
 const eerste=item.primaryMuscles?.[0];
 if(!(eerste in SPIER))throw new Error(`onbekende spier bij ${item.id}: ${eerste}`);
 let hoofd=SPIER[eerste]?[SPIER[eerste]]:[],erbij=[];
 if(eerste==='abdominals'&&SCHUIN.test(item.id)){hoofd=['schuine-buik'];erbij=['buik'];}
 const hulp=[...erbij];
 for(const naam of [...(item.primaryMuscles||[]).slice(1),...(item.secondaryMuscles||[])]){
  if(!(naam in SPIER))throw new Error(`onbekende hulpspier bij ${item.id}: ${naam}`);
  if(SPIER[naam])hulp.push(SPIER[naam]);
 }
 return {spieren:hoofd,hulpspieren:[...new Set(hulp)].filter(spier=>!hoofd.includes(spier))};
}

// De tekening van een oefening: art en, bij een variant, de notitie die zegt wat de tekening anders toont.
export const FIGUUR_VOORVOEGSEL='mdk-';
export const figuurSlug=bronId=>FIGUUR_VOORVOEGSEL+String(bronId).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
export function tekeningVan(bronId,tekeningen){
 if(!tekeningen)return {};
 const zelfde=tekeningen.tekening?.[bronId],variant=tekeningen.variant?.[bronId],figuur=(tekeningen.figuur||[]).includes(bronId);
 if([zelfde,variant,figuur].filter(Boolean).length>1)throw new Error(`${bronId} staat meer dan één keer bij de tekeningen`);
 if(zelfde)return {art:zelfde};
 if(variant)return {art:variant[0],image_note:variant[1]};
 if(figuur)return {art:figuurSlug(bronId)};
 return {};
}

// De oefening zoals ze in data/exercises.json komt te staan.
export function nieuweOefening(item,id,tekeningen){
 const eerste=item.primaryMuscles?.[0],spiergroep=SPIERGROEP[eerste];
 if(!spiergroep)throw new Error(`onbekende spier bij ${item.id}: ${eerste}`);
 const equipment=MATERIAAL[String(item.equipment)];if(!equipment)throw new Error(`onbekend materiaal bij ${item.id}: ${item.equipment}`);
 const naam=String(item.name||'').trim();if(!naam)throw new Error(`oefening zonder naam: ${item.id}`);
 const secundair=[...new Set((item.secondaryMuscles||[]).map(spier=>SECUNDAIR[spier]).filter(Boolean))];
 const {art,image_note}=tekeningVan(item.id,tekeningen);
 return {id,name_nl:naam,name_en:naam,spiergroep,secundair,equipment,...(art?{art}:{}),...spierenVan(item),...(image_note?{image_note}:{}),source:BRON,bron_id:item.id};
}

// Twee namen zijn dezelfde als ze alleen in hoofdletters, streepjes of leestekens verschillen.
export const naamSleutel=naam=>String(naam||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'');

// Geeft de nieuwe lijst terug: eerst alles wat niet van deze bron komt (ongewijzigd), dan de oefeningen van
// free-exercise-db op nummer.
export function werkOefenlijstBij(oefeningen,bron,koppeling,tekeningen){
 const zelfde=koppeling.zelfde||{},dubbel=koppeling.dubbel||{},niet=koppeling.niet||{};
 const opBronId=new Map(bron.map(item=>[item.id,item]));
 const anderen=oefeningen.filter(o=>o.source!==BRON),opId=new Map(anderen.map(o=>[o.id,o]));
 // De koppeling moet kloppen: bestaande sleutels, bestaande doelen, en elke sleutel maar één keer.
 const sleutels=[...Object.keys(zelfde),...Object.keys(dubbel),...Object.keys(niet)];
 if(new Set(sleutels).size!==sleutels.length)throw new Error(`een oefening staat twee keer in de koppeling: ${sleutels.find((s,i)=>sleutels.indexOf(s)!==i)}`);
 for(const sleutel of sleutels){
  const item=opBronId.get(sleutel);
  if(!item)throw new Error(`koppeling voor een oefening die niet in de bron staat: ${sleutel}`);
  if(NIET_CATEGORIE.includes(item.category))throw new Error(`${sleutel} is ${item.category} en hoeft niet in de koppeling`);
 }
 for(const [sleutel,doel] of Object.entries(zelfde))if(!opId.has(doel))throw new Error(`${sleutel}: ${doel} bestaat niet in de oefenlijst`);
 for(const [sleutel,doel] of Object.entries(dubbel)){
  const item=opBronId.get(doel);
  if(!item||NIET_CATEGORIE.includes(item.category)||sleutels.includes(doel))throw new Error(`${sleutel}: ${doel} wordt zelf niet toegevoegd`);
 }
 const weg=new Set(sleutels),bestaand=new Map(oefeningen.filter(o=>o.source===BRON).map(o=>[o.bron_id,o]));
 let hoogste=Math.max(0,...oefeningen.map(o=>Number(String(o.id).replace(/^ex_/,''))||0));
 // Geen twee oefeningen met dezelfde naam, ook niet met een oefening die er al stond.
 const namen=new Map();
 for(const o of anderen)for(const naam of [o.name_nl,o.name_en])if(naam)namen.set(naamSleutel(naam),`${o.id} ${o.name_nl}`);
 const erbij=[];
 for(const item of bron){
  if(NIET_CATEGORIE.includes(item.category)||weg.has(item.id))continue;
  const sleutel=naamSleutel(item.name);
  if(namen.has(sleutel))throw new Error(`${item.id} heet zoals ${namen.get(sleutel)}: zet ze in de koppeling`);
  namen.set(sleutel,item.id);
  const oefening=nieuweOefening(item,bestaand.get(item.id)?.id||`ex_${String(hoogste=volgendNummer(hoogste)).padStart(3,'0')}`,tekeningen);
  if(tekeningen&&!oefening.art)throw new Error(`geen tekening voor ${item.id}: zet ze in scripts/oefeningen-fed-tekeningen.json`);
  erbij.push(oefening);
 }
 // Een tekening voor een oefening die er niet bij komt, is een vergissing.
 if(tekeningen){
  const erin=new Set(erbij.map(o=>o.bron_id));
  for(const id of [...Object.keys(tekeningen.tekening||{}),...Object.keys(tekeningen.variant||{}),...(tekeningen.figuur||[])])if(!erin.has(id))throw new Error(`tekening voor een oefening die niet toegevoegd wordt: ${id}`);
 }
 const nummer=o=>Number(String(o.id).replace(/^ex_/,''));
 return [...anderen,...erbij.sort((a,b)=>nummer(a)-nummer(b))];
}

// De lijst van de bron: het bestand zelf, of een map waarin het staat (dist/exercises.json of exercises.json).
export function bronPad(opgegeven){
 const pad=resolve(opgegeven);
 if(existsSync(pad)&&statSync(pad).isFile())return pad;
 for(const kandidaat of [join(pad,'dist/exercises.json'),join(pad,'exercises.json')])if(existsSync(kandidaat)&&statSync(kandidaat).isFile())return kandidaat;
 throw new Error(`geen exercises.json gevonden in ${pad}`);
}

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 if(!process.argv[2]){console.error('Gebruik: node scripts/sync-oefeningen-fed.mjs "<map met een kopie van github.com/yuhonas/free-exercise-db, of het bestand dist/exercises.json>"');process.exit(1);}
 const bron=JSON.parse(readFileSync(bronPad(process.argv[2]),'utf8'));
 const koppeling=JSON.parse(readFileSync(join(root,'scripts/oefeningen-fed-koppeling.json'),'utf8'));
 const tekeningen=JSON.parse(readFileSync(join(root,'scripts/oefeningen-fed-tekeningen.json'),'utf8'));
 const lijstPad=join(root,'data/exercises.json'),lijst=JSON.parse(readFileSync(lijstPad,'utf8'));
 const oefeningen=metUitbreidingErachter(lijst.exercises,eigenLijst=>werkOefenlijstBij(eigenLijst,bron,koppeling,tekeningen));
 for(const o of oefeningen)if(o.source===BRON&&!existsSync(join(root,'data/exercise-art',`${o.art}.json`)))throw new Error(`${o.bron_id}: tekening ${o.art} ontbreekt in data/exercise-art${o.art.startsWith(FIGUUR_VOORVOEGSEL)?' (draai eerst node scripts/maak-oefenfiguren.mjs)':''}`);
 writeFileSync(lijstPad,lijstTekst(oefeningen));
 const erbij=oefeningen.filter(o=>o.source===BRON&&!inUitbreiding(o)).length,inBron=bron.filter(item=>!NIET_CATEGORIE.includes(item.category)).length;
 const fed=oefeningen.filter(o=>o.source===BRON&&!inUitbreiding(o));
 console.log(`${oefeningen.length} oefeningen in de lijst, waarvan ${erbij} uit free-exercise-db: ${fed.filter(o=>!o.image_note&&!o.art.startsWith(FIGUUR_VOORVOEGSEL)).length} met de tekening van dezelfde oefening, ${fed.filter(o=>o.image_note).length} met een variant en een notitie, ${fed.filter(o=>o.art.startsWith(FIGUUR_VOORVOEGSEL)).length} met een eigen figuur.`);
 console.log(`De bron telt ${bron.length} oefeningen: ${bron.length-inBron} rekoefeningen en cardio blijven buiten beschouwing, ${Object.keys(koppeling.zelfde||{}).length} had Loggen 2 al, ${Object.keys(koppeling.dubbel||{}).length} staan dubbel in de bron, ${Object.keys(koppeling.niet||{}).length} blijven om een andere reden weg.`);
}
