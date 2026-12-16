#!/usr/bin/env node
// Maakt de oefenanimaties: per tekening een korte lus van de beweging, in data/exercise-anim/<tekening>.json.
// Opdracht van Maxime (2/12/2026): elke oefening een eigen animatie, zonder MuscleWiki of een andere bron van buiten.
//
//   node scripts/maak-oefenanimaties.mjs                    alle animaties
//   node scripts/maak-oefenanimaties.mjs <tekening> …       alleen die (bv. squat mdk-basis-sprong)
//   node scripts/maak-oefenanimaties.mjs --blad <voorvoegsel> <tekening> …   beelden naast elkaar als png, zonder te schrijven
//   node scripts/maak-oefenanimaties.mjs --tel              hoeveel tekeningen een animatie hebben en hoeveel nog niet
//
// Een animatie is altijd een eigen figuur van MDK in beweging (scripts/oefenfiguur/): de tussenhoudingen tussen de
// begin- en de eindhouding worden uitgerekend (scripts/oefenfiguur/beweging.mjs). Voor een tekening die zelf al een
// eigen figuur is (mdk-…), is dat dat figuur; voor een tekening van Workout Guide staat in
// scripts/oefenfiguur/animaties.mjs een eigen figuur met dezelfde beweging. Geen lijn van Workout Guide gaat mee:
// de animaties zijn eigen werk van MDK.
//
// Het bestand: {vb:[x,y,zijde], f:[pad per beeld]}; de beelden lopen van de begin- naar de eindhouding, de app
// speelt ze heen en terug.
import {writeFileSync,mkdirSync,readFileSync,realpathSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inkt,pasOpVlak,trek,blad,STIJL} from './oefenfiguur/teken.mjs';
import {bewegingsTaferelen} from './oefenfiguur/beweging.mjs';
import {FIGUREN} from './oefenfiguur/oefeningen/index.mjs';
import {BASIS} from './oefenfiguur/basis.mjs';
import {ANIMATIES} from './oefenfiguur/animaties.mjs';
import {maakTekening} from './sync-oefenbeelden.mjs';
import {figuurSlug} from './sync-oefeningen-fed.mjs';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
export const ANIM_MAP=join(ROOT,'data','exercise-anim');
export const BEELDEN=Number(process.env.BEELDEN||9);

// Alle figuren met de naam van de tekening waar ze bij horen.
export function figuurPerTekening(){
 const uit=new Map();
 for(const [id,f] of Object.entries(FIGUREN))uit.set(figuurSlug(id),f);
 for(const [naam,f] of Object.entries(BASIS))uit.set(`mdk-basis-${naam}`,f);
 for(const [slug,f] of Object.entries(ANIMATIES))uit.set(slug,f);
 return uit;
}

// De inkt van elk beeld, op één schaal en plaats voor de hele beweging.
export function beweegInkt(figuur,beelden=BEELDEN){
 const t=bewegingsTaferelen(figuur,beelden),T=pasOpVlak(t,figuur.pas);
 return t.map(tafereel=>inkt(tafereel,STIJL.vet,T));
}
export async function maakAnimatie(figuur,{beelden=BEELDEN,tolerantie=0.3}={}){
 const paden=[];for(const beeld of beweegInkt(figuur,beelden))paden.push(await trek(beeld,{schaal:3,tolerantie}));
 return maakTekening(paden);
}

const gebruikteTekeningen=()=>[...new Set(JSON.parse(readFileSync(join(ROOT,'data','exercises.json'),'utf8')).exercises.map(e=>e.art).filter(Boolean))].sort();

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const args=process.argv.slice(2),figuren=figuurPerTekening();
 if(args[0]==='--tel'){
  const alle=gebruikteTekeningen(),zonder=alle.filter(s=>!figuren.has(s));
  console.log(`${alle.length} tekeningen in gebruik, ${alle.length-zonder.length} met een figuur, ${zonder.length} zonder`);
  if(zonder.length)console.log(zonder.join(' '));
 }else if(args[0]==='--blad'){
  const [,voorvoegsel,...namen]=args,maat=Number(process.env.MAAT||150);
  const cellen=namen.map(naam=>{const f=figuren.get(naam);if(!f)return {naam:`${naam}: geen figuur`,beelden:['']};try{return {naam,beelden:beweegInkt(f)};}catch(fout){return {naam:`${naam}: ${fout.message}`,beelden:['']};}});
  console.log(await blad(cellen,`${voorvoegsel}.png`,{kolommen:1,maat}));
 }else{
  mkdirSync(ANIM_MAP,{recursive:true});
  const namen=args.length?args:gebruikteTekeningen().filter(s=>figuren.has(s));
  let totaal=0;
  for(const naam of namen){
   const f=figuren.get(naam);if(!f)throw new Error(`geen figuur voor de tekening ${naam}`);
   const tekst=JSON.stringify(await maakAnimatie(f));totaal+=tekst.length;
   writeFileSync(join(ANIM_MAP,`${naam}.json`),tekst);
   console.log(`${naam}: ${(tekst.length/1024).toFixed(1)} kB`);
  }
  console.log(`${namen.length} animaties, samen ${(totaal/1048576).toFixed(1)} MB`);
 }
}
