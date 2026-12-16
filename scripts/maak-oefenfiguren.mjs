#!/usr/bin/env node
// Maakt de eigen oefenfiguren: tekeningen voor oefeningen waar Workout Guide geen tekening voor heeft.
// Opdracht van Maxime (12/11/2026): "maak dat elke oefening een tekening heeft".
//
//   node scripts/maak-oefenfiguren.mjs                      schrijft data/exercise-art/mdk-<naam>.json voor elk figuur
//   node scripts/maak-oefenfiguren.mjs <bron_id of slug> …  alleen die figuren
//   node scripts/maak-oefenfiguren.mjs --blad <voorvoegsel> [zoekwoord …]   overzichtsbladen als png, zonder iets te schrijven
//
// Een figuur is geen bewerking van een bestaande tekening: het lichaam (scripts/oefenfiguur/lijf.mjs) en het
// materiaal (spullen.mjs) zijn hier uit eenvoudige vormen opgebouwd, en per oefening staat een begin- en een
// eindhouding in scripts/oefenfiguur/oefeningen/. De tekeningen zijn eigen werk van MDK; de vermelding van
// Workout Guide geldt er niet voor. Ze krijgen een naam die met mdk- begint, zodat de app ze herkent.
import {writeFileSync,realpathSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {los,lijf} from './oefenfiguur/lijf.mjs';
import {inkt,pasOpVlak,trek,blad,STIJL} from './oefenfiguur/teken.mjs';
import {FIGUREN} from './oefenfiguur/oefeningen/index.mjs';
import {maakTekening,ART_MAP,isEigenFiguur} from './sync-oefenbeelden.mjs';
import {figuurSlug} from './sync-oefeningen-fed.mjs';

export {FIGUREN,isEigenFiguur};
// De naam van het bestand: mdk-<id van de oefening bij free-exercise-db, in kleine letters met streepjes>.
export const slugVan=figuurSlug;

// De taferelen van een figuur: per pose het lichaam met het materiaal erbij.
export function taferelen(figuur){
 return figuur.poses.map((pose,i)=>{
  const g=los(figuur.aanzicht||'zij',pose);
  return [...lijf(g,figuur.lijf),...(figuur.spullen?figuur.spullen(g,i,pose):[])];
 });
}
// De inkt van beide poses, op dezelfde schaal en plaats.
export function inktVan(figuur){
 const t=taferelen(figuur),T=pasOpVlak(t,figuur.pas);
 return [inkt(t[0],STIJL.vet,T),inkt(t[1],STIJL.dubbel,T)];
}
// De tekening zoals de app ze leest: {vb, f}.
export async function maakFiguur(figuur,opties){
 const paden=[];for(const beeld of inktVan(figuur))paden.push(await trek(beeld,opties));
 return maakTekening(paden);
}

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const args=process.argv.slice(2);
 if(args[0]==='--blad'){
  const [,voorvoegsel,...zoek]=args,per=Number(process.env.PER||24),kolommen=Number(process.env.KOLOMMEN||4),maat=Number(process.env.MAAT||190);
  const gekozen=Object.keys(FIGUREN).filter(id=>!zoek.length||zoek.some(z=>id.toLowerCase().includes(z.toLowerCase())||FIGUREN[id].groep===z));
  for(let i=0,n=1;i<gekozen.length;i+=per,n++){
   const cellen=gekozen.slice(i,i+per).map(id=>{try{return {naam:id,beelden:inktVan(FIGUREN[id])};}catch(fout){return {naam:`${id}: ${fout.message}`,beelden:['','']};}});
   console.log(await blad(cellen,`${voorvoegsel}-${String(n).padStart(2,'0')}.png`,{kolommen,maat}));
  }
 }else{
  const gevraagd=args.length?args:Object.keys(FIGUREN);
  for(const naam of gevraagd){
   const id=Object.keys(FIGUREN).find(k=>k===naam||slugVan(k)===naam);
   if(!id)throw new Error(`geen figuur met de naam ${naam}`);
   const tekening=await maakFiguur(FIGUREN[id]),tekst=JSON.stringify(tekening);
   writeFileSync(join(ART_MAP,`${slugVan(id)}.json`),tekst);
   console.log(`${slugVan(id)}: ${tekst.length} tekens, kader ${tekening.vb.join(' ')}`);
  }
 }
}
