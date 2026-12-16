import sharp from 'sharp';
import {serverDependencies} from './runtime.mjs';
import {createMediaHandler} from './media-handler.mjs';
import {normalizeMediaImage} from './media-normalize.mjs';
let handler;
export async function mediaRoute(req,res){
 if(!handler){
  try{handler=createMediaHandler({...serverDependencies(),normalizeImage:(bytes,options)=>normalizeMediaImage(bytes,{...options,sharp})});}
  catch{res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'MEDIA_CONFIG_REQUIRED',message:'Foto-opslag is nog niet beschikbaar in deze omgeving.',retryable:true}}));return;}
 }
 await handler(req,res);
}
