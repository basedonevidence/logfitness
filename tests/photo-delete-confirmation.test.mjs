import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhotoDeleteConfirmation} from '../assets/features/client/photo-delete-confirmation.js';
test('opening, repeated opening and cancelling never commit photo deletion',async()=>{
 const calls=[];const gate=createPhotoDeleteConfirmation(intent=>calls.push(intent));
 assert.equal(gate.request({assetId:'asset-a',logId:42}),true);
 assert.equal(gate.request({assetId:'asset-b',logId:43}),false);
 assert.equal(calls.length,0);
 gate.cancel();assert.equal(await gate.confirm(),false);assert.equal(calls.length,0);
});
test('only explicit confirmation commits captured IDs once while request is in flight',async()=>{
 const calls=[];let finish;const gate=createPhotoDeleteConfirmation(async intent=>{calls.push(intent);await new Promise(resolve=>{finish=resolve;});});
 const selection={assetId:'asset-a',logId:42};gate.request(selection);selection.logId=99;
 const first=gate.confirm();assert.deepEqual(calls,[{assetId:'asset-a',logId:42}]);
 assert.equal(await gate.confirm(),false);assert.equal(gate.request({assetId:'asset-b',logId:43}),false);
 finish();assert.equal(await first,true);assert.equal(calls.length,1);
});
