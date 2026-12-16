import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {gebruikTaal,t} from '../assets/ui/taal.js';
// Het Engelse woordenboek in delen (fase 2 van de taalkeuze, 18/11/2026): taal.js legt ze samen. Dezelfde
// Nederlandse tekst mag in twee delen staan, maar dan met dezelfde vertaling.
const map=new URL('../assets/i18n/',import.meta.url);
const bestanden=readdirSync(map).filter(naam=>/^en(-[a-z]+)?\.js$/.test(naam)).sort();

test('elk woordenboekbestand wordt door taal.js opgehaald, en taal.js haalt niets op dat niet bestaat',()=>{
 const bron=readFileSync(new URL('../assets/ui/taal.js',import.meta.url),'utf8');
 const opgehaald=[...bron.matchAll(/import\('\.\.\/i18n\/(en(?:-[a-z]+)?\.js)'\)/g)].map(m=>m[1]).sort();
 assert.deepEqual(opgehaald,bestanden);
 assert.ok(bestanden.includes('en.js'));
});

test('dezelfde Nederlandse tekst heeft in elk deel dezelfde vertaling, en de delen liggen samen in het Engels',async()=>{
 const delen=await Promise.all(bestanden.map(async naam=>[naam,(await import(new URL(naam,map))).default]));
 const eerste=new Map();
 for(const [naam,boek] of delen){
  assert.equal(typeof boek,'object',naam);
  for(const [nl,en] of Object.entries(boek)){
   if(eerste.has(nl))assert.equal(en,eerste.get(nl)[1],`"${nl}" staat in ${eerste.get(nl)[0]} en in ${naam} met een andere vertaling`);
   else eerste.set(nl,[naam,en]);
  }
 }
 await gebruikTaal('en');
 try{for(const [nl,[,en]] of eerste)assert.equal(t(nl),en,nl);}
 finally{await gebruikTaal('nl');}
 assert.equal(t('Uitloggen'),'Uitloggen');
});
