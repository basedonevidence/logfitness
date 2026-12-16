// Een verlopen of ingetrokken sessie (27/11/2026, doorlichting M3): de klant komt op het inlogscherm zonder
// foutmelding, wat de app opnieuw kan ophalen is van het toestel gewist, en niet-verstuurde invoer staat er nog.
import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const AUTH=`mdk-v2-${new URL(settings.url).host}-auth`;
let server,origin;

async function account(name,role='client'){
 const email=`verlopen-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,...(role!=='client'?{role}:{})}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=await testKlaar({admin,db,user,rol:role,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session});return {db,user,email,session};
}
// De sessie één keer in de opslag zetten, zoals na een echte aanmelding. Geen addInitScript: dat zou ze na het
// verlopen bij elke pagina opnieuw neerzetten.
async function meldAan(page,actor){
 await page.goto(`${origin}/app/offline.html`);
 await page.evaluate(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:AUTH,session:actor.session});
}
const vul=(page,id)=>page.evaluate(id=>{
 localStorage.setItem(`mdk2-vraag-${id}`,'[{"rol":"klant","tekst":"proef"}]');
 localStorage.setItem(`mdk2-voeding-${id}-2026-11-27`,'[]');
 localStorage.setItem(`mdk2-kompas-advice-${id}`,'{}');
 sessionStorage.setItem(`mdk2-coach-roster-cache-${id}`,'{"entries":[]}');
 localStorage.setItem(`mdk2-daglog-concept-${id}-2026-11-27`,'{"payload":{"notitie":"proef"},"bewaard":1}');
 localStorage.setItem(`mdk2-pending-${id}-proef`,'{}');
 localStorage.setItem(`mdk2:metingen:concept:${id}:2026-11-27`,'{}');
 localStorage.setItem('mdk2-taal','nl');
},id);
const sleutels=page=>page.evaluate(()=>({lokaal:Object.keys(localStorage).sort(),sessie:Object.keys(sessionStorage).filter(k=>k!=='mdk-vorige').sort()}));
const trekIn=actor=>admin.auth.admin.signOut(actor.session.access_token,'global').then(check);

test.beforeAll(async()=>{
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.md':'text/markdown'};
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});return res.end('{"ok":false,"error":{"message":"niet in deze test"}}');}
  if(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const body=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(body);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

for(const geval of [{naam:'het toegangsbewijs is ook al verlopen (na dagen stilstand)',verlopen:true},{naam:'het toegangsbewijs loopt nog (ingetrokken tijdens gebruik)',verlopen:false}]){
 test(`klant, sessie weg, ${geval.naam}: inlogscherm zonder foutmelding, opslag gewist, concepten blijven`,async({page})=>{
  const sam=await account('Sam'),id=sam.user.id;
  await meldAan(page,sam);
  await page.goto(`${origin}/app/meer.html`);
  await expect(page).toHaveURL(/\/app\/meer\.html/);
  await expect(page.locator('#signout')).toBeVisible();
  await vul(page,id);
  await trekIn(sam);
  if(geval.verlopen)await page.evaluate(key=>{const s=JSON.parse(localStorage.getItem(key));s.expires_at=Math.floor(Date.now()/1000)-60;localStorage.setItem(key,JSON.stringify(s));},AUTH);
  await page.goto(`${origin}/app/voeding.html`);
  await expect(page).toHaveURL(/\/app\/login\.html$/);
  await expect(page.locator('body')).not.toContainText('kon niet worden geladen');
  const na=await sleutels(page);
  expect(na.lokaal).toEqual([`mdk2-daglog-concept-${id}-2026-11-27`,`mdk2-pending-${id}-proef`,'mdk2-taal',`mdk2:metingen:concept:${id}:2026-11-27`].sort());
  expect(na.sessie).toEqual([]);
 });
}

test('coach, sessie ingetrokken: de klantenlijst is van het toestel gewist en het inlogscherm van de coach staat er',async({page})=>{
 const coach=await account('Coach','coach'),id=coach.user.id;
 await meldAan(page,coach);
 await page.goto(`${origin}/coach/`);
 await expect(page).toHaveURL(/\/coach\/$/);
 await page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('mdk2-coach-roster-cache-')));
 await vul(page,id);
 await trekIn(coach);
 await page.evaluate(key=>{const s=JSON.parse(localStorage.getItem(key));s.expires_at=Math.floor(Date.now()/1000)-60;localStorage.setItem(key,JSON.stringify(s));},AUTH);
 await page.goto(`${origin}/coach/`);
 await expect(page).toHaveURL(/\/coach\/login\.html$/);
 const na=await sleutels(page);
 expect(na.sessie).toEqual([]);
 expect(na.lokaal.filter(k=>k.includes('vraag')||k.includes('voeding')||k.includes('kompas'))).toEqual([]);
});

test('uitloggen wist alles van de app, ook de concepten',async({page})=>{
 const noor=await account('Noor'),id=noor.user.id;
 await meldAan(page,noor);
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('#signout')).toBeVisible();
 await vul(page,id);
 // Staat er nog iets in de wachtrij, dan vraagt de app eerst of uitloggen mag: de lokale kopieën gaan dan weg.
 page.on('dialog',venster=>venster.accept());
 await page.locator('#signout').click();
 await expect(page).not.toHaveURL(/meer\.html/);
 const na=await sleutels(page);
 expect(na.lokaal.filter(k=>k.startsWith('mdk'))).toEqual([]);
 expect(na.sessie).toEqual([]);
});
