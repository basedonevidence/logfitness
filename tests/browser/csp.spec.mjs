// De beveiligingskop voor scripts (27/11/2026, doorlichting M2). Elke spec draait onder de strenge kop
// (tests/helpers/csp-streng.mjs). Hier: dat die kop er echt staat en een script in de pagina tegenhoudt, dat de
// twee vaste stukjes in de kop van een klantpagina wel lopen, en dat een oefenfoto die niet laadt nog altijd
// plaatsmaakt voor het vervangblok nu de handler niet meer op de afbeelding zelf staat.
import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {STRENGE_KOP} from '../helpers/csp-streng.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const AUTH=`mdk-v2-${new URL(settings.url).host}-auth`;
let server,origin;

async function account(name){
 const email=`csp-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 return {user,session:await testKlaar({admin,db,user,rol:'client',session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session})};
}
// Meldingen van de browser bijhouden vanaf het begin van elke pagina.
const volg=page=>page.addInitScript(()=>{window.__geweigerd=[];document.addEventListener('securitypolicyviolation',e=>window.__geweigerd.push(`${e.effectiveDirective} ${e.blockedURI}`));});
const geweigerd=page=>page.evaluate(()=>window.__geweigerd);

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

test('de strenge kop staat op elk antwoord en houdt een script en een handler in de pagina tegen',async({page})=>{
 await volg(page);
 const antwoord=await page.goto(`${origin}/app/login.html`);
 expect(antwoord.headers()['content-security-policy']).toBe(STRENGE_KOP);
 expect(STRENGE_KOP).not.toContain('unsafe-inline');
 // Het inlogscherm zelf werkt: het eigen script liep.
 await expect(page.locator('input[type="email"]').first()).toBeVisible();
 expect(await geweigerd(page)).toEqual([]);
 await page.evaluate(()=>{
  const s=document.createElement('script');s.textContent='window.__kwaad=1';document.body.append(s);
  const knop=document.createElement('button');knop.id='proef-knop';knop.setAttribute('onclick','window.__kwaad=2');knop.textContent='proef';document.body.append(knop);knop.click();
 });
 await expect.poll(()=>geweigerd(page).then(l=>l.length)).toBeGreaterThanOrEqual(2);
 expect(await page.evaluate(()=>window.__kwaad)).toBeUndefined();
});

test('een klantpagina: de twee vaste stukjes in de kop lopen, en er wordt niets geweigerd',async({page})=>{
 const kim=await account('Kim');
 await page.goto(`${origin}/app/offline.html`);
 await page.evaluate(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:AUTH,session:kim.session});
 await volg(page);
 for(const pad of ['/app/meer.html','/app/voeding.html','/app/daglog.html','/app/weeklog.html','/app/metingen.html','/app/programma.html']){
  await page.goto(`${origin}${pad}`);
  await expect(page).toHaveURL(new RegExp(pad.replace(/[/.]/g,'\\$&')));
  await expect(page.locator('.mdk-brandbar').first()).toBeVisible();
  // De vroege configuratie en de lijst met aangeraakte velden komen uit het eerste stukje, de vorige pagina uit het tweede.
  expect(await page.evaluate(()=>[typeof window.__mdkConfig?.then,'__mdkInvoer' in window])).toEqual(['function',true]);
  await page.waitForLoadState('networkidle');
  expect(await geweigerd(page),pad).toEqual([]);
 }
 expect(await page.evaluate(()=>sessionStorage.getItem('mdk-vorige'))).toBe('/app/metingen.html');
});

test('de workoutpagina: een oefenfoto die niet laadt, maakt plaats voor het vervangblok',async({page})=>{
 const lou=await account('Lou');
 await page.goto(`${origin}/app/offline.html`);
 await page.evaluate(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:AUTH,session:lou.session});
 await volg(page);
 // Zonder schema stuurt de pagina door naar de programma's; die wissel tegenhouden zodat de pagina blijft staan.
 await page.route('**/app/programma.html',route=>route.abort());
 await page.goto(`${origin}/app/workout.html`);
 await expect(page.locator('.mdk-navigation a').first()).toBeVisible();
 await page.evaluate(()=>{const vak=document.createElement('div');vak.className='demo-kader';vak.id='proef-kader';
  vak.innerHTML='<img id="proef-beeld" src="/assets/bestaat-niet.png" alt="proef"><div id="proef-terugval" class="demo-terugval" style="display:none;">vervangblok</div>';document.body.append(vak);});
 await expect(page.locator('#proef-terugval')).toHaveCSS('display','flex');
 await expect(page.locator('#proef-beeld')).toHaveCSS('display','none');
 // Een afbeelding buiten zo'n kader blijft met rust.
 await page.evaluate(()=>{const b=document.createElement('img');b.id='proef-los';b.src='/assets/bestaat-ook-niet.png';document.body.append(b);});
 await page.waitForTimeout(300);
 expect(await page.evaluate(()=>document.getElementById('proef-los').style.display)).toBe('');
 expect(await geweigerd(page)).toEqual([]);
});
