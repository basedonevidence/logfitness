import { randomUUID } from 'node:crypto';
import { MEDIA_LIMITS } from './media-normalize.mjs';
const BUCKET='nutrition-photos',BODY_LIMIT=2048,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES=new Set(['image/jpeg','image/png','image/webp']);
class MediaError extends Error {constructor(status,code,message,retryable){super(message);this.status=status;this.code=code;this.retryable=retryable;}}
const fail=(status,code,message)=>{throw new MediaError(status,code,message);};
// Exact SQL exception codes from the checked-in media migrations; no raw database details.
const MEDIA_ERRORS = Object.freeze({
 MEDIA_SERVER_REQUIRED:[403,'Deze fotoactie kan nu niet worden uitgevoerd.',false],
 MEDIA_VALIDATION:[400,'Het fotoverzoek bevat ongeldige gegevens.',false],
 MEDIA_UNSUPPORTED_TYPE:[415,'Gebruik een JPEG-, PNG- of WebP-foto.',false],
 MEDIA_SIZE_INVALID:[413,'De foto moet groter dan nul en maximaal 10 MiB zijn.',false],
 MEDIA_OWNER_NOT_FOUND:[404,'De fotoregistratie bestaat niet of je hebt geen toegang.',false],
 MEDIA_NOT_FOUND:[404,'De foto bestaat niet of je hebt geen toegang.',false],
 MEDIA_REQUEST_CONFLICT:[409,'Deze uploadaanvraag hoort bij een andere foto. Kies de foto opnieuw.',false],
 MEDIA_OBJECT_MISSING:[404,'De upload is nog niet ontvangen. Upload de foto opnieuw.',true],
 MEDIA_NOT_UPLOADED:[404,'De upload is nog niet ontvangen. Upload de foto opnieuw.',true],
 MEDIA_TYPE_MISMATCH:[415,'Het opgeslagen bestandstype komt niet overeen met de gekozen foto.',false],
 MEDIA_OBJECT_INVALID:[422,'Het opgeslagen bestand is geen geldige foto. Kies de foto opnieuw.',false],
 MEDIA_SIZE_MISMATCH:[409,'De upload is niet volledig of heeft een andere grootte. Upload de foto opnieuw.',true],
 MEDIA_PROCESSING:[409,'De foto wordt al verwerkt. Probeer zo opnieuw.',true],
 MEDIA_STATE_CONFLICT:[409,'De fotostatus is gewijzigd. Herlaad de gegevens voordat je verdergaat.',false],
 MEDIA_LEASE_REQUIRED:[409,'Deze fotoverwerking is niet meer geldig. Herlaad de fotostatus.',false],
 MEDIA_IMMUTABLE:[409,'Deze fotogegevens kunnen niet worden gewijzigd.',false],
 MEDIA_ATTACHED:[409,'Deze foto is al aan een maaltijd gekoppeld en kan hier niet worden verwijderd.',false],
 MEDIA_REFERENCE_INVALID:[409,'De foto en maaltijd horen niet bij dezelfde opgeslagen registratie.',false],
 MEDIA_ALREADY_REFERENCED:[409,'Deze foto is al aan een andere maaltijd gekoppeld.',false],
 MEDIA_LOG_NOT_FOUND:[404,'De maaltijd bestaat niet of je hebt geen toegang.',false],
 MEDIA_MEAL_DELETE_REQUIRED:[409,'Verwijder deze foto samen met de maaltijd via het voedingsoverzicht.',false],
 MEDIA_DELETE_PENDING:[409,'Deze maaltijd wordt verwijderd. Rond dezelfde verwijdering af voordat je verdergaat.',true],
 MEDIA_OBJECT_REMAINS:[409,'De foto staat nog in de opslag. Probeer de verwijdering opnieuw.',true],
});
function result(response,message='De fotoactie kon niet worden voltooid.'){
 if(response?.error){
  const error=response.error;
  let code=String(error.message||'').trim();
  // Storage's object info/download errors do not use the SQL exception codes.
  if(!Object.hasOwn(MEDIA_ERRORS,code)&&(['NoSuchKey','not_found'].includes(error.code)||String(error.statusCode||error.status)==='404'))code='MEDIA_OBJECT_MISSING';
  const mapped=MEDIA_ERRORS[code];
  if(mapped)throw new MediaError(mapped[0],code,mapped[1],mapped[2]);
  throw new MediaError(503,'MEDIA_STORAGE_FAILED',message,true);
 }
 return response?.data;
}
function assetId(value){if(typeof value!=='string'||!UUID.test(value))fail(400,'INVALID_REQUEST','Geef een geldige foto-ID op.');return value;}
function mealId(value){
 const id=String(value??'');
 if((typeof value==='number'&&!Number.isSafeInteger(value))||!['number','string'].includes(typeof value)||!/^\d{1,19}$/.test(id)||id.startsWith('0')||BigInt(id)>9223372036854775807n)fail(400,'INVALID_REQUEST','Geef een geldige maaltijd-ID op.');
 return id;
}
function safeAsset(asset){return {id:asset.id,request_id:asset.request_id,owner_id:asset.owner_id,bucket:asset.bucket,path:asset.path,content_type:asset.content_type,declared_bytes:asset.declared_bytes,actual_bytes:asset.actual_bytes??null,state:asset.state,verified_at:asset.verified_at??null,nutrition_log_id:asset.nutrition_log_id??null,deletion_kind:asset.deletion_kind??null,deleted_nutrition_log_id:asset.deleted_nutrition_log_id??null};}
function checkAsset(asset){if(!asset||!UUID.test(asset.id||'')||!UUID.test(asset.owner_id||'')||asset.bucket!==BUCKET||!TYPES.has(asset.content_type)||typeof asset.path!=='string'||asset.path.length>300||asset.path.startsWith('/')||asset.path.includes('..')||asset.path.includes('\\')||asset.path.includes('%')||asset.path!==`${asset.owner_id}/${asset.id}.${{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[asset.content_type]}`)fail(503,'MEDIA_INVALID_STATE','De fotoregistratie kon niet worden bevestigd.');return asset;}
function owned(asset,user){if(asset.owner_id!==user.id)fail(403,'FORBIDDEN','Je kunt alleen je eigen foto wijzigen.');}
async function jsonBody(req,allowed){
 if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))fail(415,'UNSUPPORTED_MEDIA_TYPE','Gebruik een JSON-verzoek.');
 const length=Number(req.headers['content-length']);if(Number.isFinite(length)&&length>BODY_LIMIT)fail(413,'REQUEST_TOO_LARGE','Het verzoek is te groot.');
 let size=0;const chunks=[];for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>BODY_LIMIT)fail(413,'REQUEST_TOO_LARGE','Het verzoek is te groot.');chunks.push(bytes);}
 let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'INVALID_JSON','Het verzoek bevat geen geldige JSON.');}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'INVALID_REQUEST','Het verzoek bevat ongeldige velden.');return body;
}
function reply(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.end(JSON.stringify(body));}
function storageMetadata(info){const size=Number(info?.size),type=info?.contentType??info?.content_type;if(!Number.isSafeInteger(size)||size<1||size>MEDIA_LIMITS.maxBytes||!TYPES.has(type))fail(422,'INVALID_IMAGE','De opgeslagen foto heeft een ongeldige grootte of bestandstype.');return {size,type};}
/** Node HTTP handler. Caller provides configured clients; never uses request URLs as Storage endpoints. */
export function createMediaHandler({userClientForToken,serverClient,normalizeImage,now=Date.now,storageBaseUrl,maxConcurrentProcessing=2}={}){
 if(typeof userClientForToken!=='function'||!serverClient||typeof normalizeImage!=='function')throw new Error('Media handler dependencies are required.');
 if(!Number.isInteger(maxConcurrentProcessing)||maxConcurrentProcessing<1||maxConcurrentProcessing>8)throw new Error('Invalid media processing concurrency limit.');
 let activeProcessing=0;
 const base=storageBaseUrl||`${serverClient.supabaseUrl||''}/storage/v1`;
 const routes={reserve:['request_id','content_type','byte_size'],complete:['asset_id','request_id'],preview:['asset_id'],delete:['asset_id'],'delete-meal':['asset_id','nutrition_log_id'],attach:['asset_id','nutrition_log_id']};
 const rpc=async(name,args)=>checkAsset(result(await serverClient.rpc(name,args)));
 async function authenticate(req){
  const header=String(req.headers.authorization||'');const match=header.match(/^Bearer ([^\s]{1,8192})$/);if(!match)fail(401,'UNAUTHENTICATED','Log opnieuw in.');
  const client=await userClientForToken(match[1]);const auth=await client.auth.getUser(match[1]);if(auth?.error||!auth?.data?.user?.id)fail(401,'UNAUTHENTICATED','Log opnieuw in.');const user=auth.data.user;
  const profile=result(await client.from('profiles').select('id,role').eq('id',user.id).maybeSingle(),'Je toegangsprofiel kon niet worden gecontroleerd.');if(!profile||profile.id!==user.id||!['client','coach','admin'].includes(profile.role))fail(403,'FORBIDDEN','Je hebt geen toegang tot foto-opslag.');
  return {client,user,profile};
 }
 async function getAsset(client,id){const asset=result(await client.from('media_assets').select('*').eq('id',assetId(id)).maybeSingle(),'De foto kon niet worden opgehaald.');if(!asset)fail(404,'MEDIA_NOT_FOUND','De foto bestaat niet of je hebt geen toegang.');return checkAsset(asset);}
 async function complete(context,asset,body){
  owned(asset,context.user);
  if(['ready','attached'].includes(asset.state)&&asset.verified_at)return {status:200,data:{asset:safeAsset(asset)}};
  if(['deleting','deleted'].includes(asset.state))fail(409,'MEDIA_STATE','Deze foto wordt verwijderd of is al verwijderd.');
  const operationId=body.request_id===undefined?randomUUID():assetId(body.request_id);
  if(activeProcessing>=maxConcurrentProcessing)throw new MediaError(429,'MEDIA_BUSY','Er worden momenteel andere foto’s verwerkt. Probeer zo opnieuw.',true);
  activeProcessing++;
  try {
  const claim=result(await serverClient.rpc('media_claim_complete',{p_asset_id:asset.id,p_owner_id:context.user.id,p_operation_id:operationId}),'De upload kon niet worden gecontroleerd. Probeer opnieuw.');checkAsset(claim);
  if(!claim.claimed){if(['ready','attached'].includes(claim.state)&&claim.verified_at)return {status:200,data:{asset:safeAsset(claim)}};fail(202,'MEDIA_PROCESSING','De foto wordt nog verwerkt. Probeer zo opnieuw.');}
  // All I/O is awaited before aborting this lease: no write may still be running on an unlocked asset.
  try{
   const bucket=context.client.storage.from(BUCKET);
   const before=storageMetadata(result(await bucket.info(asset.path),'De upload ontbreekt of kon niet worden gelezen.'));
   if(before.type!==asset.content_type||(asset.state==='reserved'&&before.size!==asset.declared_bytes))fail(422,'MEDIA_METADATA_MISMATCH','De upload komt niet overeen met de gereserveerde foto.');
   const blob=result(await bucket.download(asset.path,{cacheNonce:operationId},{cache:'no-store'}),'De upload ontbreekt of kon niet worden gelezen.');
   if(!blob||!Number.isSafeInteger(blob.size)||blob.size!==before.size||blob.size>MEDIA_LIMITS.maxBytes)fail(422,'INVALID_IMAGE','De foto heeft een ongeldige grootte.');
   const input=Buffer.from(await blob.arrayBuffer());if(input.length!==before.size)fail(422,'INVALID_IMAGE','De foto is niet volledig ontvangen.');
   const normalized=await normalizeImage(input,{...MEDIA_LIMITS,contentType:asset.content_type});
   if(!normalized||!Buffer.isBuffer(normalized.bytes)||!normalized.bytes.length||normalized.bytes.length>MEDIA_LIMITS.maxBytes||normalized.contentType!==asset.content_type||!Number.isSafeInteger(normalized.width)||!Number.isSafeInteger(normalized.height)||normalized.width<1||normalized.height<1||normalized.width>MEDIA_LIMITS.maxDimension||normalized.height>MEDIA_LIMITS.maxDimension)fail(422,'INVALID_IMAGE','De foto kon niet veilig worden verwerkt.');
   result(await serverClient.storage.from(BUCKET).upload(asset.path,normalized.bytes,{contentType:asset.content_type,cacheControl:'0',upsert:true}),'De verwerkte foto kon niet worden opgeslagen.');
   const after=storageMetadata(result(await bucket.info(asset.path),'De opgeslagen foto kon niet worden bevestigd.'));
   if(after.size!==normalized.bytes.length||after.type!==normalized.contentType)fail(409,'MEDIA_METADATA_MISMATCH','De opgeslagen foto komt niet overeen met de verwerking.');
   const saved=await rpc('media_complete',{p_asset_id:asset.id,p_observed_size:after.size,p_observed_type:after.type,p_verified:true,p_operation_id:operationId});
   if(saved.state!=='ready'||!saved.verified_at)fail(503,'MEDIA_UNCONFIRMED','De fotoregistratie is nog niet bevestigd.');
   return {status:200,data:{asset:safeAsset(saved)}};
  }catch(error){
   try{result(await serverClient.rpc('media_abort_complete',{p_asset_id:asset.id,p_operation_id:operationId}));}catch{throw new MediaError(503,'MEDIA_RECOVERY_REQUIRED','De fotoverwerking is onderbroken. De verwerking moet worden hersteld voordat je opnieuw probeert.');}
   throw error;
  }
  } finally { activeProcessing--; }
 }
 return async function handleMedia(req,res){
  try{
   const pathname=new URL(req.url,'http://localhost').pathname;const action=pathname.startsWith('/api/v2/media/')?pathname.slice('/api/v2/media/'.length):'';
   if(!Object.hasOwn(routes,action))fail(404,'NOT_FOUND','Deze fotoactie bestaat niet.');
   if(req.method!=='POST'){res.setHeader('Allow','POST');fail(405,'METHOD_NOT_ALLOWED','Gebruik POST voor deze fotoactie.');}
   const context=await authenticate(req);const body=await jsonBody(req,routes[action]);let output;
   if(action==='reserve'){
    const requestId=assetId(body.request_id);if(!TYPES.has(body.content_type)||!Number.isSafeInteger(body.byte_size)||body.byte_size<1||body.byte_size>MEDIA_LIMITS.maxBytes)fail(400,'INVALID_REQUEST','Kies een JPEG-, PNG- of WebP-foto van maximaal 10 MiB.');
    const asset=await rpc('media_reserve',{p_owner_id:context.user.id,p_request_id:requestId,p_content_type:body.content_type,p_byte_size:body.byte_size});owned(asset,context.user);output={status:200,data:{asset:safeAsset(asset)}};
   }else{
    const asset=await getAsset(context.client,body.asset_id);
    if(action==='complete')output=await complete(context,asset,body);
    else if(action==='preview'){
     if(asset.owner_id!==context.user.id&&!['coach','admin'].includes(context.profile.role))fail(403,'FORBIDDEN','Je hebt geen toegang tot deze foto.');
     if(!['ready','attached'].includes(asset.state)||!asset.verified_at)fail(409,'MEDIA_NOT_READY','De foto is nog niet klaar om te bekijken.');
     // Both asset read and Storage signing use the actor's client: RLS enforces assignment and MFA.
     const signed=result(await context.client.storage.from(BUCKET).createSignedUrl(asset.path,60),'Je hebt geen toegang tot deze foto.');let url,expected;try{url=new URL(signed?.signedUrl);expected=new URL(base);}catch{fail(503,'MEDIA_INVALID_PREVIEW','Het fotovoorbeeld kon niet worden geopend.');}
     const expectedPath=`${expected.pathname.replace(/\/$/,'')}/object/sign/${BUCKET}/${asset.path}`;
     if(url.origin!==expected.origin||decodeURIComponent(url.pathname)!==expectedPath||!['http:','https:'].includes(url.protocol))fail(503,'MEDIA_INVALID_PREVIEW','Het fotovoorbeeld kon niet worden geopend.');
     output={status:200,data:{asset_id:asset.id,url:url.href,expires_in:60,expires_at:new Date(now()+60000).toISOString()}};
    }else if(action==='attach'){
     owned(asset,context.user);const logId=mealId(body.nutrition_log_id);
     const log=result(await context.client.from('nutrition_logs').select('id,user_id').eq('id',logId).eq('user_id',context.user.id).maybeSingle());if(!log||log.user_id!==context.user.id)fail(404,'MEAL_NOT_FOUND','De maaltijd bestaat niet of is niet van jou.');
     if(asset.state==='attached'&&String(asset.nutrition_log_id)===logId)output={status:200,data:{asset:safeAsset(asset)}};
     else {if(asset.state!=='ready'||!asset.verified_at)fail(409,'MEDIA_NOT_READY','Alleen een verwerkte foto kan aan een maaltijd worden gekoppeld.');const saved=await rpc('media_attach',{p_asset_id:asset.id,p_nutrition_log_id:logId});if(saved.state!=='attached'||String(saved.nutrition_log_id)!==logId)fail(503,'MEDIA_UNCONFIRMED','De fotokoppeling kon niet worden bevestigd.');output={status:200,data:{asset:safeAsset(saved)}};}
    }else if(action==='delete-meal'){
     owned(asset,context.user);
     const logId=mealId(body.nutrition_log_id);
     const args={p_owner_id:context.user.id,p_asset_id:asset.id,p_nutrition_log_id:logId};
     // The database rechecks the exact owned pair under locks, including already-deleted receipts.
     // Keep the meal until Storage removal is confirmed; retries resume the same immutable pair.
     const deleting=await rpc('media_begin_meal_delete',args);
     const matches=record=>record.id===asset.id&&record.owner_id===context.user.id&&record.deletion_kind==='meal'&&String(record.deleted_nutrition_log_id)===logId;
     if(!matches(deleting)||!['deleting','deleted'].includes(deleting.state))fail(503,'MEDIA_UNCONFIRMED','De verwijdering van deze maaltijd kon niet worden bevestigd. Probeer opnieuw.');
     let saved=deleting;
     if(deleting.state!=='deleted'){
      result(await serverClient.storage.from(BUCKET).remove([asset.path]),'De foto kon niet uit de opslag worden verwijderd. De maaltijd blijft staan; probeer opnieuw.');
      saved=await rpc('media_finish_meal_delete',args);
     }
     if(!matches(saved)||saved.state!=='deleted'||saved.nutrition_log_id!==null)fail(503,'MEDIA_UNCONFIRMED','De verwijdering van maaltijd en foto is nog niet bevestigd. Probeer opnieuw.');
     output={status:200,data:{asset:safeAsset(saved)}};
    }else{
     owned(asset,context.user);if(asset.deletion_kind==='meal')fail(409,'MEDIA_ATTACHED','Verwijder deze foto samen met de maaltijd via het voedingsoverzicht.');if(asset.state==='attached'||asset.nutrition_log_id!==null&&asset.nutrition_log_id!==undefined)fail(409,'MEDIA_ATTACHED','Deze foto is aan een maaltijd gekoppeld en kan hier niet worden verwijderd.');
     if(asset.state==='deleted')output={status:200,data:{asset:safeAsset(asset)}};
     else {const deleting=await rpc('media_begin_delete',{p_asset_id:asset.id});if(deleting.state!=='deleting')fail(409,'MEDIA_STATE','De foto kan nu niet worden verwijderd.');result(await serverClient.storage.from(BUCKET).remove([asset.path]),'De foto kon niet uit de opslag worden verwijderd. Probeer opnieuw.');const saved=await rpc('media_finish_delete',{p_asset_id:asset.id});if(saved.state!=='deleted')fail(503,'MEDIA_UNCONFIRMED','De verwijdering kon niet worden bevestigd.');output={status:200,data:{asset:safeAsset(saved)}};}
    }
   }
   reply(res,output.status,{ok:true,data:output.data.asset||output.data});
  }catch(error){const recognized=error instanceof MediaError||error?.code==='INVALID_IMAGE'||error?.code==='MEDIA_UNAVAILABLE';if(error.code==='MEDIA_BUSY'||error.code==='MEDIA_PROCESSING')res.setHeader('Retry-After','2');reply(res,recognized?(error.status||422):503,{ok:false,error:{code:recognized?error.code:'MEDIA_UNAVAILABLE',message:recognized?error.message:'Foto-opslag is tijdelijk niet beschikbaar. Probeer opnieuw.',retryable:typeof error.retryable==='boolean'?error.retryable:!recognized||error.status>=500||error.code==='MEDIA_PROCESSING'}});}
 };
}
