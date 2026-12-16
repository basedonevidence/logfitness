import test from 'node:test';
import assert from 'node:assert/strict';
import {macroRing,ringDashOffset,RING_LENGTH} from '../assets/features/client/nutrition-rings.js';

test('macro ring colours follow the agreed thresholds: under 50% low, 50-100% ok, above 100% over',()=>{
 assert.equal(macroRing(0,2000).tone,'low');
 assert.equal(macroRing(999,2000).tone,'low');
 assert.equal(macroRing(1000,2000).tone,'ok');
 assert.equal(macroRing(2000,2000).tone,'ok');
 assert.equal(macroRing(2001,2000).tone,'over');
 assert.equal(macroRing(2400,2000).pct,120);
 assert.equal(macroRing(2400,2000).fraction,1);
 assert.equal(macroRing(500,2000).fraction,0.25);
});
test('a missing, zero or invalid target stays neutral and never invents a goal',()=>{
 for(const target of [null,undefined,'',0,-5,'abc'])assert.deepEqual(macroRing(300,target),{tone:'neutral',pct:null,fraction:0,intake:300,target:null});
 assert.equal(macroRing('1,5','3').pct,50);
 assert.equal(macroRing(-20,100).intake,0);
});
test('ring offset maps a fraction onto the circle length',()=>{
 assert.equal(ringDashOffset(0),RING_LENGTH);
 assert.equal(ringDashOffset(1),0);
 assert.equal(ringDashOffset(2),0);
 assert.equal(ringDashOffset(-1),RING_LENGTH);
 assert.equal(ringDashOffset(0.5),Math.round(RING_LENGTH*50)/100);
});
