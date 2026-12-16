import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCoachPhotoQuery,resolveCoachPhoto,coachPhotoLink,previewDeadline} from '../assets/features/coach/coach-photo-model.js';
import {readPhotoPreview,MAX_PHOTO_BYTES} from '../assets/features/client/photo-model.js';
const USER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',ASSET='33333333-3333-4333-8333-333333333333';
const row={id:12,user_id:USER,log_date:'2026-09-09',data:{asset_id:ASSET,photoPath:'UNTRUSTED_UNUSED_PATH',items:[{name:'Lunch',grams:150,kcal:250}]}};
const valid=`user=${USER}&log=12&date=2026-09-09&item=0`;
const session={role:'coach',aal:'aal1'},clients=[{id:USER}];
test('coach link resolves exact user,date,log,item and exclusively uses persisted asset ID',()=>{
 const link=coachPhotoLink(row);assert.ok(link.startsWith('/coach/foto.html?user='));assert.ok(!link.includes(ASSET));assert.ok(!link.includes('UNTRUSTED'));
 const query=parseCoachPhotoQuery(new URL(link,'http://localhost').searchParams);const resolved=resolveCoachPhoto([row],query,clients,session);assert.equal(resolved.assetId,ASSET);assert.equal(resolved.item.name,'Lunch');
});
test('unknown path/asset parameters,duplicates,invalid dates,bigint overflow and item bounds reject',()=>{
 for(const suffix of ['&path=https://malicious.invalid','&asset_id='+ASSET,'&user='+OTHER])assert.throws(()=>parseCoachPhotoQuery(new URLSearchParams(valid+suffix)));
 for(const values of [{user:'bad'},{date:'2026-02-30'},{log:'9223372036854775808'},{log:'0'},{item:'10000'},{item:'-1'}]){const params=new URLSearchParams(valid);for(const [key,value]of Object.entries(values))params.set(key,value);assert.throws(()=>parseCoachPhotoQuery(params));}
});
test('read-only preview rejects unrelated clients,wrong ownership,date or item',()=>{
 const query=parseCoachPhotoQuery(new URLSearchParams(valid));for(const context of [{session:{role:'client',aal:'aal1'},clients},{session,clients:[]}])assert.throws(()=>resolveCoachPhoto([row],query,context.clients,context.session));
 for(const altered of [{...row,user_id:OTHER},{...row,log_date:'2026-09-08'},{...row,id:13},{...row,data:{...row.data,items:[]}},{...row,data:{...row.data,asset_id:'https://malicious.invalid'}}])assert.throws(()=>resolveCoachPhoto([altered],query,clients,session));
 assert.equal(resolveCoachPhoto([row],query,clients,{role:'admin',aal:'aal1'}).assetId,ASSET);
});
test('missing photos do not produce clickable links and signed expiry never exceeds60seconds',()=>{
 assert.equal(coachPhotoLink({...row,data:{items:row.data.items}}),null);assert.equal(coachPhotoLink(row,1),null);
 const now=Date.parse('2026-09-09T12:00:00Z');assert.equal(previewDeadline('2026-09-09T12:05:00Z',now),now+60000);assert.equal(previewDeadline('2026-09-09T12:00:20Z',now),now+20000);for(const expires of ['invalid','2026-09-09T11:59:59Z'])assert.throws(()=>previewDeadline(expires,now));
});
test('shared preview reader enforces streamed10MiB cap even without content length',async()=>{
 let cancelled=false;const response=new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(MAX_PHOTO_BYTES));controller.enqueue(new Uint8Array(1));},cancel(){cancelled=true;}}),{headers:{'Content-Type':'image/jpeg'}});
 await assert.rejects(()=>readPhotoPreview(response),/10 MiB/);assert.equal(cancelled,true);
 const blob=await readPhotoPreview(new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}}));assert.equal(blob.size,3);assert.equal(blob.type,'image/png');
});
