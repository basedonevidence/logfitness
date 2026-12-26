import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';

// De schrijfweg voor logs via de server (10/12/2026), in een echte browser. De andere specs hebben een
// testserver zonder deze route en bewijzen dus de terugval; deze spec zet de echte serverfunctie erbij
// en bewaakt dat de app haar gebruikt en de databank niet meer rechtstreeks beschrijft.
// Alle accounts en gegevens zijn verzonnen.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[];
const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
let server,origin,lena;

async function account(name){
 const email=`logserver-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});
 return {user,session};
}
async function login(page,actor){await page.addInitScript(({key,session,merk})=>{localStorage.setItem(key,JSON.stringify(session));localStorage.setItem(merk,'1');},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session:actor.session,merk:`mdk2-mdktje-welkom-${actor.user.id}`});}
const metingen=async actor=>check(await admin.from('body_metrics').select('id,log_date,data').eq('user_id',actor.user.id));
// Houdt bij wat de pagina naar de server en naar de databank schrijft.
function luister(page){
 const viaServer=[],rechtstreeks=[];
 page.on('response',antwoord=>{const vraag=antwoord.request();if(vraag.url().endsWith('/api/v2/log/save'))viaServer.push({status:antwoord.status(),body:JSON.parse(vraag.postData()||'{}')});});
 page.on('request',vraag=>{if(vraag.url().startsWith(`${settings.url}/rest/v1/body_metrics`)&&vraag.method()!=='GET'&&vraag.method()!=='HEAD')rechtstreeks.push(vraag.method());});
 return {viaServer,rechtstreeks};
}

test.beforeAll(async()=>{
 lena=await account('Lena');
 const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 if(lena)await admin.from('body_metrics').delete().eq('user_id',lena.user.id);
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('een meting bewaren gaat via de server en niet meer rechtstreeks naar de databank',async({page})=>{
 await login(page,lena);const verkeer=luister(page);
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#dag-naam')).not.toBeEmpty();await page.waitForLoadState('networkidle');
 await page.locator('#gewicht').fill('76,5');
 await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Bewaard.');
 expect(verkeer.viaServer.length).toBe(1);
 expect(verkeer.viaServer[0].status).toBe(200);
 expect(verkeer.viaServer[0].body.table).toBe('body_metrics');
 expect(verkeer.viaServer[0].body.row.data.weight).toBe(76.5);
 expect(verkeer.rechtstreeks).toEqual([]);
 const rijen=await metingen(lena);
 expect(rijen.length).toBe(1);expect(rijen[0].data.weight).toBe(76.5);
});

test('een aanvraag die onderweg vervalst wordt, weigert de server: er komt niets bij in de databank',async({page})=>{
 await login(page,lena);const verkeer=luister(page);
 // Wat de pagina zelf controleert, is hier omzeild: de aanvraag verlaat de browser met een onmogelijk gewicht.
 await page.route('**/api/v2/log/save',route=>{const body=JSON.parse(route.request().postData());body.row.data.weight=4000;body.row.log_date='2026-01-05';route.continue({postData:JSON.stringify(body)});});
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#dag-naam')).not.toBeEmpty();await page.waitForLoadState('networkidle');
 await page.locator('#gewicht').fill('77');
 const geweigerd=page.waitForResponse('**/api/v2/log/save');
 await page.locator('#knop-opslaan').click();
 // De server zegt welk veld niet klopt: de pagina toont die zin letterlijk bij het gewicht, en er blijft niets wachten.
 const {error}=await (await geweigerd).json();
 expect(error.message).toMatch(/^Gewicht: .*20 en 400/);
 await expect(page.locator('#fout')).toHaveText(error.message);
 expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('mdk2-pending-')).length)).toBe(0);
 expect(verkeer.viaServer.at(-1).status).toBe(400);
 expect(verkeer.rechtstreeks).toEqual([]);
 const rijen=await metingen(lena);
 expect(rijen.some(rij=>rij.log_date==='2026-01-05'||rij.data.weight===4000)).toBe(false);
});
