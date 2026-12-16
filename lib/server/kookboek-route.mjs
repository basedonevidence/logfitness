import {serverDependencies} from './runtime.mjs';
import {createKookboekHandler,kookboekInstellingen} from './kookboek-handler.mjs';
// Eén handler per serverexemplaar; de limiet per gebruiker leeft zolang het exemplaar warm blijft.
let handler;
export async function kookboekRoute(req,res){
 try{
  if(!handler){
   const deps=serverDependencies();
   const instellingen=kookboekInstellingen(process.env,{eigenSupabaseUrl:process.env.MDK_SUPABASE_URL||''});
   handler=createKookboekHandler({...deps,kookboek:instellingen.klaar?instellingen:null,instellingen});
  }
 }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'KOOKBOEK_NOT_CONFIGURED',message:'De doorlogin naar het kookboek is nog niet beschikbaar.'}}));return;}
 await handler(req,res);
}
