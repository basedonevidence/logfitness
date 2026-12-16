import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createMediaHandler } from '../lib/server/media-handler.mjs';
const USER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',ASSET='33333333-3333-4333-8333-333333333333',REQUEST='44444444-4444-4444-8444-444444444444';
function setup(options={}){
 const calls=[];let file=Buffer.from('raw'),asset={id:ASSET,owner_id:options.owner||USER,request_id:REQUEST,bucket:'nutrition-photos',path:`${options.owner||USER}/${ASSET}.jpg`,content_type:'image/jpeg',declared_bytes:3,state:options.state||'reserved',nutrition_log_id:options.logId??null,deletion_kind:options.deletionKind??null,deleted_nutrition_log_id:options.deletedLogId??null,verified_at:options.verified?'2026-09-09T12:00:00Z':null};
 const query=table=>({select(){return this;},eq(){return this;},async maybeSingle(){calls.push(`read:${table}`);return {data:table==='profiles'?{id:USER,role:options.role||'client'}:table==='nutrition_logs'?(options.foreignMeal?{id:1,user_id:OTHER}:{id:1,user_id:USER}):options.assetHidden?null:asset,error:null};}});
 const userStorage={async info(){calls.push('user:info');return file?{data:{size:file.length,contentType:options.storageType||'image/jpeg'}}:{error:{message:'not found'}};},async download(){calls.push('user:download');return {data:new Blob([file])};},async createSignedUrl(path,seconds){calls.push(`user:sign:${seconds}`);return options.signDenied?{error:{message:'denied'}}:{data:{signedUrl:options.signedUrl||`http://127.0.0.1:54321/storage/v1/object/sign/nutrition-photos/${path}?token=test-only`}};}};
 const client={auth:{async getUser(token){calls.push('auth');return options.invalidToken?{error:{message:'secret details'}}:{data:{user:{id:USER}}};}},from:query,storage:{from:()=>userStorage}};
 const server={supabaseUrl:'http://127.0.0.1:54321',storage:{from:()=>({async upload(path,bytes,settings){calls.push('server:upload');assert.equal(settings.upsert,true);if(options.uploadFails)return {error:{message:'secret bucket details'}};file=Buffer.from(bytes);return {data:{path}};},async remove(){calls.push('server:remove');if(options.removeFails)return {error:{message:'secret object details'}};file=null;return {data:[]};}})},async rpc(name,args){calls.push(name);if(options.failRpc===name)return {error:{message:options.failRpcCode||'db secret',details:'private bucket token and account details'}};switch(name){case'media_reserve':assert.equal(args.p_owner_id,USER);return {data:asset};case'media_claim_complete':if(options.processing)return {data:{...asset,state:'processing',claimed:false}};asset={...asset,state:'processing'};return {data:{...asset,claimed:true}};case'media_complete':assert.equal(args.p_verified,true);assert.equal(args.p_observed_size,file.length);asset={...asset,state:'ready',verified_at:'2026-09-09T12:00:00Z',actual_bytes:file.length};break;case'media_abort_complete':asset={...asset,state:'uploaded'};break;case'media_attach':asset={...asset,state:'attached',nutrition_log_id:args.p_nutrition_log_id};break;case'media_begin_meal_delete':assert.equal(args.p_owner_id,USER);if(asset.deletion_kind==='meal'&&String(asset.deleted_nutrition_log_id)!==args.p_nutrition_log_id)return {error:{message:'MEDIA_REFERENCE_INVALID'}};if(asset.state!=='deleted')asset={...asset,state:'deleting',deletion_kind:'meal',nutrition_log_id:args.p_nutrition_log_id,deleted_nutrition_log_id:args.p_nutrition_log_id};break;case'media_finish_meal_delete':if(file)return {error:{message:'MEDIA_OBJECT_REMAINS'}};asset={...asset,state:'deleted',nutrition_log_id:null,deleted_nutrition_log_id:options.wrongReceipt?999:args.p_nutrition_log_id};break;case'media_begin_delete':asset={...asset,state:'deleting'};break;case'media_finish_delete':if(file)return {error:{message:'MEDIA_OBJECT_EXISTS'}};asset={...asset,state:'deleted'};break;}return {data:asset};}};
 const handler=createMediaHandler({serverClient:server,userClientForToken:()=>client,normalizeImage:async(bytes,limits)=>{calls.push('normalize');if(options.waitNormalization)await options.waitNormalization();assert.equal(limits.contentType,'image/jpeg');if(options.invalidImage){const error=new Error('Geen geldige foto');error.code='INVALID_IMAGE';throw error;}return {bytes:Buffer.from('ok'),contentType:'image/jpeg',width:100,height:100};},maxConcurrentProcessing:options.maxConcurrentProcessing||2,now:()=>Date.parse('2026-09-09T12:00:00Z')});
 async function request(action,body={},headers={},method='POST') {const req=Readable.from([typeof body==='string'?body:JSON.stringify(body)]);Object.assign(req,{method,url:`/api/v2/media/${action}`,headers:{authorization:'Bearer test-token','content-type':'application/json',...headers}});const res={headers:{},setHeader(key,value){this.headers[key]=value;},end(body){this.body=JSON.parse(body);}};await handler(req,res);return {status:res.statusCode,...res};}
 return {request,calls,get asset(){return asset;}};
}
test('missing/invalid token and foreign-owner writes never invoke privileged clients',async()=>{
 for(const options of [{invalidToken:true},{owner:OTHER}])for(const action of ['complete','attach','delete','delete-meal']){const mock=setup(options);const response=await mock.request(action,{asset_id:ASSET,...(['attach','delete-meal'].includes(action)?{nutrition_log_id:1}:{})});assert.ok([401,403].includes(response.status));assert.equal(mock.calls.some(name=>name.startsWith('media_')||name.startsWith('server:')),false);assert.ok(!JSON.stringify(response.body).includes('secret'));}
 const mock=setup();assert.equal((await mock.request('reserve',{}, {authorization:''})).status,401);
});
test('reserve validates size,type,stable request ID and rejects arbitrary owner/path/URL input',async()=>{
 const mock=setup();const good={request_id:REQUEST,content_type:'image/jpeg',byte_size:3};assert.equal((await mock.request('reserve',good)).body.data.path,`${USER}/${ASSET}.jpg`);
 for(const body of [{...good,byte_size:10*1024*1024+1},{...good,byte_size:-1},{...good,content_type:'image/svg+xml'},{...good,request_id:'bad'},{...good,url:'https://malicious.invalid'},{...good,owner_id:OTHER}])assert.equal((await mock.request('reserve',body)).status,400);
 assert.equal(mock.calls.filter(name=>name==='media_reserve').length,1);
});
test('completion requires database claim,decoding,physical overwrite and post-write metadata before verifiedready',async()=>{
 const mock=setup();const response=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});assert.equal(response.status,200);assert.equal(response.body.data.state,'ready');assert.equal(response.body.data.actual_bytes,2);
 assert.deepEqual(mock.calls.filter(name=>!name.startsWith('read:')&&name!=='auth'),['media_claim_complete','user:info','user:download','normalize','server:upload','user:info','media_complete']);
 const before=mock.calls.length;const retry=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});assert.equal(retry.body.data.state,'ready');assert.equal(mock.calls.slice(before).includes('server:upload'),false);
});
test('database lease contention returns retryableprocessing without decoding or overwriting',async()=>{
 const mock=setup({processing:true});const response=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});assert.equal(response.status,202);assert.equal(response.body.error.code,'MEDIA_PROCESSING');assert.equal(response.body.error.retryable,true);assert.equal(mock.calls.includes('normalize'),false);assert.equal(mock.calls.includes('server:upload'),false);
});
test('invalid images and failed writes abort only settled processing and never markready',async()=>{
 for(const options of [{invalidImage:true},{uploadFails:true},{storageType:'image/png'}]){const mock=setup(options);const response=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});assert.ok(response.status>=400);assert.equal(mock.calls.includes('media_complete'),false);assert.equal(mock.calls.at(-1),'media_abort_complete');assert.equal(mock.asset.state,'uploaded');assert.ok(!JSON.stringify(response.body).includes('secret'));}
 const mock=setup({invalidImage:true,failRpc:'media_abort_complete'});assert.equal((await mock.request('complete',{asset_id:ASSET})).body.error.code,'MEDIA_RECOVERY_REQUIRED');
});
test('attach confirms same-owner meal before RPC and cannot attach foreignmeal',async()=>{
 const mock=setup({state:'ready',verified:true});const response=await mock.request('attach',{asset_id:ASSET,nutrition_log_id:1});assert.equal(response.body.data.state,'attached');const count=mock.calls.filter(name=>name==='media_attach').length;await mock.request('attach',{asset_id:ASSET,nutrition_log_id:1});assert.equal(mock.calls.filter(name=>name==='media_attach').length,count);
 const foreign=setup({state:'ready',verified:true,foreignMeal:true});assert.equal((await foreign.request('attach',{asset_id:ASSET,nutrition_log_id:1})).status,404);assert.equal(foreign.calls.includes('media_attach'),false);
});
test('preview uses userStorageRLS 60seconds and validates trusted URL origin,path',async()=>{
 const mock=setup({state:'ready',verified:true});const response=await mock.request('preview',{asset_id:ASSET});assert.equal(response.status,200);assert.equal(response.body.data.expires_at,'2026-09-09T12:01:00.000Z');assert.ok(mock.calls.includes('user:sign:60'));assert.equal(mock.calls.some(name=>name.startsWith('server:')),false);
 for(const signedUrl of ['https://malicious.invalid/photo','javascript:alert(1)','http://127.0.0.1:54321/storage/v1/object/sign/other-bucket/a']){const bad=setup({state:'ready',verified:true,signedUrl});assert.equal((await bad.request('preview',{asset_id:ASSET})).body.error.code,'MEDIA_INVALID_PREVIEW');}
 const unknown=setup({assetHidden:true});assert.equal((await unknown.request('preview',{asset_id:ASSET})).status,404);assert.equal(unknown.calls.includes('user:sign:60'),false);
});
test('unattached deletion is physical then confirmed;attached refusal and failure remain explicit',async()=>{
 const mock=setup();const response=await mock.request('delete',{asset_id:ASSET});assert.equal(response.body.data.state,'deleted');assert.deepEqual(mock.calls.slice(-3),['media_begin_delete','server:remove','media_finish_delete']);
 const attached=setup({state:'attached',verified:true});assert.equal((await attached.request('delete',{asset_id:ASSET})).status,409);assert.equal(attached.calls.includes('server:remove'),false);
 const broken=setup({removeFails:true});assert.equal((await broken.request('delete',{asset_id:ASSET})).status,503);assert.equal(broken.asset.state,'deleting');assert.equal(broken.calls.includes('media_finish_delete'),false);
});
test('strict methods,JSON and bounded bodies do not reach privileged operations',async()=>{
 const mock=setup();assert.equal((await mock.request('reserve',{}, {},'GET')).status,405);assert.equal((await mock.request('reserve','{bad')).status,400);assert.equal((await mock.request('reserve','x'.repeat(2049))).status,413);assert.equal((await mock.request('reserve',{}, {'content-type':'text/plain'})).status,415);assert.equal((await mock.request('unknown')).status,404);assert.equal(mock.calls.some(name=>name.startsWith('media_')),false);
});

