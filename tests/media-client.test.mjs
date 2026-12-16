import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaServices} from '../assets/services/media-core.js';
const user='11111111-1111-4111-8111-111111111111',assetId='22222222-2222-4222-8222-222222222222',requestId='33333333-3333-4333-8333-333333333333';
const asset={id:assetId,owner_id:user,path:`${user}/${assetId}.png`,state:'reserved'};
const file={type:'image/png',size:100,arrayBuffer:async()=>new ArrayBuffer(100)};
function setup({uploadFails=false,foreign=false,completeError=false}={}){let uploads=0;const calls=[];const client={auth:{getSession:async()=>({data:{session:{user:{id:user},access_token:'fixture'}}})},storage:{from:()=>({upload:async(path,file,options)=>{uploads++;assert.equal(options.upsert,false);if(uploadFails)throw Error('lost response');return {data:{path}};}})}};
 const fetchImpl=async(url,options)=>{calls.push([url,JSON.parse(options.body)]);if(url.endsWith('reserve'))return {ok:true,json:async()=>({ok:true,data:{...asset,...(foreign?{owner_id:'other'}:{})}})};return {ok:!completeError,json:async()=>completeError?{ok:false,error:{code:'MEDIA_NOT_UPLOADED',message:'Upload niet bevestigd.'}}:{ok:true,data:{...asset,state:'ready'}}};};return {services:createMediaServices({client,fetchImpl}),calls,get uploads(){return uploads;}};}
test('lost upload response is reconciled with complete, never overwrite or false success',async()=>{const s=setup({uploadFails:true});assert.equal((await s.services.uploadMealPhoto(file,{requestId})).state,'ready');assert.equal(s.uploads,1);assert.deepEqual(s.calls[1][1],{asset_id:assetId,request_id:requestId});});
test('unconfirmed upload remains a failure when server completion fails',async()=>{const s=setup({uploadFails:true,completeError:true});await assert.rejects(()=>s.services.uploadMealPhoto(file,{requestId}),{code:'MEDIA_NOT_UPLOADED'});});
test('invalid format and foreign upload destination never send file bytes',async()=>{const s=setup({foreign:true});await assert.rejects(()=>s.services.uploadMealPhoto(file,{requestId}),{code:'MEDIA_INVALID_RESPONSE'});assert.equal(s.uploads,0);const t=setup();await assert.rejects(()=>t.services.uploadMealPhoto({type:'image/heic',size:100},{requestId}),{code:'VALIDATION'});assert.equal(t.calls.length,0);});

function deleteSetup(responses){const calls=[];const client={auth:{getSession:async()=>({data:{session:{user:{id:user},access_token:'fixture'}}})}};return {calls,services:createMediaServices({client,fetchImpl:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});const next=responses.shift();if(next instanceof Error)throw next;return {ok:true,json:async()=>({ok:true,data:next})};}})};}
const tombstone={...asset,state:'deleted',nutrition_log_id:null,deletion_kind:'meal',deleted_nutrition_log_id:42};
test('photo meal delete requires exact owned deleted tombstone before confirming',async()=>{
 const s=deleteSetup([tombstone]);assert.equal((await s.services.deleteMealWithPhoto(assetId,42)).state,'deleted');
 assert.deepEqual(s.calls,[{url:'/api/v2/media/delete-meal',body:{asset_id:assetId,nutrition_log_id:42}}]);
 for(const invalid of [{...tombstone,state:'deleting'},{...tombstone,owner_id:'other'},{...tombstone,deleted_nutrition_log_id:43},{...tombstone,nutrition_log_id:42},{...tombstone,deletion_kind:'asset'},{asset:tombstone}])await assert.rejects(()=>deleteSetup([invalid]).services.deleteMealWithPhoto(assetId,42),{code:'MEDIA_INVALID_RESPONSE'});
});
test('photo meal delete rejects noncanonical IDs without a network call',async()=>{
 for(const bad of [0,-1,1.5,NaN,Number.MAX_SAFE_INTEGER+1,'0','01','42x','9223372036854775808',{},null]){const s=deleteSetup([]);await assert.rejects(()=>s.services.deleteMealWithPhoto(assetId,bad),{code:'VALIDATION'});assert.equal(s.calls.length,0);}
 const s=deleteSetup([]);await assert.rejects(()=>s.services.deleteMealWithPhoto({toString:()=>assetId},42),{code:'VALIDATION'});assert.equal(s.calls.length,0);
});
test('lost deletion response never auto-retries and explicit retry preserves exact IDs',async()=>{
 const s=deleteSetup([new Error('lost response'),tombstone]);
 await assert.rejects(()=>s.services.deleteMealWithPhoto(assetId,'42'),{code:'MEDIA_NETWORK'});assert.equal(s.calls.length,1);
 assert.equal((await s.services.deleteMealWithPhoto(assetId,'42')).state,'deleted');assert.deepEqual(s.calls[0],s.calls[1]);
});
