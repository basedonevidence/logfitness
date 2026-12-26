import {test,expect} from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import {readFile,mkdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {testKlaar} from '../helpers/browser-accounts.mjs';
import {localSettings} from '../../scripts/local-db.mjs';
import {runtimeConfig} from '../../scripts/runtime.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';

// Taalkeuze, fase 3 (19/11/2026): de taalkeuze rechtsboven (in de balk van elke klantpagina en op het inlogscherm
// van de klant), de taal bij het account, en de accountpagina, de metingen, de coachfeedback en de brug naar het
// kookboek in het Engels. Het coachportaal toont geen taalkeuze en blijft Nederlands.
const settings=localSettings(),options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
// De kaart van het Dagboek leest en bewaart via de echte serverfunctie.
const logHandler=createLogHandler({userClientForToken:token=>createClient(settings.url,settings.publicKey,{...options,global:{headers:{Authorization:`Bearer ${token}`}}})});
const admin=createClient(settings.url,settings.serverKey,options),users=[],check=r=>{if(r.error)throw Error(r.error.message);return r.data;};
const SESSIE_SLEUTEL=`mdk-v2-${new URL(settings.url).host}-auth`;
let server,origin;
const opgevraagd=[];

async function sessieVoor(email){
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));const db=createClient(settings.url,settings.publicKey,options);
 return {db,session:check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session};
}
async function account(name,{role='client',metadata={}}={}){
 const email=`taalc-${name.toLowerCase()}-${randomUUID()}@mdk.example.test`,user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam:name,...metadata}})).user;users.push(user);
 check(await admin.from('profiles').update({voornaam:name,role}).eq('id',user.id));
 const {db,session}=await sessieVoor(email);
 return {user,email,db,session:await testKlaar({admin,db,user,rol:role,session})};
}
// Alleen de sessie komt bij de eerste paginalading mee; de taalkeuze niet, want die moet het herladen zelf overleven.
async function login(page,actor){await page.addInitScript(({key,session})=>{if(!sessionStorage.getItem('taalc-sessie')){localStorage.setItem(key,JSON.stringify(session));sessionStorage.setItem('taalc-sessie','1');}},{key:SESSIE_SLEUTEL,session:actor.session});}
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
const menu=page=>page.locator('.mdk-navigation a span:not(.nav-icon)').allInnerTexts();
const opslag=(page,sleutel)=>page.evaluate(k=>localStorage.getItem(k),sleutel);
const taal=page=>opslag(page,'mdk2-taal');
const accountTaal=async actor=>check(await admin.auth.admin.getUserById(actor.user.id)).user.user_metadata?.taal??null;
const beeld=async(page,naam,opties={})=>{await page.waitForTimeout(700);await page.screenshot({path:`.local/ui-proof/${naam}.png`,...opties});};
const NL_MENU=['Vandaag','Training','Voeding','Progressie','Meer'],EN_MENU=['Today','Training','Nutrition','Progress','More'];
const knop=(page,code)=>page.locator(`.mdk-brandbar .taalknop button[data-taal="${code}"]`);

