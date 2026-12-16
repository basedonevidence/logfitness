#!/usr/bin/env node
// data/voedingsmiddelen.md is de bron; data/voedingsmiddelen.json is wat de app laadt.
// Na elke wijziging aan de bron: node scripts/sync-voedingsmiddelen.mjs
// De tests in tests/voedingsmiddelen-data.test.mjs falen zolang de twee niet gelijk zijn.
//
// Dezelfde bron draagt per rij ook de Engelse naam en Engelse zoekwoorden (twee extra kolommen, taalkeuze fase 4,
// 19/11/2026). Die gaan naar een apart bestand, data/voedingsmiddelen-en.json, dat alleen een klant met Engels
// ophaalt. data/voedingsmiddelen.json blijft byte voor byte wat het was: een Nederlandstalige klant haalt niets extra op.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const MD_PATH=resolve(root,'data/voedingsmiddelen.md');
export const JSON_PATH=resolve(root,'data/voedingsmiddelen.json');
export const EN_JSON_PATH=resolve(root,'data/voedingsmiddelen-en.json');

function parsePortie(raw){
 const m=raw.trim().match(/^([\d.,]+)\s*(g|ml|kg|l)?$/i);
 if(!m)return {display:raw.trim(),grams:null,unit:null};
 const value=parseFloat(m[1].replace(',','.'));
 const unit=(m[2]||'g').toLowerCase();
 return {display:raw.trim(),grams:unit==='kg'||unit==='l'?value*1000:value,unit};
}
function parseNum(raw){
 const s=String(raw??'').trim();
 if(s==='-'||s==='')return 0;
 const n=parseFloat(s.replace(',','.'));
 return Number.isNaN(n)?0:n;
}
function parseList(raw){
 const s=String(raw||'').trim();
 if(!s||s==='-')return [];
 return s.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
}

// Zelfde regels als in Loggen 1, zodat de bron daar en hier tot dezelfde JSON leidt.
export function parseVoedingsmiddelen(md){
 const items=[];let category=null,subcategory=null;
 for(const line of md.split('\n')){
  const heading=line.match(/^##\s+\d+\.\s+(.+)$/);
  if(heading){category=heading[1].trim();subcategory=null;continue;}
  const sub=line.match(/^###\s+\d+\.\d+\s+(.+)$/);
  if(sub){subcategory=sub[1].trim();continue;}
  if(!category||!line.startsWith('|')||/^\|\s*-+/.test(line)||/^\|\s*Item\s*\|/i.test(line))continue;
  const cells=line.split('|').slice(1,-1).map(c=>c.trim());
  if(cells.length<9)continue;
  const [name,aliases,portie,kcal,e,v,kh,vezels,micro]=cells;
  if(!name||name.toLowerCase()==='item')continue;
  items.push({name,aliases:parseList(aliases),category,subcategory,portie:parsePortie(portie),
   macros:{kcal:parseNum(kcal),eiwit:parseNum(e),vet:parseNum(v),kh:parseNum(kh),vezels:parseNum(vezels)},
   micros:parseList(micro)});
 }
 return items;
}
export function serialiseer(items){return JSON.stringify({version:'1.1',count:items.length,items},null,2);}

// De rijen van de bron met hun cellen, voor wie meer nodig heeft dan de negen Nederlandse kolommen.
function bronRijen(md){
 const rijen=[];let category=null;
 for(const line of md.split('\n')){
  const heading=line.match(/^##\s+\d+\.\s+(.+)$/);
  if(heading){category=heading[1].trim();continue;}
  if(!category||!line.startsWith('|')||/^\|\s*-+/.test(line)||/^\|\s*Item\s*\|/i.test(line))continue;
  const cells=line.split('|').slice(1,-1).map(c=>c.trim());
  if(cells.length<9||!cells[0]||cells[0].toLowerCase()==='item')continue;
  rijen.push(cells);
 }
 return rijen;
}
// De Engelse naam en zoekwoorden per rij (kolom 10 en 11). Een rij zonder die kolommen geeft een lege naam:
// tests/voedingslijst-engels.test.mjs laat dat niet door.
export function parseEngels(md){
 return bronRijen(md).map(cells=>({nl:cells[0],name:cells[9]||'',aliases:parseList(cells[10])}));
}
// Wat de Engelstalige klant ophaalt: per Nederlandse naam (de sleutel waaronder ook bewaard wordt) een rij met
// eerst de Engelse naam en daarna de Engelse zoekwoorden. Eén item per regel, zonder inspringing: klein en toch
// leesbaar in een diff.
export function serialiseerEngels(rijen){
 const regels=rijen.map(r=>`${JSON.stringify(r.nl)}:${JSON.stringify([r.name,...r.aliases])}`);
 return `{"version":"1.1","count":${rijen.length},"items":{\n${regels.join(',\n')}\n}}\n`;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const md=readFileSync(MD_PATH,'utf8'),items=parseVoedingsmiddelen(md),engels=parseEngels(md);
 writeFileSync(JSON_PATH,serialiseer(items));
 writeFileSync(EN_JSON_PATH,serialiseerEngels(engels));
 console.log(`Geparsed ${items.length} items, geschreven naar data/voedingsmiddelen.json en data/voedingsmiddelen-en.json`);
}
