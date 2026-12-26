// Wachtwoord als tweede weg naast de mailcode (24/11/2026). Een klant bij wie de code niet aankomt, krijgt van de
// beheerder een tijdelijk wachtwoord: daarmee meldt hij zich aan, kiest meteen een eigen wachtwoord en komt dan pas
// in de app. Wie al binnen is, stelt via de pagina Meer zelf een wachtwoord in of wijzigt het. Alles tegen de echte
// lokale aanmelddienst, met synthetische accounts.
import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {geefAiToestemming} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';

const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const TIJDELIJK='Tijdelijk1',EIGEN='mijn-eigen-wachtwoord',NIEUW='nog-een-ander-wachtwoord';
let server,origin,tess,vera,otto;
const geenOverloop=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const meta=async actor=>check(await admin.auth.admin.getUserById(actor.user.id)).user.user_metadata;
const kanInloggen=async(email,password)=>!(await createClient(settings.url,settings.publicKey,options).auth.signInWithPassword({email,password})).error;

async function account(name,{password,tijdelijk=false}={}){
 const email=`wachtwoord-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`;
 const user=check(await admin.auth.admin.createUser({email,email_confirm:true,...(password?{password}:{}),user_metadata:{synthetic:true,voornaam:name,...(tijdelijk?{wachtwoord_tijdelijk:true}:{})}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name}).eq('id',user.id));await geefAiToestemming(admin,user.id);
 return {user,email};
}
// Een bestaande sessie, zoals na een mailcode: voor de klant die al binnen is.
async function sessieVoor(page,actor){
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email:actor.email}));const db=createClient(settings.url,settings.publicKey,options);
 const session=check(await db.auth.verifyOtp({email:actor.email,token:link.properties.email_otp,type:'email'})).session;
 await page.addInitScript(({key,session})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(session));},{key:`mdk-v2-${new URL(settings.url).host}-auth`,session});
}
async function naarWachtwoordstap(page,email){
 await page.goto(`${origin}/app/login.html`);
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 await page.getByLabel('E-mailadres',{exact:true}).fill(email);
 await page.getByRole('button',{name:'Inloggen met wachtwoord'}).click();
 await expect(page.locator('#ww-email')).toHaveText(email);
}

