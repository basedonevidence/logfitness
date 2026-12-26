// Voor de browsertesten van de klant-app (23/12/2026): verzonnen klanten op de lokale databank en een servertje dat de
// pagina's en de weg voor logs geeft. Elke spec had daarvan haar eigen kopie; de nieuwe specs delen deze.
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from './browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';

const SOORTEN={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.mp4':'video/mp4'};
export const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};

export async function klantServer(voorvoegsel){
 const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const admin=createClient(settings.url,settings.serverKey,options),users=[];
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?`${url.pathname}index.html`:url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),decodeURIComponent(file)));res.setHeader('Content-Type',SOORTEN[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 await mkdir('.local/ui-proof',{recursive:true});
 const sleutel=`mdk-v2-${new URL(settings.url).host}-auth`;
 return {
  admin,origin:`http://127.0.0.1:${server.address().port}`,sessieSleutel:sleutel,
  // Een klant. `rijen`: per tabel de rijen (zonder user_id). `kompas`: een lid dat zelf zijn schema en doelen bepaalt.
  async account(naam,{kompas=false,rijen={}}={}){
   const email=`${voorvoegsel}-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:naam}})).user;users.push(user);
   check(await admin.from('profiles').update({voornaam:naam}).eq('id',user.id));
   const link=check(await admin.auth.admin.generateLink({type:'magiclink',email})),db=createClient(settings.url,settings.publicKey,options);
   const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
   if(kompas)check(await admin.from('kompas_access').upsert({user_id:user.id,mode:'kompas',grant_status:'active',grant_source:'manual'}));
   for(const [tabel,lijst] of Object.entries(rijen))if(lijst.length)check(await admin.from(tabel).insert(lijst.map(rij=>({user_id:user.id,...rij}))));
   return {user,session};
  },
  async login(page,actor){await page.addInitScript(({key,session,merk})=>{try{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');}catch{/* een leeg venster */}},{key:sleutel,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});},
  async sluit(){
   await new Promise(r=>{server.close(r);server.closeAllConnections?.();});
   for(const user of users.reverse()){
    for(const tabel of ['nutrition_logs','workout_logs','daily_logs','body_metrics','programs','targets','consents','kompas_access'])await admin.from(tabel).delete().eq('user_id',user.id);
    try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}
   }
  },
 };
}
