// Taalkeuze (fase 2): de meldingen en de teksten van de fotoknop gaan door t(); in het Nederlands (en aan de
// coach-kant, die dit bestand ook gebruikt) geeft die exact dezelfde tekst terug.
import {t,meervoud} from '../../ui/taal.js';
export const MAX_PHOTO_BYTES=10*1024*1024;
export const MEALS=['ontbijt','lunch','diner','snack'];
export function validateMealPhoto(file){
 if(!file)throw Error(t('Kies eerst een foto.'));
 if(/\.(heic|heif)$/i.test(file.name||'')||/heic|heif/i.test(file.type||''))throw Error(t('HEIC wordt nog niet ondersteund. Kies JPEG, PNG of WebP, of log je maaltijd zonder foto.'));
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error(t('Gebruik een JPEG-, PNG- of WebP-foto.'));
 if(!Number.isFinite(file.size)||file.size<=0||file.size>MAX_PHOTO_BYTES)throw Error(t('Kies een foto van maximaal 10 MiB. Het bestand mag niet leeg zijn.'));
 return {name:file.name,type:file.type,size:file.size,lastModified:file.lastModified};
}
export function samePhotoFile(a,b){return a&&b&&['name','type','size','lastModified'].every(key=>a[key]===b[key]);}
// zonderGewicht: de maaltijd bevat een ingrediënt zonder gewicht (een recept uit het kookboek, dat als één portie
// telt). Een totaalgewicht bestaat dan niet; de andere waarden worden nagekeken zoals altijd.
export function mealPhotoPayload(form,asset,{zonderGewicht=false}={}){
 if(!MEALS.includes(form.maaltijd))throw Error(t('Kies een maaltijdtype.'));
 const date=String(form.datum||'');const parsed=new Date(date+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(+parsed)||parsed.toISOString().slice(0,10)!==date)throw Error(t('Kies een geldige datum.'));
 if(!asset?.id||!asset.path)throw Error(t('Upload en controleer eerst je foto.'));
 if(!String(form.name||'').trim())throw Error(t('Geef je maaltijd een naam.'));
 const item={name:String(form.name).trim(),source:'manual',confidence:'user',edited:true};
 for(const [key,label] of Object.entries({grams:t('gewicht'),kcal:t('calorieën'),eiwit:t('eiwit'),vet:t('vet'),kh:t('koolhydraten'),vezels:t('vezels')})){
  const input=String(form[key]??'').trim();const value=Number(input.replace(',','.'));
  if(key==='grams'&&zonderGewicht&&!input)continue;
  if(!input||!Number.isFinite(value)||value<0||(key==='grams'&&value===0))throw Error(t('Vul {wat} in met een geldig {soort} getal. Gebruik 0 alleen als je weet dat het 0 is.',{wat:label,soort:key==='grams'?t('positief'):t('niet-negatief')}));
  item[key]=value;
 }
 return {asset_id:asset.id,photoPath:asset.path,items:[item],maaltijd:form.maaltijd,datum:date};
}
export function resetUnconfirmedPhoto(draft,requestId){
 if(draft.asset||draft.payload||draft.mealId||draft.attached)throw Error('Herstel eerst de bevestigde foto of maaltijd voordat je een nieuwe upload begint.');
 if(!requestId||requestId===draft.requestId)throw Error('Een nieuwe foto heeft een nieuwe uploadcode nodig.');
 return {version:1,userId:draft.userId,requestId,asset:null,mealId:null,attached:false,fileMeta:null,payload:null,form:{...draft.form}};
}
export async function readPhotoPreview(response){
 const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 const declaredSize=Number(response.headers.get('content-length'));
 if(!response.ok||!['image/jpeg','image/png','image/webp'].includes(type)||declaredSize>MAX_PHOTO_BYTES){await response.body?.cancel();throw Error(t('Het privévoorbeeld heeft geen geldig fotoformaat of is groter dan 10 MiB.'));}
 if(!response.body)throw Error(t('Het privévoorbeeld is leeg.'));
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PHOTO_BYTES){await reader.cancel();throw Error(t('Het privévoorbeeld is groter dan 10 MiB.'));}chunks.push(value);}}
 finally{reader.releaseLock();}
 if(!size)throw Error(t('Het privévoorbeeld is leeg.'));
 return new Blob(chunks,{type});
}
export function parseSavedPhotoQuery(params){
 const logId=params.get('log'),date=params.get('date'),itemIndex=params.get('item')??'0';
 const validLog=typeof logId==='string'&&(/^[1-9]\d*$/.test(logId)||/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(logId));
 const parsed=new Date(`${date}T12:00:00Z`);
 if(!validLog||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||Number.isNaN(+parsed)||parsed.toISOString().slice(0,10)!==date||!/^\d+$/.test(itemIndex)||!Number.isSafeInteger(Number(itemIndex)))throw Error(t('Deze fotolink is niet geldig. Open de foto opnieuw vanuit je voedingsoverzicht.'));
 return {logId,date,itemIndex:Number(itemIndex)};
}
export function resolveSavedMealPhoto(rows,query,userId){
 const row=rows.find(row=>String(row.id)===query.logId&&row.user_id===userId&&row.log_date===query.date);
 const item=Array.isArray(row?.data?.items)?row.data.items[query.itemIndex]:null;
 const assetId=row?.data?.asset_id;
 if(!item||typeof item!=='object'||Array.isArray(item)||typeof assetId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId))throw Error(t('Deze maaltijdfoto is niet beschikbaar voor je account.'));
 return {row,item,assetId};
}
// Whole-meal deletion wording: names every item, the kcal total and the day; never invents values.
export function describeMeal(row,formatDate=value=>String(value??'')){
 const items=Array.isArray(row?.data?.items)?row.data.items:[];
 const names=items.map(item=>String(item?.name||'').trim()).filter(Boolean);
 const kcal=items.reduce((sum,item)=>sum+(Number.isFinite(Number(item?.kcal))&&String(item?.kcal).trim()!==''?Number(item.kcal):0),0);
 return meervoud(items.length,'Maaltijd “{namen}” ({kcal} kcal, {n} item) van {dag} wordt uit je dag verwijderd.','Maaltijd “{namen}” ({kcal} kcal, {n} items) van {dag} wordt uit je dag verwijderd.',{namen:names.length?names.join(', '):t('Maaltijd'),kcal:Math.round(kcal),dag:formatDate(row?.log_date)});
}
// Camera button state: an uploaded but unfinished photo keeps living on the same button as 'Foto (1)'.
export function photoTriggerState(draft,busy=false){
 const pending=!!draft?.asset&&!draft.attached;
 return {pending,disabled:!!busy,label:pending?t('Foto'):t('Foto toevoegen'),badge:pending?1:0,name:pending?t('Foto (1), onafgewerkte foto'):'',description:pending?t('Je foto staat klaar. Tik op Foto (1) om verder te werken.'):''};
}