test('missing upload is distinct from processing and never claims normalization work',async()=>{
 for(const [code,status,snippet]of [['MEDIA_OBJECT_MISSING',404,'upload is nog niet ontvangen'],['MEDIA_PROCESSING',409,'al verwerkt'],['MEDIA_SIZE_MISMATCH',409,'niet volledig']]){
  const mock=setup({failRpc:'media_claim_complete',failRpcCode:code});const response=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});
  assert.equal(response.status,status);assert.equal(response.body.error.code,code);assert.equal(response.body.error.retryable,true);assert.ok(response.body.error.message.includes(snippet));assert.equal(mock.calls.includes('normalize'),false);assert.equal(mock.calls.includes('media_abort_complete'),false);assert.ok(!JSON.stringify(response.body).includes('private bucket'));
 }
});
test('all actual SQL media error codes map exactly to safe specific statuses',async()=>{
 const expected={MEDIA_SERVER_REQUIRED:403,MEDIA_VALIDATION:400,MEDIA_UNSUPPORTED_TYPE:415,MEDIA_SIZE_INVALID:413,MEDIA_OWNER_NOT_FOUND:404,MEDIA_NOT_FOUND:404,MEDIA_REQUEST_CONFLICT:409,MEDIA_TYPE_MISMATCH:415,MEDIA_OBJECT_INVALID:422,MEDIA_STATE_CONFLICT:409,MEDIA_LEASE_REQUIRED:409,MEDIA_IMMUTABLE:409,MEDIA_ATTACHED:409,MEDIA_REFERENCE_INVALID:409,MEDIA_ALREADY_REFERENCED:409,MEDIA_LOG_NOT_FOUND:404,MEDIA_OBJECT_REMAINS:409,MEDIA_MEAL_DELETE_REQUIRED:409,MEDIA_DELETE_PENDING:409};
 for(const [code,status]of Object.entries(expected)){const mock=setup({failRpc:'media_claim_complete',failRpcCode:code});const response=await mock.request('complete',{asset_id:ASSET});assert.equal(response.status,status,code);assert.equal(response.body.error.code,code);assert.ok(!response.body.error.message.includes(code));assert.ok(!JSON.stringify(response.body).includes('private bucket'));}
 const mock=setup({failRpc:'media_claim_complete',failRpcCode:'database context MEDIA_PROCESSING private details'});const response=await mock.request('complete',{asset_id:ASSET});assert.equal(response.status,503);assert.equal(response.body.error.code,'MEDIA_STORAGE_FAILED');assert.equal(response.body.error.message,'De upload kon niet worden gecontroleerd. Probeer opnieuw.');
});
test('processing concurrency is bounded before DBclaim and capacity is released after awaited work',async()=>{
 let release,start;const started=new Promise(resolve=>{start=resolve;});const gate=new Promise(resolve=>{release=resolve;});
 const mock=setup({maxConcurrentProcessing:1,waitNormalization:async()=>{start();await gate;}});
 const first=mock.request('complete',{asset_id:ASSET,request_id:REQUEST});await started;
 const blocked=await mock.request('complete',{asset_id:ASSET,request_id:REQUEST});assert.equal(blocked.status,429);assert.equal(blocked.body.error.code,'MEDIA_BUSY');assert.equal(blocked.body.error.retryable,true);assert.equal(blocked.headers['Retry-After'],'2');assert.equal(mock.calls.filter(name=>name==='media_claim_complete').length,1);
 release();assert.equal((await first).status,200);assert.equal((await mock.request('complete',{asset_id:ASSET,request_id:REQUEST})).status,200);
});

