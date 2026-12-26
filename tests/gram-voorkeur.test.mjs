import test from 'node:test';
import assert from 'node:assert/strict';
import {maakGramVoorkeur} from '../assets/features/client/gram-voorkeur.js';

const opslag=(begin={})=>{const vak=new Map(Object.entries(begin));return {getItem:k=>vak.get(k)??null,setItem:(k,v)=>vak.set(k,v),removeItem:k=>vak.delete(k),vak};};
const SLEUTEL='mdk2-porties-in-gram-u1';

test('de keuze komt uit het account en gaat na een wissel meteen weer naar het account',async()=>{
 const bewaard=[],o=opslag(),voorkeur=maakGramVoorkeur({userId:'u1',uitAccount:undefined,bewaar:async w=>{bewaard.push(w);},opslag:o});
 assert.equal(voorkeur.inGram,false,'zonder keuze: maten');
 const klaar=voorkeur.zet(true);assert.equal(voorkeur.inGram,true,'het scherm wisselt zonder te wachten');await klaar;
 assert.deepEqual(bewaard,[true]);assert.equal(o.vak.size,0);
 await voorkeur.zet(true);assert.deepEqual(bewaard,[true],'zelfde keuze: niets te bewaren');
 assert.equal(maakGramVoorkeur({userId:'u1',uitAccount:true,bewaar:async()=>{},opslag:opslag()}).inGram,true);
});
test('zonder verbinding onthoudt het toestel de keuze en probeert het later opnieuw',async()=>{
 const o=opslag(),weg=maakGramVoorkeur({userId:'u1',uitAccount:false,bewaar:async()=>{throw Error('geen verbinding');},opslag:o});
 await weg.zet(true);assert.equal(weg.inGram,true);assert.equal(o.vak.get(SLEUTEL),'1');
 const bewaard=[],later=maakGramVoorkeur({userId:'u1',uitAccount:false,bewaar:async w=>{bewaard.push(w);},opslag:o});
 assert.equal(later.inGram,true,'de open keuze wint van het account');await new Promise(r=>setImmediate(r));
 assert.deepEqual(bewaard,[true]);assert.equal(o.vak.size,0);
 // De keuze van een andere klant op hetzelfde toestel telt niet mee.
 assert.equal(maakGramVoorkeur({userId:'u2',uitAccount:false,bewaar:async()=>{},opslag:opslag({[SLEUTEL]:'1'})}).inGram,false);
});
test('zonder opslag werkt de wissel ook',async()=>{
 const stuk={getItem(){throw Error('dicht');},setItem(){throw Error('dicht');},removeItem(){throw Error('dicht');}};
 const voorkeur=maakGramVoorkeur({userId:'u1',uitAccount:true,bewaar:async()=>{},opslag:stuk});
 await voorkeur.zet(false);assert.equal(voorkeur.inGram,false);
});
