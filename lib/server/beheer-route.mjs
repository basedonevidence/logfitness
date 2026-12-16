import {serverDependencies} from './runtime.mjs';
import {createBeheerHandler} from './beheer-handler.mjs';
// Beheer van coaches en beheerders (beheer-handler.mjs). Heeft de servicesleutel nodig.
let handler;
export async function beheerRoute(req,res){
 try{handler??=createBeheerHandler({...serverDependencies(),log:regel=>console.error(regel)});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'BEHEER_UIT',message:'Dit lukte nu niet. Probeer later opnieuw.'}}));return;}
 await handler(req,res);
}