test('meal deletion is exact pair, physical first and idempotent after lost response',async()=>{
 const mock=setup({state:'attached',verified:true,logId:7});
 const body={asset_id:ASSET,nutrition_log_id:7};
 const response=await mock.request('delete-meal',body);
 assert.equal(response.status,200);assert.equal(response.body.data.state,'deleted');assert.equal(response.body.data.nutrition_log_id,null);assert.equal(response.body.data.deleted_nutrition_log_id,'7');
 assert.deepEqual(mock.calls.slice(-3),['media_begin_meal_delete','server:remove','media_finish_meal_delete']);
 const before=mock.calls.length;
 assert.equal((await mock.request('delete-meal',body)).status,200);
 assert.equal(mock.calls.slice(before).includes('server:remove'),false);
 assert.equal((await mock.request('delete-meal',{...body,nutrition_log_id:8})).status,409);
 assert.equal((await mock.request('delete',{asset_id:ASSET})).status,409);
});
test('failed physical removal preserves meal reference and same-ID retry completes',async()=>{
 const options={state:'attached',verified:true,logId:7,removeFails:true};const mock=setup(options);
 const body={asset_id:ASSET,nutrition_log_id:'7'};
 const response=await mock.request('delete-meal',body);assert.equal(response.status,503);assert.equal(response.body.error.retryable,true);
 assert.equal(mock.asset.state,'deleting');assert.equal(mock.asset.nutrition_log_id,'7');assert.equal(mock.calls.includes('media_finish_meal_delete'),false);
 options.removeFails=false;
 assert.equal((await mock.request('delete-meal',body)).status,200);
});
test('deletion cannot confirm failed finalization, mismatched receipt or invalid bigint',async()=>{
 const body={asset_id:ASSET,nutrition_log_id:'7'};
 for(const options of [{failRpc:'media_finish_meal_delete'},{wrongReceipt:true}]){
  const mock=setup({state:'attached',verified:true,logId:7,...options});
  const response=await mock.request('delete-meal',body);assert.equal(response.status,503);assert.equal(response.body.ok,false);
 }
 for(const nutrition_log_id of [undefined,null,0,-1,1.5,Number.MAX_SAFE_INTEGER+1,'0','01','1.0','-1','9223372036854775808',{},'1 OR 1=1']){
  const mock=setup({state:'attached',verified:true,logId:7});const response=await mock.request('delete-meal',{asset_id:ASSET,nutrition_log_id});assert.equal(response.status,400,String(nutrition_log_id));assert.equal(mock.calls.includes('media_begin_meal_delete'),false);
 }
});
