import {serverDependencies} from './runtime.mjs';
import {createFoodHandler} from './food-handler.mjs';
// Eén handler per serverexemplaar: cache en limieten leven zolang het exemplaar warm blijft.
let handler;
export async function foodRoute(req,res){
 try{handler??=createFoodHandler({userClientForToken:serverDependencies().userClientForToken,userAgent:process.env.OFF_USER_AGENT||undefined});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{message:'Merkproducten zoeken is nog niet beschikbaar.'}}));return;}
 await handler(req,res);
}
