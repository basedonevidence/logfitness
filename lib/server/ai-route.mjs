import {serverDependencies} from './runtime.mjs';
import {createAiHandler} from './ai-handler.mjs';
// Maaltijden, programma's en adviezen: Claude Sonnet 5.5 (Anthropic) sinds 26/11/2026, via claude-vertaling.mjs.
import {claudeFetch} from './claude-vertaling.mjs';
let handler;
export async function aiRoute(req,res){
 try{handler??=createAiHandler({...serverDependencies(),apiKey:process.env.ANTHROPIC_API_KEY,fetchImpl:claudeFetch({apiKey:process.env.ANTHROPIC_API_KEY,log:regel=>console.error(regel)})});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{message:'De AI-koppeling is nog niet beschikbaar.'}}));return;}
 await handler(req,res);
}
