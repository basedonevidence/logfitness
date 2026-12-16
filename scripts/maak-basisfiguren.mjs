#!/usr/bin/env node
// Maakt de basisfiguren (scripts/oefenfiguur/basis.mjs): data/exercise-art/mdk-basis-<familie>.json.
//
//   node scripts/maak-basisfiguren.mjs                  schrijft alle basisfiguren
//   node scripts/maak-basisfiguren.mjs --blad <voorvoegsel>   overzichtsbladen als png, zonder iets te schrijven
import {writeFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {maakFiguur,inktVan} from './maak-oefenfiguren.mjs';
import {blad} from './oefenfiguur/teken.mjs';
import {ART_MAP} from './sync-oefenbeelden.mjs';
import {BASIS} from './oefenfiguur/basis.mjs';

export {BASIS};
export const BASIS_VOORVOEGSEL='mdk-basis-';
export const basisSlug=familie=>BASIS_VOORVOEGSEL+familie;

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const args=process.argv.slice(2),namen=Object.keys(BASIS);
 if(args[0]==='--blad'){
  const per=Number(process.env.PER||24),kolommen=Number(process.env.KOLOMMEN||4),maat=Number(process.env.MAAT||190);
  for(let i=0,n=1;i<namen.length;i+=per,n++){
   const cellen=namen.slice(i,i+per).map(naam=>{try{return {naam,beelden:inktVan(BASIS[naam])};}catch(fout){return {naam:`${naam}: ${fout.message}`,beelden:['','']};}});
   console.log(await blad(cellen,`${args[1]}-${String(n).padStart(2,'0')}.png`,{kolommen,maat}));
  }
 }else for(const naam of namen){
  const tekening=await maakFiguur(BASIS[naam]),tekst=JSON.stringify(tekening);
  writeFileSync(join(ART_MAP,`${basisSlug(naam)}.json`),tekst);
  console.log(`${basisSlug(naam)}: ${tekst.length} tekens`);
 }
}
