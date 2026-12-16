import test from 'node:test';
import assert from 'node:assert/strict';
import {vercelRequest} from '../lib/server/vercel-request.mjs';
test('Vercel parsed and raw JSON reach the same bounded request stream',async()=>{
 for(const body of [{asset_id:'synthetic'},'{"asset_id":"synthetic"}',Buffer.from('{"asset_id":"synthetic"}')]){
  const req=vercelRequest({body,url:'/api/v2/media/preview',method:'POST',headers:{authorization:'Bearer synthetic','content-type':'application/json','content-length':'1'}});
  const chunks=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
  const raw=Buffer.concat(chunks);assert.equal(raw.toString(),'{"asset_id":"synthetic"}');assert.equal(req.headers['content-length'],String(raw.length));assert.equal(req.url,'/api/v2/media/preview');assert.equal(req.headers.authorization,'Bearer synthetic');
 }
});
test('raw server requests pass through and oversized bodies retain actual size for rejection',()=>{
 const raw={url:'/api/v2/media/preview'};assert.equal(vercelRequest(raw),raw);
 const large=vercelRequest({body:{x:'a'.repeat(3000)},headers:{}});assert.ok(Number(large.headers['content-length'])>2048);
});
