#!/usr/bin/env node
// De eigen oefeningen van MDK: alle families samen. Zie motor.mjs voor de schrijfwijze.
//
//   node scripts/eigen-oefeningen/index.mjs            toont hoeveel oefeningen elke familie geeft
//   node scripts/eigen-oefeningen/index.mjs <woord>    toont de oefeningen met dat woord in hun sleutel of naam
//
// De oefeningen komen in de open oefenlijst via scripts/maak-open-oefenlijst.mjs: dat script laat weg wat de lijst al
// heeft en geeft elke oefening haar vaste nummer.
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {alleOefeningen,oefeningenVan} from './motor.mjs';
import borst from './families/borst.mjs';
import schouders from './families/schouders.mjs';
import rug from './families/rug.mjs';
import armen from './families/armen.mjs';
import benen from './families/benen.mjs';
import core from './families/core.mjs';
import mobiliteit from './families/mobiliteit.mjs';
import conditie from './families/conditie.mjs';

export const FAMILIES=Object.freeze([...borst,...schouders,...rug,...armen,...benen,...core,...mobiliteit,...conditie]);
export const eigenOefeningen=()=>alleOefeningen(FAMILIES);

const rechtstreeks=(()=>{try{return realpathSync(process.argv[1]||'')===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}})();
if(rechtstreeks){
 const woord=(process.argv[2]||'').toLowerCase(),alle=eigenOefeningen();
 if(woord){
  for(const o of alle.filter(o=>`${o.bron_id} ${o.name_nl} ${o.name_en}`.toLowerCase().includes(woord)))console.log(`${o.name_nl}  |  ${o.name_en}  |  ${o.spiergroep}: ${o.spieren.join('+')||'-'} > ${o.hulpspieren.join('+')||'-'}  |  ${o.equipment}  |  ${o.art}`);
 }else{
  for(const familie of FAMILIES)console.log(`${String(oefeningenVan(familie).length).padStart(4)}  ${familie.sleutel} (${familie.groep})`);
 }
 const perGroep={};for(const o of alle)perGroep[o.spiergroep]=(perGroep[o.spiergroep]||0)+1;
 console.log(`\n${alle.length} oefeningen in ${FAMILIES.length} families: ${Object.entries(perGroep).map(([groep,aantal])=>`${groep} ${aantal}`).join(', ')}`);
}
