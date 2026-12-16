import {serverDependencies} from './runtime.mjs';
import {createLogHandler} from './log-handler.mjs';
// De schrijfweg voor de logs (log-handler.mjs). Schrijft met de aanmelding van de gebruiker zelf.
let handler;
export async function logRoute(req,res){
 try{handler??=createLogHandler({userClientForToken:serverDependencies().userClientForToken});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'LOG_UIT',message:'Opslaan lukt nu niet. Probeer later opnieuw.'}}));return;}
 await handler(req,res);
}
