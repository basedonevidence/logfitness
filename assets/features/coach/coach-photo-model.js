import {parseSavedPhotoQuery,resolveSavedMealPhoto} from '../client/photo-model.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseCoachPhotoQuery(params){
 const keys=[...params.keys()];if(keys.some(key=>!['user','log','date','item'].includes(key))||new Set(keys).size!==keys.length||!UUID.test(params.get('user')||''))throw Error('Deze fotolink is niet geldig. Open de foto vanuit het klantoverzicht.');
 const query=parseSavedPhotoQuery(params);if(query.logId.length>36||(/^\d+$/.test(query.logId)&&(query.logId.length>19||BigInt(query.logId)>9223372036854775807n))||query.itemIndex>9999)throw Error('Deze maaltijdverwijzing is niet geldig.');
 return {...query,userId:params.get('user')};
}
export function resolveCoachPhoto(rows,query,clients,session){
 if(!session||!['coach','admin'].includes(session.role)||!clients.some(client=>client.id===query.userId))throw Error('Deze klant bestaat niet of je hebt geen toegang.');
 return resolveSavedMealPhoto(rows,query,query.userId);
}
export function coachPhotoLink(row,itemIndex=0){
 if(!row?.data?.asset_id)return null;
 try{const query=parseCoachPhotoQuery(new URLSearchParams({user:row.user_id,log:String(row.id),date:row.log_date,item:String(itemIndex)}));resolveSavedMealPhoto([row],query,query.userId);return `/coach/foto.html?user=${encodeURIComponent(query.userId)}&log=${encodeURIComponent(query.logId)}&date=${encodeURIComponent(query.date)}&item=${query.itemIndex}`;}catch{return null;}
}
export function previewDeadline(expiresAt,now=Date.now()){
 const expiry=Date.parse(expiresAt);if(!Number.isFinite(expiry)||expiry<=now)throw Error('Het privévoorbeeld is verlopen. Vraag opnieuw een voorbeeld aan.');return Math.min(expiry,now+60000);
}