test.beforeAll(async()=>{
 server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');opgevraagd.push(url.pathname);
  if(url.pathname.startsWith('/api/v2/log/'))return logHandler(req,res);
  if(url.pathname==='/runtime-config.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(runtimeConfig({MDK_MODE:'local',MDK_SUPABASE_URL:settings.url,MDK_SUPABASE_PUBLISHABLE_KEY:settings.publicKey})));}
  // De voordeur (na uitloggen) is de echte index.html; de serverroutes bestaan hier niet (de kookboekbrug valt dan terug).
  if(url.pathname!=='/'&&(!/^\/(app|coach|assets|data)\//.test(url.pathname)||url.pathname.includes('..'))){res.writeHead(404);return res.end();}
  const file=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  try{const bytes=await readFile(path.join(process.cwd(),file));res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(bytes);}
  catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin=`http://127.0.0.1:${server.address().port}`;
 await mkdir('.local/ui-proof',{recursive:true});
});
test.afterAll(async()=>{
 if(server)await new Promise(r=>server.close(r));
 for(const user of users.reverse()){
  for(const tabel of ['body_metrics','feedback','consents','daily_logs'])await admin.from(tabel).delete().eq('user_id',user.id);
  try{await admin.auth.admin.deleteUser(user.id);}catch{/* al opgeruimd */}
 }
});

// Aanmelden op het inlogscherm zoals een klant: adres, code uit de mail, Inloggen. Er vertrekt geen echte mail: de
// aanvraag wordt hier beantwoord zoals de inlogdienst dat doet, en de code komt van de lokale beheerder.
async function meldAan(page,actor){
 await page.route('**/auth/v1/otp',route=>route.fulfill({status:200,contentType:'application/json',body:'{}'}));
 await expect(page.locator('#knop-code')).toBeEnabled();
 await page.locator('#email').fill(actor.email);await page.locator('#knop-code').click();
 await expect(page.locator('#stap-code')).toBeVisible();
 const link=check(await admin.auth.admin.generateLink({type:'magiclink',email:actor.email}));
 await page.locator('#code').fill(link.properties.email_otp);await page.locator('#knop-verifieer').click();
}
const geladen=pad=>opgevraagd.filter(x=>x===pad).length;
// De balk: even hoog als voorheen (58 px op een telefoon), de knoppen 44 px hoog en volledig binnen het scherm.
async function balkKlopt(page){
 const maten=await page.evaluate(()=>{scrollTo(0,0);const r=el=>el.getBoundingClientRect();const balk=r(document.querySelector('.mdk-brandbar')),vak=r(document.querySelector('.brandbar-kant--rechts'));return {balk:balk.height,breed:innerWidth,vak:[vak.left,vak.right],knoppen:[...document.querySelectorAll('.mdk-brandbar .taalknop button')].map(k=>{const b=r(k);return {links:b.left,rechts:b.right,hoog:b.height,breed:b.width,boven:b.top,onder:b.bottom};})};});
 expect(maten.balk).toBe(58);
 expect(maten.knoppen).toHaveLength(2);
 for(const k of maten.knoppen){
  // 42 px breed waar er plaats is (een iPhone 13; tot 22/12/2026 was dat 36), smaller op een heel smal scherm, nooit onder 26 px.
  expect(k.hoog).toBeGreaterThanOrEqual(44);expect(k.breed).toBeGreaterThanOrEqual(26);if(maten.breed>=375)expect(k.breed).toBe(42);
  expect(k.links).toBeGreaterThanOrEqual(maten.vak[0]-0.5);expect(k.rechts).toBeLessThanOrEqual(maten.vak[1]+0.5);expect(k.rechts).toBeLessThanOrEqual(maten.breed);
  expect(k.boven).toBeGreaterThanOrEqual(0);expect(k.onder).toBeLessThanOrEqual(58);
 }
 // Rechtsboven: de knoppen eindigen tegen de rechterrand van de balk (20 px marge).
 expect(maten.breed-maten.knoppen[1].rechts).toBeLessThanOrEqual(21);
 await noOverflow(page);
}

test('de taalkeuze staat rechtsboven op elke klantpagina; wisselen naar Engels en terug; de keuze gaat naar het account',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const sam=await account('Sam');
 await login(page,sam);await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 const groep=page.locator('.mdk-brandbar .taalknop');
 await expect(groep).toHaveAttribute('role','group');
 await expect(groep).toHaveAttribute('aria-label','Taal');
 await expect(groep.locator('button')).toHaveText(['NL','EN']);
 await expect(knop(page,'nl')).toHaveAttribute('aria-pressed','true');await expect(knop(page,'en')).toHaveAttribute('aria-pressed','false');
 await expect(knop(page,'nl')).toHaveAttribute('lang','nl');await expect(knop(page,'en')).toHaveAttribute('lang','en');
 await expect(page.getByRole('button',{name:'English (EN)'})).toHaveCount(1);await expect(page.getByRole('button',{name:'Nederlands (NL)'})).toHaveCount(1);
 // De knoppen staan in het rechtervak van de balk, de regel van de omgeving in het linkervak.
 expect(await page.evaluate(()=>document.querySelector('.taalknop').parentElement.className)).toBe('brandbar-kant brandbar-kant--rechts');
 expect(await page.evaluate(()=>document.getElementById('mdk-environment').parentElement.className)).toBe('brandbar-kant');
 await expect(page.locator('#mdk-environment')).toHaveText('LOKAAL · TESTDATA');
 await balkKlopt(page);
 await beeld(page,'taalknop-balk-iphone13-nl',{clip:{x:0,y:0,width:390,height:150}});
 await beeld(page,'taalknop-beginscherm-iphone13-nl');
 await page.setViewportSize({width:320,height:720});await balkKlopt(page);
 await beeld(page,'taalknop-balk-320-nl',{clip:{x:0,y:0,width:320,height:150}});
 await page.setViewportSize({width:390,height:664});
 // Een Nederlandstalige klant haalt het woordenboek niet op, en er is nog niets bij het account bewaard.
 expect(opgevraagd.filter(pad=>pad.startsWith('/assets/i18n/'))).toEqual([]);
 expect(await taal(page)).toBeNull();expect(await accountTaal(sam)).toBeNull();
 // De gekozen taal aantikken doet niets.
 await knop(page,'nl').click();await page.waitForTimeout(300);
 expect(await taal(page)).toBeNull();await expect(page.locator('#groet')).toHaveText('Welkom Sam');

 // Op elke klantpagina, ook de pagina's achter Meer en de dagelijkse schermen.
 for(const pad of ['/app/programma.html','/app/voeding.html','/app/progressie.html','/app/meer.html','/app/account.html','/app/metingen.html','/app/feedback.html','/app/daglog.html','/app/dagboek.html','/app/weeklog.html','/app/maaltijden.html','/app/foto.html','/app/kompas.html']){
  await page.goto(`${origin}${pad}`);
  await expect(page.locator('.mdk-brandbar .taalknop button'),pad).toHaveText(['NL','EN']);
  await expect(knop(page,'nl'),pad).toHaveAttribute('aria-pressed','true');
  expect(await page.locator('.mdk-brandbar .taalknop').count(),pad).toBe(1);
  await balkKlopt(page);
  await page.waitForLoadState('networkidle');
 }

 // Engels kiezen op een gewone pagina: de keuze wordt bewaard en de pagina herlaadt in het Engels.
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welkom Sam');
 await knop(page,'en').click();
 await expect(page.locator('#groet')).toHaveText('Welcome Sam');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(await menu(page)).toEqual(EN_MENU);
 await expect(page.locator('.mdk-brandbar .taalknop')).toHaveAttribute('aria-label','Language');
 await expect(knop(page,'en')).toHaveAttribute('aria-pressed','true');await expect(knop(page,'nl')).toHaveAttribute('aria-pressed','false');
 // De namen van de talen blijven in hun eigen taal.
 await expect(page.getByRole('button',{name:'Nederlands (NL)'})).toHaveCount(1);
 await expect(page.locator('#mdk-environment')).toHaveText('LOCAL · TEST DATA');
 // De keuze gaat op de achtergrond naar het account; daarna wacht er niets meer.
 await expect.poll(()=>accountTaal(sam)).toBe('en');
 await expect.poll(()=>opslag(page,'mdk2-taal-wacht')).toBeNull();
 await balkKlopt(page);
 await beeld(page,'taalknop-balk-iphone13-en',{clip:{x:0,y:0,width:390,height:150}});
 await beeld(page,'taalknop-beginscherm-iphone13-en');
 await page.setViewportSize({width:320,height:720});await balkKlopt(page);
 await beeld(page,'taalknop-balk-320-en',{clip:{x:0,y:0,width:320,height:150}});
 await page.setViewportSize({width:390,height:664});
 // De keuze geldt op elke pagina, zonder nog eens te herladen.
 const voor=geladen('/app/meer.html');
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('main h1')).toHaveText('More');
 await expect(knop(page,'en')).toHaveAttribute('aria-pressed','true');
 // Sinds 22/12/2026 staat de keuze enkel nog bovenaan: Meer heeft er geen eigen blok meer voor.
 await expect(page.getByRole('button',{name:/English/})).toHaveCount(1);
 await page.waitForLoadState('networkidle');
 expect(geladen('/app/meer.html')-voor).toBe(1);
 await balkKlopt(page);

 // Terug naar Nederlands met de knop rechtsboven.
 await knop(page,'nl').click();
 await expect(page.locator('main h1')).toHaveText('Meer');
 expect(await taal(page)).toBe('nl');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 expect(await menu(page)).toEqual(NL_MENU);
 await expect(page.locator('.mdk-brandbar .taalknop')).toHaveAttribute('aria-label','Taal');
 await expect(knop(page,'nl')).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>accountTaal(sam)).toBe('nl');
 await expect.poll(()=>opslag(page,'mdk2-taal-wacht')).toBeNull();
 // Nog eens Engels, vanaf Meer: ook die keuze gaat naar het account.
 await knop(page,'en').click();
 await expect(page.locator('main h1')).toHaveText('More');
 await expect(knop(page,'en')).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>accountTaal(sam)).toBe('en');
 expect(fouten).toEqual([]);
});