test.beforeAll(async()=>{
 tess=await account('Tess',{password:TIJDELIJK,tijdelijk:true});
 vera=await account('Vera',{password:EIGEN});
 otto=await account('Otto');
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  if(url.pathname.startsWith('/api/')){res.writeHead(404,{'Content-Type':'application/json'});return res.end('{"ok":false,"error":{"message":"niet in deze test"}}');}
  if(!/^\/(app|assets|data)\//.test(url.pathname)||url.pathname.includes('..')){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.jpg':'image/jpeg'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}}
});

test('tijdelijk wachtwoord: aanmelden, verplicht een eigen wachtwoord kiezen, en pas dan de app',async({page})=>{
 test.setTimeout(60000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 // Zonder adres gaat de klant niet naar de wachtwoordstap.
 await page.goto(`${origin}/app/login.html`);
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();
 await page.getByRole('button',{name:'Inloggen met wachtwoord'}).click();
 await expect(page.locator('#melding')).toHaveText('Vul een geldig e-mailadres in.');
 await naarWachtwoordstap(page,tess.email);
 // De uitleg "een wachtwoord heb je niet nodig" hoort niet boven het wachtwoordveld.
 await expect(page.locator('#inlog-intro')).toBeHidden();
 await geenOverloop(page);
 // Elk invoerveld minstens 16 px (anders zoomt iOS in) en elke knop minstens 44 px hoog.
 expect(await page.locator('#wachtwoord').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
 expect((await page.locator('#knop-wachtwoord').boundingBox()).height).toBeGreaterThanOrEqual(44);
 expect((await page.locator('#knop-naar-code').boundingBox()).height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:'.local/ui-proof/wachtwoord-stap.png',fullPage:true});
 // Een fout wachtwoord: één melding die niets over het account verraadt, en het veld is weer leeg.
 await page.locator('#wachtwoord').fill('helemaal-fout');
 await page.locator('#knop-wachtwoord').click();
 await expect(page.locator('#melding')).toHaveText('E-mailadres of wachtwoord klopt niet.');
 await expect(page.locator('#wachtwoord')).toHaveValue('');
 // Het tijdelijke wachtwoord: de klant is binnen, maar kiest eerst een eigen wachtwoord.
 await page.locator('#wachtwoord').fill(TIJDELIJK);
 await page.locator('#wachtwoord').press('Enter');
 await expect(page.locator('#kies-uitleg')).toHaveText('Kies nu je eigen wachtwoord. Je tijdelijke wachtwoord werkt daarna niet meer.');
 await expect(page.locator('#inlog-intro')).toBeHidden();
 await expect(page.locator('#knop-niet-nu')).toBeHidden();
 await expect(page).toHaveURL(/\/app\/login\.html$/);
 await geenOverloop(page);
 await page.screenshot({path:'.local/ui-proof/wachtwoord-kiezen.png',fullPage:true});
 // De app zelf laat hem ook niet binnen: elke pagina stuurt terug naar deze stap.
 await page.goto(`${origin}/app/`);
 await expect(page).toHaveURL(/\/app\/login\.html\?wachtwoord=kiezen$/);
 await expect(page.locator('#stap-kies-wachtwoord')).toBeVisible();
 // De regels: lang genoeg, twee keer gelijk, en niet het tijdelijke wachtwoord zelf.
 await page.locator('#nieuw-wachtwoord').fill('kort');await page.locator('#herhaal-wachtwoord').fill('kort');
 await page.locator('#knop-bewaar-wachtwoord').click();
 await expect(page.locator('#melding')).toHaveText('Kies een wachtwoord van minstens 8 tekens.');
 await page.locator('#nieuw-wachtwoord').fill(EIGEN);await page.locator('#herhaal-wachtwoord').fill(`${EIGEN}!`);
 await page.locator('#knop-bewaar-wachtwoord').click();
 await expect(page.locator('#melding')).toHaveText('De twee wachtwoorden zijn niet gelijk.');
 await page.locator('#nieuw-wachtwoord').fill(TIJDELIJK);await page.locator('#herhaal-wachtwoord').fill(TIJDELIJK);
 await page.locator('#knop-bewaar-wachtwoord').click();
 await expect(page.locator('#melding')).toHaveText('Kies een ander wachtwoord dan je huidige.');
 expect((await meta(tess)).wachtwoord_tijdelijk,'nog altijd tijdelijk').toBe(true);
 // Een eigen wachtwoord: bewaard, het merkteken is weg en de app gaat open.
 await page.locator('#nieuw-wachtwoord').fill(EIGEN);await page.locator('#herhaal-wachtwoord').fill(EIGEN);
 await page.locator('#herhaal-wachtwoord').press('Enter');
 await expect(page).toHaveURL(/\/app\/(\?na=login)?$/);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 expect((await meta(tess)).wachtwoord_tijdelijk).toBe(false);
 expect(await kanInloggen(tess.email,TIJDELIJK),'het tijdelijke wachtwoord werkt niet meer').toBe(false);
 // Opnieuw aanmelden met het eigen wachtwoord gaat rechtstreeks naar de app.
 await page.evaluate(()=>localStorage.clear());
 await naarWachtwoordstap(page,tess.email);
 await page.locator('#wachtwoord').fill(EIGEN);
 await page.locator('#knop-wachtwoord').click();
 await expect(page).toHaveURL(/\/app\/(\?na=login)?$/);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 expect(errors).toEqual([]);
});

test('wie al binnen is, stelt via Account en gegevens zelf een wachtwoord in of wijzigt het',async({page})=>{
 test.setTimeout(60000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 // Otto logde altijd in met een mailcode en heeft nog geen wachtwoord.
 expect(await kanInloggen(otto.email,NIEUW)).toBe(false);
 await sessieVoor(page,otto);
 // Sinds 22/12/2026 (nr. 22) staat het wachtwoord bij Account en gegevens, achter Meer.
 await page.goto(`${origin}/app/meer.html`);
 await page.getByRole('link',{name:/Account en gegevens/}).click();await expect(page).toHaveURL(/\/app\/account\.html$/);
 const link=page.getByRole('link',{name:'Wachtwoord Instellen of wijzigen'});
 await expect(link).toBeVisible();
 expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await link.click();
 await expect(page).toHaveURL(/\/app\/login\.html\?wachtwoord=kiezen$/);
 await expect(page.locator('#kies-uitleg')).toHaveText('Kies een wachtwoord om voortaan ook zonder mailcode in te loggen.');
 // Vrijwillig: hij kan ook gewoon terug.
 await page.getByRole('button',{name:'Terug naar de app'}).click();
 await expect(page).toHaveURL(/\/app\/account\.html$/);
 await page.getByRole('link',{name:'Wachtwoord Instellen of wijzigen'}).click();
 await page.locator('#nieuw-wachtwoord').fill(NIEUW);await page.locator('#herhaal-wachtwoord').fill(NIEUW);
 await page.getByRole('button',{name:'Wachtwoord bewaren'}).click();
 await expect(page).toHaveURL(/\/app\/$/);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 expect(await kanInloggen(otto.email,NIEUW),'het nieuwe wachtwoord werkt').toBe(true);
 expect(errors).toEqual([]);
});

test('een eigen wachtwoord gaat rechtstreeks naar de app, ook op een smal scherm en in het Engels',async({page})=>{
 test.setTimeout(60000);
 const errors=[];page.on('pageerror',error=>{if(!/access control checks/.test(error.message))errors.push(error.message);});
 await page.setViewportSize({width:320,height:640});
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taal-gezet')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taal-gezet','1');}});
 await page.goto(`${origin}/app/login.html`);
 await expect(page.getByRole('button',{name:'Continue'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Log in with a password'})).toBeVisible();
 await geenOverloop(page);
 await page.getByLabel('Email address',{exact:true}).fill(vera.email);
 await page.getByRole('button',{name:'Log in with a password'}).click();
 await expect(page.locator('#stap-wachtwoord')).toContainText('Log in as');
 await expect(page.locator('#ww-email')).toHaveText(vera.email);
 await geenOverloop(page);
 await page.getByLabel('Password',{exact:true}).fill('wrong-password');
 await page.locator('#knop-wachtwoord').click();
 await expect(page.locator('#melding')).toHaveText('Email address or password is incorrect.');
 // Terug naar de code kan altijd.
 await page.getByRole('button',{name:'Log in with a code'}).click();
 await expect(page.getByRole('button',{name:'Continue'})).toBeVisible();
 await expect(page.locator('#inlog-intro')).toBeVisible();
 await page.getByRole('button',{name:'Log in with a password'}).click();
 await page.getByLabel('Password',{exact:true}).fill(EIGEN);
 await page.locator('#knop-wachtwoord').click();
 // Vera heeft geen tijdelijk wachtwoord: geen kiesstap, meteen de app.
 await expect(page).toHaveURL(/\/app\/(\?na=login)?$/);
 await expect(page.locator('.mdk-navigation')).toBeVisible();
 expect(errors).toEqual([]);
});
