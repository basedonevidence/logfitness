import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const lees=naam=>JSON.parse(readFileSync(new URL(`../data/exercise-video/${naam}`,import.meta.url),'utf8'));
const nl=lees('index.json'),en=lees('tekst-en.json');

test('elke oefenvideo heeft een Engelse uitleg met dezelfde vorm als de Nederlandse',()=>{
 assert.equal(en.versie,nl.versie);
 assert.deepEqual(Object.keys(en.videos).sort(),Object.keys(nl.videos).sort());
 for(const [video,{tekst}] of Object.entries(nl.videos)){
  const e=en.videos[video];
  for(const veld of ['naam','intro','materiaal'])if(typeof tekst[veld]==='string'&&tekst[veld].trim())assert.ok(typeof e[veld]==='string'&&e[veld].trim(),`${video}: ${veld}`);
  for(const veld of ['spieren','hulpspieren','cues','fouten'])assert.equal((e[veld]??[]).length,(tekst[veld]??[]).length,`${video}: ${veld}`);
 }
});
test('geen Nederlandse resten en geen gedachtestreepjes in de Engelse uitleg',()=>{
 const nederlands=/\b(het|een|je|jouw|naar|niet|terug|omhoog|omlaag|schouders?|knieën|voeten|handen|rug|buik|bilspieren|bovenbenen)\b/i;
 for(const [video,e] of Object.entries(en.videos)){
  const tekst=[e.intro,e.materiaal,...(e.spieren??[]),...(e.hulpspieren??[]),...(e.cues??[]),...(e.fouten??[])].join(' | ');
  assert.doesNotMatch(tekst,nederlands,video);assert.doesNotMatch(tekst,/[–—]/,video);
 }
});