test('de keuze overleeft uitloggen en opnieuw aanmelden via het account, zonder herladen na het aanmelden',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const kim=await account('Kim');
 await login(page,kim);await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('main h1')).toHaveText('Meer');
 await knop(page,'en').click();
 await expect(page.locator('main h1')).toHaveText('More');
 await expect.poll(()=>accountTaal(kim)).toBe('en');
 await expect.poll(()=>opslag(page,'mdk2-taal-wacht')).toBeNull();
 // Uitloggen wist wat de app in de browser bewaart, ook de taal: het inlogscherm staat weer in het Nederlands.
 await page.locator('#signout').click();
 await expect(page).toHaveURL(/\/app\/login\.html/);
 await expect(page.locator('#knop-code')).toBeEnabled();
 await expect(page.locator('h1')).toHaveText('Welkom');
 expect(await taal(page)).toBeNull();
 await expect(page.locator('.taalknop--inlog button[data-taal="nl"]')).toHaveAttribute('aria-pressed','true');
 // Opnieuw aanmelden: de taal van het account komt terug, en de app opent meteen in het Engels (één keer geladen).
 const voor=geladen('/app/');
 await meldAan(page,kim);
 await expect(page.locator('#groet')).toHaveText('Welcome Kim');
 expect(await taal(page)).toBe('en');
 expect(await opslag(page,'mdk2-taal-wacht')).toBeNull();
 await expect(knop(page,'en')).toHaveAttribute('aria-pressed','true');
 await page.waitForLoadState('networkidle');
 expect(geladen('/app/')-voor).toBe(1);
 expect(await accountTaal(kim)).toBe('en');
 expect(fouten).toEqual([]);
});

