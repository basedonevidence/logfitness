import test from 'node:test';
import assert from 'node:assert/strict';
import {today} from '../assets/services/core.js';
import {maakToestel} from './helpers/gsm-toestel.mjs';

// Een voorraad foto's in het geheugen, en een "tekenaar" die elk bestand door een vaste JPEG vervangt.
function fotowinkel(){
 const rijen=new Map();
 return {rijen,zet:async(pad,blob)=>{rijen.set(pad,blob);},haal:async pad=>rijen.has(pad)?new Response(rijen.get(pad)):undefined,wis:async pad=>rijen.delete(pad),wisAlles:async()=>rijen.clear()};
}
const NET=new Blob(['opnieuw getekend'],{type:'image/jpeg'});
const schoon=async blob=>{if(/kapot/.test(await blob.text()))throw new Error('geen foto');return NET;};
async function metFoto(){
 const fotos=fotowinkel(),toestel=await maakToestel({fotos,schoon}),{client,wie,post}=toestel;
 const media=(actie,body)=>post(`/api/v2/media/${actie}`,body);
 const leg=async(inhoud='met plaats en toestel')=>{
  const request_id=crypto.randomUUID(),{data:rij}=await media('reserve',{request_id,content_type:'image/png',byte_size:inhoud.length});
  await client.storage.from('nutrition-photos').upload(rij.path,new Blob([inhoud],{type:'image/png'}));
  return {request_id,rij};
 };
 const eet=(data={})=>client.from('nutrition_logs').insert({user_id:wie.id,log_date:today(),request_id:crypto.randomUUID(),data:{items:[{name:'Test',kcal:1}],...data}}).select('id,data').single();
 return {...toestel,fotos,media,leg,eet};
}

test('een maaltijdfoto wordt opnieuw getekend voor ze blijft staan, en is daarna te bekijken',async()=>{
 const {fotos,media,leg,wie}=await metFoto(),{request_id,rij}=await leg();
 assert.equal(rij.path,`${wie.id}/${rij.id}.jpg`);assert.equal(rij.content_type,'image/jpeg');
 assert.equal((await media('preview',{asset_id:rij.id})).error.code,'MEDIA_NOT_READY');
 const klaar=(await media('complete',{asset_id:rij.id})).data;
 assert.equal(klaar.state,'ready');assert.equal(await fotos.rijen.get(rij.path).text(),'opnieuw getekend','het bestand van de camera blijft niet staan');
 assert.equal((await media('complete',{asset_id:rij.id})).data.id,rij.id,'nog eens vragen kan geen kwaad');
 assert.equal((await media('preview',{asset_id:rij.id})).data.url,`/foto/${rij.path}`);
 assert.equal((await media('reserve',{request_id,content_type:'image/png',byte_size:'met plaats en toestel'.length})).data.id,rij.id);
 assert.equal((await media('reserve',{request_id,content_type:'image/png',byte_size:3})).error.code,'MEDIA_REQUEST_CONFLICT');
});

test('wat geen foto is, blijft niet staan',async()=>{
 const {fotos,media,leg}=await metFoto(),{rij}=await leg('kapot');
 const uit=await media('complete',{asset_id:rij.id});assert.equal(uit.status,422);assert.equal(uit.error.code,'INVALID_IMAGE');assert.equal(fotos.rijen.size,0);
 for(const fout of [{content_type:'image/gif'},{byte_size:0},{byte_size:11*1024*1024},{request_id:'x'}])
  assert.equal((await media('reserve',{request_id:crypto.randomUUID(),content_type:'image/png',byte_size:5,...fout})).error.code,'INVALID_REQUEST');
 assert.equal((await media('complete',{asset_id:crypto.randomUUID()})).error.code,'MEDIA_NOT_FOUND');assert.equal((await media('constructor',{})).error.code,'NOT_FOUND');
});

test('een foto en haar maaltijd gaan enkel samen weg',async()=>{
 const {client,fotos,media,leg,eet}=await metFoto(),{rij}=await leg();await media('complete',{asset_id:rij.id});
 const verwijzing={asset_id:rij.id,photoPath:rij.path},{data:log}=await eet(verwijzing);
 assert.equal((await media('attach',{asset_id:rij.id,nutrition_log_id:log.id})).data.state,'attached');
 assert.equal((await eet(verwijzing)).error.message,'MEDIA_REFERENCE_INVALID','één foto hoort bij één maaltijd');
 assert.equal((await client.from('nutrition_logs').delete().eq('id',log.id)).error.message,'MEDIA_ATTACHED');
 assert.equal((await client.from('nutrition_logs').update({data:{items:log.data.items}}).eq('id',log.id)).error.message,'MEDIA_IMMUTABLE');
 assert.equal((await media('delete',{asset_id:rij.id})).error.code,'MEDIA_ATTACHED');
 const {data:ander}=await eet();assert.equal((await media('delete-meal',{asset_id:rij.id,nutrition_log_id:ander.id})).error.code,'MEDIA_REFERENCE_INVALID');
 assert.equal((await media('delete-meal',{asset_id:rij.id,nutrition_log_id:log.id})).data.state,'deleted');
 assert.equal(fotos.rijen.size,0);assert.deepEqual((await client.from('nutrition_logs').select('id')).data,[{id:ander.id}]);
 assert.equal((await media('delete-meal',{asset_id:rij.id,nutrition_log_id:log.id})).data.state,'deleted','nog eens vragen kan geen kwaad');
});

test('na het terugzetten van een back-up staat de maaltijd er nog, zonder haar foto',async()=>{
 const {client,databank,media,leg,eet,post}=await metFoto(),{rij}=await leg();await media('complete',{asset_id:rij.id});
 const {data:log}=await eet({asset_id:rij.id,photoPath:rij.path});await media('attach',{asset_id:rij.id,nutrition_log_id:log.id});
 const kopie=JSON.parse(JSON.stringify((await post('/api/v2/account/export')).data));
 await post('/api/v2/account/verwijder',{bevestig:'VERWIJDER'});await databank.terugzetten(kopie);
 assert.equal((await client.from('nutrition_logs').select('id')).data.length,1);
 assert.equal((await media('preview',{asset_id:rij.id})).error.code,'MEDIA_OBJECT_MISSING');
 assert.equal((await media('delete-meal',{asset_id:rij.id,nutrition_log_id:log.id})).data.state,'deleted','en ze kan nog weg');
});
