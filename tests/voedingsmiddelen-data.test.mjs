import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MD_PATH,JSON_PATH,parseVoedingsmiddelen,serialiseer} from '../scripts/sync-voedingsmiddelen.mjs';

const md=readFileSync(MD_PATH,'utf8');
const items=JSON.parse(readFileSync(JSON_PATH,'utf8')).items;

test('de JSON die de app laadt is exact wat de bron oplevert',()=>{
 assert.equal(readFileSync(JSON_PATH,'utf8'),serialiseer(parseVoedingsmiddelen(md)),'draai node scripts/sync-voedingsmiddelen.mjs');
});

test('elke naam komt één keer voor en elke portie heeft een gewicht',()=>{
 const gezien=new Set();
 for(const it of items){
  const naam=it.name.toLowerCase();
  assert.ok(!gezien.has(naam),`dubbel: ${it.name}`);gezien.add(naam);
  assert.ok(it.portie.grams>0,`geen gram of ml: ${it.name}`);
  for(const [veld,waarde] of Object.entries(it.macros))assert.ok(Number.isFinite(waarde)&&waarde>=0,`${it.name}: ${veld}`);
 }
});

// Een losse zoekterm als "gekookt" zou bij een exacte zoekopdracht voorrang krijgen op alles.
test('geen zoekterm is enkel een bereidingswoord',()=>{
 const los=new Set(['gekookt','bereid','droog','nat','gebakken','rauw','uitgelekt']);
 for(const it of items)for(const a of it.aliases)assert.ok(!los.has(a),`${it.name}: losse zoekterm "${a}"`);
});

// Bekende afwijkingen, al ouder dan deze test: polyolen tellen bijna niet mee, en bij twee fruitsoorten
// lijken de koolhydraten inclusief vezels genoteerd.
const KCAL_UITZONDERINGEN=new Set(['Erythritol','Frambozen','Granaatappel']);
test('kcal past bij de macro\'s (4/4/9 en 2 per gram vezel), alcohol uitgezonderd',()=>{
 for(const it of items){
  if(it.category==='ALCOHOL'||KCAL_UITZONDERINGEN.has(it.name))continue;
  const m=it.macros,berekend=4*m.eiwit+4*m.kh+9*m.vet+2*m.vezels;
  assert.ok(Math.abs(berekend-m.kcal)<=Math.max(15,m.kcal*0.25),`${it.name}: ${m.kcal} kcal, macro's geven ${Math.round(berekend)}`);
 }
});

test('droog gewogen heeft altijd een gekookte tegenhanger, en droog weegt per gram zwaarder',()=>{
 const perNaam=new Map(items.map(it=>[it.name,it]));
 const droog=items.filter(it=>it.name.endsWith(', droog gewogen'));
 assert.ok(droog.length>=20,`maar ${droog.length} droge items`);
 for(const d of droog){
  const nat=perNaam.get(d.name.replace(', droog gewogen',', gekookt'));
  assert.ok(nat,`geen gekookte tegenhanger voor ${d.name}`);
  const per100=it=>it.macros.kcal/it.portie.grams*100;
  assert.ok(per100(d)>2*per100(nat),`${d.name}: ${Math.round(per100(d))} tegen ${Math.round(per100(nat))} kcal/100 g`);
 }
});

test('de thuismaaltijden staan in hun eigen categorie, met kcal naar boven afgerond op 10',()=>{
 const maaltijden=items.filter(it=>it.category==='MAALTIJDEN THUIS (GEMIDDELD BORD)');
 assert.ok(maaltijden.length>=30,`maar ${maaltijden.length} maaltijden`);
 for(const m of maaltijden){
  assert.equal(m.macros.kcal%10,0,m.name);
  assert.equal(Number.isInteger(m.macros.eiwit),true,m.name);
  assert.ok(m.portie.grams>=80&&m.portie.grams<=800,`${m.name}: ${m.portie.grams} g`);
 }
 assert.ok(maaltijden.some(m=>m.name.startsWith('Spaghetti bolognese')));
});
