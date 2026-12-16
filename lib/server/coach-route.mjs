import {serverDependencies} from './runtime.mjs';
import {createCoachClientHandler} from './coach-client-handler.mjs';
let handler;
export async function coachRoute(req,res){
 try{handler??=createCoachClientHandler(serverDependencies());}
 catch{res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'COACH_CONFIG_REQUIRED',message:'Klanten toevoegen is nog niet beschikbaar in deze omgeving.',retryable:false}}));return;}
 await handler(req,res);
}
