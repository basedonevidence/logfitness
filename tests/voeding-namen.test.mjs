import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {opsomming,kleineLetter} from '../assets/features/client/voeding-namen.js';

// De regel onder een maaltijd (22/12/2026): de namen met een komma ertussen, zoals in de schets van Voeding.
const van=(...namen)=>opsomming(namen.map(naam=>({naam,bron:'mdk'})));

test('een opsomming leest als een zin: alleen de eerste naam heeft een hoofdletter, zonder haakjes en zonder komma in een naam',()=>{
 assert.equal(van('Havermout','Magere kwark','Banaan'),'Havermout, magere kwark, banaan');
 assert.equal(van('Volkoren brood (sneetje)','Kipfilet gerookt (vleeswaren, plak)'),'Volkoren brood, kipfilet gerookt');
 assert.equal(van('Witte rijst, gekookt','Ei gebakken (1, met boter)'),'Witte rijst, ei gebakken');
 assert.equal(van(),'');assert.equal(van('Banaan'),'Banaan');
});
test('wat zelf een naam is, houdt zijn hoofdletter: een merk, een land, een afkorting; de IJ is één letter',()=>{
 assert.equal(van('Appel','Griekse yoghurt 0%','KitKat (1)','BBQ-saus',"M&M's",'7Up','IPA (33cl)'),"Appel, Griekse yoghurt 0%, KitKat, BBQ-saus, M&M's, 7Up, IPA");
 assert.equal(kleineLetter('IJskoffie'),'ijskoffie');assert.equal(kleineLetter('Éclair'),'éclair');
 assert.equal(kleineLetter('Omega-3 (capsule)'),'Omega-3 (capsule)','een teken in het eerste woord: blijft staan');
});
test('een merkproduct en een zelf getypte naam blijven letterlijk; hetzelfde product staat er één keer',()=>{
 assert.equal(opsomming([{naam:'Banaan',bron:'mdk'},{naam:'Alpro Soja Natuur',bron:'off'},{naam:"Mama's lasagne",bron:'manual'},{naam:'Kip wrap (Medium)',bron:'kookboek'}]),"Banaan, Alpro Soja Natuur, Mama's lasagne, kip wrap");
 assert.equal(van('Banaan','Appel','Banaan','banaan'),'Banaan, appel');
 assert.equal(opsomming(null),'');assert.equal(opsomming([{naam:null},{naam:''},{naam:'Peer'}]),'Peer');
 // De naam die de klant een maaltijd gaf, staat er in haar geheel, ook met een komma of haakjes erin.
 assert.equal(opsomming([{naam:'Lunch, Snel (werk)',heel:true},{naam:'Banaan',bron:'mdk'}]),'Lunch, Snel (werk), banaan');
});
test('elke naam uit de voedingslijst komt er heel uit: hoogstens de eerste letter verandert',()=>{
 for(const pad of ['../data/voedingsmiddelen.json','../data/voedingsmiddelen-en.json']){
  const json=JSON.parse(readFileSync(new URL(pad,import.meta.url),'utf8'));
  const namen=Array.isArray(json.items)?json.items.map(item=>item.name):Object.values(json.items).map(rij=>rij[0]);
  assert.ok(namen.length>1000);
  for(const naam of namen){const klein=kleineLetter(naam);assert.equal(klein.toLowerCase(),naam.toLowerCase(),naam);assert.equal(klein.slice(2),naam.slice(2),naam);}
 }
});
