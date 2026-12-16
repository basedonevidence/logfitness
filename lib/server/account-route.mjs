import {serverDependencies} from './runtime.mjs';
import {createAccountHandler} from './account-handler.mjs';
// Gegevens downloaden en account verwijderen (account-handler.mjs). De servicesleutel is alleen nodig om het account
// en de foto's te verwijderen; de export leest met de sessie van de klant zelf. De nachtelijke taak anonimiseer
// (Vercel Cron, zie vercel.json) gebruikt CRON_SECRET en de schakelaar ANONIMISEREN=aan.
let handler;
export async function accountRoute(req,res){
 try{handler??=createAccountHandler({...serverDependencies(),cronSecret:process.env.CRON_SECRET||null,anonimiserenAan:process.env.ANONIMISEREN==='aan',log:regel=>console.error(regel)});}
 catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'ACCOUNT_UIT',message:'Dit lukte nu niet. Probeer later opnieuw.'}}));return;}
 await handler(req,res);
}