test('een ander toestel: de taal van het account komt met hoogstens één herlading, en daarna nooit meer',async({page})=>{
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 // Het account koos elders Engels; deze browser heeft een sessie maar geen taal (zoals na een inloglink uit een mail).
 const lou=await account('Lou',{metadata:{taal:'en'}});
 await login(page,lou);
 const voor=geladen('/app/');
 await page.goto(`${origin}/app/`);
 await expect(page.locator('#groet')).toHaveText('Welcome Lou');
 expect(await taal(page)).toBe('en');
 expect(await opslag(page,'mdk2-taal-wacht')).toBeNull();
 await page.waitForLoadState('networkidle');
 expect(geladen('/app/')-voor).toBe(2);
 // De volgende pagina laadt één keer.
 const meer=geladen('/app/meer.html');
 await page.goto(`${origin}/app/meer.html`);
 await expect(page.locator('main h1')).toHaveText('More');
 await page.waitForLoadState('networkidle');
 expect(geladen('/app/meer.html')-meer).toBe(1);
 // Deze browser stond op Nederlands en het account ook: er gebeurt niets, en het woordenboek wordt niet opgehaald.
 expect(fouten).toEqual([]);
});

test('het inlogscherm van de klant: de taalkeuze staat rechtsboven; wie daar Engels kiest en zich aanmeldt, krijgt Engels bij zijn account',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const noa=await account('Noa');
 await page.goto(`${origin}/app/login.html`);
 await expect(page.locator('#knop-code')).toBeEnabled();
 const groep=page.locator('.taalknop--inlog');
 await expect(groep.locator('button')).toHaveText(['NL','EN']);
 await expect(groep).toHaveAttribute('aria-label','Taal');
 await expect(groep.locator('button[data-taal="nl"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('h1')).toHaveText('Welkom');
 // Rechtsboven, 44 px hoog, binnen het scherm; de oude knop onderaan is weg.
 const plaats=async()=>page.evaluate(()=>[...document.querySelectorAll('.taalknop--inlog button')].map(k=>{const b=k.getBoundingClientRect();return {boven:b.top,rechts:innerWidth-b.right,hoog:b.height,links:b.left};}));
 for(const k of await plaats()){expect(k.hoog).toBeGreaterThanOrEqual(44);expect(k.boven).toBeLessThanOrEqual(20);expect(k.rechts).toBeGreaterThanOrEqual(0);expect(k.rechts).toBeLessThanOrEqual(60);}
 await expect(page.locator('#taal-wissel')).toHaveCount(0);
 await noOverflow(page);
 await beeld(page,'taalknop-inlogscherm-iphone13-nl');
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 for(const k of await plaats())expect(k.links).toBeGreaterThanOrEqual(0);
 await beeld(page,'taalknop-inlogscherm-320-nl');
 await page.setViewportSize({width:390,height:664});
 // Engels kiezen.
 await groep.locator('button[data-taal="en"]').click();
 await expect(page.locator('h1')).toHaveText('Welcome');
 expect(await taal(page)).toBe('en');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(groep).toHaveAttribute('aria-label','Language');
 await expect(groep.locator('button[data-taal="en"]')).toHaveAttribute('aria-pressed','true');
 await expect(groep.locator('button[data-taal="nl"]')).toHaveAttribute('aria-pressed','false');
 await expect(page.locator('#knop-code')).toHaveText('Continue');
 await noOverflow(page);
 await beeld(page,'taalknop-inlogscherm-iphone13-en');
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 await beeld(page,'taalknop-inlogscherm-320-en');
 await page.setViewportSize({width:390,height:664});
 // Nog niemand aangemeld: de keuze wacht in deze browser.
 expect(await opslag(page,'mdk2-taal-wacht')).toBe('en');expect(await accountTaal(noa)).toBeNull();
 // Aanmelden: de keuze wordt de taal van het account, en de app opent in het Engels.
 const voor=geladen('/app/');
 await meldAan(page,noa);
 await expect(page.locator('#groet')).toHaveText('Welcome Noa');
 await expect.poll(()=>accountTaal(noa)).toBe('en');
 await expect.poll(()=>opslag(page,'mdk2-taal-wacht')).toBeNull();
 await page.waitForLoadState('networkidle');
 expect(geladen('/app/')-voor).toBe(1);
 expect(fouten).toEqual([]);
});

test('het coachportaal toont geen taalkeuze en blijft Nederlands, ook als dezelfde browser Engels koos',async({page})=>{
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const coach=await account('Coach',{role:'coach',metadata:{taal:'en'}});
 await login(page,coach);
 await page.addInitScript(()=>localStorage.setItem('mdk2-taal','en'));
 const voor=opgevraagd.length;
 await page.goto(`${origin}/coach/`);
 await expect(page.locator('.mdk-navigation a span:not(.nav-icon)')).toHaveText(['Klanten','Programma’s','Voeding','Oefeningen','Account']);
 await expect(page.locator('.workspace-label')).toHaveText('Coach workspace');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('.taalknop')).toHaveCount(0);
 await expect(page.locator('[data-taal]')).toHaveCount(0);
 // De regel van de omgeving staat waar ze stond: in het rechtervak.
 expect(await page.evaluate(()=>document.getElementById('mdk-environment').parentElement.className)).toBe('brandbar-kant brandbar-kant--rechts');
 await expect(page.locator('#mdk-environment')).toHaveText('LOKAAL · TESTDATA');
 // Geen plaatshouder van de taalkeuze in de balk van de coach.
 expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.brandbar-kant--rechts'),'::after').content)).toBe('none');
 await page.waitForLoadState('networkidle');
 // De coach-kant haalt de taalkeuze en het woordenboek niet op.
 expect(opgevraagd.slice(voor).filter(pad=>/taalknop|taal-account|taal-besluit|\/i18n\//.test(pad))).toEqual([]);
 await page.goto(`${origin}/coach/beheer.html`);
 await expect(page.locator('.mdk-brandbar')).toBeVisible();
 await expect(page.locator('.taalknop')).toHaveCount(0);
 // Het inlogscherm van de coach: geen taalkeuze, Nederlands.
 await page.evaluate(key=>localStorage.removeItem(key),SESSIE_SLEUTEL);
 await page.goto(`${origin}/coach/login.html`);
 await expect(page.locator('#knop-code')).toBeEnabled();
 await expect(page.locator('h1')).toHaveText('Coach');
 await expect(page.locator('#knop-code')).toHaveText('Inloggen met mailcode');
 await expect(page.locator('.taalknop')).toHaveCount(0);
 expect(await accountTaal(coach)).toBe('en');
 expect(fouten).toEqual([]);
});

test('wisselen doet geen invoer verdwijnen zonder waarschuwing: Over jou vraagt een bevestiging, een meting en het Dagboek bewaren zelf',async({page})=>{
 test.setTimeout(90000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const vragen=[];let antwoord='weiger';
 page.on('dialog',async venster=>{vragen.push(venster.message());if(antwoord==='weiger')await venster.dismiss();else await venster.accept();});
 const eva=await account('Eva');
 await login(page,eva);await page.goto(`${origin}/app/meer.html?deel=over-jou`);
 const beroep=page.locator('#kenmerk-beroep');await expect(beroep).toBeVisible();
 // Zonder invoer wisselt de taal zonder vraag (hier niet uitgevoerd); met invoer komt eerst de bevestiging.
 await beroep.fill('Verpleegkundige');
 await knop(page,'en').click();
 await expect.poll(()=>vragen.length).toBe(1);
 expect(vragen[0]).toBe('Wat je op deze pagina invulde en nog niet bewaarde, gaat verloren als je van taal wisselt. Toch wisselen?');
 // Nee: de pagina blijft staan, in het Nederlands, met de invoer.
 await page.waitForTimeout(300);
 await expect(beroep).toHaveValue('Verpleegkundige');
 expect(await taal(page)).toBeNull();
 await expect(knop(page,'nl')).toHaveAttribute('aria-pressed','true');
 // Bewaren, en dan wisselen: er is niets meer dat verloren kan gaan, dus geen vraag.
 await page.locator('#kenmerken-bewaar').click();
 await expect(page.getByText('Bewaard.',{exact:true})).toBeVisible();
 await knop(page,'en').click();
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 expect(vragen).toHaveLength(1);
 // In het Engels opnieuw iets invullen en terug willen: de vraag komt in het Engels. Ja: de taal wisselt.
 await expect(beroep).toHaveValue('Verpleegkundige');await beroep.fill('Nurse');
 antwoord='aanvaard';
 await knop(page,'nl').click();
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 expect(vragen).toHaveLength(2);
 expect(vragen[1]).toBe('Anything you entered on this page and have not saved yet will be lost if you switch language. Switch anyway?');

 // Wat je bij een meting typt, blijft per dag op je toestel staan: wisselen vraagt niets en het staat er na het herladen nog.
 antwoord='weiger';
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('#dag-naam')).not.toBeEmpty();
 await page.locator('#gewicht').fill('82,4');
 await knop(page,'en').click();
 await expect(page.locator('main h1')).toHaveText('Measurement');
 await expect(page.locator('#gewicht')).toHaveValue('82,4');
 expect(vragen).toHaveLength(2);
 expect(await taal(page)).toBe('en');
 // Het Dagboek bewaart elke tik: ook meteen na de tik wisselen verliest niets.
 await page.goto(`${origin}/app/daglog.html`);
 await expect(page.locator('#rijen [data-vraag=slaap]')).toBeEnabled();
 await page.getByRole('button',{name:'Good'}).click();
 await knop(page,'nl').click();
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.getByRole('button',{name:'Goed'})).toHaveAttribute('aria-pressed','true');
 expect(vragen).toHaveLength(2);
 expect(fouten).toEqual([]);
});

test('account, metingen, coachfeedback en de kookboekbrug in het Engels; wat de coach schreef en wat bewaard wordt, blijft Nederlands',async({page})=>{
 test.setTimeout(120000);
 const fouten=[];page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
 const coach=await account('Coach',{role:'coach'});
 const ada=await account('Ada',{metadata:{taal:'en'}});
 check(await admin.from('profiles').update({coach_id:coach.user.id}).eq('id',ada.user.id));
 const vandaag=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Brussels'});
 check(await admin.from('feedback').insert({user_id:ada.user.id,log_date:vandaag,status:'published',author_id:coach.user.id,data:{text:'Sterk bezig, hou dit vol.',actions:'Drie keer trainen deze week'}}));
 await login(page,ada);
 // De browser kent het account al (zoals na het aanmelden): Engels, zonder herladen.
 await page.addInitScript(()=>{if(!sessionStorage.getItem('taalc-taal')){localStorage.setItem('mdk2-taal','en');sessionStorage.setItem('taalc-taal','1');}});

 // --- Account en gegevens ---
 await page.goto(`${origin}/app/account.html`);
 await expect(page.locator('main h1')).toHaveText('Account and data');
 await expect(page).toHaveTitle('Account and data | MDK');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 // Eerst wat je hier komt doen: je wachtwoord, je gegevens downloaden, je account verwijderen.
 await expect(page.locator('.account-gegevens .meer-rij-naam')).toHaveText(['Password','Download my data','Delete account']);
 await expect(page.locator('#account-identity')).toHaveText(ada.email);
 await expect(page.locator('.consent-scope legend')).toHaveText(['Data for your coaching','Data to improve the system']);
 await expect(page.locator('.consent-scope').first().locator('p').first()).toContainText('My coach may use my nutrition, training, weight, sleep and wellbeing data, including health data, for my coaching.');
 await expect(page.locator('.consent-state')).toHaveText(['You have not chosen yet','You have not chosen yet']);
 await expect(page.locator('.consent-choices label')).toHaveText(['I give consent','No consent','I give consent','No consent']);
 await expect(page.locator('#consent-save')).toHaveText('Save choices');
 await expect(page.locator('.consent-history h2')).toHaveText('Your earlier choices');
 // Sinds het keuzevenster voor de AI-functies (26/11/2026) heeft elke klant al een keuze gemaakt voor hij hier komt:
 // de geschiedenis is dus niet leeg en toont die keuzes, in het Engels.
 // Sinds 22/12/2026 staat ze achter een tik.
 await expect(page.locator('.consent-history .consent-event').first()).toBeHidden();await page.locator('.consent-history > summary').click();
 await expect(page.locator('.consent-history .consent-event')).toHaveCount(3);
 await expect(page.locator('.consent-history')).toContainText('MDK’tje (also for my coach) and AI advice use my logbook (Anthropic, US): On');
 await expect(page.locator('main .terug')).toHaveText('More');
 expect(await page.locator('main').innerText()).not.toMatch(/Toestemming|toestemming|Jouw |[Bb]ewaren|Terug|gegevens|Wachtwoord/);
 // Een keuze vastleggen: de melding en de geschiedenis in het Engels, de registratie zelf in het Nederlands.
 await page.locator('input[name="consent_1"][value="ja"]').check();await page.locator('input[name="consent_2_export"][value="nee"]').check();
 await page.locator('#consent-save').click();
 await expect(page.locator('#consent-message')).toHaveText('Your choices have been saved.');
 await expect(page.locator('.consent-state')).toHaveText([/^Now: allowed, since \d{1,2} [A-Z][a-z]+$/,/^Now: not allowed, since \d{1,2} [A-Z][a-z]+$/]);
 await page.locator('.consent-history > summary').click();
 const gebeurtenis=page.locator('.consent-event').first();
 await expect(gebeurtenis.locator('p').first()).toHaveText('Data for your coaching: Allowed');
 await expect(gebeurtenis.locator('summary')).toHaveText('What you read at the time');await gebeurtenis.locator('summary').click();
 await expect(gebeurtenis.locator('details > p').first()).toHaveText('Chosen under Account and data.');
 await expect(gebeurtenis.locator('.consent-meta')).toHaveText('Version 2026-09-09-v2-draft');
 await expect(gebeurtenis.locator('.scope-text').first()).toContainText('My coach may use my nutrition, training, weight, sleep and wellbeing data');
 const rij=check(await admin.from('consents').select('data').eq('user_id',ada.user.id)).map(r=>r.data).find(d=>d.type==='consent');
 expect(rij.consent_1).toBe('ja');expect(rij.consent_2_export).toBe('nee');
 expect(rij.scope_text.consent_1).toMatch(/^Mijn coach mag mijn voedings-, trainings-/);expect(rij.context).toBe('MDK Personal Coaching · accountinstellingen');
 // De datum staat voluit en volgt de taal: "22 December, 14:05".
 await expect(gebeurtenis.locator('h3')).toHaveText(/^\d{1,2} [A-Z][a-z]+, \d{2}:\d{2}$/);
 await noOverflow(page);
 await beeld(page,'taal-account-en',{fullPage:true});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);await balkKlopt(page);
 await page.setViewportSize({width:390,height:664});

 // --- Een meting ---
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('main h1')).toHaveText('Measurement');
 await expect(page).toHaveTitle('Measurement | MDK');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await expect(page.locator('main .terug')).toHaveText('Progress');
 await expect(page.locator('main h2')).toHaveText('What does the scale say?');
 await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','e.g. 76.5');
 await expect(page.locator('#rijen .dk-rij-naam b')).toHaveText(['More from your scale','Waist']);
 await expect(page.locator('#knop-opslaan')).toHaveText('Save');
 // Een ongeldige waarde: de melding zegt in het Engels wat je moet typen.
 await page.locator('#gewicht').fill('500');await page.locator('#knop-opslaan').click();
 await expect(page.locator('#fout')).toHaveText('Enter your weight in kg, for example 81.3.');
 // Bewaren met een punt als decimaalteken; de rest van de weegschaal komt bij dezelfde meting.
 await page.locator('#gewicht').fill('82.4');await page.locator('#knop-opslaan').click();
 await expect(page.locator('#melding')).toHaveText('Saved.');
 await page.locator('#rij-weegschaal').click();
 await expect(page.locator('#blad-weegschaal h2')).toHaveText('More from your scale');
 expect(await page.locator('#blad-weegschaal').innerText()).not.toMatch(/Vet|Spier|Lichaams|Verbruik|Leeftijd|weegschaal|Bewaren/);
 await page.locator('#blad-weegschaal-fat_pct').fill('15.2');await page.locator('#blad-weegschaal-muscle').fill('62');
 await page.locator('#blad-weegschaal').getByRole('button',{name:'Save'}).click();
 await expect(page.locator('#rij-weegschaal small')).toHaveText('Fat 15.2%, muscle mass 62 kg');
 const meting=check(await admin.from('body_metrics').select('data').eq('user_id',ada.user.id).single()).data;
 expect(meting.weight).toBe(82.4);expect(meting.fat_pct).toBe(15.2);expect(meting.muscle).toBe(62);expect(meting.type).toBe('tanita');
 expect(await page.locator('main').innerText()).not.toMatch(/Meting|Gewicht|Taille|Bewa|Terug|Vet /);
 await noOverflow(page);
 await beeld(page,'taal-metingen-en',{fullPage:true});
 await page.setViewportSize({width:320,height:720});await noOverflow(page);await balkKlopt(page);
 await page.setViewportSize({width:390,height:664});

 // --- Coachfeedback: de vaste tekst in het Engels, wat de coach schreef niet ---
 await page.goto(`${origin}/app/feedback.html`);
 await expect(page.locator('main h1')).toHaveText('From your coach');
 await expect(page).toHaveTitle('From your coach | MDK');
 await expect(page.locator('.coach-bericht h2')).toHaveText('Today');
 await expect(page.locator('.coach-bericht > p')).toHaveText('Sterk bezig, hou dit vol.');
 await expect(page.locator('.coach-stap h3')).toHaveText('Your next step');
 await expect(page.locator('.coach-stap')).toContainText('Drie keer trainen deze week');
 await expect(page.locator('html')).toHaveAttribute('lang','en');
 await noOverflow(page);
 await page.setViewportSize({width:320,height:720});await noOverflow(page);
 await page.setViewportSize({width:390,height:664});

 // --- De brug naar het kookboek: hier bestaat de doorlogin niet, dus de terugval, in het Engels ---
 await page.goto(`${origin}/app/kookboek.html`);
 await expect(page.locator('main h1')).toHaveText('Automatic login did not work.');
 await expect(page).toHaveTitle('Cookbook | MDK');
 await expect(page.locator('main .eyebrow')).toHaveText('Cookbook');
 await expect(page.locator('.kookboek-uitleg')).toHaveText('Try again later. If you have logged in to the cookbook before, you can also request a login code there with the email address of your account.');
 await expect(page.locator('#kookboek-open')).toHaveText('Open the cookbook');
 await expect(page.locator('.kookboek-acties .knop--stil')).toHaveText('Back to today');
 await noOverflow(page);

 // --- Terug naar Nederlands: dezelfde pagina's staan er zoals voorheen ---
 await knop(page,'nl').click();
 await expect(page.locator('main h1')).toHaveText('Automatisch inloggen lukte niet.');
 await expect(page).toHaveTitle('Kookboek | MDK');
 await expect(page.locator('.kookboek-acties .knop--stil')).toHaveText('Terug naar vandaag');
 await page.goto(`${origin}/app/metingen.html`);
 await expect(page.locator('main h1')).toHaveText('Meting');
 await expect(page).toHaveTitle('Meting | MDK');
 await expect(page.locator('html')).toHaveAttribute('lang','nl');
 await expect(page.locator('#gewicht')).toHaveAttribute('placeholder','bv. 76,5');
 await expect(page.locator('#gewicht')).toHaveValue('82,4');
 await expect(page.locator('#rij-weegschaal small')).toHaveText('Vet 15,2 %, spiermassa 62 kg');
 await expect(page.locator('#melding')).toHaveText('Bewaard.');
 await page.goto(`${origin}/app/account.html`);
 await expect(page.locator('main h1')).toHaveText('Account en gegevens');
 await expect(page).toHaveTitle('Account en gegevens | MDK');
 await expect(page.locator('.consent-scope legend')).toHaveText(['Gegevens voor je coaching','Gegevens voor systeemverbetering']);
 await expect(page.locator('.consent-state').first()).toHaveText(/^Nu: toegestaan, sinds \d{1,2} [a-z]+$/);
 await page.locator('.consent-history > summary').click();
 await expect(page.locator('.consent-event').first().locator('h3')).toHaveText(/^\d{1,2} [a-z]+, \d{2}:\d{2}$/);
 await page.goto(`${origin}/app/feedback.html`);
 await expect(page.locator('main h1')).toHaveText('Van je coach');
 await expect(page.locator('.coach-stap h3')).toHaveText('Jouw volgende stap');
 await expect.poll(()=>accountTaal(ada)).toBe('nl');
 expect(fouten).toEqual([]);
});
