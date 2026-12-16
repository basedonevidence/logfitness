import {serverDependencies} from './runtime.mjs';
import {createReportHandler} from './report-handler.mjs';
let handler;
export async function reportRoute(req,res){
 try{handler??=createReportHandler(serverDependencies());}
 catch{res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'REPORT_CONFIG_REQUIRED',message:'Rapporten zijn nog niet beschikbaar in deze omgeving.',retryable:false}}));return;}
 await handler(req,res);
}
