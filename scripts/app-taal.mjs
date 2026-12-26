#!/usr/bin/env node
// Het Engelse woordenboek van de iPhone- en de Android-app (nr. 34, 22/12/2026).
//
// De apps gebruiken dezelfde afspraak als web: t("Nederlandse zin"), de Nederlandse zin is de sleutel. Dit script legt
// alle woordenboeken van web (assets/i18n/en*.js) samen met de zinnen die enkel in de apps staan
// (scripts/app-taal-extra.json) en schrijft het resultaat als en.json in elke app die in deze werkmap staat.
//
//   node scripts/app-taal.mjs            schrijft de woordenboeken en meldt wat er nog ontbreekt
//   node scripts/app-taal.mjs --kijk     schrijft niets; eindigt met een fout als er een vertaling ontbreekt of als en.json achterloopt
import {readFileSync,writeFileSync,existsSync,readdirSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=join(dirname(fileURLToPath(import.meta.url)),'..');
const EXTRA=join(ROOT,'scripts','app-taal-extra.json');
export const APPS=[
 {naam:'iPhone',bron:join(ROOT,'ios','MDKLoggen'),soort:'.swift',doel:join(ROOT,'ios','MDKLoggen','en.json')},
 {naam:'Android',bron:join(ROOT,'android','app','src','main','kotlin'),soort:'.kt',doel:join(ROOT,'android','app','src','main','assets','en.json')},
];
const recht=tekst=>tekst.replace(/[’‘]/g,"'");
const lees=letterlijk=>letterlijk.replace(/\\u\{([0-9a-fA-F]+)\}/g,(_,c)=>String.fromCodePoint(parseInt(c,16))).replace(/\\u([0-9a-fA-F]{4})/g,(_,c)=>String.fromCharCode(parseInt(c,16))).replace(/\\n/g,'\n').replace(/\\(["'\\$])/g,'$1');

// Elke zin in t("…"), meervoud(n, "…", "…") en AppFout("…"): een foutmelding krijgt haar vertaling pas als ze op het
// scherm komt. Een zin met een ingebouwde waarde (\(x) in Swift, $x in Kotlin) kan
// nooit een sleutel zijn: die komt apart terug, zodat ze een plaatshouder krijgt.
export function zinnenIn(code,soort){
 const zinnen=new Set(),fout=new Set(),tekst='"((?:[^"\\\\\\n]|\\\\.)*)"';
 const neem=s=>{(soort==='.swift'?/\\\(/:/(?<!\\)\$[A-Za-z{]/).test(s)?fout.add(s):zinnen.add(lees(s));};
 for(const m of code.matchAll(new RegExp(`(?<![A-Za-z0-9_.])(?:t|AppFout)\\(\\s*${tekst}`,'g')))neem(m[1]);
 for(const m of code.matchAll(new RegExp(`(?<![A-Za-z0-9_.])meervoud\\([^"\\n]*?${tekst}\\s*,\\s*${tekst}`,'g'))){neem(m[1]);neem(m[2]);}
 return {zinnen:[...zinnen],fout:[...fout]};
}
const bestanden=(map,soort)=>readdirSync(map,{withFileTypes:true}).flatMap(f=>f.isDirectory()?bestanden(join(map,f.name),soort):f.name.endsWith(soort)?[join(map,f.name)]:[]);

export async function webBoek(){
 const map=join(ROOT,'assets','i18n'),boek={};
 for(const naam of readdirSync(map).filter(n=>/^en.*\.js$/.test(n)).sort())Object.assign(boek,(await import(pathToFileURL(join(map,naam)))).default);
 return boek;
}
export async function maakBoek(){
 const web=await webBoek(),extra=existsSync(EXTRA)?JSON.parse(readFileSync(EXTRA,'utf8')):{},boek={};
 for(const [nl,en] of [...Object.entries(web),...Object.entries(extra)]){boek[nl]=en;boek[recht(nl)]??=en;}
 return boek;
}
export function ontbreekt(app,boek){
 const weg=new Map(),fout=new Map();
 for(const pad of bestanden(app.bron,app.soort)){
  const {zinnen,fout:slecht}=zinnenIn(readFileSync(pad,'utf8'),app.soort),naam=pad.slice(app.bron.length+1);
  for(const z of zinnen)if(!(z in boek)&&!(recht(z) in boek))weg.set(z,naam);
  for(const z of slecht)fout.set(z,naam);
 }
 return {weg,fout};
}
async function hoofd(){
 const kijk=process.argv.includes('--kijk'),boek=await maakBoek();let stuk=0;
 for(const app of APPS){
  if(!existsSync(app.bron)){console.log(`${app.naam}: niet in deze werkmap`);continue;}
  const {weg,fout}=ontbreekt(app,boek);
  // De sleutel staat in en.json precies zoals in de app (rechte of ronde apostrof).
  const lijst={...boek};for(const pad of bestanden(app.bron,app.soort))for(const z of zinnenIn(readFileSync(pad,'utf8'),app.soort).zinnen)if(!(z in lijst)&&recht(z) in lijst)lijst[z]=lijst[recht(z)];
  const uit=JSON.stringify(Object.fromEntries(Object.entries(lijst).sort(([a],[b])=>a<b?-1:a>b?1:0)),null,0)+'\n';
  for(const [z,naam] of weg)console.log(`${app.naam} zonder Engels (${naam}): ${z}`);
  for(const [z,naam] of fout)console.log(`${app.naam} zin met een ingebouwde waarde (${naam}): ${z}`);
  stuk+=weg.size+fout.size;
  if(kijk){if(!existsSync(app.doel)||readFileSync(app.doel,'utf8')!==uit){console.log(`${app.naam}: en.json loopt achter, draai node scripts/app-taal.mjs`);stuk++;}}
  else{mkdirSync(dirname(app.doel),{recursive:true});writeFileSync(app.doel,uit);}
  console.log(`${app.naam}: ${Object.keys(lijst).length} zinnen, ${weg.size} zonder Engels, ${fout.size} met een ingebouwde waarde`);
 }
 if(kijk&&stuk)process.exit(1);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await hoofd();
