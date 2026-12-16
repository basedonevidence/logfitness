import {AppError} from './core.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MIME=new Set(['image/jpeg','image/png','image/webp']);
export function createMediaServices({client,fetchImpl=fetch}){
 async function identity(){
  if(!client)throw new AppError('De foto-opslag is nog niet geconfigureerd.','CONFIG_REQUIRED');
  const {data,error}=await client.auth.getSession();if(error||!data?.session?.access_token||!data.session.user?.id)throw new AppError('Log opnieuw in.','AUTH_REQUIRED');return data.session;
 }
 function id(value){if(!UUID.test(value||''))throw new AppError('Ongeldige fotoverwijzing.','VALIDATION');return value;}
 async function call(action,body){
  const session=await identity();let response,result;
  try{response=await fetchImpl(`/api/v2/media/${action}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(45000)});result=await response.json();}
  catch{throw new AppError('De fotoactie is niet bevestigd. Controleer je verbinding en probeer opnieuw.','MEDIA_NETWORK');}
  if(!response.ok||result.ok!==true||!result.data)throw new AppError(result.error?.message||'De fotoactie kon niet worden voltooid.',result.error?.code||'MEDIA_ERROR');return result.data;
 }
 async function uploadMealPhoto(file,{requestId}={}){
  id(requestId);if(!file||!MIME.has(file.type)||!Number.isInteger(file.size)||file.size<1||file.size>10*1024*1024)throw new AppError('Kies een JPEG-, PNG- of WebP-foto tot 10 MB. HEIC wordt nog niet ondersteund.','VALIDATION');
  const session=await identity();const asset=await call('reserve',{request_id:requestId,content_type:file.type,byte_size:file.size});
  if(!UUID.test(asset.id||'')||asset.owner_id!==session.user.id||typeof asset.path!=='string'||!asset.path.startsWith(session.user.id+'/')||asset.path.includes('..'))throw new AppError('De uploadbestemming kon niet veilig bevestigd worden.','MEDIA_INVALID_RESPONSE');
  if(['ready','attached'].includes(asset.state))return asset;
  if(asset.state==='reserved'){
   // INSERT only: a lost upload response may mean the object already exists.
   // Complete validates that actual object before this method reports success.
   const bytes=await file.arrayBuffer();
   if(bytes.byteLength!==file.size)throw new AppError('Het fotobestand kon niet volledig worden gelezen.','MEDIA_INVALID_FILE');
   // Send raw bytes: multipart File uploads omit the file's length during Storage preflight.
   try{await client.storage.from('nutrition-photos').upload(asset.path,bytes,{contentType:file.type,cacheControl:'0',upsert:false});}catch{/* reconcile below */}
  }
  const completed=await call('complete',{asset_id:asset.id,request_id:requestId});
  if(!['ready','attached'].includes(completed.state))throw new AppError('Je foto wordt nog verwerkt. Probeer de status opnieuw.','MEDIA_PROCESSING');
  return completed;
 }
 async function previewMealPhoto(assetId){const result=await call('preview',{asset_id:id(assetId)});if(typeof result.url!=='string'||!result.expires_at)throw new AppError('De fotovoorvertoning kon niet worden bevestigd.','MEDIA_INVALID_RESPONSE');return result;}
 async function deleteMealPhoto(assetId){return call('delete',{asset_id:id(assetId)});}
 async function attachMealPhoto(assetId,nutritionLogId){if(!/^\d+$/.test(String(nutritionLogId)))throw new AppError('Ongeldige maaltijdverwijzing.','VALIDATION');return call('attach',{asset_id:id(assetId),nutrition_log_id:nutritionLogId});}
 async function deleteMealWithPhoto(assetId,nutritionLogId){
  if(typeof assetId!=='string')throw new AppError('Ongeldige fotoverwijzing.','VALIDATION');
  id(assetId);
  if((typeof nutritionLogId!=='string'&&typeof nutritionLogId!=='number')||(typeof nutritionLogId==='number'&&!Number.isSafeInteger(nutritionLogId))||!/^[1-9]\d*$/.test(String(nutritionLogId))||BigInt(nutritionLogId)>9223372036854775807n)throw new AppError('Ongeldige maaltijdverwijzing.','VALIDATION');
  const session=await identity();
  const result=await call('delete-meal',{asset_id:assetId,nutrition_log_id:nutritionLogId});
  const tombstone=result;
  if(!tombstone||tombstone.id!==assetId||tombstone.owner_id!==session.user.id||tombstone.state!=='deleted'||tombstone.deletion_kind!=='meal'||tombstone.nutrition_log_id!==null||String(tombstone.deleted_nutrition_log_id)!==String(nutritionLogId))throw new AppError('Verwijderen van deze maaltijd en foto is nog niet bevestigd. Probeer dezelfde verwijdering opnieuw.','MEDIA_INVALID_RESPONSE');
  return tombstone;
 }
 return {uploadMealPhoto,previewMealPhoto,deleteMealPhoto,attachMealPhoto,deleteMealWithPhoto};
}
