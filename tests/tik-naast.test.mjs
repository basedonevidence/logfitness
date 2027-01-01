import test from 'node:test';
import assert from 'node:assert/strict';
import {bijTikNaast} from '../assets/ui/tik-naast.js';

// Een klik naast een blad sluit het, maar enkel als ook het indrukken daar begon (28/12/2026). Dat elk blad deze regel volgt, staat
// in tests/browser/ernaast-loslaten.spec.mjs. Hier een blad van 370 tot 910 breed en van 200 tot 700 hoog. Bij een laag (div) ligt
// het blad erin en vult de laag het scherm; een <dialog> is zelf het blad.
function opzet(localName){
 const vak=()=>({left:370,right:910,top:200,bottom:700}),luister={},gedaan=[],titel={},laag={localName,addEventListener(soort,fn){luister[soort]=fn;},
  ...(localName==='dialog'?{getBoundingClientRect:vak}:{getBoundingClientRect:()=>({left:0,right:1280,top:0,bottom:800}),firstElementChild:{getBoundingClientRect:vak}})};
 bijTikNaast(laag,event=>gedaan.push(event.clientX));
 return {gedaan,druk:(op,x,y=400)=>luister.pointerdown({target:op==='titel'?titel:laag,clientX:x,clientY:y}),klik:(op,x,y=400)=>luister.click({target:op==='titel'?titel:laag,clientX:x,clientY:y})};
}
for(const soort of ['div','dialog']){
 test(`${soort}: een tik ernaast telt, een tik in het blad niet`,()=>{
  const blad=opzet(soort);
  blad.druk('laag',1200);blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[1200]);
  blad.druk('titel',600);blad.klik('titel',600);assert.deepEqual(blad.gedaan,[1200]);
  // Iets van het blad dat erbuiten steekt, hoort nog bij het blad.
  blad.druk('titel',1200);blad.klik('titel',1200);assert.deepEqual(blad.gedaan,[1200]);
 });
 test(`${soort}: in het blad indrukken en ernaast loslaten telt niet, de volgende tik ernaast weer wel`,()=>{
  const blad=opzet(soort);
  blad.druk('titel',600);blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[]);
  blad.druk('laag',1200);blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[1200]);
  // Een klik zonder nieuwe druk hoort bij niets meer.
  blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[1200]);
 });
 test(`${soort}: ernaast indrukken en in het blad loslaten telt niet`,()=>{
  const blad=opzet(soort);
  blad.druk('laag',1200);blad.klik('laag',600);assert.deepEqual(blad.gedaan,[]);
 });
 test(`${soort}: ernaast indrukken zonder klik telt niet mee bij de volgende druk`,()=>{
  const blad=opzet(soort);
  blad.druk('laag',1200);blad.druk('titel',600);blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[]);
 });
}
test('dialog: een lege plek van het blad zelf is niet ernaast, ook niet als je van daar naar buiten sleept',()=>{
 const blad=opzet('dialog');
 blad.druk('laag',380);blad.klik('laag',380);assert.deepEqual(blad.gedaan,[]);
 blad.druk('laag',380);blad.klik('laag',1200);assert.deepEqual(blad.gedaan,[]);
 for(const [x,y] of [[369,400],[911,400],[600,199],[600,701]]){blad.druk('laag',x,y);blad.klik('laag',x,y);}
 assert.deepEqual(blad.gedaan,[369,911,600,600]);
});
// De app bewaart haar scripts op het toestel. Wie na een update enkel Voeding opende en dan zonder verbinding valt, krijgt van
// Mijn maaltijden nog de vorige versie, en die vraagt naastBlad aan blad-stap.js. Zonder die naam start de pagina niet.
test('blad-stap.js geeft naastBlad nog mee, voor een pagina van de vorige versie zonder verbinding',async()=>{
 const {naastBlad}=await import('../assets/features/client/blad-stap.js'),dialog={getBoundingClientRect:()=>({left:370,right:910,top:200,bottom:700})};
 assert.equal(naastBlad(dialog,{target:dialog,clientX:1200,clientY:400}),true);
 assert.equal(naastBlad(dialog,{target:dialog,clientX:380,clientY:400}),false);
 assert.equal(naastBlad(dialog,{target:{},clientX:1200,clientY:400}),false);
});
